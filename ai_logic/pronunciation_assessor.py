"""
pronunciation_assessor.py
──────────────────────────────────────────────────────────────────
Single-word pronunciation assessment for kids English app.
Uses Azure Speech SDK with phoneme-level granularity.

Install:  pip install azure-cognitiveservices-speech
Docs:     https://aka.ms/csspeech/pa
"""

import json
import string
import asyncio
from dataclasses import dataclass, field
from pathlib import Path
import os
from dotenv import load_dotenv
import azure.cognitiveservices.speech as speechsdk


# ── Data Classes ─────────────────────────────────────────────────────────────

@dataclass
class PhonemeResult:
    phoneme: str        # IPA symbol, e.g. "r", "æ", "b"
    score: float        # 0–100
    is_weak: bool       # True if score < threshold


@dataclass
class PronunciationResult:
    """Everything you need to generate feedback for a child."""

    # Top-level scores (0–100)
    accuracy_score: float
    fluency_score: float
    completeness_score: float
    prosody_score: float
    overall_score: float        # Weighted composite

    # Word-level detail
    word: str
    word_error_type: str        # "None" | "Mispronunciation" | "Omission" | "Insertion"

    # Phoneme-level detail — the key input to your feedback LLM
    phonemes: list[PhonemeResult] = field(default_factory=list)

    # Convenience: sorted weakest phonemes first
    @property
    def weak_phonemes(self) -> list[PhonemeResult]:
        return sorted([p for p in self.phonemes if p.is_weak], key=lambda p: p.score)

    @property
    def worst_phoneme(self) -> "PhonemeResult | None":
        """Always returns the single lowest-scoring phoneme, regardless of threshold."""
        return min(self.phonemes, key=lambda p: p.score) if self.phonemes else None

    @property
    def passed(self) -> bool:
        return self.overall_score >= PASS_THRESHOLD

    def to_llm_context(self) -> dict:
        """
        Serializes the result into a clean dict to inject into your
        LangGraph feedback prompt. Only includes what the LLM needs.
        """
        worst = self.worst_phoneme
        return {
            "word": self.word,
            "overall_score": round(self.overall_score, 1),
            "passed": self.passed,
            "error_type": self.word_error_type,
            "accuracy_score": round(self.accuracy_score, 1),
            "fluency_score": round(self.fluency_score, 1),
            "phoneme_scores": {p.phoneme: round(p.score, 1) for p in self.phonemes},
            "weak_phonemes": [p.phoneme for p in self.weak_phonemes],
            # Always populated — the phoneme that needs the most work this attempt
            "worst_phoneme": worst.phoneme if worst else None,
            "worst_phoneme_score": round(worst.score, 1) if worst else None,
        }


# ── Config ────────────────────────────────────────────────────────────────────
load_dotenv()
AZURE_KEY    = os.getenv("AZURE_SPEECH_KEY")
AZURE_REGION = "eastus"         # e.g. "eastus", "westeurope"

# Tune this per your demographic. Native adults avg ~85-90.
# 80 is a solid bar for older kids (9-12). Lower to 70 for younger/early learners.
# Do NOT set to 100 — Azure scores have natural variance even for perfect speech.
PASS_THRESHOLD = 95.0

# Phoneme is "weak" if below this score — these get highlighted in feedback.
PHONEME_WEAK_THRESHOLD = 60.0

# Overall score weights (must sum to 1.0)
SCORE_WEIGHTS = {
    "accuracy":     0.5,   # Most important for a single word
    "completeness": 0.3,   # Did they say all sounds?
    "fluency":      0.1,   # Less relevant for single words
    "prosody":      0.1,
}


# ── Core Assessor ─────────────────────────────────────────────────────────────

