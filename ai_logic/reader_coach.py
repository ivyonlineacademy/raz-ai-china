"""
reader_coaching.py
──────────────────────────────────────────────────────────────────
Pure logic module for sentence-by-sentence reading coaching.
No FastAPI here — all routes live in main.py.

Exports:
  split_into_sentences()    — splits page text into sentences
  assess_sentence_async()   — Azure pronunciation assessment for a sentence
  build_sentence_graph()    — LangGraph coaching loop
  synthesize_sentence()     — ElevenLabs TTS for model audio
"""

import asyncio
import json
import logging
import os
import re
from typing import Dict, List, TypedDict

import azure.cognitiveservices.speech as speechsdk
import httpx
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_google_genai import ChatGoogleGenerativeAI
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, StateGraph

log = logging.getLogger(__name__)

# ── Config ────────────────────────────────────────────────────────────────────

AZURE_KEY           = os.getenv("AZURE_SPEECH_KEY")
AZURE_REGION        = os.getenv("AZURE_REGION", "eastus")
ELEVENLABS_API_KEY  = os.getenv("ELEVENLABS_API_KEY")
ELEVENLABS_VOICE_ID = os.getenv("ELEVENLABS_VOICE_ID", "XB0fDUnXU5powFXDhCwa")
GEMINI_API_KEY      = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")

MAX_ATTEMPTS   = 3
PASS_THRESHOLD = 75.0  # Lower than single-word — sentences are harder

llm = ChatGoogleGenerativeAI(
    model="gemini-2.5-flash",
    google_api_key=GEMINI_API_KEY,
    temperature=0.7,
)


# ══════════════════════════════════════════════════════════════════
# PART 1 — SENTENCE SPLITTING
# ══════════════════════════════════════════════════════════════════

def split_into_sentences(text: str) -> List[str]:
    """
    Splits page text into sentences on .  !  ?
    Handles abbreviations (Mr. Mrs. Dr.) without splitting on them.
    """
    text = re.sub(r'\b(Mr|Mrs|Ms|Dr|Prof|Jr|Sr)\.', r'\1<DOT>', text)
    text = re.sub(r'\b([A-Z])\.', r'\1<DOT>', text)
    parts = re.split(r'(?<=[.!?])\s+', text.strip())
    return [p.replace('<DOT>', '.').strip() for p in parts if p.strip()]


# ══════════════════════════════════════════════════════════════════
# PART 2 — AZURE SENTENCE ASSESSMENT
# ══════════════════════════════════════════════════════════════════

