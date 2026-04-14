"""
main.py
──────────────────────────────────────────────────────────────────
Single FastAPI server for the kids pronunciation + reading app.
Runs on port 8000.

Routes:
  Word Coaching (single-word pronunciation drills)
  ─────────────────────────────────────────────────
  GET  /health                   → server health check
  POST /session/new              → create a word coaching session
  POST /assess                   → assess one word attempt
  DELETE /session/{id}           → clear session state
  GET  /tts                      → speak any text via ElevenLabs

  Reader Coaching (sentence-by-sentence book reading)
  ─────────────────────────────────────────────────────
  POST /reader/session/new       → split page into sentences + generate model audio
  POST /reader/assess            → assess one sentence attempt
  GET  /reader/health            → reader-specific health check

Run:
  uvicorn main:app --reload --port 8000
"""

import hashlib
import json
import logging
import os
import re
import uuid
from collections import defaultdict
from contextlib import asynccontextmanager

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, Form, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from supabase import Client, create_client
from typing import Any, DefaultDict, Dict, List, Optional

from audio_utils import cleanup_temp_file, convert_to_azure_wav, validate_audio_duration
from coaching_loop import CoachingState, get_graph_local, get_graph_with_redis
from pronunciation_assessor import PronunciationResult, assess_pronunciation_async, synthesize_word_async
from reader_coach import (
    MAX_ATTEMPTS as READER_MAX_ATTEMPTS,
    PASS_THRESHOLD as READER_PASS_THRESHOLD,
    build_sentence_graph,
    llm,
    split_into_sentences,
    synthesize_sentence,
)

load_dotenv()
logging.basicConfig(level=logging.INFO)
log = logging.getLogger(__name__)

# ── Supabase ──────────────────────────────────────────────────────────────────

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY_SECRET")
supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)


# ── App Lifespan ──────────────────────────────────────────────────────────────

word_graph      = None   # LangGraph for single-word coaching
sentence_graph  = None   # LangGraph for sentence coaching
_redis_saver    = None
_reader_session_meta: Dict[str, Dict[str, Any]] = {}

@asynccontextmanager
async def lifespan(app: FastAPI):
    global word_graph, sentence_graph, _redis_saver

    use_redis = os.getenv("USE_REDIS", "false").lower() == "true"

    if use_redis:
        log.info("Connecting to Redis...")
        try:
            from langgraph.checkpoint.redis.aio import AsyncRedisSaver
            saver = AsyncRedisSaver.from_conn_string(os.getenv("REDIS_URL", "redis://localhost:6379"))
            await saver.__aenter__()
            await saver.asetup()
            _redis_saver   = saver
            word_graph     = (await get_graph_with_redis())[0]
            sentence_graph = build_sentence_graph(checkpointer=saver)
            log.info("✅ Both graphs + Redis ready")
        except Exception as e:
            log.warning(f"Redis unavailable ({e}). Using in-memory.")
            word_graph     = get_graph_local()
            sentence_graph = build_sentence_graph()
    else:
        log.info("Using in-memory checkpointers")
        word_graph     = get_graph_local()
        sentence_graph = build_sentence_graph()

    yield

    if _redis_saver:
        try:
            await _redis_saver.__aexit__(None, None, None)
        except Exception:
            pass
    log.info("Shutting down.")


# ── App Init ──────────────────────────────────────────────────────────────────

app = FastAPI(
    title="Kids Pronunciation & Reading API",
    description="Word coaching + sentence-by-sentence reading coach for children",
    version="2.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],   # Tighten to your frontend URL in production
    allow_methods=["*"],
    allow_headers=["*"],
)


# ══════════════════════════════════════════════════════════════════
# WORD COACHING ROUTES
# ══════════════════════════════════════════════════════════════════

class WordAssessResponse(BaseModel):
    passed:           bool
    done:             bool
    feedback:         str
    score:            float
    attempt_number:   int
    worst_phoneme:    str | None
    show_audio_model: bool

class HealthResponse(BaseModel):
    status: str
    redis:  bool


class BookListItem(BaseModel):
    id: int
    title: str
    raz_level: Optional[str] = None


class LegacyAudioRequest(BaseModel):
    book_id: int
    page_number: int


class LegacyWordTiming(BaseModel):
    word_index: int
    start: float
    end: float


class LegacyAudioResponse(BaseModel):
    audio_url: str
    timings: List[LegacyWordTiming]


class WordDefinitionRequest(BaseModel):
    word: str


class WordDefinitionResponse(BaseModel):
    word: str
    definition: str
    chinese_translation: str
    formatted_text: str
    audio_text: str


