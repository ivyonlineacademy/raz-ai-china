// src/games/Pronunciation_Game/components/WordObstacleGame.jsx
import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { level1Words } from "../data/level1Words";
import "../PronunciationGame.css";

// player (dinosaur for now ig) sprite
import dinoSprite from "../assets/player-sprite.png";

const MAX_LIVES = 3;

const RUN_DISTANCE = 800;     // distance to run
const RUN_DURATION = 2;       // speed to run

const ROCK_X = 310;           // dino reaches the rock
const JUMP_APEX_X = 390;      // peak of the jump, above the rock
const LAND_X = 470;           // where the dino lands after the rock

const JUMP_HEIGHT = 80;       // how high the jump is (pixels up)
const API_BASE = import.meta.env.VITE_AI_LOGIC_API_BASE || "http://localhost:8000";
const DEFAULT_CHILD_ID = "pronunciation-game";

export default function WordObstacleGame() {
  const [lives, setLives] = useState(MAX_LIVES);
  const [currentIndex, setCurrentIndex] = useState(0);

  // UI/game status
  // states:
  // "ready" | "listening" | "correct" | "incorrect" | "level-complete" | "game-over"
  const [status, setStatus] = useState("ready");

  // animation state (separate so visuals don't fight with status) (currently disabled due to poor sprites)
  const [isRunning, setIsRunning] = useState(false);

  const [recognizedText, setRecognizedText] = useState("");
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState("");
  const [score, setScore] = useState(null);

  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const stopTimeoutRef = useRef(null);
  const sessionIdRef = useRef(null);
  const feedbackAudioRef = useRef(null);
  const feedbackAudioUrlRef = useRef(null);
  const currentWord = level1Words[currentIndex]?.word || "";

  useEffect(() => {
    setRecognizedText("");
    setFeedback("");
    setScore(null);
    sessionIdRef.current = null;

    let cancelled = false;

    async function createSession() {
      try {
        const formData = new FormData();
        formData.append("child_id", DEFAULT_CHILD_ID);

        const res = await fetch(`${API_BASE}/session/new`, {
          method: "POST",
          body: formData,
        });

        if (!res.ok) {
          throw new Error("Could not create a pronunciation session.");
        }

        const data = await res.json();
        if (!cancelled) {
          sessionIdRef.current = data.session_id;
        }
      } catch (err) {
        if (!cancelled) {
          console.error("Session setup failed:", err);
          setError("The pronunciation API is unavailable right now.");
        }
      }
    }

    if (currentWord) {
      createSession();
    }

    return () => {
      cancelled = true;
    };
  }, [currentWord]);

  useEffect(() => {
    return () => {
      cleanupRecording();
      cleanupFeedbackAudio();
    };
  }, []);

  function cleanupRecording() {
    if (stopTimeoutRef.current) {
      clearTimeout(stopTimeoutRef.current);
      stopTimeoutRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }

    mediaRecorderRef.current = null;
  }

  function cleanupFeedbackAudio() {
    if (feedbackAudioRef.current) {
      feedbackAudioRef.current.pause();
      feedbackAudioRef.current = null;
    }

    if (feedbackAudioUrlRef.current) {
      URL.revokeObjectURL(feedbackAudioUrlRef.current);
      feedbackAudioUrlRef.current = null;
    }
  }

  async function speakFeedback(text) {
    if (!text) return;

    cleanupFeedbackAudio();

    try {
      const res = await fetch(`${API_BASE}/tts?text=${encodeURIComponent(text)}`);
      if (!res.ok) {
        throw new Error("Could not generate feedback audio.");
      }

      const audioBlob = await res.blob();
      const audioUrl = URL.createObjectURL(audioBlob);
      const audio = new Audio(audioUrl);

      feedbackAudioUrlRef.current = audioUrl;
      feedbackAudioRef.current = audio;

      audio.onended = () => {
        cleanupFeedbackAudio();
      };

      await audio.play();
    } catch (err) {
      console.error("TTS playback failed:", err);
    }
  }

  async function ensureSessionId() {
    if (sessionIdRef.current) return sessionIdRef.current;

    const formData = new FormData();
    formData.append("child_id", DEFAULT_CHILD_ID);

    const res = await fetch(`${API_BASE}/session/new`, {
      method: "POST",
      body: formData,
    });

    if (!res.ok) {
      throw new Error("Could not create a pronunciation session.");
    }

    const data = await res.json();
    sessionIdRef.current = data.session_id;
    return data.session_id;
  }

  async function submitPronunciation(audioBlob) {
    const sessionId = await ensureSessionId();
    const formData = new FormData();
    formData.append("audio", audioBlob, "pronunciation.webm");
    formData.append("child_id", DEFAULT_CHILD_ID);
    formData.append("target_word", currentWord);
    formData.append("session_id", sessionId);
    formData.append("native_language", "Unknown");

    const res = await fetch(`${API_BASE}/assess`, {
      method: "POST",
      body: formData,
    });

    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok) {
      throw new Error(data?.detail || "Pronunciation assessment failed.");
    }

    setRecognizedText(currentWord);
    setFeedback(data.feedback || "");
    setScore(typeof data.score === "number" ? data.score : null);

    if (data.feedback) {
      speakFeedback(data.feedback);
    }

    if (data.passed) {
      handleCorrect();
    } else {
      handleIncorrect();
    }
  }

  async function startListening() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(
        "Audio recording is not supported in this browser. Try Chrome or Safari with microphone access enabled."
      );
      return;
    }

    if (status === "listening") return;

    try {
      setError(null);
      setFeedback("");
      setScore(null);
      setRecognizedText("");

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);

      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.onstart = () => {
        setStatus("listening");
      };

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = (event) => {
        console.error("Recording error:", event);
        setError("The microphone recording failed. Try again.");
        setStatus("ready");
        cleanupRecording();
      };

      recorder.onstop = async () => {
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });

        cleanupRecording();

        if (!blob.size) {
          setError("I didn’t hear anything. Try speaking a bit louder.");
          setStatus("ready");
          return;
        }

        try {
          await submitPronunciation(blob);
        } catch (err) {
          console.error("Assessment failed:", err);
          setError(err.message || "The pronunciation API request failed.");
          setStatus("ready");
        }
      };

      recorder.start();
      stopTimeoutRef.current = setTimeout(() => {
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      }, 2500);
    } catch (err) {
      console.error("Error starting recording:", err);
      setError("The microphone is not ready yet. Check permissions and try again.");
      setStatus("ready");
      cleanupRecording();
    }
  }

  function handleCorrect() {
    setIsRunning(true);
    setStatus("correct");

    // wait for the run animation to finish before moving on to next word
    setTimeout(() => {
      setIsRunning(false);

      if (currentIndex === level1Words.length - 1) {
        setStatus("level-complete");
      } else {
        setCurrentIndex((i) => i + 1);
        setStatus("ready");
      }
    }, RUN_DURATION * 1000 + 100);
  }

  function handleIncorrect() {
    setStatus("incorrect");
    setLives((prev) => {
      const nextLives = prev - 1;
      if (nextLives <= 0) {
        setStatus("game-over");
      } else {
        const nextIndex = Math.floor(Math.random() * level1Words.length);
        setTimeout(() => setStatus("ready"), 700);
        setCurrentIndex(nextIndex);
      }
      return nextLives;
    });
  }

  function resetGame() {
    cleanupRecording();
    cleanupFeedbackAudio();
    sessionIdRef.current = null;
    setLives(MAX_LIVES);
    setCurrentIndex(0);
    setStatus("ready");
    setIsRunning(false);
    setRecognizedText("");
    setError(null);
    setFeedback("");
    setScore(null);
  }

  const canPlay = status === "ready" || status === "incorrect";

  return (
    <div className="pronunciation-game-root">
      <div className="pronunciation-game-card">
        {/* Word + controls (unless game over / complete) */}
        {status !== "game-over" && status !== "level-complete" && (
          <>
            <p className="pg-progress">
              Word {currentIndex + 1} of {level1Words.length}
            </p>
            <h2 className="pg-title">Please say:</h2>
            <div className="pg-word">{currentWord}</div>

            <button
              className="pg-mic-button"
              onClick={startListening}
              disabled={!canPlay}
            >
              {status === "listening" ? "Listening..." : "🎤 Tap to record"}
            </button>
          </>
        )}

        {/* Feedback */}
        {recognizedText && (
          <p className="pg-feedback">
            Attempt recorded for: <strong>{recognizedText}</strong>
          </p>
        )}
        {score !== null && (
          <p className="pg-feedback">
            Score: <strong>{score}</strong>
          </p>
        )}
        {feedback && <p className="pg-feedback">{feedback}</p>}
        {error && <p className="pg-error">{error}</p>}

        {status === "correct" && (
          <p className="pg-status pg-success">Nice job! ✅</p>
        )}
        {status === "incorrect" && (
          <p className="pg-status pg-fail">Oops, try another word! ❌</p>
        )}

        {/* End screens */}
        {status === "game-over" && (
          <div className="pg-end-screen">
            <h2>Game over!</h2>
            <button onClick={resetGame}>Play again</button>
          </div>
        )}

        {status === "level-complete" && (
          <div className="pg-end-screen">
            <h2>Level complete!</h2>
            <button onClick={resetGame}>Play again</button>
          </div>
        )}

        {/* Scene */}
        <div className="pg-scene">
          {/* Ground strip */}
          <div className="pg-ground" />

          {/* Player */}
          <motion.div
            className="pg-player"
            animate={
              isRunning
                ? {
                    // x: run → reach rock → apex → land → run to flag
                    x: [0, ROCK_X, JUMP_APEX_X, LAND_X, RUN_DISTANCE],
                    // y: flat → flat → up → down → flat
                    y: [0, 0, -JUMP_HEIGHT, 0, 0],
                  }
                : { x: 0, y: 0 }
            }
            transition={
              isRunning
                ? {
                    duration: RUN_DURATION,
                    times: [0, 0.35, 0.5, 0.65, 1], // % of the animation when each keyframe happens
                    ease: "linear",
                    type: "tween",
                  }
                : {
                    duration: 0.01, // instant snap back to start (smoothing currently disabled but is possible)
                  }
            }
          >
            <div
              className={
                "pg-player-sprite " + (isRunning ? "run" : "idle")
              }
              style={{ backgroundImage: `url(${dinoSprite})` }}
            />
          </motion.div>

          {/* Rock */}
          <div className="pg-obstacle">
            🪨
          </div>

          {/* Finish flag */}
          <div className="pg-finish">
            🏁
          </div>
        </div>

        {/* Lives under the scene */}
        <div className="pg-lives-bottom">
          {Array.from({ length: MAX_LIVES }).map((_, i) => (
            <span
              key={i}
              className={i < lives ? "pg-life full" : "pg-life"}
            >
              ❤️
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
