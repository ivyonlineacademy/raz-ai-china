# src/routes/quiz.py
#
# student_id = -1  →  guest / unauthenticated user (preserved as-is)
# Authenticated students have their JWT verified
# named students(added by a parent) pass named_student_id in the request body.

from fastapi import APIRouter, HTTPException, Depends, Header
from supabase import create_client
from pydantic import BaseModel
from typing import Optional
import os, jwt as pyjwt

router = APIRouter()

SUPABASE_URL        = os.getenv("SUPABASE_URL")
SUPABASE_KEY        = os.getenv("SUPABASE_KEY_SECRET")
SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET")

supabase = create_client(SUPABASE_URL, SUPABASE_KEY)


def _user_from_token(authorization: Optional[str]) -> Optional[dict]:
    """
    Returns the public.users row if a valid Bearer token is provided,
    otherwise returns None (guest / unauthenticated).
    """
    if not authorization or not authorization.startswith("Bearer "):
        return None
    token = authorization.removeprefix("Bearer ").strip()
    try:
        payload = pyjwt.decode(
            token,
            SUPABASE_JWT_SECRET,
            algorithms=["HS256"],
            audience="authenticated",
        )
    except pyjwt.PyJWTError:
        return None

    user_id = payload.get("sub")
    if not user_id:
        return None

    resp = (
        supabase.table("users")
        .select("id,role,status")
        .eq("id", user_id)
        .single()
        .execute()
    )
    return resp.data if resp.data else None


@router.get("/{book_id}")
def get_quiz(book_id: int, authorization: Optional[str] = Header(None)):
    # Guest users may also fetch quizzes (no auth required).
    resp = (
        supabase.table("quizzes")
        .select("question_id,prompt,image_url,options,correct_answer")
        .eq("book_id", book_id)
        .order("question_id")
        .execute()
    )
    if resp.data is None:
        raise HTTPException(status_code=404, detail="Quiz not found")
    return {"book_id": book_id, "questions": resp.data}


class QuizScoreRequest(BaseModel):
    book_id: int
    correct_count: int
    total_questions: int
    # Optional: parent supplies this when submitting on behalf of a named child.
    named_student_id: Optional[str] = None


@router.post("/submit-score")
def submit_score(
    req: QuizScoreRequest,
    authorization: Optional[str] = Header(None),
):
    """
    Three cases:
      1. Authenticated student  → student_id = their UUID (from JWT)
      2. Named child (parent)   → named_student_id from request body
      3. Guest                  → student_id = -1  (original behaviour)
    """
    user = _user_from_token(authorization)

    if user and user.get("role") == "student":
        # Case 1: logged-in student
        student_id       = user["id"]
        named_student_id = None
    elif req.named_student_id:
        # Case 2: parent submitting on behalf of a named child
        student_id       = -1          # keep the integer column valid
        named_student_id = req.named_student_id
    else:
        # Case 3: guest
        student_id       = -1
        named_student_id = None

    supabase.table("quiz_results").upsert(
        {
            "student_id":       student_id,
            "book_id":          req.book_id,
            "correct_count":    req.correct_count,
            "total_questions":  req.total_questions,
            "named_student_id": named_student_id,
        },
        on_conflict="student_id,book_id",
    ).execute()

    return {"status": "success"}