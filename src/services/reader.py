import os
import hashlib
import re
import dashscope
from typing import List, Dict, Any, Optional
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from supabase import create_client, Client
from dashscope.audio.tts import SpeechSynthesizer

# --- CONFIGURATION ---
SUPABASE_URL = os.getenv("SUPABASE_URL") 
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
dashscope.api_key = os.getenv("ALIYUN_API_KEY") 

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
def generate_aliyun_audio(text_content: str):
    """
    Calls Aliyun CosyVoice and returns audio + raw subtitles.
    """
    model = "cosyvoice-v1" 
    voice = "long-xiaochun"
    
    print(f"🎤 Calling Aliyun TTS for: {text_content[:30]}...")
    
    result = SpeechSynthesizer.call(
        model=model,
        voice=voice,
        text=text_content,
        sample_rate=48000,
        format='mp3',
        enable_subtitle=True # CRITICAL: Requests timestamps
    )

    if result.get_audio_data() is not None:
        return {
            "audio_bytes": result.get_audio_data(),
            "subs": result.get_response()['output'].get('sentence', [])
        }
    else:
        raise HTTPException(status_code=500, detail=f"Aliyun Error: {result.message}")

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