"""
coaching_loop.py
──────────────────────────────────────────────────────────────────
LangGraph state machine for the pronunciation coaching loop.
Now includes Redis checkpointing so session state persists
across multiple HTTP requests.

Flow:
  START → assess → evaluate → [pass] → celebrate → END
                             → [fail] → generate_feedback → update_state → END
                             → [max attempts] → scaffold → END

Install:
    pip install langgraph langchain-google-genai langgraph-checkpoint-redis redis
"""

import asyncio
import os
from typing import TypedDict
from dotenv import load_dotenv
from langgraph.graph import StateGraph, END
from langgraph.checkpoint.redis.aio import AsyncRedisSaver
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_core.messages import SystemMessage, HumanMessage

from pronunciation_assessor import assess_pronunciation_async, PronunciationResult


# ── Config ────────────────────────────────────────────────────────────────────

MAX_ATTEMPTS = 5
load_dotenv()
# langchain_google_genai reads GOOGLE_API_KEY automatically.
# Make sure you export GOOGLE_API_KEY="your_key" before starting the server.
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379")

_api_key = os.getenv("GEMINI_API_KEY")
if not _api_key:
    raise EnvironmentError(
        "Gemini API key not found. Run: export GOOGLE_API_KEY='your_key_here'"
    )

llm = ChatGoogleGenerativeAI(
    model="gemini-2.5-flash",
    google_api_key=_api_key,
    # max_output_tokens=400,
    temperature=0.7,
)


# ── State Schema ──────────────────────────────────────────────────────────────

class CoachingState(TypedDict):
    # Set once when the session starts — never change these
    child_id:        str
    native_language: str
    target_word:     str
    session_id:      str

    # Updated each attempt
    attempt_number:  int
    audio_path:      str

    # Populated after Azure runs
    current_result:  dict | None

    # Grows with every attempt — full history for the session
    attempt_history: list[dict]

    # What gets sent back to the frontend
    feedback:        str
    passed:          bool
    done:            bool


# ── Node: Assess ──────────────────────────────────────────────────────────────

async def assess_node(state: CoachingState) -> dict:
    result: PronunciationResult = await assess_pronunciation_async(
        audio_path=state["audio_path"],
        target_word=state["target_word"],
    )
    return {
        "current_result": result.to_llm_context(),
        "done": False,      # Reset each attempt so prior pass/scaffold state doesn't block
        "passed": False,
    }


# ── Node: Evaluate ────────────────────────────────────────────────────────────

async def evaluate_node(state: CoachingState) -> dict:
    result  = state["current_result"]
    passed  = result["passed"]
    history = state.get("attempt_history", []) + [{
        "attempt": state["attempt_number"],
        **result,
    }]
    return {
        "passed":          passed,
        "attempt_history": history,
        "done":            passed,
    }


def evaluate_router(state: CoachingState) -> str:
    if state["passed"]:
        return "celebrate"
    if state["attempt_number"] >= MAX_ATTEMPTS:
        return "scaffold"
    return "generate_feedback"


# ── Node: Generate Feedback ───────────────────────────────────────────────────

FEEDBACK_SYSTEM_PROMPT = """You are a warm, encouraging English pronunciation coach for children aged 6–12.
Give a short (2-3 sentences), friendly, specific tip to help the child improve.

Rules:
- NEVER say "wrong" or "incorrect" — say "almost!" or "so close!"
- Focus on ONE fix only — the single worst-scoring phoneme.
- Use simple language a young child understands. No IPA symbols.
- Be enthusiastic. End with a push to try again.
- On attempt 2+, acknowledge their effort ("You're getting better!")
- 50 words maximum."""

async def generate_feedback_node(state: CoachingState) -> dict:
    result  = state["current_result"]
    attempt = state["attempt_number"]

    # Pull previous feedback so the LLM doesn't repeat itself
    prev_feedbacks = [a.get("feedback_given", "") for a in state.get("attempt_history", [])]
    prev_text = "\n".join(f"- {f}" for f in prev_feedbacks if f) or "None yet"

    user_message = f"""
Word: "{state['target_word']}"
Child's native language: {state['native_language']}
Attempt number: {attempt}
Overall score: {result['overall_score']}/100
Error type: {result['error_type']}
Worst phoneme: /{result['worst_phoneme']}/ (score: {result['phoneme_scores'].get(result['worst_phoneme'], '?')}/100)
All phoneme scores: {result['phoneme_scores']}
Previous feedback already given:
{prev_text}

Write a new, encouraging feedback message. Do not repeat what was said before.
"""

    messages = [
        SystemMessage(content=FEEDBACK_SYSTEM_PROMPT),
        HumanMessage(content=user_message),
    ]

    response = await llm.ainvoke(messages)
    feedback = response.content.strip()

    return {
        "feedback":       feedback,
        "attempt_number": attempt + 1,
    }


