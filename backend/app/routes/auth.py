"""routes/auth.py"""
from fastapi import APIRouter, HTTPException
from app.models.schemas import RegisterRequest, LoginRequest, TokenResponse
from app.database import create_user, get_user_by_email
from app.services.auth_service import hash_password, verify_password, create_token

router = APIRouter(prefix="/auth", tags=["auth"])

@router.post("/register", response_model=TokenResponse, status_code=201)
async def register(body: RegisterRequest):
    uid = create_user(body.name, body.email, hash_password(body.password))
    if uid is None:
        raise HTTPException(409, "An account with this email already exists.")
    user = get_user_by_email(body.email)
    return TokenResponse(access_token=create_token(uid), user_id=uid,
                         user_name=user["name"], user_email=user["email"])

@router.post("/login", response_model=TokenResponse)
async def login(body: LoginRequest):
    user = get_user_by_email(body.email)
    if not user:
        raise HTTPException(401, "This email is not registered.")
    if not verify_password(body.password, user["password_hash"]):
        raise HTTPException(401, "Incorrect password.")
    return TokenResponse(access_token=create_token(user["id"]), user_id=user["id"],
                         user_name=user["name"], user_email=user["email"])
