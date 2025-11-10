# src/routes/exercises.py
from fastapi import APIRouter, HTTPException, Query
from typing import List, Dict, Any
from src.core.exercise_data_retrival import (
    get_points_for_book,
    get_full_learning_point,
)

router = APIRouter()

@router.get("/points")
def list_points(book_title: str = Query(..., description="Exact book title")):
    items = get_points_for_book(book_title)
    return {"items": items}

@router.get("/points/{point_id}")
def get_point(point_id: int):
    data = get_full_learning_point(point_id)
    if not data:
        raise HTTPException(status_code=404, detail="Point not found")
    return data
