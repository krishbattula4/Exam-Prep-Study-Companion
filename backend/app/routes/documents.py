"""documents.py — upload, list, delete, open PDF."""
import asyncio, hashlib, shutil
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import FileResponse

from app.models.schemas import DocumentOut
from app.database import (save_document, update_doc_index, get_user_docs,
                           get_doc_by_id, delete_doc_record, find_doc_by_hash)
from app.services.auth_service import get_current_user
from app.services.rag_service import (save_upload, extract_text,
                                       build_and_persist_index, index_dir,
                                       DATA_ROOT)

router = APIRouter(prefix="/documents", tags=["documents"])


# ── List ──────────────────────────────────────────────────────────────────────
@router.get("", response_model=list[DocumentOut])
async def list_docs(user=Depends(get_current_user)):
    return [DocumentOut(**d) for d in get_user_docs(user["id"])]


# ── Open PDF ──────────────────────────────────────────────────────────────────
# NOTE: This route MUST be defined before /{doc_id} delete to avoid conflicts
@router.get("/{doc_id}/file")
async def open_pdf(doc_id: int, user=Depends(get_current_user)):
    """Return the PDF file so it can be viewed in the browser."""
    doc = get_doc_by_id(doc_id)
    if not doc or doc["user_id"] != user["id"]:
        raise HTTPException(404, "Document not found.")

    stored = doc.get("file_path", "").strip()
    if not stored:
        raise HTTPException(404, "No file path recorded for this document.")

    # Strategy 1 — use stored path (works when absolute)
    path = Path(stored)

    # Strategy 2 — stored path is relative, resolve against DATA_ROOT
    if not path.is_absolute():
        path = DATA_ROOT / stored

    # Strategy 3 — reconstruct from user_id + filename
    if not path.exists():
        path = DATA_ROOT / str(user["id"]) / "pdfs" / doc["filename"]

    if not path.exists():
        raise HTTPException(
            404,
            f'PDF file not found on server for "{doc["filename"]}". '
            f'Please delete and re-upload this document.'
        )

    return FileResponse(
        path=str(path.resolve()),
        media_type="application/pdf",
        filename=doc["filename"],
        headers={
            "Content-Disposition": f'inline; filename="{doc["filename"]}"',
        },
    )


# ── Upload ────────────────────────────────────────────────────────────────────
@router.post("", response_model=DocumentOut, status_code=201)
async def upload(file: UploadFile = File(...), user=Depends(get_current_user)):
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(400, "Only PDF files are accepted.")

    content = await file.read()
    if not content:
        raise HTTPException(400, "Empty file.")

    # Duplicate check 1: same content (hash)
    file_hash = hashlib.sha256(content).hexdigest()
    existing  = find_doc_by_hash(user["id"], file_hash)
    if existing:
        raise HTTPException(
            409,
            f'This PDF has already been uploaded as "{existing.get("filename","a document")}".'
        )

    # Duplicate check 2: same filename
    if any(d["filename"] == file.filename for d in get_user_docs(user["id"])):
        raise HTTPException(
            409,
            f'A file named "{file.filename}" already exists. '
            f'Delete the existing one first.'
        )

    # Save → extract → index
    file_path, size_kb = save_upload(user["id"], file.filename, content)
    loop = asyncio.get_event_loop()
    result = await loop.run_in_executor(None, extract_text, file_path)
    text, pages = result[0], result[1]

    if not text.strip():
        raise HTTPException(422, "Cannot extract text — PDF may be image-only.")

    doc_id   = save_document(user["id"], file.filename, file_path,
                             file_hash=file_hash, page_count=pages, file_size_kb=size_kb)
    idx_path = index_dir(user["id"], doc_id)
    await loop.run_in_executor(None, build_and_persist_index, text, str(idx_path))
    update_doc_index(doc_id, str(idx_path))
    return DocumentOut(**get_doc_by_id(doc_id))


# ── Delete ────────────────────────────────────────────────────────────────────
@router.delete("/{doc_id}", status_code=204)
async def delete(doc_id: int, user=Depends(get_current_user)):
    doc = get_doc_by_id(doc_id)
    if not doc or doc["user_id"] != user["id"]:
        raise HTTPException(404, "Not found.")
    for p_str in [doc.get("file_path",""), doc.get("index_path","")]:
        try:
            p = Path(p_str)
            if p.is_file():  p.unlink()
            elif p.is_dir(): shutil.rmtree(p, ignore_errors=True)
        except: pass
    delete_doc_record(doc_id, user["id"])
