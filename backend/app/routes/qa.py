"""qa.py — streaming ask, edit, history, voice, stats, settings."""
import asyncio, json, hashlib
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse

from app.models.schemas import (
    AskRequest, EditAskRequest, QAItem,
    UserStats, SettingsIn, SettingsOut
)

from app.database import (
    get_doc_by_id, save_qa, update_qa_answer,
    get_qa_history, clear_qa_history, delete_qa_pair,
    user_stats, get_settings, update_settings
)

from app.services.auth_service import get_current_user

from app.services.rag_service import (
    retrieve, build_prompt, build_summary_prompt, extract_marks,
    is_summary_query, format_sources, generate_suggestions,
    text_to_audio_b64, SIMILARITY_THRESHOLD, NO_ANSWER,
    OLLAMA_URL, OLLAMA_MODEL, SUMMARY_TOP_K, TOP_K
)

router = APIRouter(tags=["qa"])


# ── Answer cache ─────────────────────────────────────────────
_answer_cache = {}
_CACHE_MAX = 128


def _cache_key(doc_id: int, question: str, marks: int) -> str:
    raw = f"{doc_id}:{marks}:{question.strip().lower()}"
    return hashlib.md5(raw.encode()).hexdigest()


def _cache_get(key):
    return _answer_cache.get(key)


def _cache_set(key, value):
    if len(_answer_cache) >= _CACHE_MAX:
        oldest = next(iter(_answer_cache))
        del _answer_cache[oldest]
    _answer_cache[key] = value


# ── Streaming generator ─────────────────────────────────────
async def _stream_answer(question, marks, doc, user_id):

    ckey = _cache_key(doc["id"], question, marks)
    cached = _cache_get(ckey)

    if cached:
        full_text, sources, qa_id = cached

        for word in full_text.split(" "):
            yield f"data: {json.dumps({'token': word + ' '})}\n\n"
            await asyncio.sleep(0.008)

        yield f"data: {json.dumps({'final': True, 'answer': full_text, 'sources': sources})}\n\n"
        return

    loop = asyncio.get_event_loop()

    summary = is_summary_query(question)
    top_k = SUMMARY_TOP_K if summary else TOP_K

    chunks, score, pages = await loop.run_in_executor(
        None, retrieve, question, doc["index_path"], top_k
    )

    filename = doc["filename"]
    sources = format_sources(pages, filename)

    if not summary and (score < SIMILARITY_THRESHOLD or not chunks):

        for word in NO_ANSWER.split():
            yield f"data: {json.dumps({'token': word + ' '})}\n\n"
            await asyncio.sleep(0.03)

        yield f"data: {json.dumps({'final': True, 'answer': NO_ANSWER, 'sources': ''})}\n\n"
        return

    prompt = (
        build_summary_prompt(chunks, filename)
        if summary
        else build_prompt(question, chunks, marks)
    )

    import requests as req_lib

    full_tokens = []

    def call_ollama():
        return req_lib.post(
            OLLAMA_URL,
            json={
                "model": OLLAMA_MODEL,
                "prompt": prompt,
                "stream": True,
                "options": {
                    "temperature": 0.1,
                    "num_predict": 400,
                    "num_ctx": 2048,
                },
            },
            stream=True,
            timeout=120,
        )

    try:

        resp = await loop.run_in_executor(None, call_ollama)
        resp.raise_for_status()

        for line in resp.iter_lines():

            if not line:
                continue

            try:
                data = json.loads(line)
            except:
                continue

            token = data.get("response", "")

            if token:
                full_tokens.append(token)
                yield f"data: {json.dumps({'token': token})}\n\n"

            if data.get("done"):
                break

    except req_lib.exceptions.ConnectionError:

        msg = "⚠️ Ollama offline. Run: ollama serve"
        yield f"data: {json.dumps({'token': msg})}\n\n"
        full_tokens.append(msg)

    except Exception as e:

        msg = f"⚠️ Error: {e}"
        yield f"data: {json.dumps({'token': msg})}\n\n"
        full_tokens.append(msg)

    full_text = "".join(full_tokens).strip()

    yield f"data: {json.dumps({'final': True, 'answer': full_text, 'sources': sources})}\n\n"