class DefinitionAudioRequest(BaseModel):
    text: str
    words: List[str]


RAZ_ORDER = [
    "aa", "a", "b", "c", "d", "e", "f", "g", "h", "i", "j",
    "k", "l", "m", "n", "o", "p", "q", "r", "s", "t", "u",
    "v", "w", "x", "y", "z",
]
RAZ_RANK = {lvl: i for i, lvl in enumerate(RAZ_ORDER)}


def _sort_book_key(book: Dict[str, Any]):
    raz = (book.get("raz_level") or "").lower()
    return (RAZ_RANK.get(raz, 10_000), (book.get("title") or "").lower())


def _normalize_word(word: str) -> str | None:
    if not word:
        return None
    clean = re.sub(r"^[^a-z]+|[^a-z]+$", "", word.strip().lower())
    return clean or None


def _estimate_timings(words: List[str], seconds_per_word: float = 0.45) -> List[LegacyWordTiming]:
    timings: List[LegacyWordTiming] = []
    current = 0.0
    for index, word in enumerate(words):
        token = word.strip()
        if not token:
            continue
        duration = max(0.25, min(0.9, len(token) * 0.05 + seconds_per_word * 0.6))
        timings.append(LegacyWordTiming(
            word_index=index,
            start=round(current, 2),
            end=round(current + duration, 2),
        ))
        current += duration
    return timings


@app.get("/health", response_model=HealthResponse)
async def health():
    redis_ok = _redis_saver is not None
    return {"status": "ok", "redis": redis_ok}


@app.get("/api/v1/books/get-books", response_model=List[BookListItem])
async def list_books_legacy():
    resp = supabase.table("books").select("id,title,raz_level").execute()
    if resp.data is None:
        raise HTTPException(status_code=500, detail="Failed to fetch books")
    return sorted(resp.data, key=_sort_book_key)


@app.get("/api/v1/books/{book_id}/reading")
async def get_book_reading_legacy(book_id: int):
    book_resp = (
        supabase.table("books")
        .select("id,title,raz_level")
        .eq("id", book_id)
        .single()
        .execute()
    )
    if not book_resp.data:
        raise HTTPException(status_code=404, detail="Book not found")

    pages_resp = (
        supabase.table("book_pages")
        .select("page_number,page_text,page_image_url")
        .eq("book_id", book_id)
        .order("page_number")
        .execute()
    )
    if pages_resp.data is None:
        raise HTTPException(status_code=500, detail="Failed to fetch pages")

    words_resp = (
        supabase.table("page_words")
        .select("page_number,word_index,word_text,x_percent,y_percent,width_percent,height_percent")
        .eq("book_id", book_id)
        .order("page_number")
        .order("word_index")
        .execute()
    )
    if words_resp.data is None:
        raise HTTPException(status_code=500, detail="Failed to fetch page words")

    words_by_page: DefaultDict[int, List[Dict[str, Any]]] = defaultdict(list)
    for row in words_resp.data or []:
        words_by_page[int(row["page_number"])].append(row)

    out_pages = []
    for page in pages_resp.data or []:
        page_number = int(page["page_number"])
        out_pages.append({
            "pageNumber": page_number,
            "text": page.get("page_text") or "",
            "imageUrl": page.get("page_image_url") or "",
            "words": [
                {
                    "word_index": int(word["word_index"]),
                    "text": word.get("word_text") or "",
                    "xPercent": float(word["x_percent"]),
                    "yPercent": float(word["y_percent"]),
                    "widthPercent": float(word["width_percent"]),
                    "heightPercent": float(word["height_percent"]),
                }
                for word in words_by_page.get(page_number, [])
            ],
        })

    return {
        "id": int(book_resp.data["id"]),
        "book_id": None,
        "title": book_resp.data.get("title") or "",
        "raz_level": book_resp.data.get("raz_level"),
        "pages": out_pages,
    }


@app.post("/api/v1/book_reader/generate", response_model=LegacyAudioResponse)
async def generate_book_page_audio_legacy(req: LegacyAudioRequest):
    words_resp = (
        supabase.table("page_words")
        .select("word_index,word_text")
        .eq("book_id", req.book_id)
        .eq("page_number", req.page_number)
        .order("word_index")
        .execute()
    )
    page_words = words_resp.data or []
    if not page_words:
        raise HTTPException(status_code=404, detail="Page not found or empty")

    text = " ".join((row.get("word_text") or "").strip() for row in page_words).strip()
    if not text:
        raise HTTPException(status_code=422, detail="Page text is empty")

    audio_bytes = await synthesize_word_async(text)
    filename = f"legacy_page_{hashlib.md5(text.encode()).hexdigest()}.mp3"
    bucket = "audio-cache"

    try:
        supabase.storage.from_(bucket).upload(
            path=filename,
            file=audio_bytes,
            file_options={"content-type": "audio/mpeg", "upsert": "true"},
        )
    except Exception:
        pass

    public_url = supabase.storage.from_(bucket).get_public_url(filename)
    timings = _estimate_timings([row.get("word_text") or "" for row in page_words])
    return LegacyAudioResponse(audio_url=public_url, timings=timings)


