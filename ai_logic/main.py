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
import logging
import os
import uuid
from contextlib import asynccontextmanager

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, Form, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from supabase import Client, create_client
from typing import List

from audio_utils import cleanup_temp_file, convert_to_azure_wav, validate_audio_duration
from coaching_loop import CoachingState, get_graph_local, get_graph_with_redis
from pronunciation_assessor import PronunciationResult, assess_pronunciation_async, synthesize_word_async
from reader_coach import (
    MAX_ATTEMPTS as READER_MAX_ATTEMPTS,
    PASS_THRESHOLD as READER_PASS_THRESHOLD,
    build_sentence_graph,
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


@app.get("/health", response_model=HealthResponse)
async def health():
    redis_ok = _redis_saver is not None
    return {"status": "ok", "redis": redis_ok}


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
    native_language: str = "Unknown"

class SentenceInfo(BaseModel):
    index:           int
    text:            str
    model_audio_url: str  # Frontend plays this first so child hears the sentence

class ReaderSessionResponse(BaseModel):
    session_id: str
    sentences:  List[SentenceInfo]

class SentenceAssessResponse(BaseModel):
    passed:         bool
    done:           bool      # True = move to next sentence
    feedback:       str
    score:          float
    attempt_number: int
    mispronounced:  List[str]
    omitted:        List[str]
    word_results:   List[dict]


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
    log.info(f"Reader session {session_id}: {len(sentences)} sentences, book={req.book_id} p{req.page_number}")
    return ReaderSessionResponse(session_id=session_id, sentences=sentence_infos)


@app.post("/reader/assess", response_model=SentenceAssessResponse)
async def assess_sentence_endpoint(
    audio:           UploadFile,
    session_id:      str = Form(...),
    child_id:        str = Form(...),
    target_sentence: str = Form(...),
    sentence_index:  int = Form(...),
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

        return SentenceAssessResponse(
            passed         = result["passed"],
            done           = result["done"],
            feedback       = result["feedback"],
            score          = round(current["overall_score"], 1),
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