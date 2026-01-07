import os
import hashlib
import tempfile
from typing import List, Dict
from fastapi import HTTPException
from pydantic import BaseModel
from supabase import create_client, Client
from dashscope.audio.tts_v2 import SpeechSynthesizer

# --- CONFIGURATION ---
SUPABASE_URL = os.getenv("SUPABASE_URL") 
SUPABASE_KEY = os.getenv("SUPABASE_KEY_SECRET")

import dashscope
dashscope.api_key = os.getenv("ALIYUN_API_KEY") 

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


def call_aliyun_tts(text_content: str) -> bytes:
    """
    Calls Aliyun TTS to generate audio.
    Returns: audio bytes
    """
    model = "cosyvoice-v2"
    voice = "longxiaochun_v2"
    
    try:
        print(f"🎤 Generating TTS for: {text_content[:100]}...")
        synthesizer = SpeechSynthesizer(model=model, voice=voice)
        audio_bytes = synthesizer.call(text_content)
        
        if not audio_bytes:
            raise HTTPException(status_code=500, detail="Aliyun TTS returned no audio")
        
        print(f"✅ Generated {len(audio_bytes)} bytes of audio")
        return audio_bytes
        
    except Exception as e:
        raise HTTPException(
            status_code=500, 
            detail=f"Aliyun TTS failed: {str(e)}"
        )


def align_words_with_whisperx(audio_bytes: bytes, words: List[Dict]) -> List[WordTiming]:
    """
    Use WhisperX forced aligner to get precise word timings.
    
    Args:
        audio_bytes: MP3 audio data
        words: List of dicts with 'word_index' and 'word_text'
    
    Returns:
        List of WordTiming objects with start/end times
    """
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
    
    # Create temporary WAV file
    audio_file = tempfile.NamedTemporaryFile(suffix='.wav', delete=False)
    
    try:
        print(f"🔄 Loading and converting audio...")
        
        # Use librosa to load MP3 directly (no ffmpeg needed)
        audio, sr = librosa.load(io.BytesIO(audio_bytes), sr=16000, mono=True)
        
        # Save as WAV for WhisperX
        sf.write(audio_file.name, audio, 16000)
        audio_file.close()
        
        print(f"🔄 Aligning {len(words)} words with WhisperX...")
        
        # Setup device
        device = "cuda" if torch.cuda.is_available() else "cpu"
        print(f"Using device: {device}")
        
        # Load alignment model
        model_a, metadata = whisperx.load_align_model(
            language_code="en", 
            device=device
        )
        
        # Prepare transcript
        transcript_text = " ".join([w["word_text"] for w in words])
        
        # Create segments for alignment (treat whole text as one segment)
        segments = [{
            "start": 0.0,
            "end": len(audio) / 16000.0,  # Approximate duration
            "text": transcript_text
        }]
        
        # Perform alignment
        result = whisperx.align(
            segments, 
            model_a, 
            metadata, 
            audio, 
            device
        )
        
        # Extract word timings
        timings = []
        aligned_words = []
        
        for segment in result.get("segments", []):
            for word_data in segment.get("words", []):
                aligned_words.append(word_data)
        
        # Match aligned words to our word list
        for i, w in enumerate(words):
            if i < len(aligned_words):
                aligned = aligned_words[i]
                timings.append({
                    "word_index": w["word_index"],
                    "start": float(aligned.get("start", 0)),
                    "end": float(aligned.get("end", 0))
                })
        
        print(f"✅ Successfully aligned {len(timings)} words")
        
        if len(timings) != len(words):
            print(f"⚠️ Warning: Aligned {len(timings)} words but expected {len(words)}")
        
        return timings
        
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"WhisperX alignment failed: {str(e)}"
        )
    
    finally:
        # Cleanup temp file
        try:
            os.unlink(audio_file.name)
        except:
            pass


def generate_audio(req: AudioRequest):
    """
    Main function to generate audio with word timings.
    
    Process:
    1. Fetch words from database
    2. Check cache
    3. Generate audio with Aliyun TTS
    4. Align words with WhisperX
    5. Upload to storage and cache
    """
    
    # 1) Fetch words from database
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

    print(f"Processing page {req.page_number} with {len(db_words)} words")

    # 2) Build text + cache key
    full_text = " ".join([w["word_text"] for w in db_words])
    text_hash = hashlib.md5(full_text.encode("utf-8")).hexdigest()
    voice_id = "cosyvoice-v2:longxiaochun_v2"

    # 3) Check cache
    cached = (
        supabase.table("audio_cache")
        .select("audio_url, alignment_json")
        .eq("text_hash", text_hash)
        .eq("voice_id", voice_id)
        .execute()
    )

    if cached.data:
        print("✅ CACHE HIT: Serving existing audio and timings")
        return {
            "audio_url": cached.data[0]["audio_url"],
            "timings": cached.data[0].get("alignment_json") or [],
        }

    # 4) Generate audio
    print("⚠️ CACHE MISS: Generating new audio and timings...")
    audio_bytes = call_aliyun_tts(full_text)

    # 5) Align words with WhisperX
    synced_timings = align_words_with_whisperx(audio_bytes, db_words)

    # 6) Upload audio to storage
    filename = f"{text_hash}.mp3"
    bucket = "audio-cache"

    # Remove existing file if present
    try:
        existing_files = supabase.storage.from_(bucket).list()
        if any(f['name'] == filename for f in existing_files):
            print(f"Removing existing file: {filename}")
            supabase.storage.from_(bucket).remove([filename])
    except Exception as e:
        print(f"Could not check/remove existing file: {e}")

    # Upload new file
    print(f"Uploading audio to storage...")
    supabase.storage.from_(bucket).upload(
        path=filename,
        file=audio_bytes,
        file_options={"content-type": "audio/mpeg"},
    )
    
    public_url = supabase.storage.from_(bucket).get_public_url(filename)
    print(f"Audio uploaded: {public_url}")

    # 7) Save to cache
    supabase.table("audio_cache").insert(
        {
            "text_hash": text_hash,
            "voice_id": voice_id,
            "audio_url": public_url,
            "alignment_json": synced_timings,
        }
    ).execute()
    
    print(f"Cached audio and {len(synced_timings)} timings")

    return {
        "audio_url": public_url,
        "timings": synced_timings,
    }


