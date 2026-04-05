# src/routes/auth.py
"""
Auth helpers for FastAPI.
We rely on Supabase to manage passwords and JWTs.
This module exposes:
  - a dependency (get_current_user) that validates the Supabase JWT
    and returns the public.users row.
  - /me  — returns the current user's profile.
"""

import os
from fastapi import APIRouter, Depends, HTTPException, Header
from supabase import create_client, Client
import jwt                         # PyJWT — add to requirements.txt

SUPABASE_URL    = os.getenv("SUPABASE_URL")
SUPABASE_KEY    = os.getenv("SUPABASE_KEY_SECRET")
SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

router = APIRouter()


# Dependency: extract & verify Bearer token
async def get_current_user(authorization: str = Header(...)):
    """
    Validates the Supabase JWT sent as  Authorization: Bearer <token>
    and returns the matching public.users row.
    Raises 401 on any failure.
    """
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token")

    token = authorization.removeprefix("Bearer ").strip()
    try:
        payload = jwt.decode(
            token,
            SUPABASE_JWT_SECRET,
            algorithms=["HS256"],
            audience="authenticated",
        )
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.PyJWTError as e:
        raise HTTPException(status_code=401, detail=f"Invalid token: {e}")

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=401, detail="Token missing sub")

    resp = supabase.table("users").select("id,email,role,status").eq("id", user_id).single().execute()
    if not resp.data:
        raise HTTPException(status_code=401, detail="User not found")

    if resp.data.get("status") != "active":
        raise HTTPException(status_code=403, detail="Account is inactive")

    return resp.data   # {"id":..., "email":..., "role":..., "status":...}


def require_role(*roles: str):
    """Factory: returns a dependency that enforces one of the given roles."""
    async def _check(current_user: dict = Depends(get_current_user)):
        if current_user["role"] not in roles:
            raise HTTPException(status_code=403, detail="Insufficient permissions")
        return current_user
    return _check


# Routes
@router.get("/me")
async def me(current_user: dict = Depends(get_current_user)):
    return current_user


# Example of a student-only endpoint — import require_role in other routers:
#
#   from src.routes.auth import require_role
#
#   @router.post("/submit-score")
#   def submit_score(req: ..., user=Depends(require_role("student"))):
#       student_id = user["id"]   # real student UUID, never -1
#       ...