import os
import hashlib
import re
import dashscope
from typing import List, Dict, Any, Optional
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from supabase import create_client, Client
from dashscope.audio.tts import SpeechSynthesizer
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv("/.env")

# --- CONFIGURATION ---
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY_SECRET")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)
app = FastAPI()

# --- DATA MODELS ---

class AudioRequest(BaseModel):
    book_id: int
    page_number: int

class WordTimingResponse(BaseModel):
    word_id: int    # The specific database ID for the frontend to highlight
    start: float    # Start time in seconds
    end: float      # End time in seconds

class AudioResponse(BaseModel):
    audio_url: str
    timings: List[WordTimingResponse]

# --- HELPER: ALIYUN TTS ---
# --- HELPER: ALIYUN TTS (SMART MODEL + CLEANER) ---
# --- HELPER: ALIYUN TTS (SMART MODEL + AUTO-FALLBACK) ---
# --- HELPER: ALIYUN TTS (ROBUST & HUMAN-SOUNDING) ---
def generate_aliyun_audio(text_content: str):
    import dashscope
    from dashscope.audio.tts import SpeechSynthesizer
    import re
    
    # 1. CLEAN TEXT
    text_content = re.sub(r'\b\d+\b', '', text_content) 
    text_content = re.sub(r'http\S+|www\.\S+', '', text_content)
    text_content = re.sub(r'[©•–]', '', text_content)
    text_content = re.sub(r'\s+', ' ', text_content).strip()
    
    if not text_content:
        text_content = " " 
        
    print(f"🎤 Generating with Model: sambert-betty-v1")
    print(f"🧹 Cleaned Text: {text_content}")

    # 2. CONFIG
    dashscope.api_key = "sk-41b37b25c07a424eaefdaab6a541839e" 
    model = "sambert-betty-v1"
    voice = "betty" 
    
    try:
        result = SpeechSynthesizer.call(
            model=model,
            voice=voice,
            text=text_content,
            sample_rate=48000,
            format='mp3',
            enable_subtitle=True 
        )
        
        if result.get_audio_data() is not None:
            print("✅ SUCCESS")
            
            # --- THE FIX IS HERE ---
            # We safely grab the response. If 'output' is None, we default to empty dict {}
            resp_json = result.get_response() or {}
            output = resp_json.get('output') or {} 
            subs = output.get('sentence', [])
            
            return {
                "audio_bytes": result.get_audio_data(),
                "subs": subs
            }
        else:
            resp = result.get_response()
            print(f"❌ ERROR: {resp}")
            raise HTTPException(status_code=500, detail=f"Aliyun Error: {resp.get('message')}")

    except Exception as e:
        print(f"💥 CRASH: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    

# --- HELPER: SYNC LOGIC (Result is Generic Indices) ---
def sync_timings_to_indices(db_words_text: List[str], aliyun_sentences: List[Dict]) -> List[Dict]:
    """
    Matches audio subtitles to word INDICES (0, 1, 2), not IDs.
    Returns: [{"index": 0, "start": 0.1, "end": 0.5}, ...]
    """
    generic_timings = []
    
    # Flatten Aliyun subtitles into a single stream of words
    tts_stream = []
    for sentence in aliyun_sentences:
        # Some models return 'words', others just 'text' with time for the whole chunk
        # This handles the 'words' array if present (CosyVoice often has it)
        if 'words' in sentence:
            tts_stream.extend(sentence['words'])
        else:
            # Fallback: treat whole sentence as one block (less precise)
            tts_stream.append({
                "text": sentence['text'], 
                "begin_time": sentence['begin_time'], 
                "end_time": sentence['end_time']
            })

    # Simple sequential matching
    tts_idx = 0
    total_tts = len(tts_stream)
    
    for i, word_text in enumerate(db_words_text):
        if tts_idx >= total_tts:
            break
            
        clean_db_word = re.sub(r'[^\w]', '', word_text.lower())
        if not clean_db_word: continue # Skip punctuation-only DB entries

        # Look ahead in TTS stream for a match
        for j in range(tts_idx, total_tts):
            tts_item = tts_stream[j]
            clean_tts = re.sub(r'[^\w]', '', tts_item['text'].lower())
            
            if clean_db_word in clean_tts or clean_tts in clean_db_word:
                generic_timings.append({
                    "index": i,  # <--- MAGIC: Storing the Index (0, 1, 2...)
                    "start": tts_item['begin_time'] / 1000.0,
                    "end": tts_item['end_time'] / 1000.0
                })
                tts_idx = j + 1
                break
                
    return generic_timings

# --- MAIN ENDPOINT ---
@app.post("/api/reader/generate", response_model=AudioResponse)
def generate_audio(req: AudioRequest):
    # 1. FETCH DB WORDS (Specific Page Data)
    words_resp = supabase.table('words')\
        .select('id, word_text')\
        .eq('book_id', req.book_id)\
        .eq('page_number', req.page_number)\
        .order('word_order_on_page')\
        .execute()
    
    db_words = words_resp.data
    if not db_words:
        raise HTTPException(status_code=404, detail="Page empty")

    # 2. GENERATE HASH (Content Fingerprint)
    # We only hash the text. "Hello World" hashes same on Page 1 or Page 50.
    text_list = [w['word_text'] for w in db_words]
    full_text = " ".join(text_list)
    text_hash = hashlib.md5(full_text.encode('utf-8')).hexdigest()
    voice_id = "cosyvoice-v1-long-xiaochun"

    # 3. CACHE LOOKUP
    cached = supabase.table('audio_cache')\
        .select('*')\
        .eq('text_hash', text_hash)\
        .eq('voice_id', voice_id)\
        .execute()

    generic_timings = []
    public_url = ""

    if cached.data:
        print("✅ CACHE HIT")
        public_url = cached.data[0]['audio_url']
        # These timings are [{"index": 0, "start":...}, {"index": 1...}]
        generic_timings = cached.data[0]['alignment_json']
    else:
        print("⚠️ CACHE MISS: Generating...")
        
        # A. Call AI
        tts_result = generate_aliyun_audio(full_text)
        
        # B. Sync (Create Generic Timings)
        generic_timings = sync_timings_to_indices(text_list, tts_result['subs'])
        
        # C. Upload Audio
        filename = f"{text_hash}.mp3"
        bucket = "audio-cache"
        supabase.storage.from_(bucket).upload(
            path=filename,
            file=tts_result['audio_bytes'],
            file_options={"content-type": "audio/mpeg"}
        )
        public_url = supabase.storage.from_(bucket).get_public_url(filename)
        
        # D. Save to Cache (Generic)
        supabase.table('audio_cache').insert({
            "text_hash": text_hash,
            "voice_id": voice_id,
            "audio_url": public_url,
            "alignment_json": generic_timings # Saves generic indices
        }).execute()

    # 4. RE-BINDING (The Fix)
    # Combine Generic Timings (from Cache/AI) with Specific IDs (from DB)
    final_response_timings = []
    
    # Convert list to dict for fast lookup: { index: {start, end} }
    timing_map = { t['index']: t for t in generic_timings }

    for i, db_word in enumerate(db_words):
        if i in timing_map:
            t = timing_map[i]
            final_response_timings.append({
                "word_id": db_word['id'], # <--- Injecting the REAL ID here
                "start": t['start'],
                "end": t['end']
            })

    return {
        "audio_url": public_url,
        "timings": final_response_timings
    }