# --- Word Definition Feature ---
from google import genai

# Configure Gemini
GEMINI_API_KEY = os.getenv("GOOGLE_API_KEY")
if not GEMINI_API_KEY:
    raise ValueError("GOOGLE_API_KEY environment variable not set")

# Initialize the client
client = genai.Client(api_key=GEMINI_API_KEY)

class WordDefinitionRequest(BaseModel):
    word: str

class WordDefinitionResponse(BaseModel):
    word: str
    definition: str
    chinese_translation: str
    formatted_text: str  # For display: "word - definition (chinese)"
    audio_text: str      # For TTS: "word. definition. chinese translation"

def get_word_definition(word: str) -> WordDefinitionResponse:
    """
    Get word definition and Chinese translation from Gemini.
    
    Args:
        word: The English word to define
        
    Returns:
        WordDefinitionResponse with definition and translation
    """
    try:
        print(f"📚 Fetching definition for: {word}")
        
        # Create the prompt
        prompt = f"""You are a helpful dictionary assistant for English language learners.

For the word: "{word}"

Please provide:
1. A simple, clear English definition (suitable for children/learners, one sentence)
2. The simplified Chinese translation of the word

Format your response EXACTLY like this (no extra text):
Definition: <your definition here>
Chinese: <chinese translation here>

Example:
Definition: A small animal with fur that people keep as a pet and that catches mice.
Chinese: 猫

Now define the word "{word}"."""

        # Call Gemini
        response = client.models.generate_content(
            model='gemini-2.5-flash',
            contents=prompt
        )
        
        if not response or not response.text:
            raise HTTPException(
                status_code=500,
                detail="Gemini returned empty response"
            )
        
        # Parse response
        text = response.text.strip()
        lines = text.split('\n')
        
        definition = ""
        chinese = ""
        
        for line in lines:
            line = line.strip()
            if line.startswith("Definition:"):
                definition = line.replace("Definition:", "").strip()
            elif line.startswith("Chinese:"):
                chinese = line.replace("Chinese:", "").strip()
        
        if not definition or not chinese:
            raise HTTPException(
                status_code=500,
                detail=f"Could not parse Gemini response: {text}"
            )
        
        # Format for display and audio
        formatted_text = f"{word} - {definition} ({chinese})"
        audio_text = f"{word}. {definition}. Chinese translation: {chinese}"
        
        print(f"Got definition: {formatted_text}")
        
        return WordDefinitionResponse(
            word=word,
            definition=definition,
            chinese_translation=chinese,
            formatted_text=formatted_text,
            audio_text=audio_text
        )
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching definition: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"Failed to get word definition: {str(e)}"
        )
    
def generate_definition_audio(req: DefinitionAudioRequest):
    """
    Generate audio for word definition with word-level timings.
    Simpler version without database - works with plain text.
    """
    
    # 1) Build cache key from text
    text_hash = hashlib.md5(req.text.encode("utf-8")).hexdigest()
    voice_id = "cosyvoice-v2:longxiaochun_v2:definition"

    # 2) Check cache
    cached = (
        supabase.table("audio_cache")
        .select("audio_url, alignment_json")
        .eq("text_hash", text_hash)
        .eq("voice_id", voice_id)
        .execute()
    )

    if cached.data:
        print("✅ CACHE HIT: Serving existing definition audio")
        return {
            "audio_url": cached.data[0]["audio_url"],
            "timings": cached.data[0].get("alignment_json") or [],
        }

    # 3) Generate audio
    print(f"⚠️ CACHE MISS: Generating definition audio for: {req.text[:50]}...")
    audio_bytes = call_aliyun_tts(req.text)

    # 4) Create word list for alignment
    words_for_alignment = [
        {"word_index": i, "word_text": word}
        for i, word in enumerate(req.words)
    ]

    # 5) Align words
    synced_timings = align_words_with_whisperx(audio_bytes, words_for_alignment)

    # 6) Upload to storage
    filename = f"def_{text_hash}.mp3"
    bucket = "audio-cache"

    try:
        existing_files = supabase.storage.from_(bucket).list()
        if any(f['name'] == filename for f in existing_files):
            print(f"Removing existing file: {filename}")
            supabase.storage.from_(bucket).remove([filename])
    except Exception as e:
        print(f"Could not check/remove existing file: {e}")

    supabase.storage.from_(bucket).upload(
        path=filename,
        file=audio_bytes,
        file_options={"content-type": "audio/mpeg"},
    )
    
    public_url = supabase.storage.from_(bucket).get_public_url(filename)

    # 7) Cache it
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