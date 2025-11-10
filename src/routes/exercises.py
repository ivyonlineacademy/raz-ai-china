# src/routes/exercises.py
from fastapi import APIRouter, HTTPException, Query
from src.core.supabase_client import get_supabase_client
from src.core.exercise_data_retrival import (
    get_points_for_book,
    get_full_learning_point,
    get_book_exercises,
)

router = APIRouter()

@router.get("/points")
def list_points(book_title: str = Query(..., description="Exact book title")):
    supabase = get_supabase_client()
    items = get_points_for_book(supabase, book_title)
    return {"items": items}

@router.get("/points/{point_id}")
def get_point(point_id: int):
    supabase = get_supabase_client()
    data = get_full_learning_point(supabase, point_id)
    if not data:
        raise HTTPException(status_code=404, detail="Point not found")
    return data

@router.get("/books")
def get_book_data(book_title: str = Query(..., description="Exact book title")):
    supabase = get_supabase_client()
    all_data = get_book_exercises(supabase, book_title)
    return {"items": all_data}
