"""main.py — FastAPI app. GZip excluded for PDF routes."""
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
import asyncio

from app.database import init_db
from app.services.rag_service import get_embedder
from app.routes import auth, documents, qa

@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    loop = asyncio.get_event_loop()
    await loop.run_in_executor(None, get_embedder)
    yield

app = FastAPI(title="ExamPrep API", version="4.0", lifespan=lifespan)

# GZip — exclude PDF file endpoint (binary compression breaks PDFs)
class SelectiveGzip(GZipMiddleware):
    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope.get("path", "").endswith("/file"):
            # Skip compression for PDF serving
            await self.app(scope, receive, send)
        else:
            await super().__call__(scope, receive, send)

app.add_middleware(SelectiveGzip, minimum_size=1000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(documents.router)
app.include_router(qa.router)

@app.get("/health")
def health(): return {"status": "ok", "version": "4.0"}
