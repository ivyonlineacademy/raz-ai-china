import os
import base64
import hashlib
import re
import httpx
from typing import List, Dict, Any, Optional
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from supabase import create_client, Client
from dotenv import load_dotenv

load_dotenv()

# --- CONFIGURATION ---
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY_SECRET")
ELEVENLABS_API_KEY = os.getenv("ELEVENLABS_API_KEY")

# A warm, clear child-friendly voice. Swap for any ElevenLabs voice ID.
ELEVENLABS_VOICE_ID = os.getenv("ELEVENLABS_VOICE_ID", "XB0fDUnXU5powFXDhCwa")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)
app = FastAPI()


# --- DATA MODELS ---

class AudioRequest(BaseModel):
    book_id: int
    page_number: int

class WordTimingResponse(BaseModel):
    word_id: int
    start: float
    end: float

class AudioResponse(BaseModel):
    audio_url: str
    timings: List[WordTimingResponse]


# --- HELPER: ELEVENLABS TTS WITH TIMESTAMPS ---

async def generate_elevenlabs_audio(text_content: str) -> Dict:
    """
    Calls ElevenLabs /with-timestamps endpoint.
    Returns:
        {
            "audio_bytes": bytes,       # raw MP3
            "timings": [                # word-level timings
                {"index": 0, "start": 0.0, "end": 0.45},
                ...
            ]
        }

    ElevenLabs returns CHARACTER-level timestamps, so we group them
    into words by splitting on spaces/punctuation.
    """
    if not ELEVENLABS_API_KEY:
        raise RuntimeError("ELEVENLABS_API_KEY is not set.")

    # Clean text (same as before)
    text_content = re.sub(r'\b\d+\b', '', text_content)
    text_content = re.sub(r'http\S+|www\.\S+', '', text_content)
    text_content = re.sub(r'[©•–]', '', text_content)
    text_content = re.sub(r'\s+', ' ', text_content).strip()
    if not text_content:
        text_content = " "

    print(f"🎤 ElevenLabs TTS | voice={ELEVENLABS_VOICE_ID}")
    print(f"🧹 Cleaned text: {text_content}")

    url = f"https://api.elevenlabs.io/v1/text-to-speech/{ELEVENLABS_VOICE_ID}/with-timestamps"
    headers = {
        "xi-api-key": ELEVENLABS_API_KEY,
        "Content-Type": "application/json",
    }
    payload = {
        "text": text_content,
        "model_id": "eleven_turbo_v2_5",   # Fast + high quality. Swap to eleven_multilingual_v2 if needed.
        "voice_settings": {
            "stability": 0.5,
            "similarity_boost": 0.75,
        },
        "output_format": "mp3_44100_128",
    }

    async with httpx.AsyncClient(timeout=60) as client:
        response = await client.post(url, json=payload, headers=headers)

    if response.status_code != 200:
        raise HTTPException(
            status_code=500,
            detail=f"ElevenLabs error {response.status_code}: {response.text}"
        )

    data = response.json()

    # Decode base64 audio
    audio_bytes = base64.b64decode(data["audio_base64"])

    # Convert character-level alignment → word-level timings
    alignment = data.get("alignment") or {}
    word_timings = _chars_to_word_timings(
        text_content,
        alignment.get("characters", []),
        alignment.get("character_start_times_seconds", []),
        alignment.get("character_end_times_seconds", []),
    )

    print(f"✅ Got {len(word_timings)} word timings")
    return {"audio_bytes": audio_bytes, "timings": word_timings}


def _chars_to_word_timings(
    original_text: str,
    characters: List[str],
    start_times: List[float],
    end_times: List[float],
) -> List[Dict]:
    """
    Groups ElevenLabs character-level timestamps into word-level timings.

    Strategy:
      - Walk the original text word by word (split on whitespace).
      - For each word, find the matching character run in the alignment data
        and take start_time of first char + end_time of last char.

    Returns:
        [{"index": 0, "start": 0.0, "end": 0.45}, ...]
        Index matches the word's position in the original word list (0-based).
    """
    if not characters:
        return []

    # Build a flat list of (char, start, end) ignoring spaces in alignment
    char_data = [
        (ch, s, e)
        for ch, s, e in zip(characters, start_times, end_times)
        if ch.strip()  # skip whitespace entries
    ]

    # Split original text into words (stripping punctuation for matching)
    words = original_text.split()
    word_timings = []
    char_idx = 0

    for word_idx, word in enumerate(words):
        # Strip punctuation for matching but keep original for display
        clean_word = re.sub(r'[^\w]', '', word.lower())
        if not clean_word:
            continue

        # Collect characters that make up this word
        matched_chars = []
        temp_idx = char_idx

        for ch, s, e in char_data[temp_idx:]:
            if re.sub(r'[^\w]', '', ch.lower()) and len(matched_chars) < len(clean_word):
                matched_chars.append((ch, s, e))
            if len(matched_chars) == len(clean_word):
                break

        if matched_chars:
            word_timings.append({
                "index": word_idx,
                "start": matched_chars[0][1],
                "end":   matched_chars[-1][2],
            })
            char_idx += len(matched_chars)

    return word_timings


# --- MAIN ENDPOINT ---

@app.post("/api/reader/generate", response_model=AudioResponse)
async def generate_audio(req: AudioRequest):
    # 1. Fetch DB words for this page
    words_resp = supabase.table('words') \
        .select('id, word_text') \
        .eq('book_id', req.book_id) \
        .eq('page_number', req.page_number) \
        .order('word_order_on_page') \
        .execute()

    db_words = words_resp.data
    if not db_words:
        raise HTTPException(status_code=404, detail="Page empty")

    # 2. Hash the text content for cache lookup
    text_list = [w['word_text'] for w in db_words]
    full_text = " ".join(text_list)
    text_hash = hashlib.md5(full_text.encode('utf-8')).hexdigest()
    voice_id = ELEVENLABS_VOICE_ID

    # 3. Cache lookup
    cached = supabase.table('audio_cache') \
        .select('*') \
        .eq('text_hash', text_hash) \
        .eq('voice_id', voice_id) \
        .execute()

    generic_timings = []
    public_url = ""

    if cached.data:
        print("✅ CACHE HIT")
        public_url = cached.data[0]['audio_url']
        generic_timings = cached.data[0]['alignment_json']
    else:
        print("⚠️ CACHE MISS — generating...")

        # A. Call ElevenLabs
        tts_result = await generate_elevenlabs_audio(full_text)
        generic_timings = tts_result["timings"]

        # B. Upload MP3 to Supabase Storage
        filename = f"{text_hash}.mp3"
        bucket = "audio-cache"
        supabase.storage.from_(bucket).upload(
            path=filename,
            file=tts_result['audio_bytes'],
            file_options={"content-type": "audio/mpeg"}
        )
        public_url = supabase.storage.from_(bucket).get_public_url(filename)

        # C. Save to cache (generic indices, not DB IDs)
        supabase.table('audio_cache').insert({
            "text_hash": text_hash,
            "voice_id": voice_id,
            "audio_url": public_url,
            "alignment_json": generic_timings,
        }).execute()

    # 4. Re-bind generic indices → real DB word IDs
    timing_map = {t['index']: t for t in generic_timings}
    final_timings = []

    for i, db_word in enumerate(db_words):
        if i in timing_map:
            t = timing_map[i]
            final_timings.append({
                "word_id": db_word['id'],
                "start":   t['start'],
                "end":     t['end'],
            })

    return {"audio_url": public_url, "timings": final_timings}