def assess_pronunciation(
    audio_path: str | Path,
    target_word: str,
    language: str = "en-US",
) -> PronunciationResult:
    """
    Assess a single-word audio recording against the target word.

    Args:
        audio_path:  Path to a WAV file (16kHz mono, PCM — what Azure expects).
        target_word: The word the child was asked to say, e.g. "rabbit".
        language:    BCP-47 language code, default "en-US".

    Returns:
        PronunciationResult with scores + phoneme breakdown.

    Raises:
        RuntimeError: If Azure returns no recognition result.
    """
    target_word = target_word.strip().lower()

    # ── 1. Build speech + audio config ────────────────────────────────────────
    speech_config = speechsdk.SpeechConfig(
        subscription=AZURE_KEY,
        region=AZURE_REGION,
    )
    audio_config = speechsdk.audio.AudioConfig(filename=str(audio_path))

    # ── 2. Build pronunciation assessment config ───────────────────────────────
    # Granularity.Phoneme is critical — without it you only get word-level scores.
    pronunciation_config = speechsdk.PronunciationAssessmentConfig(
        reference_text=target_word,
        grading_system=speechsdk.PronunciationAssessmentGradingSystem.HundredMark,
        granularity=speechsdk.PronunciationAssessmentGranularity.Phoneme,
        enable_miscue=True,         # Detect omissions and insertions
    )
    pronunciation_config.enable_prosody_assessment()

    # ── 3. Create recognizer and attach pronunciation config ──────────────────
    recognizer = speechsdk.SpeechRecognizer(
        speech_config=speech_config,
        language=language,
        audio_config=audio_config,
    )
    pronunciation_config.apply_to(recognizer)

    # ── 4. Run recognition (single-shot — right for a single word) ────────────
    result = recognizer.recognize_once_async().get()

    # ── 5. Handle non-success results ─────────────────────────────────────────
    if result.reason == speechsdk.ResultReason.NoMatch:
        raise RuntimeError(
            f"Azure could not recognize any speech in the audio. "
            f"Check audio quality (16kHz mono WAV). Details: {result.no_match_details}"
        )
    if result.reason == speechsdk.ResultReason.Canceled:
        details = speechsdk.CancellationDetails.from_result(result)
        raise RuntimeError(
            f"Azure recognition canceled. Reason: {details.reason}. "
            f"Error: {details.error_details}"
        )

    # ── 6. Extract top-level scores ───────────────────────────────────────────
    pa_result = speechsdk.PronunciationAssessmentResult(result)

    accuracy_score     = pa_result.accuracy_score     or 0.0
    fluency_score      = pa_result.fluency_score      or 0.0
    completeness_score = pa_result.completeness_score or 0.0
    prosody_score      = pa_result.prosody_score      or 0.0

    overall_score = (
        accuracy_score     * SCORE_WEIGHTS["accuracy"]     +
        completeness_score * SCORE_WEIGHTS["completeness"] +
        fluency_score      * SCORE_WEIGHTS["fluency"]      +
        prosody_score      * SCORE_WEIGHTS["prosody"]
    )

    # ── 7. Extract phoneme-level detail from raw JSON ─────────────────────────
    # The high-level SDK objects don't expose phonemes directly —
    # you have to parse the raw JSON result.
    phonemes: list[PhonemeResult] = []
    word_error_type = "None"

    raw_json = result.properties.get(speechsdk.PropertyId.SpeechServiceResponse_JsonResult)
    if raw_json:
        jo = json.loads(raw_json)
        # NBest[0] is the top hypothesis — always use this one
        nbest = jo.get("NBest", [{}])[0]
        words = nbest.get("Words", [])

        if words:
            # For a single word, we only care about the first word entry
            word_data = words[0]
            pa_data   = word_data.get("PronunciationAssessment", {})
            word_error_type = pa_data.get("ErrorType", "None")

            for ph in word_data.get("Phonemes", []):
                ph_pa    = ph.get("PronunciationAssessment", {})
                ph_score = float(ph_pa.get("AccuracyScore", 0))
                phonemes.append(PhonemeResult(
                    phoneme=ph.get("Phoneme", "?"),
                    score=ph_score,
                    is_weak=ph_score < PHONEME_WEAK_THRESHOLD,
                ))

    # ── 8. Return structured result ───────────────────────────────────────────
    return PronunciationResult(
        accuracy_score=accuracy_score,
        fluency_score=fluency_score,
        completeness_score=completeness_score,
        prosody_score=prosody_score,
        overall_score=overall_score,
        word=target_word,
        word_error_type=word_error_type,
        phonemes=phonemes,
    )


