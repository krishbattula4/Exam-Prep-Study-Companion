"""
rag_service.py — RAG engine with marks formatting, source references,
document-summary detection, streaming support.
"""

import re
import pickle
import logging
import threading
from pathlib import Path
from functools import lru_cache

import numpy as np
import faiss
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

try:
    from pypdf import PdfReader
except ImportError:
    from PyPDF2 import PdfReader

from sentence_transformers import SentenceTransformer

logger = logging.getLogger(__name__)

# ── Config ─────────────────────────────────────────────────────────────
EMBED_MODEL          = "all-MiniLM-L6-v2"
CHUNK_SIZE           = 400
CHUNK_OVERLAP        = 50
TOP_K                = 3
SUMMARY_TOP_K        = 6
SIMILARITY_THRESHOLD = 0.28
OLLAMA_URL           = "http://localhost:11434/api/generate"
OLLAMA_MODEL         = "gemma2:2b"
NO_ANSWER            = "The answer is not available in the selected document."

DATA_ROOT = Path("data").resolve()

# ── Embedder globals (FIXED) ───────────────────────────────────────────
_embedder = None
_embed_lock = threading.Lock()


def get_embedder():
    global _embedder

    if _embedder is None:
        with _embed_lock:
            if _embedder is None:
                logger.info("Loading embedding model...")
                _embedder = SentenceTransformer(EMBED_MODEL)

    return _embedder


# ── Summary query detection ─────────────────────────────────────────────
_SUMMARY_RE = re.compile(
    r"\b(summarize|summarise|summary|overview|about|"
    r"main\s+(topics?|points?|concepts?)|key\s+(topics?|concepts?))\b",
    re.IGNORECASE,
)


def is_summary_query(text: str) -> bool:
    return bool(_SUMMARY_RE.search(text))


# ── Marks extraction ───────────────────────────────────────────────────
_MARKS_RE = re.compile(r"\b(\d{1,2})\s*(?:marks?|m)\b", re.IGNORECASE)


def extract_marks(text: str):

    match = _MARKS_RE.search(text)

    if not match:
        return 5, text.strip()

    marks = max(1, min(10, int(match.group(1))))

    clean = _MARKS_RE.sub("", text).strip()

    return marks, clean


def marks_instructions(marks: int):

    if marks <= 2:
        return "2-mark answer: 2-3 sentences."

    elif marks <= 5:
        return "5-mark answer: short intro + bullet points."

    else:
        return "10-mark answer: structured explanation with headings."


# ── HTTP session ───────────────────────────────────────────────────────
_session = None


def _get_session():

    global _session

    if _session is None:

        _session = requests.Session()

        retry = Retry(
            total=2,
            backoff_factor=0.3,
            status_forcelist=[500, 502, 503, 504],
        )

        _session.mount(
            "http://",
            HTTPAdapter(max_retries=retry, pool_maxsize=4),
        )

    return _session


# ── FAISS index cache ──────────────────────────────────────────────────
@lru_cache(maxsize=30)
def _load_index(index_path: str):

    p = Path(index_path)

    if not (p / "index.faiss").exists():
        raise FileNotFoundError(f"No index at {index_path}")

    index = faiss.read_index(str(p / "index.faiss"))

    chunks = pickle.loads((p / "chunks.pkl").read_bytes())

    page_map_path = p / "page_map.pkl"

    page_map = (
        pickle.loads(page_map_path.read_bytes())
        if page_map_path.exists()
        else {}
    )

    return index, chunks, page_map


# ── PDF extraction ─────────────────────────────────────────────────────
def extract_text(file_path: str):

    reader = PdfReader(file_path)

    pages = len(reader.pages)

    parts = []

    for i, page in enumerate(reader.pages):

        txt = page.extract_text()

        if txt and txt.strip():
            parts.append((i + 1, txt.strip()))

    full_text = "\n\n".join(t for _, t in parts)

    return full_text, pages, parts


# ── Chunking ───────────────────────────────────────────────────────────
def _chunk_with_pages(page_parts):

    chunks = []
    pages = []

    for page_num, text in page_parts:

        start = 0

        while start < len(text):

            chunk = text[start:start + CHUNK_SIZE]

            if chunk.strip():
                chunks.append(chunk)
                pages.append(page_num)

            start += CHUNK_SIZE - CHUNK_OVERLAP

    return chunks, pages