@app.post("/api/v1/book_reader/definition", response_model=WordDefinitionResponse)
async def get_word_definition_legacy(req: WordDefinitionRequest):
    word = _normalize_word(req.word)
    if not word:
        raise HTTPException(status_code=400, detail="Invalid word")

    prompt = f"""
You are a vocabulary tutor for children.
Define the English word "{word}" in one short, simple sentence.
Then provide a short Chinese translation of the word or definition.
Return strict JSON with keys "en" and "zh".
"""
    try:
        response = await llm.ainvoke(prompt)
        payload = json.loads(response.content.strip())
        en_def = str(payload.get("en", "")).strip()
        zh_def = str(payload.get("zh", "")).strip()
    except Exception as exc:
        log.warning(f"Definition generation failed for '{word}': {exc}")
        en_def = f"{word.capitalize()} is a word from this book."
        zh_def = word

    return WordDefinitionResponse(
        word=word,
        definition=en_def,
        chinese_translation=zh_def,
        formatted_text=f"{word} - {en_def} ({zh_def})",
        audio_text=f"{word}. {en_def}. Chinese translation: {zh_def}",
    )


@app.post("/api/v1/book_reader/generate-definition-audio", response_model=LegacyAudioResponse)
async def generate_definition_audio_legacy(req: DefinitionAudioRequest):
    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text is required")

    audio_bytes = await synthesize_word_async(text)
    filename = f"legacy_definition_{hashlib.md5(text.encode()).hexdigest()}.mp3"
    bucket = "audio-cache"

    try:
        supabase.storage.from_(bucket).upload(
            path=filename,
            file=audio_bytes,
            file_options={"content-type": "audio/mpeg", "upsert": "true"},
        )
    except Exception:
        pass

    public_url = supabase.storage.from_(bucket).get_public_url(filename)
    timings = _estimate_timings(req.words, seconds_per_word=0.38)
    return LegacyAudioResponse(audio_url=public_url, timings=timings)


@app.post("/session/new")
async def new_word_session(child_id: str = Form(...)):
    """Create a new session ID for a word coaching round."""
    session_id = f"{child_id}_{uuid.uuid4().hex[:12]}"
    return {"session_id": session_id}