# ── Async Wrapper (for FastAPI / LangGraph) ───────────────────────────────────

async def assess_pronunciation_async(
    audio_path: str | Path,
    target_word: str,
    language: str = "en-US",
) -> PronunciationResult:
    """
    Async wrapper around assess_pronunciation().
    Use this inside FastAPI endpoints and LangGraph nodes — 
    the Azure SDK call is blocking, so we run it in a thread pool.
    """
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(
        None,                       # default ThreadPoolExecutor
        assess_pronunciation,
        audio_path,
        target_word,
        language,
    )

# ── Text-to-Speech (TTS) ──────────────────────────────────────────────────────

import httpx
import os

ELEVENLABS_API_KEY = os.getenv("ELEVENLABS_API_KEY")
# "Gigi" is a great child-like voice, but you can swap this ID for any voice in your VoiceLab
ELEVENLABS_VOICE_ID = "YeJvxQiuGycUuaORfuAA" 

async def synthesize_word_async(text: str, language: str = "en-US") -> bytes:
    """
    Synthesizes text into an MP3 audio byte string using ElevenLabs.
    """
    if not ELEVENLABS_API_KEY:
        raise RuntimeError("ELEVENLABS_API_KEY is not set in the environment.")

    url = f"https://api.elevenlabs.io/v1/text-to-speech/{ELEVENLABS_VOICE_ID}"
    
    headers = {
        "Accept": "audio/mpeg",
        "Content-Type": "application/json",
        "xi-api-key": ELEVENLABS_API_KEY
    }
    
    data = {
        "text": text,
        "model_id": "eleven_multilingual_v2", # Great for handling different accents/languages
        "voice_settings": {
            "stability": 0.4,       # Lower stability = more expressive/emotive
            "similarity_boost": 0.75
        }
    }

    async with httpx.AsyncClient() as client:
        response = await client.post(url, json=data, headers=headers)
        
        if response.status_code != 200:
            raise RuntimeError(f"ElevenLabs TTS failed: {response.text}")
            
        return response.content

# Optional: You can delete the synchronous `synthesize_word` function 
# entirely since your FastAPI app only calls the async version.
# ── Quick Test ────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    """
    Quick smoke test. Run as:
        python pronunciation_assessor.py

    Swap in a real WAV file and word to test.
    """
    import sys

    audio_file  = sys.argv[1] if len(sys.argv) > 1 else "test.wav"
    target_word = sys.argv[2] if len(sys.argv) > 2 else "rabbit"

    print(f"\nAssessing: '{target_word}' from '{audio_file}'\n")

    try:
        result = assess_pronunciation(audio_file, target_word)

        print(f"  Overall score : {result.overall_score:.1f}  →  {'✅ PASS' if result.passed else '❌ NEEDS WORK'}")
        print(f"  Accuracy      : {result.accuracy_score:.1f}")
        print(f"  Completeness  : {result.completeness_score:.1f}")
        print(f"  Fluency       : {result.fluency_score:.1f}")
        print(f"  Prosody       : {result.prosody_score:.1f}")
        print(f"  Error type    : {result.word_error_type}")
        print()
        print(result)
        if result.phonemes:
            print("  Phoneme breakdown:")
            for p in result.phonemes:
                bar    = "█" * int(p.score / 10)
                flag   = " ⚠️  WEAK" if p.is_weak else ""
                print(f"    /{p.phoneme:<5}  {bar:<10}  {p.score:.0f}{flag}")

        print()
        print("  LLM context dict:")
        print(" ", json.dumps(result.to_llm_context(), indent=4))

    except RuntimeError as e:
        print(f"Assessment failed: {e}")