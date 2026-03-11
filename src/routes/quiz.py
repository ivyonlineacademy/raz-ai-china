from fastapi import APIRouter, HTTPException
from supabase import create_client
import os

router = APIRouter()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY_SECRET")

supabase = create_client(SUPABASE_URL, SUPABASE_KEY)

@router.get("/{book_id}")
def get_quiz(book_id: int):
    resp = (
        supabase.table("quizzes")
        .select("question_id,prompt,image_url,options,correct_answer")
        .eq("book_id", book_id)
        .order("question_id")
        .execute()
    )

    if resp.data is None:
        raise HTTPException(status_code=404, detail="Quiz not found")

    return {
        "book_id": book_id,
        "questions": resp.data
    }

from pydantic import BaseModel

class QuizScoreRequest(BaseModel):
    student_id: int = -1
    book_id: int
    correct_count: int
    total_questions: int

@router.post("/submit-score")
def submit_score(req: QuizScoreRequest):

    supabase.table("quiz_results").upsert(
        {
            "student_id": req.student_id,
            "book_id": req.book_id,
            "correct_count": req.correct_count,
            "total_questions": req.total_questions,
        },
        on_conflict="student_id,book_id",
    ).execute()

    return {"status": "success"}