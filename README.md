# ExamPrep Study Companion

**Where Preparation Meets Precision**

An AI-assisted exam preparation application that lets students upload study PDFs and ask questions grounded in their documents.

## Features

- User registration and login with JWT-based authentication.
- PDF upload and persistent document storage on the backend.
- PDF text extraction, chunking, and embedding generation.
- Semantic retrieval using Sentence Transformers and FAISS.
- Retrieval-Augmented Generation (RAG) with a locally hosted Ollama model.
- Marks-aware answer formatting based on marks included in the question.
- Chat history per document.
- Voice input and text-to-speech output.
- Progressive answer streaming and document-grounded responses.

> Answers depend on the quality and coverage of the uploaded PDF and the retrieval configuration. Similarity thresholds and prompt instructions help constrain responses, but do not guarantee that an LLM will never produce unsupported text.

## Architecture

```text
React (Vite) frontend
        |
        | HTTP APIs / streaming fetch
        v
FastAPI backend
   |        |          |
   |        |          +--> SQLite (examprep.db)
   |        |
   |        +--> RAG service
   |                 |
   |                 +--> Sentence Transformers embeddings
   |                 +--> FAISS similarity search
   |                 +--> Ollama local LLM
   |
   +--> Persistent PDF and FAISS index storage
```

## Technology Stack

### Frontend
- React 18
- React Router
- Axios
- Vite
- JavaScript, HTML, CSS

### Backend
- Python
- FastAPI
- Uvicorn
- SQLite
- JWT authentication
- bcrypt password hashing

### AI and retrieval
- Sentence Transformers
- FAISS (CPU)
- Ollama
- PyPDF

## Project Structure

```text
Exam-Prep-Study-Companion/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── database.py
│   │   ├── models/
│   │   ├── routes/
│   │   └── services/
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── pages/
│   │   ├── services/
│   │   └── styles/
│   ├── package.json
│   └── vite.config.js
├── .gitignore
└── README.md
```

## Prerequisites

- Python 3.10 or newer (use a version compatible with the installed PyTorch and FAISS wheels).
- Node.js and npm.
- Ollama installed and running.
- A local Ollama model pulled before asking questions.

## Setup

### 1. Backend

From the repository root:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

Set a strong JWT secret in your terminal before starting the API:

```powershell
$env:EXAMPREP_SECRET_KEY = "replace-with-a-long-random-secret"
```

Start the backend:

```powershell
uvicorn app.main:app --reload --port 8000
```

API health check: http://127.0.0.1:8000/health  
Interactive API docs: http://127.0.0.1:8000/docs

### 2. Ollama

Start Ollama and pull the model configured in the backend RAG service. For example:

```powershell
ollama serve
```

In another terminal, pull the model name expected by the project's RAG configuration. Check `backend/app/services/rag_service.py` for the configured model before running `ollama pull`.

### 3. Frontend

Open a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Use the local URL printed by Vite.

## Data and privacy

Runtime databases, uploaded PDFs, generated FAISS indexes, virtual environments, dependency folders, and environment files are intentionally excluded from this repository. The backend creates its runtime data as users interact with the application. Do not commit real student records, credentials, private PDFs, model files, or API keys.

## Notes

- The RAG workflow is document-grounded: PDF text is chunked, embedded, retrieved, and passed to the local LLM as context.
- Marks are parsed from the question text by the backend; there is no separate marks field in the chat composer.
- Streaming is implemented through the backend streaming endpoint and consumed by the React client.
- Performance depends on the local machine, model size, PDF size, and embedding/retrieval configuration.

## Status

Academic project developed as **ExamPrep Study Companion**.
