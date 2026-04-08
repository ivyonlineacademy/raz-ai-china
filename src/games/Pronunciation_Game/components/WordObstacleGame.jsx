/*
TODO:
- Wire this up to Ahmed's pronunciation grading API in production.
- Improve the player sprite animations with higher quality art assets.
- Tune the scoring threshold for "correct" vs "try again".
- Add sound effects and background music to enhance the gaming experience.
- Figure out how to work in specific user data for personalized word lists and levels.
*/

// src/games/Pronunciation_Game/components/WordObstacleGame.jsx
import React, { useRef, useState } from "react";
import { motion } from "framer-motion";
import { level1Words } from "../data/level1Words";
import "../PronunciationGame.css";

import dinoSprite from "../assets/player-sprite.png";

const MAX_LIVES = 3;
const RUN_DISTANCE = 800;     // distance to run
const RUN_DURATION = 2;       // speed to run

const ROCK_X = 310;           // dino reaches the rock
const JUMP_APEX_X = 390;      // peak of the jump, above the rock
const LAND_X = 470;           // where the dino lands after the rock

const JUMP_HEIGHT = 80;       // how high the jump is (pixels up)
const PASS_THRESHOLD = 75;    // TODO: tune this once grading is live

// Backend endpoint to grade pronunciation.
// In dev, you can override this with Vite env:
//   VITE_PRONUNCIATION_API_URL=http://localhost:8000/api/v1/pronunciation/grade
const PRONUNCIATION_API_URL =
  import.meta.env.VITE_PRONUNCIATION_API_URL ??
  "http://localhost:8000/api/v1/pronunciation/grade";

console.log("🎯 Using pronunciation API:", PRONUNCIATION_API_URL);

export default function WordObstacleGame() {
  const [lives, setLives] = useState(MAX_LIVES);
  const [currentIndex, setCurrentIndex] = useState(0);

  // "ready" | "listening" | "grading" | "correct" | "incorrect" | "level-complete" | "game-over"
  const [status, setStatus] = useState("ready");

  // animation state
  const [isRunning, setIsRunning] = useState(false);

  // recording / backend feedback
  const [isRecording, setIsRecording] = useState(false);
  const [feedbackScript, setFeedbackScript] = useState("");
  const [error, setError] = useState(null);

  const mediaRecorderRef = useRef(null);
  const currentWord = level1Words[currentIndex]?.word || "";

  const canPlay = (status === "ready" || status === "incorrect") && !isRecording;

  // 👉 Start recording audio from the mic, then send it to the backend
  async function startRecording() {
    if (!canPlay) return;

    if (!navigator.mediaDevices || !window.MediaRecorder) {
      setError("Your browser doesn't support audio recording.");
      return;
    }

    try {
      setError(null);
      setFeedbackScript("");
      setStatus("listening");

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      const chunks = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunks.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        setIsRecording(false);
        setStatus("grading");

        // stop mic tracks
        stream.getTracks().forEach((track) => track.stop());

        const blob = new Blob(chunks, { type: "audio/webm" });
        await sendAudioForGrading(blob);
      };

      mediaRecorderRef.current = mediaRecorder;
      setIsRecording(true);
      mediaRecorder.start();

      // auto-stop after ~2 seconds
      setTimeout(() => {
        if (mediaRecorder.state !== "inactive") {
          mediaRecorder.stop();
        }
      }, 2000);
    } catch (err) {
      console.error("Error starting recording:", err);
      setError("Unable to access microphone. Check your browser permissions.");
      setStatus("ready");
    }
  }

  // 👉 Send audio + word to backend grader
  async function sendAudioForGrading(audioBlob) {
    try {
      const formData = new FormData();
      formData.append("word", currentWord);
      // 🔴 THIS WAS "audio" BEFORE – must match `audio_file` in FastAPI
      formData.append("audio_file", audioBlob, "recording.webm");

      const res = await fetch(PRONUNCIATION_API_URL, {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        let detail = "Failed to grade pronunciation.";
        try {
          const errData = await res.json();
          if (errData.detail) detail = errData.detail;
          console.error("Grader error payload:", errData);
        } catch {
          // ignore JSON parse error
        }
        throw new Error(detail);
      }

      const data = await res.json();
      const score = data.score ?? 0;
      const script = data.script ?? "";

      setFeedbackScript(script || "");
      console.log("Pronunciation result:", { score, script });

      if (score >= PASS_THRESHOLD) {
        handleCorrect();
      } else {
        setError(`Let's try again! (Score: ${score})`);
        handleIncorrect();
      }
    } catch (err) {
      console.error("Error grading pronunciation:", err);
      setError(err.message || "Something went wrong while grading.");
      setStatus("ready");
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
        setFeedbackScript("");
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
    setLives(MAX_LIVES);
    setCurrentIndex(0);
    setStatus("ready");
    setIsRunning(false);
    setFeedbackScript("");
    setError(null);
  }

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
              onClick={startRecording}
              disabled={!canPlay}
            >
              {isRecording || status === "listening"
                ? "Recording..."
                : status === "grading"
                ? "Grading..."
                : "🎤 Tap to speak (for demo)"}
            </button>
          </>
        )}

        {/* Feedback from backend */}
        {feedbackScript &&
          status !== "game-over" &&
          status !== "level-complete" && (
            <p className="pg-feedback">
              <strong>Coach tip:</strong> {feedbackScript}
            </p>
          )}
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
                    x: [0, ROCK_X, JUMP_APEX_X, LAND_X, RUN_DISTANCE],
                    y: [0, 0, -JUMP_HEIGHT, 0, 0],
                  }
                : { x: 0, y: 0 }
            }
            transition={
              isRunning
                ? {
                    duration: RUN_DURATION,
                    times: [0, 0.35, 0.5, 0.65, 1],
                    ease: "linear",
                    type: "tween",
                  }
                : {
                    duration: 0.01,
                  }
            }
          >
            <div
              className={"pg-player-sprite " + (isRunning ? "run" : "idle")}
              style={{ backgroundImage: `url(${dinoSprite})` }}
            />
          </motion.div>

          {/* Rock */}
          <div className="pg-obstacle">🪨</div>

          {/* Finish flag */}
          <div className="pg-finish">🏁</div>
        </div>

        {/* Lives under the scene */}
        <div className="pg-lives-bottom">
          {Array.from({ length: MAX_LIVES }).map((_, i) => (
            <span key={i} className={i < lives ? "pg-life full" : "pg-life"}>
              ❤️
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
