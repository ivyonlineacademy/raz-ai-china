import os
import hashlib
import re
import json
import dashscope
from typing import List, Dict, Any
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from supabase import create_client, Client
from dashscope.audio.tts import SpeechSynthesizer

# --- CONFIGURATION ---
# 1. Supabase (Database & Storage)
SUPABASE_URL = os.getenv("SUPABASE_URL") 
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

# 2. Aliyun / Alibaba Cloud (The China-Ready TTS)
# You need a Dashscope API Key from Aliyun
dashscope.api_key = os.getenv("ALIYUN_API_KEY") 

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)
app = FastAPI()

# --- DATA MODELS ---
class AudioRequest(BaseModel):
    book_id: int
    page_number: int
    # Optional: If you want to do just one paragraph, add 'paragraph_order' here
    # For now, we assume we generate audio for the WHOLE PAGE.

class WordTiming(BaseModel):
    word_id: int    # The ID from your DB (Space)
    start: float    # Start time in seconds (Time)
    end: float      # End time in seconds

class AudioResponse(BaseModel):
    audio_url: str
    timings: List[WordTiming]

# --- HELPER 1: THE ALIYUN CALL ---
def call_aliyun_tts(text_content: str):
    """
    Calls Aliyun CosyVoice-v2.
    Critical: We enable 'subtitle' to get the timestamps.
    """
    model = "cosyvoice-v2" # or 'cosyvoice-v1-long' depending on your aliyun plan
    voice = "long-xiaochun" # Standard nice voice
    
    print(f"🎤 Calling Aliyun TTS for {len(text_content)} chars...")
    
    result = SpeechSynthesizer.call(
        model=model,
        voice=voice,
        text=text_content,
        sample_rate=48000,
        format='mp3',
        # THIS IS THE MAGIC FLAG. It asks for the time map.
        enable_subtitle=True 
    )

    if result.get_audio_data() is not None:
        # Aliyun returns binary audio data + a response object with subtitles
        return {
            "audio_bytes": result.get_audio_data(),
            "meta": result.get_response()
        }
    else:
        raise HTTPException(status_code=500, detail=f"Aliyun Error: {result.message}")

# --- HELPER 2: THE ZIPPER (Sync Logic) ---
def zip_timings(db_words: List[Dict], aliyun_sentences: List[Dict]) -> List[WordTiming]:
    """
    Merges:
    1. DB Words: [{"id": 101, "word_text": "The"}, ...]
    2. Aliyun Subs: [{"text": "The", "begin_time": 0, "end_time": 200}, ...]
    
    Result: [{"word_id": 101, "start": 0.0, "end": 0.2}]
    """
    final_timings = []
    
    # Flatten Aliyun structure if necessary (Aliyun returns sentences -> words)
    # We create a simple stream of TTS words
    tts_stream = []
    for sentence in aliyun_sentences:
        # Check if 'words' key exists (depends on Aliyun model version)
        # CosyVoice sometimes returns 'subtitles' at sentence level. 
        # Ideally we use a model that gives word granularity.
        # Fallback: We might get sentence-level chunks.
        if 'words' in sentence:
            tts_stream.extend(sentence['words'])
        else:
            # Fallback for models without word granularity:
            # We treat the sentence as a chunk.
            tts_stream.append({
                "text": sentence['text'], 
                "begin_time": sentence['begin_time'], 
                "end_time": sentence['end_time']
            })

    # The Matching Loop
    tts_idx = 0
    total_tts = len(tts_stream)
    
    for db_word in db_words:
        if tts_idx >= total_tts:
            break
            
        clean_db = re.sub(r'[^\w]', '', db_word['word_text'].lower())
        
        # Look for match
        for j in range(tts_idx, total_tts):
            tts_item = tts_stream[j]
            clean_tts = re.sub(r'[^\w]', '', tts_item['text'].lower())
            
            # Simple match or substring match
            if clean_tts == clean_db or clean_db in clean_tts:
                final_timings.append({
                    "word_id": db_word['id'],
                    # Aliyun uses Milliseconds. Convert to Seconds for Frontend.
                    "start": tts_item['begin_time'] / 1000.0, 
                    "end": tts_item['end_time'] / 1000.0
                })
                tts_idx = j + 1 # Move cursor
                break
                
    return final_timings

# --- API ENDPOINT ---
@app.post("/api/reader/generate", response_model=AudioResponse)
def generate_audio(req: AudioRequest):
    # 1. FETCH FROM DB (Space)
    # Get all words for this page, ordered correctly
    words_resp = supabase.table('words')\
        .select('id, word_text')\
        .eq('book_id', req.book_id)\
        .eq('page_number', req.page_number)\
        .order('word_order_on_page')\
        .execute()
    
    db_words = words_resp.data
    if not db_words:
        raise HTTPException(status_code=404, detail="Page not found or empty")

    # 2. CREATE FINGERPRINT (Cache Key)
    # Combine all text into one string
    full_text = " ".join([w['word_text'] for w in db_words])
    text_hash = hashlib.md5(full_text.encode('utf-8')).hexdigest()
    voice_id = "cosyvoice-v1-long-xiaochun"

    # 3. CHECK CACHE (Scalability)
    cached = supabase.table('audio_cache')\
        .select('*')\
        .eq('text_hash', text_hash)\
        .eq('voice_id', voice_id)\
        .execute()
    
    if cached.data:
        print("✅ CACHE HIT: Serving existing audio.")
        return {
            "audio_url": cached.data[0]['audio_url'],
            "timings": cached.data[0]['alignment_json']
        }

    # 4. GENERATE (China-Ready)
    print("⚠️ CACHE MISS: Generating new audio...")
    tts_result = call_aliyun_tts(full_text)
    
    # Extract subtitles from Aliyun response
    # The structure is usually result['meta']['output']['sentence']
    aliyun_subs = tts_result['meta']['output'].get('sentence', [])

    # 5. ZIP (Sync)
    synced_timings = zip_timings(db_words, aliyun_subs)

    # 6. UPLOAD TO STORAGE
    filename = f"{text_hash}.mp3"
    bucket = "audio-cache"
    
    supabase.storage.from_(bucket).upload(
        path=filename,
        file=tts_result['audio_bytes'],
        file_options={"content-type": "audio/mpeg"}
    )
    
    public_url = supabase.storage.from_(bucket).get_public_url(filename)

    # 7. SAVE TO CACHE
    supabase.table('audio_cache').insert({
        "text_hash": text_hash,
        "voice_id": voice_id,
        "audio_url": public_url,
        "alignment_json": synced_timings
    }).execute()

    return {
        "audio_url": public_url,
        "timings": synced_timings
    }

# Run with: uvicorn reader:app --reload