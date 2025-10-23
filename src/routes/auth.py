from fastapi import APIRouter, HTTPException
from src.services import auth_service

router = APIRouter()

@router.post("/login")
def login(email: str, password: str):
    token = auth_service.authenticate_user(email, password)
    if not token:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    return {"access_token": token, "token_type": "bearer"}

@router.get("/me")
def me():
    return {"user": "demo_user", "role": "student"}