def assess_sentence(audio_path: str, target_sentence: str) -> dict:
    """
    Runs Azure Pronunciation Assessment on a full sentence.
    Returns overall scores, word-level results, and categorised problem words.
    """
    speech_config = speechsdk.SpeechConfig(subscription=AZURE_KEY, region=AZURE_REGION)
    audio_config  = speechsdk.audio.AudioConfig(filename=str(audio_path))

    pron_config = speechsdk.PronunciationAssessmentConfig(
        reference_text=target_sentence,
        grading_system=speechsdk.PronunciationAssessmentGradingSystem.HundredMark,
        granularity=speechsdk.PronunciationAssessmentGranularity.Phoneme,
        enable_miscue=True,
    )
    pron_config.enable_prosody_assessment()

    recognizer = speechsdk.SpeechRecognizer(
        speech_config=speech_config,
        language="en-US",
        audio_config=audio_config,
    )
    pron_config.apply_to(recognizer)
    result = recognizer.recognize_once_async().get()

    if result.reason == speechsdk.ResultReason.NoMatch:
        raise RuntimeError("Azure could not detect speech. Check audio quality.")
    if result.reason == speechsdk.ResultReason.Canceled:
        details = speechsdk.CancellationDetails.from_result(result)
        raise RuntimeError(f"Azure canceled: {details.error_details}")

    pa = speechsdk.PronunciationAssessmentResult(result)

    accuracy_score     = pa.accuracy_score     or 0.0
    fluency_score      = pa.fluency_score      or 0.0
    completeness_score = pa.completeness_score or 0.0
    prosody_score      = pa.prosody_score      or 0.0

    overall_score = (
        accuracy_score     * 0.40 +
        fluency_score      * 0.30 +
        completeness_score * 0.20 +
        prosody_score      * 0.10
    )

    word_results  = []
    problem_words = []

    raw_json = result.properties.get(speechsdk.PropertyId.SpeechServiceResponse_JsonResult)
    if raw_json:
        jo    = json.loads(raw_json)
        nbest = jo.get("NBest", [{}])[0]
        for w in nbest.get("Words", []):
            pa_data    = w.get("PronunciationAssessment", {})
            error_type = pa_data.get("ErrorType", "None")
            word_score = pa_data.get("AccuracyScore", 100.0)
            phoneme_scores = {
                ph.get("Phoneme"): ph.get("PronunciationAssessment", {}).get("AccuracyScore", 0)
                for ph in w.get("Phonemes", [])
            }
            entry = {
                "word":           w.get("Word", ""),
                "score":          round(word_score, 1),
                "error_type":     error_type,
                "phoneme_scores": phoneme_scores,
            }
            word_results.append(entry)
            if error_type != "None" or word_score < 60:
                problem_words.append(entry)

    return {
        "overall_score":      round(overall_score, 1),
        "accuracy_score":     round(accuracy_score, 1),
        "fluency_score":      round(fluency_score, 1),
        "completeness_score": round(completeness_score, 1),
        "prosody_score":      round(prosody_score, 1),
        "passed":             overall_score >= PASS_THRESHOLD,
        "word_results":       word_results,
        "problem_words":      problem_words,
        "mispronounced":      [w["word"] for w in problem_words if w["error_type"] == "Mispronunciation"],
        "omitted":            [w["word"] for w in problem_words if w["error_type"] == "Omission"],
        "inserted":           [w["word"] for w in problem_words if w["error_type"] == "Insertion"],
    }


async def assess_sentence_async(audio_path: str, target_sentence: str) -> dict:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, assess_sentence, audio_path, target_sentence)


# ══════════════════════════════════════════════════════════════════
# PART 3 — LANGGRAPH COACHING LOOP
# ══════════════════════════════════════════════════════════════════

class SentenceCoachingState(TypedDict):
    child_id:        str
    native_language: str
    target_sentence: str
    sentence_index:  int
    session_id:      str
    attempt_number:  int
    audio_path:      str
    current_result:  dict | None
    attempt_history: list[dict]
    feedback:        str
    passed:          bool
    done:            bool


async def assess_node(state: SentenceCoachingState) -> dict:
    result = await assess_sentence_async(
        audio_path=state["audio_path"],
        target_sentence=state["target_sentence"],
    )
    return {"current_result": result, "done": False, "passed": False}


async def evaluate_node(state: SentenceCoachingState) -> dict:
    result  = state["current_result"]
    history = state.get("attempt_history", []) + [{"attempt": state["attempt_number"], **result}]
    return {"passed": result["passed"], "attempt_history": history, "done": result["passed"]}


def evaluate_router(state: SentenceCoachingState) -> str:
    if state["passed"]:
        return "celebrate"
    if state["attempt_number"] >= MAX_ATTEMPTS:
        return "move_on"
    return "generate_feedback"


FEEDBACK_SYSTEM_PROMPT = """You are a warm, encouraging reading coach for children aged 6–12.
The child just read a sentence aloud. Give short (2-3 sentences), specific, friendly feedback.

Rules:
- NEVER say "wrong" or "incorrect" — say "almost!" or "so close!"
- Focus on the 1-2 biggest issues only. Don't overwhelm them.
- For mispronounced words: name the word and give a simple tip.
- For skipped words: gently point it out.
- For fluency issues: encourage them to slow down or keep going without stopping.
- Use simple language a young child understands. No IPA symbols.
- End with encouragement to try again. 50 words maximum."""