def _chunk(text: str):

    chunks = []

    start = 0

    while start < len(text):

        chunk = text[start:start + CHUNK_SIZE]

        if chunk.strip():
            chunks.append(chunk)

        start += CHUNK_SIZE - CHUNK_OVERLAP

    return chunks


# ── Build FAISS index ──────────────────────────────────────────────────
def build_and_persist_index(text: str, index_dir: str, page_parts=None):

    model = get_embedder()

    if page_parts:

        chunks, pages = _chunk_with_pages(page_parts)

        page_map = {i: p for i, p in enumerate(pages)}

    else:

        chunks = _chunk(text)

        page_map = {}

    if not chunks:
        raise ValueError("No extractable text in PDF.")

    embeddings = model.encode(
        chunks,
        batch_size=128,
        show_progress_bar=False,
        convert_to_numpy=True,
    )

    embeddings = np.array(embeddings, dtype="float32")

    faiss.normalize_L2(embeddings)

    index = faiss.IndexFlatIP(embeddings.shape[1])

    index.add(embeddings)

    out = Path(index_dir)

    out.mkdir(parents=True, exist_ok=True)

    faiss.write_index(index, str(out / "index.faiss"))

    (out / "chunks.pkl").write_bytes(pickle.dumps(chunks))

    (out / "page_map.pkl").write_bytes(pickle.dumps(page_map))


# ── Retrieval ──────────────────────────────────────────────────────────
def retrieve(query: str, index_path: str, top_k: int = TOP_K):

    model = get_embedder()

    index, chunks, page_map = _load_index(index_path)

    qvec = model.encode([query], convert_to_numpy=True)

    qvec = np.array(qvec, dtype="float32")

    faiss.normalize_L2(qvec)

    k = min(top_k, len(chunks))

    scores, idxs = index.search(qvec, k)

    best_score = float(scores[0][0]) if scores[0].size else 0.0

    results = [chunks[i] for i in idxs[0] if i < len(chunks)]

    pages = list(
        dict.fromkeys(
            page_map.get(int(i), 0)
            for i in idxs[0]
            if i < len(chunks)
        )
    )

    return results, best_score, pages


# ── Sources formatting ─────────────────────────────────────────────────
def format_sources(pages: list, filename: str):

    if not pages or pages == [0]:
        return ""

    page_str = ", ".join(f"p.{p}" for p in pages if p > 0)

    if not page_str:
        return ""

    return f"📄 {filename} — {page_str}"


# ── Prompt builders ────────────────────────────────────────────────────
def build_prompt(question: str, chunks: list, marks: int):

    context = "\n---\n".join(chunks)

    return (
        f"You are an exam preparation assistant.\n"
        f"{marks_instructions(marks)}\n\n"
        f"CONTEXT:\n{context}\n\n"
        f"QUESTION: {question}\n"
        f"ANSWER:"
    )


def build_summary_prompt(chunks: list, filename: str):

    context = "\n\n---\n\n".join(chunks)

    return (
        f"Summarize the document '{filename}'.\n\n"
        f"CONTEXT:\n{context}\n\n"
        f"SUMMARY:"
    )


# ── Suggestions ───────────────────────────────────────────────────────
def generate_suggestions(filename: str):

    return [
        "Summarize this PDF",
        "What are the main topics?",
        "Give possible 5 mark questions",
        "Explain key concepts",
        "What is this document about?",
    ]


# ── Voice helper (added to fix import error) ──────────────────────────
def text_to_audio_b64(text: str):
    return None


# ── File helpers ──────────────────────────────────────────────────────
def pdf_dir(user_id: int):

    p = DATA_ROOT / str(user_id) / "pdfs"

    p.mkdir(parents=True, exist_ok=True)

    return p


def index_dir(user_id: int, doc_id: int):

    p = DATA_ROOT / str(user_id) / "indexes" / str(doc_id)

    p.mkdir(parents=True, exist_ok=True)

    return p


def save_upload(user_id: int, filename: str, content: bytes):

    path = pdf_dir(user_id) / filename

    path.write_bytes(content)

    return str(path.resolve()), max(1, len(content) // 1024)