/*
TODO:
- Integrate a more accurate speech recognition service (Should be provided by Ahmed) for better pronunciation grading.
- Improve the player sprite animations with higher quality art assets.
- Implement more detailed logic for pronunciation scoring to determine passing criteria.
- Add sound effects and background music to enhance the gaming experience.
- Figure out how to work in specific user data for personalized word lists and different levels.
*/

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

function getSpeechRecognition() {
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  return SpeechRecognition ? new SpeechRecognition() : null;
}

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

  const recognitionRef = useRef(null);
  const currentWord = level1Words[currentIndex]?.word || "";

  // Setup Web Speech API

  // THIS IS A SIMPLE INITIAL SETUP USING THE BUILT IN MICROPHONE RECOGNITION.
  // WE SHOULD CONSIDER USING SOMETHING MORE ACCURATE (being covered by Ahmed's API?)
  useEffect(() => {
    const rec = getSpeechRecognition();
    console.log("SpeechRecognition instance:", rec);

    if (!rec) {
      setError(
        "Speech recognition is not supported in this browser. Try Chrome on desktop or Android."
      );
      return;
    }

    rec.lang = "en-US";
    rec.continuous = false;
    rec.interimResults = false;

    rec.onstart = () => {
      setStatus("listening");
      setRecognizedText("");
      setError(null);
    };

    rec.onerror = (event) => {
      console.error("Speech error", event);

      let msg = "I couldn't hear that. Try again.";
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        msg = "Please allow microphone access in your browser settings.";
      } else if (event.error === "no-speech") {
        msg = "I didn’t hear anything. Try speaking a bit louder.";
      } else if (event.error === "aborted") {
        msg = "Listening was interrupted. Tap the mic to try again.";
      }

      setError(msg);
      setStatus("ready");
    };

    rec.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((r) => r[0].transcript)
        .join(" ")
        .trim()
        .toLowerCase();

      setRecognizedText(transcript);
      checkPronunciation(transcript);
    };

    rec.onend = () => {
      setStatus((prev) => (prev === "listening" ? "ready" : prev));
    };

    recognitionRef.current = rec;

    return () => {
      rec.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function startListening() {
    const rec = recognitionRef.current;

    if (!rec) {
      setError(
        "Speech recognition is not available in this browser right now. Make sure you're using Chrome and microphone access is allowed."
      );
      return;
    }

    if (status === "listening") return;

    try {
      setError(null);
      rec.start();
    } catch (err) {
      console.error("Error starting recognition:", err);
      setError("The microphone is not ready yet. Wait a moment and tap again.");
    }
  }

    // THIS IS WHERE WE CONNECT AHMEDS SPEECH GRADING API - good luck soldier
    // for now its just a simple string comparison so it can be very inaccurate
    // gonna have to implement some more detailed logic in order to help determine
    // how good of a score is needed for a word to be considered passing.
  function checkPronunciation(transcript) {
    const target = currentWord.toLowerCase();

    const isMatch =
      transcript === target ||
      transcript.replace(/[^\w]/g, "") === target.replace(/[^\w]/g, "");

    if (isMatch) {
      handleCorrect();
    } else {
      handleIncorrect();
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
    setLives(MAX_LIVES);
    setCurrentIndex(0);
    setStatus("ready");
    setIsRunning(false);
    setRecognizedText("");
    setError(null);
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
              {status === "listening" ? "Listening..." : "🎤 Tap to speak"}
            </button>
          </>
        )}

        {/* Feedback */}
        {recognizedText && (
          <p className="pg-feedback">
            You said: <strong>{recognizedText}</strong>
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
