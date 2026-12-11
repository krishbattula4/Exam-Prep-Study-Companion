from pydantic import BaseModel, EmailStr, field_validator
from typing import Optional, List
import re

class RegisterRequest(BaseModel):
    name: str
    email: EmailStr
    password: str

    @field_validator("password")
    @classmethod
    def pw_strong(cls, v):
        if len(v) < 8: raise ValueError("Password must be at least 8 characters.")
        if not re.search(r"[A-Z]", v): raise ValueError("Password needs an uppercase letter.")
        if not re.search(r"\d", v): raise ValueError("Password needs a digit.")
        return v

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: int
    user_name: str
    user_email: str

class DocumentOut(BaseModel):
    id: int
    filename: str
    page_count: int
    file_size_kb: int
    uploaded_at: str
    index_path: str

class AskRequest(BaseModel):
    document_id: int
    question: str

class EditAskRequest(BaseModel):
    document_id: int
    question: str
    qa_id: int          # ID of the QA pair to replace

class QAItem(BaseModel):
    id: int
    question: str
    answer: str
    marks: int
    sources: Optional[str] = ""
    asked_at: str

class SettingsIn(BaseModel):
    default_marks: int = 5
    auto_play: bool = False
    show_timestamps: bool = True
    font_size: str = "medium"
    voice_enabled: bool = True

class SettingsOut(BaseModel):
    default_marks: int
    auto_play: bool
    show_timestamps: bool
    font_size: str
    voice_enabled: bool

class UserStats(BaseModel):
    total_docs: int
    total_questions: int
    total_pages: int
