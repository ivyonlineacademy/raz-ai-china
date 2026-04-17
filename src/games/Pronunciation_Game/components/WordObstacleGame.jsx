// src/games/Pronunciation_Game/components/WordObstacleGame.jsx
import React, { useRef, useState, useEffect } from "react";
import { motion } from "framer-motion";
import { level1Words } from "../data/level1Words";
import { useAuth } from "../../../context/AuthContext";
import "../PronunciationGame.css";

const MAX_LIVES = 3;
const RUN_DISTANCE = 800;     // distance to run
const RUN_DURATION = 2;       // speed to run

const ROCK_X = 310;           // dino reaches the rock
const JUMP_APEX_X = 390;      // peak of the jump, above the rock
const LAND_X = 470;           // where the dino lands after the rock

const JUMP_HEIGHT = 80;       // how high the jump is (pixels up)

const API_BASE_URL = import.meta.env.VITE_AI_API_URL ?? "http://localhost:8000";

export default function WordObstacleGame() {
  const auth = useAuth();
  const childId = auth?.studentSession?.id || "guest_player";

  const [lives, setLives] = useState(MAX_LIVES);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [sessionId, setSessionId] = useState(null);

  const [status, setStatus] = useState("ready");
  const [isRunning, setIsRunning] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [worstPhoneme, setWorstPhoneme] = useState(null);
  const [score, setScore] = useState(null);
  const [error, setError] = useState(null);

  const mediaRecorderRef = useRef(null);
  const audioModelRef = useRef(new Audio());
  const currentWord = level1Words[currentIndex]?.word || "";

  const canPlay = (status === "ready" || status === "incorrect") && !isRecording && !isRunning;

  useEffect(() => {
    if (currentWord && status === "ready") {
      createNewSession();
    }
  }, [currentIndex]);

  async function createNewSession() {
    try {
      const formData = new FormData();
      formData.append("child_id", childId);
      const res = await fetch(`${API_BASE_URL}/session/new`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      setSessionId(data.session_id);
      setFeedback("");
      setWorstPhoneme(null);
      setScore(null);
    } catch (err) {
      console.error("Failed to start session:", err);
      setError("Server connection lost.");
    }
  }

  async function playModelAudio() {
    if (!currentWord) return;
    try {
      const url = `${API_BASE_URL}/tts?text=${encodeURIComponent(currentWord)}`;
      audioModelRef.current.src = url;
      await audioModelRef.current.play();
    } catch (err) {
      console.error("TTS failed:", err);
    }
  }

  async function startRecording() {
    if (!canPlay) return;
    try {
      setError(null);
      setStatus("listening");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      const chunks = [];
      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunks.push(event.data);
      };
      mediaRecorder.onstop = async () => {
        setIsRecording(false);
        setStatus("grading");
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunks, { type: "audio/webm" });
        await sendAudioForGrading(blob);
      };
      mediaRecorderRef.current = mediaRecorder;
      setIsRecording(true);
      mediaRecorder.start();
      setTimeout(() => {
        if (mediaRecorder.state !== "inactive") mediaRecorder.stop();
      }, 2500);
    } catch (err) {
      setError("Microphone access denied.");
      setStatus("ready");
    }
  }

  async function sendAudioForGrading(audioBlob) {
    try {
      const formData = new FormData();
      formData.append("audio", audioBlob, "recording.webm");
      formData.append("child_id", childId);
      formData.append("target_word", currentWord);
      formData.append("session_id", sessionId);
      const res = await fetch(`${API_BASE_URL}/assess`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) throw new Error("Assessment failed.");
      const data = await res.json();
      setFeedback(data.feedback);
      setScore(data.score);
      setWorstPhoneme(data.worst_phoneme);
      if (data.passed) {
        handleCorrect();
      } else {
        if (data.done) {
          handleMaxAttempts();
        } else {
          handleIncorrect();
        }
      }
    } catch (err) {
      setError("Could not grade your voice. Try again!");
      setStatus("ready");
    }
  }

  function handleCorrect() {
    setIsRunning(true);
    setStatus("correct");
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
    setTimeout(() => setStatus("ready"), 1500);
  }

  function handleMaxAttempts() {
    setStatus("incorrect");
    setLives((prev) => {
      const nextLives = prev - 1;
      if (nextLives <= 0) {
        setStatus("game-over");
      } else {
        setTimeout(() => {
          if (currentIndex < level1Words.length - 1) {
            setCurrentIndex((i) => i + 1);
            setStatus("ready");
          } else {
            setStatus("level-complete");
          }
        }, 3000);
      }
      return nextLives;
    });
  }

  function resetGame() {
    setLives(MAX_LIVES);
    setCurrentIndex(0);
    setStatus("ready");
    setIsRunning(false);
    setFeedback("");
    setError(null);
  }

  return (
    <div className="pronunciation-game-root">
      <div className="pronunciation-game-card">
        {status !== "game-over" && status !== "level-complete" && (
          <>
            <p className="pg-progress">
              Word {currentIndex + 1} of {level1Words.length}
            </p>
            <h2 className="pg-title">Can you say...</h2>
            <div className="pg-word-container">
               <div className="pg-word">{currentWord}</div>
               <button className="pg-listen-btn" onClick={playModelAudio} title="Hear word">🔊</button>
            </div>
            <div className="pg-controls">
              <button
                className={`pg-mic-button ${isRecording ? "active" : ""}`}
                onClick={startRecording}
                disabled={!canPlay}
              >
                {isRecording ? "Listening..." : status === "grading" ? "Analyzing..." : "🎤 Push to Talk"}
              </button>
            </div>
          </>
        )}
        {feedback && status !== "game-over" && status !== "level-complete" && (
          <div className={`pg-feedback-box ${status === "correct" ? "success" : "retry"}`}>
            <p><strong>Coach:</strong> {feedback}</p>
            {worstPhoneme && status !== "correct" && (
              <p className="pg-hint">Focus on the <span>/{worstPhoneme}/</span> sound!</p>
            )}
            {score !== null && <p className="pg-score-mini">Score: {score}%</p>}
          </div>
        )}
        {error && <p className="pg-error">{error}</p>}
        <div className="pg-scene">
          <div className="pg-ground" />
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
                ? { duration: RUN_DURATION, times: [0, 0.35, 0.5, 0.65, 1], ease: "linear", type: "tween" }
                : { duration: 0.01 }
            }
          >
            <div style={{ fontSize: '40px' }}>🦖</div>
          </motion.div>
          <div className="pg-obstacle">🪨</div>
          <div className="pg-finish">🏁</div>
        </div>
        {status === "game-over" && (
          <div className="pg-end-screen">
            <h2>Oh no! You're out of lives.</h2>
            <p>Great practice today, keep it up!</p>
            <button className="pg-reset-btn" onClick={resetGame}>Try Again</button>
          </div>
        )}
        {status === "level-complete" && (
          <div className="pg-end-screen">
            <h2>🏆 Rockstar!</h2>
            <p>You finished all the words. Amazing work!</p>
            <button className="pg-reset-btn" onClick={resetGame}>Play Again</button>
          </div>
        )}
        <div className="pg-footer">
          <div className="pg-lives-bottom">
            {Array.from({ length: MAX_LIVES }).map((_, i) => (
              <span key={i} className={i < lives ? "pg-life full" : "pg-life"}>❤️</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
