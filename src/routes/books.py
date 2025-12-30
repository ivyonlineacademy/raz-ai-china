# src/routes/books.py
from typing import List, Optional, Dict, Any, DefaultDict
from collections import defaultdict
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from supabase import create_client, Client
import os

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY_SECRET")
supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

router = APIRouter()

# Strict ordering for Raz levels (temporary)
RAZ_ORDER = [
    "aa", "a", "b", "c", "d", "e", "f", "g", "h", "i", "j",
    "k", "l", "m", "n", "o", "p", "q", "r", "s", "t", "u",
    "v", "w", "x", "y", "z"
]
RAZ_RANK = {lvl: i for i, lvl in enumerate(RAZ_ORDER)}


class BookListItem(BaseModel):
    id: int
    title: str
    raz_level: Optional[str] = None

# Get all books
@router.get("/get-books", response_model=List[BookListItem])
def list_books():
    resp = (
        supabase.table("books")
        .select("id,title,raz_level")
        .execute()
    )

    if resp.data is None:
        raise HTTPException(status_code=500, detail="Failed to fetch books")

    def sort_key(b: Dict[str, Any]):
        raz = (b.get("raz_level") or "").lower()
        return (RAZ_RANK.get(raz, 10_000), (b.get("title") or "").lower())

    return sorted(resp.data, key=sort_key)

# Get specific book for reader
@router.get("/{book_id}/reading")
def get_book_reading(book_id: int):
    # --- 1) Book row ---
    b_resp = (
        supabase.table("books")
        .select("id,title,raz_level")
        .eq("id", book_id)
        .single()
        .execute()
    )

    if not b_resp.data:
        raise HTTPException(status_code=404, detail="Book not found")

    book_row = b_resp.data

    # --- 2) Pages ---
    p_resp = (
        supabase.table("book_pages")
        .select("page_number,page_text,page_image_url")
        .eq("book_id", book_id)
        .order("page_number")
        .execute()
    )

    if p_resp.data is None:
        raise HTTPException(status_code=500, detail="Failed to fetch pages")

    pages = p_resp.data or []

    # --- 3) Words ---
    w_resp = (
        supabase.table("page_words")
        .select(
            "page_number,word_index,word_text,"
            "x_percent,y_percent,width_percent,height_percent"
        )
        .eq("book_id", book_id)
        .order("page_number")
        .order("word_index")
        .execute()
    )

    if w_resp.data is None:
        raise HTTPException(status_code=500, detail="Failed to fetch words")

    words = w_resp.data or []

    words_by_page: DefaultDict[int, List[Dict[str, Any]]] = defaultdict(list)
    for row in words:
        pn = int(row["page_number"])
        words_by_page[pn].append(row)

    # --- 4) Assemble frontend shape ---
    out_pages: List[Dict[str, Any]] = []
    for p in pages:
        pn = int(p["page_number"])
        out_pages.append(
            {
                "pageNumber": pn,
                "text": p.get("page_text") or "",
                "imageUrl": p.get("page_image_url") or "",
                "words": [
                    {
                        "word_index": int(w["word_index"]),
                        "text": w.get("word_text") or "",
                        "xPercent": float(w["x_percent"]),
                        "yPercent": float(w["y_percent"]),
                        "widthPercent": float(w["width_percent"]),
                        "heightPercent": float(w["height_percent"]),
                    }
                    for w in words_by_page.get(pn, [])
                ],
            }
        )

    return {
        "id": int(book_row["id"]),
        "book_id": None,
        "title": book_row.get("title") or "",
        "raz_level": book_row.get("raz_level"),
        "pages": out_pages,
    }