# ── Ask stream ──────────────────────────────────────────────
@router.post("/ask-stream")
async def ask_stream(body: AskRequest, user=Depends(get_current_user)):

    doc = get_doc_by_id(body.document_id)

    if not doc or doc["user_id"] != user["id"]:
        raise HTTPException(404, "Document not found.")

    if not doc["index_path"]:
        raise HTTPException(400, "Document not indexed yet.")

    marks, clean_q = extract_marks(body.question.strip())

    uid = user["id"]
    doc_id = body.document_id

    async def generate():

        full_text = ""
        sources = ""

        async for event in _stream_answer(clean_q, marks, doc, uid):

            yield event

            try:
                payload = json.loads(event.replace("data: ", "").strip())

                if payload.get("final"):
                    full_text = payload.get("answer", "")
                    sources = payload.get("sources", "")

            except:
                pass

        qa_id = save_qa(uid, doc_id, clean_q, full_text, marks, sources)

        _cache_set(
            _cache_key(doc_id, clean_q, marks),
            (full_text, sources, qa_id),
        )

        yield f"data: {json.dumps({'done': True, 'qa_id': qa_id, 'marks': marks, 'sources': sources})}\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Access-Control-Allow-Origin": "http://localhost:3000",
        },
    )


# ── Ask edit ───────────────────────────────────────────────
@router.post("/ask-edit")
async def ask_edit(body: EditAskRequest, user=Depends(get_current_user)):

    doc = get_doc_by_id(body.document_id)

    if not doc or doc["user_id"] != user["id"]:
        raise HTTPException(404, "Document not found.")

    marks, clean_q = extract_marks(body.question.strip())

    uid = user["id"]

    async def generate():

        full_text = ""
        sources = ""

        async for event in _stream_answer(clean_q, marks, doc, uid):

            yield event

            try:
                payload = json.loads(event.replace("data: ", "").strip())

                if payload.get("final"):
                    full_text = payload.get("answer", "")
                    sources = payload.get("sources", "")

            except:
                pass

        update_qa_answer(body.qa_id, full_text, sources)

        yield f"data: {json.dumps({'done': True, 'qa_id': body.qa_id, 'marks': marks, 'sources': sources})}\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Access-Control-Allow-Origin": "http://localhost:3000",
        },
    )


# ── History ────────────────────────────────────────────────
@router.get("/history/{doc_id}", response_model=list[QAItem])
async def history(doc_id: int, user=Depends(get_current_user)):

    doc = get_doc_by_id(doc_id)

    if not doc or doc["user_id"] != user["id"]:
        raise HTTPException(404, "Not found.")

    return [QAItem(**r) for r in get_qa_history(doc_id, user["id"])]


@router.delete("/history/{doc_id}", status_code=204)
async def clear(doc_id: int, user=Depends(get_current_user)):

    doc = get_doc_by_id(doc_id)

    if not doc or doc["user_id"] != user["id"]:
        raise HTTPException(404, "Not found.")

    clear_qa_history(doc_id, user["id"])


@router.delete("/qa/{qa_id}", status_code=204)
async def delete_qa(qa_id: int, user=Depends(get_current_user)):

    delete_qa_pair(qa_id, user["id"])


# ── Suggestions ─────────────────────────────────────────────
@router.get("/suggestions/{doc_id}")
async def suggestions(doc_id: int, user=Depends(get_current_user)):

    doc = get_doc_by_id(doc_id)

    if not doc or doc["user_id"] != user["id"]:
        raise HTTPException(404, "Not found.")

    return {"suggestions": generate_suggestions(doc["filename"])}


# ── Voice ───────────────────────────────────────────────────
@router.post("/voice")
async def voice():

    raise HTTPException(
        410,
        "Voice is now handled in the browser."
    )


# ── Stats ───────────────────────────────────────────────────
@router.get("/stats", response_model=UserStats)
async def stats(user=Depends(get_current_user)):

    return UserStats(**user_stats(user["id"]))


# ── Settings ────────────────────────────────────────────────
@router.get("/settings", response_model=SettingsOut)
async def get_user_settings(user=Depends(get_current_user)):

    s = get_settings(user["id"])

    return SettingsOut(
        default_marks=s["default_marks"],
        auto_play=bool(s["auto_play"]),
        show_timestamps=bool(s["show_timestamps"]),
        font_size=s["font_size"],
        voice_enabled=bool(s["voice_enabled"]),
    )


@router.put("/settings", response_model=SettingsOut)
async def save_settings(body: SettingsIn, user=Depends(get_current_user)):

    update_settings(
        user["id"],
        default_marks=body.default_marks,
        auto_play=1 if body.auto_play else 0,
        show_timestamps=1 if body.show_timestamps else 0,
        font_size=body.font_size,
        voice_enabled=1 if body.voice_enabled else 0,
    )

    return SettingsOut(**body.dict())