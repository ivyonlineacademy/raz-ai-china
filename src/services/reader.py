import os
import re
import hashlib
import tempfile
from typing import List, Dict
from fastapi import HTTPException
from pydantic import BaseModel
from supabase import create_client, Client
import requests
import json
from .audio import generate_audio as dashscope_generate_audio  
try:
    from playsound3 import playsound
except ImportError:
    playsound = None
    print("⚠️ playsound not installed; audio will not play automatically")

# --- CONFIGURATION ---
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY_SECRET")
DASHSCOPE_API_KEY = os.getenv("DASHSCOPE_API_KEY")
MODEL_NAME = "qwen-plus"

DASHSCOPE_OPENAI_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions"

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

# --- DATA MODELS ---
class AudioRequest(BaseModel):
    book_id: int
    page_number: int

class DefinitionAudioRequest(BaseModel):
    text: str
    words: List[str]

class WordTiming(BaseModel):
    word_index: int
    start: float
    end: float

class AudioResponse(BaseModel):
    audio_url: str
    timings: List[WordTiming]

class WordDefinitionRequest(BaseModel):
    word: str

class WordDefinitionResponse(BaseModel):
    word: str
    definition: str
    chinese_translation: str
    formatted_text: str
    audio_text: str

# --- WHISPERX ALIGNMENT ---
def align_words_with_whisperx(audio_bytes: bytes, words: List[Dict]) -> List[WordTiming]:
    try:
        import whisperx
        import torch
        import librosa
        import soundfile as sf
        import io
    except ImportError as e:
        raise HTTPException(
            status_code=500,
            detail=f"Required package not installed: {e}. Install with: pip install whisperx librosa soundfile"
        )

    audio_file = tempfile.NamedTemporaryFile(suffix='.wav', delete=False)
    try:
        audio, sr = librosa.load(io.BytesIO(audio_bytes), sr=16000, mono=True)
        sf.write(audio_file.name, audio, 16000)
        audio_file.close()

        device = "cuda" if torch.cuda.is_available() else "cpu"
        model_a, metadata = whisperx.load_align_model(language_code="en", device=device)

        transcript_text = " ".join([w["word_text"] for w in words])
        segments = [{"start": 0.0, "end": len(audio)/16000.0, "text": transcript_text}]
        result = whisperx.align(segments, model_a, metadata, audio, device)

        timings = []
        aligned_words = []
        for segment in result.get("segments", []):
            aligned_words.extend(segment.get("words", []))

        for i, w in enumerate(words):
            if i < len(aligned_words):
                aligned = aligned_words[i]
                timings.append({
                    "word_index": w["word_index"],
                    "start": float(aligned.get("start", 0)),
                    "end": float(aligned.get("end", 0))
                })

        return timings
    finally:
        try:
            os.unlink(audio_file.name)
        except:
            pass


def generate_audio(req: AudioRequest):
    # Fetch words for the page from Supabase
    words_resp = (
        supabase.table("page_words")
        .select("word_index, word_text")
        .eq("book_id", req.book_id)
        .eq("page_number", req.page_number)
        .order("word_index")
        .execute()
    )
    db_words = words_resp.data
    if not db_words:
        raise HTTPException(status_code=404, detail="Page not found or empty")

    full_text = " ".join([w["word_text"] for w in db_words])
    text_hash = hashlib.md5(full_text.encode("utf-8")).hexdigest()
    voice_id = "cosyvoice-v2:longxiaochun_v2"

    # Check cache
    cached = (
        supabase.table("audio_cache")
        .select("audio_url, alignment_json")
        .eq("text_hash", text_hash)
        .eq("voice_id", voice_id)
        .execute()
    )
    if cached.data:
        print("✅ CACHE HIT: Serving existing audio and timings")
        audio_url = cached.data[0]["audio_url"]
        # Play immediately if possible
        if playsound:
            try:
                playsound(audio_url)
            except Exception as e:
                print(f"⚠️ Failed to play audio: {e}")
        return {
            "audio_url": audio_url,
            "timings": cached.data[0].get("alignment_json") or [],
        }

    print("⚠️ CACHE MISS: Generating new audio...")
    filename = f"{text_hash}.mp3"
    audio_path = dashscope_generate_audio(full_text, filename)
    if not audio_path or not os.path.exists(audio_path):
        raise HTTPException(500, "Audio generation failed")

    # Play immediately
    if playsound:
        try:
            playsound(audio_path)
        except Exception as e:
            print(f"⚠️ Failed to play audio: {e}")


    with open(audio_path, "rb") as f:
        audio_bytes = f.read()
    synced_timings = align_words_with_whisperx(audio_bytes, db_words)

  
    bucket = "audio-cache"
    try:
        existing_files = supabase.storage.from_(bucket).list()
        if any(f['name'] == filename for f in existing_files):
            supabase.storage.from_(bucket).remove([filename])
    except Exception as e:
        print(f"Could not check/remove existing file: {e}")

    supabase.storage.from_(bucket).upload(
        path=filename,
        file=audio_bytes,
        file_options={"content-type": "audio/mpeg"},
    )
    public_url = supabase.storage.from_(bucket).get_public_url(filename)
    print(f"Audio uploaded: {public_url}")

    
    supabase.table("audio_cache").insert(
        {
            "text_hash": text_hash,
            "voice_id": voice_id,
            "audio_url": public_url,
            "alignment_json": synced_timings,
        }
    ).execute()

    return {
        "audio_url": public_url,
        "timings": synced_timings,
    }

