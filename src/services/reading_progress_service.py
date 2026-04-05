from typing import Optional, List, Dict, Any
from datetime import datetime
from fastapi import HTTPException
from pydantic import BaseModel, Field

from core.supabase_client import get_supabase_client


class ReadingSessionCreate(BaseModel):
    user_id: str
    book_id: str
    progress_percent: float = Field(ge=0, le=100)
    current_page: Optional[int] = None
    current_chapter: Optional[str] = None
    last_read_at: Optional[datetime] = None
    session_started_at: Optional[datetime] = None
    session_ended_at: Optional[datetime] = None


class ReadingSessionUpdate(BaseModel):
    progress_percent: Optional[float] = Field(default=None, ge=0, le=100)
    current_page: Optional[int] = None
    current_chapter: Optional[str] = None
    last_read_at: Optional[datetime] = None
    session_ended_at: Optional[datetime] = None


class SentenceScoreCreate(BaseModel):
    session_id: str
    sentence_index: int
    sentence_text: Optional[str] = None
    score: float = Field(ge=0, le=100)


def create_reading_session(payload: ReadingSessionCreate) -> Dict[str, Any]:
    supabase = get_supabase_client()
    data = payload.dict(exclude_none=True)
    resp = supabase.table("reading_progress_sessions").insert(data).execute()
    if not resp.data:
        raise HTTPException(status_code=500, detail="Failed to create reading session")
    return resp.data[0]


def update_reading_session(session_id: str, payload: ReadingSessionUpdate) -> Dict[str, Any]:
    supabase = get_supabase_client()
    data = payload.dict(exclude_none=True)
    if not data:
        raise HTTPException(status_code=400, detail="No fields to update")
    resp = (
        supabase.table("reading_progress_sessions")
        .update(data)
        .eq("id", session_id)
        .execute()
    )
    if not resp.data:
        raise HTTPException(status_code=404, detail="Reading session not found")
    return resp.data[0]


def add_sentence_score(payload: SentenceScoreCreate) -> Dict[str, Any]:
    supabase = get_supabase_client()
    data = payload.dict(exclude_none=True)
    resp = supabase.table("reading_sentence_scores").insert(data).execute()
    if not resp.data:
        raise HTTPException(status_code=500, detail="Failed to add sentence score")
    return resp.data[0]


def add_sentence_scores(session_id: str, scores: List[SentenceScoreCreate]) -> List[Dict[str, Any]]:
    if not scores:
        return []
    supabase = get_supabase_client()
    data = []
    for score in scores:
        item = score.dict(exclude_none=True)
        item["session_id"] = session_id
        data.append(item)
    resp = supabase.table("reading_sentence_scores").insert(data).execute()
    if not resp.data:
        raise HTTPException(status_code=500, detail="Failed to add sentence scores")
    return resp.data