async def generate_feedback_node(state: SentenceCoachingState) -> dict:
    result  = state["current_result"]
    attempt = state["attempt_number"]

    prev_feedbacks = [a.get("feedback_given", "") for a in state.get("attempt_history", [])]
    prev_text = "\n".join(f"- {f}" for f in prev_feedbacks if f) or "None yet"

    issues = []
    if result["mispronounced"]:
        issues.append(f"Mispronounced: {', '.join(result['mispronounced'])}")
    if result["omitted"]:
        issues.append(f"Skipped words: {', '.join(result['omitted'])}")
    if result["inserted"]:
        issues.append(f"Added extra words: {', '.join(result['inserted'])}")
    if result["fluency_score"] < 60:
        issues.append(f"Fluency low ({result['fluency_score']}/100)")

    user_message = f"""
Sentence: "{state['target_sentence']}"
Child's native language: {state['native_language']}
Attempt: {attempt} of {MAX_ATTEMPTS}
Overall score: {result['overall_score']}/100
Issues: {chr(10).join(issues) or "No major issues — just below threshold"}
Problem words: {json.dumps(result['problem_words'], indent=2)}
Previous feedback: {prev_text}

Write new encouraging feedback. Do not repeat what was said before.
"""
    messages = [SystemMessage(content=FEEDBACK_SYSTEM_PROMPT), HumanMessage(content=user_message)]
    response = await llm.ainvoke(messages)
    return {"feedback": response.content.strip(), "attempt_number": attempt + 1}


async def celebrate_node(state: SentenceCoachingState) -> dict:
    attempt = state["attempt_number"]
    if attempt == 1:
        msg = "🌟 Perfect! You read that sentence beautifully!"
    elif attempt <= 2:
        msg = "🎉 You got it! Great job keeping at it — that sentence was tricky!"
    else:
        msg = "🏆 YES! You did it! That took real effort and you nailed it!"
    return {"feedback": msg, "passed": True, "done": True}


async def move_on_node(state: SentenceCoachingState) -> dict:
    """Max attempts reached — acknowledge effort and signal frontend to advance."""
    result     = state["current_result"]
    main_issue = ""
    if result["omitted"]:
        main_issue = f"Try not to skip words like '{result['omitted'][0]}'."
    elif result["mispronounced"]:
        main_issue = f"Keep practicing the word '{result['mispronounced'][0]}'."
    elif result["fluency_score"] < 60:
        main_issue = "Try reading a little slower next time."
    msg = f"Great effort! {main_issue} Let's keep going — you can always come back to practice this one! 💪"
    return {"feedback": msg, "done": True, "passed": False}


def build_sentence_graph(checkpointer=None):
    graph = StateGraph(SentenceCoachingState)
    graph.add_node("assess",            assess_node)
    graph.add_node("evaluate",          evaluate_node)
    graph.add_node("generate_feedback", generate_feedback_node)
    graph.add_node("celebrate",         celebrate_node)
    graph.add_node("move_on",           move_on_node)
    graph.set_entry_point("assess")
    graph.add_edge("assess",            "evaluate")
    graph.add_edge("generate_feedback", END)
    graph.add_edge("celebrate",         END)
    graph.add_edge("move_on",           END)
    graph.add_conditional_edges(
        "evaluate", evaluate_router,
        {"celebrate": "celebrate", "generate_feedback": "generate_feedback", "move_on": "move_on"}
    )
    return graph.compile(checkpointer=checkpointer or MemorySaver())


# ══════════════════════════════════════════════════════════════════
# PART 4 — ELEVENLABS MODEL AUDIO
# ══════════════════════════════════════════════════════════════════

async def synthesize_sentence(text: str) -> bytes:
    """Generates MP3 model read-aloud audio via ElevenLabs."""
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{ELEVENLABS_VOICE_ID}"
    headers = {"xi-api-key": ELEVENLABS_API_KEY, "Content-Type": "application/json"}
    payload = {
        "text": text,
        "model_id": "eleven_turbo_v2_5",
        "voice_settings": {"stability": 0.5, "similarity_boost": 0.75},
    }
    async with httpx.AsyncClient(timeout=60) as client:
        resp = await client.post(url, json=payload, headers=headers)
    if resp.status_code != 200:
        raise RuntimeError(f"ElevenLabs TTS failed: {resp.text}")
    return resp.content