# --- WORD DEFINITIONS ---
def normalize(word: str):
    if not word:
        return None
    w = word.strip().lower()
    w = re.sub(r"^[^a-z]+|[^a-z]+$", "", w)
    return w if w else None

def get_word_definition(word: str) -> WordDefinitionResponse:
    word_norm = normalize(word)
    if not word_norm:
        raise HTTPException(status_code=400, detail=f"Invalid word '{word}'")

    payload = {
        "model": MODEL_NAME,
        "messages": [{"role": "user", "content": f"""
You are a vocabulary tutor. 
                      
Define the word '{word_norm}' in simple English (one sentence, easy words). 
Then translate the word itself into Simplified Chinese.

Return JSON in this exact format: 
{{"en": "...", "zh": "..."}}
"""}]
    }
    headers = {"Authorization": f"Bearer {DASHSCOPE_API_KEY}", "Content-Type": "application/json"}

    response = requests.post(DASHSCOPE_OPENAI_URL, headers=headers, json=payload)
    if response.status_code != 200:
        raise HTTPException(status_code=500, detail=f"DashScope request failed: {response.status_code} {response.text}")

    try:
        resp_json = response.json()
        content = resp_json["choices"][0]["message"]["content"]
        result = json.loads(content)
        en_def = result.get("en", "").strip()
        zh_def = result.get("zh", "").strip()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to parse DashScope response: {e}")

    formatted_text = f"{word_norm} - {en_def} ({zh_def})"
    audio_text = f"{word_norm}. {en_def}. Chinese translation: {zh_def}"

    return WordDefinitionResponse(
        word=word_norm,
        definition=en_def,
        chinese_translation=zh_def,
        formatted_text=formatted_text,
        audio_text=audio_text
    )


def generate_definition_audio(req: DefinitionAudioRequest):
    text_hash = hashlib.md5(req.text.encode("utf-8")).hexdigest()
    voice_id = "cosyvoice-v2:longxiaochun_v2:definition"

   
    cached = (
        supabase.table("audio_cache")
        .select("audio_url, alignment_json")
        .eq("text_hash", text_hash)
        .eq("voice_id", voice_id)
        .execute()
    )
    if cached.data:
        print("✅ CACHE HIT: Serving existing definition audio")
        audio_url = cached.data[0]["audio_url"]
        if playsound:
            try:
                playsound(audio_url)
            except Exception as e:
                print(f"⚠️ Failed to play audio: {e}")
        return {
            "audio_url": audio_url,
            "timings": cached.data[0].get("alignment_json") or [],
        }

    print(f"⚠️ CACHE MISS: Generating definition audio for: {req.text[:50]}...")
    filename = f"def_{text_hash}.mp3"
    audio_path = dashscope_generate_audio(req.text, filename)
    if not audio_path or not os.path.exists(audio_path):
        raise HTTPException(500, "Audio generation failed")


    if playsound:
        try:
            playsound(audio_path)
        except Exception as e:
            print(f"⚠️ Failed to play audio: {e}")

    
    with open(audio_path, "rb") as f:
        audio_bytes = f.read()
    words_for_alignment = [{"word_index": i, "word_text": word} for i, word in enumerate(req.words)]
    synced_timings = align_words_with_whisperx(audio_bytes, words_for_alignment)

    # Upload to Supabase storage
    bucket = "audio-cache"
    try:
        existing_files = supabase.storage.from_(bucket).list()
        if any(f['name'] == filename for f in existing_files):
            supabase.storage.from_(bucket).remove([filename])
    except Exception as e:
        print(f"Could not check/remove existing file: {e}")

    supabase.storage.from_(bucket).upload(
        path=filename,
        file=audio_bytes,
        file_options={"content-type": "audio/mpeg"},
    )
    public_url = supabase.storage.from_(bucket).get_public_url(filename)

    # Insert cache record
    supabase.table("audio_cache").insert(
        {
            "text_hash": text_hash,
            "voice_id": voice_id,
            "audio_url": public_url,
            "alignment_json": synced_timings,
        }
    ).execute()

    return {
        "audio_url": public_url,
        "timings": synced_timings,
    }