# ── Node: Celebrate ───────────────────────────────────────────────────────────

async def celebrate_node(state: CoachingState) -> dict:
    attempt = state["attempt_number"]

    if attempt == 1:
        msg = f"🌟 Amazing! You said \"{state['target_word']}\" perfectly!"
    elif attempt <= 3:
        msg = f"🎉 You got it! Great job not giving up — you nailed \"{state['target_word']}\"!"
    else:
        msg = f"🏆 YES!! You did it! That took real hard work and you never quit — that's a superstar!"

    return {"feedback": msg, "passed": True, "done": True}


# ── Node: Scaffold ────────────────────────────────────────────────────────────

async def scaffold_node(state: CoachingState) -> dict:
    """
    Called after MAX_ATTEMPTS failures.
    Shifts strategy: stop asking them to retry cold, instead offer an audio model.
    The 'done: True' signals the frontend to show a 'Listen and repeat' UI.
    """
    worst = state["current_result"].get("worst_phoneme", "")
    msg = (
        f"You're doing such a great job trying! "
        f"The tricky part is the '/{worst}/' sound. "
        f"Listen to how I say it slowly, then copy me! 🎧"
    )
    return {"feedback": msg, "done": True}


# ── Node: Update State ────────────────────────────────────────────────────────

async def update_state_node(state: CoachingState) -> dict:
    """
    Persist attempt data. Wire up your DB calls here.
    Redis already handles LangGraph state — this is for YOUR analytics DB.
    """
    # TODO: await db.save_attempt(state["child_id"], state["session_id"], state["current_result"])
    # TODO: await db.update_phoneme_profile(state["child_id"], state["current_result"]["phoneme_scores"])
    return {}


# ── Build the Graph ───────────────────────────────────────────────────────────

def _build_graph(checkpointer=None) -> StateGraph:
    graph = StateGraph(CoachingState)

    graph.add_node("assess",            assess_node)
    graph.add_node("evaluate",          evaluate_node)
    graph.add_node("generate_feedback", generate_feedback_node)
    graph.add_node("celebrate",         celebrate_node)
    graph.add_node("scaffold",          scaffold_node)
    graph.add_node("update_state",      update_state_node)

    graph.set_entry_point("assess")

    graph.add_edge("assess",            "evaluate")
    graph.add_edge("generate_feedback", "update_state")
    graph.add_edge("update_state",      END)
    graph.add_edge("celebrate",         END)
    graph.add_edge("scaffold",          END)

    graph.add_conditional_edges(
        "evaluate",
        evaluate_router,
        {
            "celebrate":         "celebrate",
            "generate_feedback": "generate_feedback",
            "scaffold":          "scaffold",
        }
    )

    return graph.compile(checkpointer=checkpointer)


# ── Redis-backed Graph (used in production via FastAPI) ───────────────────────

async def get_graph_with_redis():
    """
    Returns (graph, saver) tuple.
    The saver is an async context manager — main.py's lifespan
    must enter and exit it to keep the Redis connection alive.
    """
    saver = AsyncRedisSaver.from_conn_string(REDIS_URL)
    await saver.__aenter__()
    await saver.asetup()
    return _build_graph(checkpointer=saver), saver


# ── In-memory Graph (used for local CLI testing without Redis) ────────────────

def get_graph_local():
    """No Redis required — state lives in memory. For testing only."""
    from langgraph.checkpoint.memory import MemorySaver
    return _build_graph(checkpointer=MemorySaver())


# ── Quick CLI Test (no Redis needed) ─────────────────────────────────────────

if __name__ == "__main__":
    import sys

    audio_file  = sys.argv[1] if len(sys.argv) > 1 else "test.wav"
    target_word = sys.argv[2] if len(sys.argv) > 2 else "rabbit"
    native_lang = sys.argv[3] if len(sys.argv) > 3 else "Spanish"

    initial_state = {
        "child_id":        "test_child",
        "native_language": native_lang,
        "target_word":     target_word,
        "session_id":      "test_session_001",
        "attempt_number":  1,
        "audio_path":      audio_file,
        "current_result":  None,
        "attempt_history": [],
        "feedback":        "",
        "passed":          False,
        "done":            False,
    }

    graph = get_graph_local()

    # thread_id is how LangGraph checkpointer identifies this session
    config = {"configurable": {"thread_id": initial_state["session_id"]}}

    result = asyncio.run(graph.ainvoke(initial_state, config=config))

    print(f"\n{'='*50}")
    print(f"Word:     {result['target_word']}")
    print(f"Attempt:  {result['attempt_number'] - 1}")
    print(f"Passed:   {result['passed']}")
    print(f"Score:    {result['current_result']['overall_score']:.1f}")
    print(f"Feedback: {result['feedback']}")
    print(f"{'='*50}\n")