@app.post("/assess", response_model=WordAssessResponse)
async def assess_word(
    audio:           UploadFile,
    child_id:        str = Form(...),
    target_word:     str = Form(...),
    session_id:      str = Form(...),
    native_language: str = Form("Unknown"),
):
    """Assess one word pronunciation attempt. Call repeatedly with the same session_id."""
    wav_path = None
    try:
        audio_bytes = await audio.read()
        log.info(f"Word assess: child={child_id}, word={target_word}, size={len(audio_bytes):,}b")

        wav_path = await convert_to_azure_wav(audio_bytes, audio.filename or "audio.webm")

        try:
            await validate_audio_duration(wav_path)
        except ValueError as e:
            raise HTTPException(status_code=422, detail=str(e))

        config         = {"configurable": {"thread_id": session_id}}
        existing       = await word_graph.aget_state(config)
        has_checkpoint = existing and existing.values

        state_to_run = {"audio_path": str(wav_path)} if has_checkpoint else {
            "child_id":        child_id,
            "native_language": native_language,
            "target_word":     target_word.strip().lower(),
            "session_id":      session_id,
            "attempt_number":  1,
            "audio_path":      str(wav_path),
            "current_result":  None,
            "attempt_history": [],
            "feedback":        "",
            "passed":          False,
            "done":            False,
        }

        result  = await word_graph.ainvoke(state_to_run, config=config)
        current = result["current_result"]

        return WordAssessResponse(
            passed           = result["passed"],
            done             = result["done"],
            feedback         = result["feedback"],
            score            = round(current["overall_score"], 1),
            attempt_number   = len(result.get("attempt_history", [])),
            worst_phoneme    = current.get("worst_phoneme"),
            show_audio_model = True,
        )

    except HTTPException:
        raise
    except Exception as e:
        log.exception(f"Word assess error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if wav_path:
            cleanup_temp_file(wav_path)


@app.delete("/session/{session_id}")
async def clear_word_session(session_id: str):
    """Clear Redis state for a word coaching session."""
    try:
        import redis.asyncio as aioredis
        r    = aioredis.from_url(os.getenv("REDIS_URL", "redis://localhost:6379"))
        keys = await r.keys(f"*{session_id}*")
        if keys:
            await r.delete(*keys)
        await r.aclose()
        return {"cleared": True, "keys_deleted": len(keys)}
    except Exception as e:
        return {"cleared": False, "error": str(e)}


@app.get("/tts")
async def get_tts_audio(text: str):
    """Speak any text via ElevenLabs. Used for word model audio and feedback playback."""
    try:
        audio_bytes = await synthesize_word_async(text)
        return Response(content=audio_bytes, media_type="audio/mpeg")
    except Exception as e:
        log.error(f"TTS error: {e}")
        raise HTTPException(status_code=500, detail="Could not generate audio")


# ══════════════════════════════════════════════════════════════════
# READER COACHING ROUTES
# ══════════════════════════════════════════════════════════════════

class ReaderSessionRequest(BaseModel):
    book_id:         int
    page_number:     int
    child_id:        str
    user_id:         Optional[str] = None
    native_language: str = "Unknown"
    student_id:      Optional[str] = None

class SentenceInfo(BaseModel):
    index:           int
    text:            str
    model_audio_url: str  # Frontend plays this first so child hears the sentence

class ReaderSessionResponse(BaseModel):
    session_id: str
    sentences:  List[SentenceInfo]
    progress_session_id: Optional[str] = None

class SentenceAssessResponse(BaseModel):
    passed:         bool
    done:           bool      # True = move to next sentence
    feedback:       str
    score:          float
    attempt_number: int
    mispronounced:  List[str]
    omitted:        List[str]
    word_results:   List[dict]


def _create_reading_progress_session(
    user_id: Optional[str],
    book_id: int,
    page_number: int,
    student_id: Optional[str] = None,
) -> Optional[str]:
    if not user_id and not student_id:
        return None
    try:
        resp = (
            supabase.table("reading_progress_sessions")
            .insert({
                "user_id":          user_id or student_id,
                "book_id":          book_id,
                "progress_percent": 0,
                "current_page":     page_number,
                "last_read_at":     "now()",
                "student_id":       student_id,
            })
            .execute()
        )
        if resp.data:
            return resp.data[0].get("id")
    except Exception as exc:
        log.warning(f"Failed to create reading progress session: {exc}")
    return None


def _add_sentence_score(
    progress_session_id: Optional[str],
    sentence_index: int,
    sentence_text: str,
    score: float,
    student_id: Optional[str] = None,
    book_id: Optional[int] = None,
):
    if not progress_session_id:
        return
    try:
        supabase.table("reading_sentence_scores").insert({
            "session_id":     progress_session_id,
            "sentence_index": sentence_index,
            "sentence_text":  sentence_text,
            "score":          score,
            "student_id":     student_id,
            "book_id":        book_id,
        }).execute()
    except Exception as exc:
        log.warning(f"Failed to insert sentence score: {exc}")


def _update_reading_progress(
    progress_session_id: Optional[str],
    progress_percent: Optional[float],
):
    if not progress_session_id:
        return
    payload: Dict[str, Any] = {"last_read_at": "now()"}
    if progress_percent is not None:
        payload["progress_percent"] = progress_percent
    try:
        supabase.table("reading_progress_sessions").update(payload).eq("id", progress_session_id).execute()
    except Exception as exc:
        log.warning(f"Failed to update reading progress: {exc}")


@app.get("/reader/health")
async def reader_health():
    return {"status": "ok", "max_attempts": READER_MAX_ATTEMPTS, "pass_threshold": READER_PASS_THRESHOLD}


@app.post("/reader/session/new", response_model=ReaderSessionResponse)
async def new_reader_session(req: ReaderSessionRequest):
    """
    Fetches a book page, splits it into sentences, pre-generates model audio
    for each sentence, and returns them with Supabase-hosted audio URLs.
    """
    page_resp = supabase.table("book_pages") \
        .select("page_text") \
        .eq("book_id", req.book_id) \
        .eq("page_number", req.page_number) \
        .single() \
        .execute()

    if not page_resp.data:
        raise HTTPException(status_code=404, detail="Page not found")

    sentences = split_into_sentences(page_resp.data["page_text"])
    if not sentences:
        raise HTTPException(status_code=422, detail="No sentences found on this page")

    sentence_infos = []
    bucket = "audio-cache"

    for i, sentence in enumerate(sentences):
        text_hash  = hashlib.md5(sentence.encode()).hexdigest()
        filename   = f"model_{text_hash}.mp3"
        public_url = supabase.storage.from_(bucket).get_public_url(filename)

        # Check if cached file actually exists
        try:
            async with httpx.AsyncClient() as client:
                head = await client.head(public_url)
            if head.status_code != 200:
                raise Exception("not cached")
        except Exception:
            log.info(f"Generating model audio for sentence {i}: {sentence[:50]}...")
            audio_bytes = await synthesize_sentence(sentence)
            supabase.storage.from_(bucket).upload(
                path=filename,
                file=audio_bytes,
                file_options={"content-type": "audio/mpeg"},
            )
            public_url = supabase.storage.from_(bucket).get_public_url(filename)

        sentence_infos.append(SentenceInfo(index=i, text=sentence, model_audio_url=public_url))

    session_id = f"{req.child_id}_{uuid.uuid4().hex[:12]}"
    progress_session_id = _create_reading_progress_session(
        user_id=req.user_id,
        book_id=req.book_id,
        page_number=req.page_number,
        student_id=req.student_id,
    )
    _reader_session_meta[session_id] = {
        "total_sentences":    len(sentences),
        "progress_session_id": progress_session_id,
        "student_id":         req.student_id,
        "book_id":            req.book_id,
    }
    log.info(f"Reader session {session_id}: {len(sentences)} sentences, book={req.book_id} p{req.page_number}")
    return ReaderSessionResponse(
        session_id=session_id,
        sentences=sentence_infos,
        progress_session_id=progress_session_id,
    )


@app.post("/reader/assess", response_model=SentenceAssessResponse)
async def assess_sentence_endpoint(
    audio:           UploadFile,
    session_id:      str = Form(...),
    child_id:        str = Form(...),
    target_sentence: str = Form(...),
    sentence_index:  int = Form(...),
    progress_session_id: Optional[str] = Form(None),
    native_language: str = Form("Unknown"),
):
    """
    Assess one sentence attempt. Each sentence gets its own LangGraph thread:
      thread_id = {session_id}_s{sentence_index}
    Call with the same session_id + sentence_index for retry attempts.
    When done=True, advance to the next sentence.
    """
    wav_path = None
    try:
        audio_bytes = await audio.read()
        wav_path    = await convert_to_azure_wav(audio_bytes, audio.filename or "audio.webm")

        try:
            await validate_audio_duration(wav_path)
        except ValueError as e:
            raise HTTPException(status_code=422, detail=str(e))

        thread_id      = f"{session_id}_s{sentence_index}"
        config         = {"configurable": {"thread_id": thread_id}}
        existing       = await sentence_graph.aget_state(config)
        has_checkpoint = existing and existing.values

        state_to_run = {"audio_path": str(wav_path)} if has_checkpoint else {
            "child_id":        child_id,
            "native_language": native_language,
            "target_sentence": target_sentence.strip(),
            "sentence_index":  sentence_index,
            "session_id":      session_id,
            "attempt_number":  1,
            "audio_path":      str(wav_path),
            "current_result":  None,
            "attempt_history": [],
            "feedback":        "",
            "passed":          False,
            "done":            False,
        }

        result  = await sentence_graph.ainvoke(state_to_run, config=config)
        current = result["current_result"]

        score = round(current["overall_score"], 1)
        session_meta = _reader_session_meta.get(session_id, {})
        _add_sentence_score(
            progress_session_id=progress_session_id
            or session_meta.get("progress_session_id"),
            sentence_index=sentence_index,
            sentence_text=target_sentence.strip(),
            score=score,
            student_id=session_meta.get("student_id"),
            book_id=session_meta.get("book_id"),
        )
        total_sentences = _reader_session_meta.get(session_id, {}).get("total_sentences")
        progress_pct = None
        if isinstance(total_sentences, int) and total_sentences > 0:
            progress_pct = min(100.0, ((sentence_index + 1) / total_sentences) * 100.0)
        _update_reading_progress(
            progress_session_id=progress_session_id
            or _reader_session_meta.get(session_id, {}).get("progress_session_id"),
            progress_percent=progress_pct,
        )

        return SentenceAssessResponse(
            passed         = result["passed"],
            done           = result["done"],
            feedback       = result["feedback"],
            score          = score,
            attempt_number = len(result.get("attempt_history", [])),
            mispronounced  = current.get("mispronounced", []),
            omitted        = current.get("omitted", []),
            word_results   = current.get("word_results", []),
        )

    except HTTPException:
        raise
    except Exception as e:
        log.exception(f"Sentence assess error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if wav_path:
            cleanup_temp_file(wav_path)
