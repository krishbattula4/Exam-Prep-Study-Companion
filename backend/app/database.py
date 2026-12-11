"""database.py — SQLite with file_hash dedup, settings, source pages."""
import sqlite3
from pathlib import Path
from contextlib import contextmanager

DB_PATH = Path("data/examprep.db")

@contextmanager
def get_db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        yield conn; conn.commit()
    except:
        conn.rollback(); raise
    finally:
        conn.close()

def init_db():
    with get_db() as c:
        c.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at TEXT DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS documents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                filename TEXT NOT NULL,
                file_path TEXT NOT NULL,
                file_hash TEXT NOT NULL DEFAULT '',
                index_path TEXT NOT NULL DEFAULT '',
                page_count INTEGER DEFAULT 0,
                file_size_kb INTEGER DEFAULT 0,
                uploaded_at TEXT DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS qa_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
                question TEXT NOT NULL,
                answer TEXT NOT NULL,
                marks INTEGER DEFAULT 5,
                sources TEXT DEFAULT '',
                asked_at TEXT DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS user_settings (
                user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                default_marks INTEGER DEFAULT 5,
                auto_play INTEGER DEFAULT 0,
                show_timestamps INTEGER DEFAULT 1,
                font_size TEXT DEFAULT 'medium',
                voice_enabled INTEGER DEFAULT 1
            );
            CREATE INDEX IF NOT EXISTS idx_docs_user ON documents(user_id);
            CREATE INDEX IF NOT EXISTS idx_qa_doc ON qa_history(document_id);
        """)
        # Migrate existing tables safely
        for col, defval in [
            ("file_hash", "TEXT NOT NULL DEFAULT ''"),
            ("sources", "TEXT DEFAULT ''"),
        ]:
            try:
                c.execute(f"ALTER TABLE documents ADD COLUMN {col} {defval}")
            except: pass
            try:
                c.execute(f"ALTER TABLE qa_history ADD COLUMN {col} {defval}")
            except: pass

# ── Users ──────────────────────────────────────────────────────────────────────
def create_user(name, email, pw_hash):
    try:
        with get_db() as c:
            return c.execute("INSERT INTO users(name,email,password_hash) VALUES(?,?,?)",
                             (name.strip(), email.strip().lower(), pw_hash)).lastrowid
    except sqlite3.IntegrityError:
        return None

def get_user_by_email(email):
    with get_db() as c:
        return c.execute("SELECT * FROM users WHERE email=?", (email.strip().lower(),)).fetchone()

def get_user_by_id(uid):
    with get_db() as c:
        return c.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()

# ── Documents ──────────────────────────────────────────────────────────────────
def find_doc_by_hash(user_id, file_hash):
    """Return existing doc if same hash already uploaded by this user.
    Guards against empty-string hash false positives."""
    if not file_hash or len(file_hash) < 10:
        return None
    with get_db() as c:
        r = c.execute(
            "SELECT * FROM documents WHERE user_id=? AND file_hash=? AND file_hash!=''",
            (user_id, file_hash)).fetchone()
        return dict(r) if r else None

def save_document(user_id, filename, file_path, file_hash="",
                  index_path="", page_count=0, file_size_kb=0):
    with get_db() as c:
        return c.execute(
            "INSERT INTO documents(user_id,filename,file_path,file_hash,index_path,page_count,file_size_kb)"
            " VALUES(?,?,?,?,?,?,?)",
            (user_id, filename, file_path, file_hash,
             index_path, page_count, file_size_kb)).lastrowid

def update_doc_index(doc_id, index_path):
    with get_db() as c:
        c.execute("UPDATE documents SET index_path=? WHERE id=?", (index_path, doc_id))

def get_user_docs(user_id):
    with get_db() as c:
        return [dict(r) for r in c.execute(
            "SELECT * FROM documents WHERE user_id=? ORDER BY uploaded_at DESC", (user_id,))]

def get_doc_by_id(doc_id):
    with get_db() as c:
        r = c.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
        return dict(r) if r else None

def delete_doc_record(doc_id, user_id):
    with get_db() as c:
        c.execute("DELETE FROM documents WHERE id=? AND user_id=?", (doc_id, user_id))

# ── QA ─────────────────────────────────────────────────────────────────────────
def save_qa(user_id, doc_id, question, answer, marks=5, sources=""):
    with get_db() as c:
        return c.execute(
            "INSERT INTO qa_history(user_id,document_id,question,answer,marks,sources)"
            " VALUES(?,?,?,?,?,?)",
            (user_id, doc_id, question, answer, marks, sources)).lastrowid

def update_qa_answer(qa_id, answer, sources=""):
    """Used by edit-question feature to replace answer."""
    with get_db() as c:
        c.execute("UPDATE qa_history SET answer=?, sources=? WHERE id=?",
                  (answer, sources, qa_id))

def get_qa_history(doc_id, user_id, limit=100):
    with get_db() as c:
        return [dict(r) for r in c.execute(
            "SELECT * FROM qa_history WHERE document_id=? AND user_id=?"
            " ORDER BY asked_at ASC LIMIT ?",
            (doc_id, user_id, limit))]

def clear_qa_history(doc_id, user_id):
    with get_db() as c:
        c.execute("DELETE FROM qa_history WHERE document_id=? AND user_id=?",
                  (doc_id, user_id))

def delete_qa_pair(qa_id, user_id):
    with get_db() as c:
        c.execute("DELETE FROM qa_history WHERE id=? AND user_id=?", (qa_id, user_id))

# ── Settings ───────────────────────────────────────────────────────────────────
def get_settings(user_id):
    with get_db() as c:
        r = c.execute("SELECT * FROM user_settings WHERE user_id=?", (user_id,)).fetchone()
        if r: return dict(r)
        return {"user_id": user_id, "default_marks": 5, "auto_play": 0,
                "show_timestamps": 1, "font_size": "medium", "voice_enabled": 1}

def update_settings(user_id, default_marks=5, auto_play=0,
                    show_timestamps=1, font_size="medium", voice_enabled=1):
    with get_db() as c:
        c.execute("""
            INSERT INTO user_settings(user_id,default_marks,auto_play,show_timestamps,font_size,voice_enabled)
            VALUES(?,?,?,?,?,?)
            ON CONFLICT(user_id) DO UPDATE SET
              default_marks=excluded.default_marks,
              auto_play=excluded.auto_play,
              show_timestamps=excluded.show_timestamps,
              font_size=excluded.font_size,
              voice_enabled=excluded.voice_enabled
        """, (user_id, default_marks, auto_play, show_timestamps, font_size, voice_enabled))

# ── Stats ──────────────────────────────────────────────────────────────────────
def user_stats(user_id):
    with get_db() as c:
        docs  = c.execute("SELECT COUNT(*) FROM documents WHERE user_id=?", (user_id,)).fetchone()[0]
        qs    = c.execute("SELECT COUNT(*) FROM qa_history WHERE user_id=?", (user_id,)).fetchone()[0]
        pages = c.execute("SELECT COALESCE(SUM(page_count),0) FROM documents WHERE user_id=?", (user_id,)).fetchone()[0]
        return {"total_docs": docs, "total_questions": qs, "total_pages": pages}
