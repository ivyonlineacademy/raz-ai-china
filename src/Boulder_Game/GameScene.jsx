import React, { useState, useEffect, useRef } from "react";
// import data from "./ExampleBook1.json";

export default function GameScene() {
  // Get data from database
  const [gameData, setGameData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [currentIndex, setCurrentIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [message, setMessage] = useState("");
  const [isJumping, setIsJumping] = useState(false);
  const [boulderPosition, setBoulderPosition] = useState(-100);
  const [boulderRotation, setBoulderRotation] = useState(0);
  const [showSplash, setShowSplash] = useState(true);
  const [userInput, setUserInput] = useState("");
  const [gameState, setGameState] = useState("prompt");
  const [canJump, setCanJump] = useState(false);
  const [showRetry, setShowRetry] = useState(false);

  const sceneRef = useRef(null);
  const gameLoopRef = useRef(null);
  const successTriggeredRef = useRef(false);
  
  // fetch data from backend
  useEffect(() => {
    fetch("http://localhost:8000/api/v1/exercises/books?book_title=Hermit%20Crabs")
      .then((res) => {
        if (!res.ok) throw new Error("Network error");
        return res.json();
      })
      .then((json) => {
        setGameData(json);
        setLoading(false);
      })
      .catch((err) => {
        console.error(err);
        setError("Failed to load game data");
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    document.body.classList.add("game-mode");
    const root = document.getElementById("root");
    if (root) root.classList.add("game-mode");
    return () => {
      document.body.classList.remove("game-mode");
      if (root) root.classList.remove("game-mode");
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setShowSplash(false), 1500);
    return () => clearTimeout(timer);
  }, []);

  
  useEffect(() => {
    if (gameState === "running") {
      setShowRetry(false);
      setMessage("Press SPACE to jump!");
      successTriggeredRef.current = false;

      gameLoopRef.current = setInterval(() => {
        setBoulderPosition((prev) => {
          const newPos = prev + 20;
          const charPos = 750;
          const boulderWidth = 50;

          if (
            newPos >= charPos - boulderWidth &&
            newPos <= charPos + boulderWidth
          ) {
            if (!isJumping) {
              clearInterval(gameLoopRef.current);
              handleGameOver();
            }
          }

          if (newPos > 1300 && !successTriggeredRef.current) {
            successTriggeredRef.current = true;
            clearInterval(gameLoopRef.current);
            handleSuccess();
            return newPos;
          }

          setBoulderRotation((r) => r + 20);
          return newPos;
        });
      }, 50);
    }

    return () => clearInterval(gameLoopRef.current);
  }, [gameState, isJumping]);
  
  // Wait for data to load
  if (loading) {
    return (
      <div className="flex items-center justify-center w-screen h-screen bg-sky-100">
        <p className="text-xl text-blue-900">Loading game...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center w-screen h-screen bg-red-100">
        <p className="text-xl text-red-900">{error}</p>
      </div>
    );
  }

  // Get exercise/questions/answers from backend data
  const exercise = gameData?.items[0].exercises[0] || null;
  const questions = exercise?.payload?.items || [];
  const answers = exercise?.answers || {};

  // Submit answer
  const handleSubmit = () => {
    const currentQuestion = questions[currentIndex];
    const placeholder = currentQuestion.placeholder;
    const correctAnswer = answers[placeholder];

    if (userInput.trim().toLowerCase() === correctAnswer.toLowerCase()) {
      setMessage("Correct! Get ready!");
      setCanJump(true);
      setGameState("running");
      setBoulderPosition(-100);
      setTimeout(() => sceneRef.current?.focus(), 300);
    } else {
      handleGameOver();
    }
  };

  // This is for jumps
  const handleKeyPress = (e) => {
    const isInputField =
      e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA";
    if (isInputField) return;

    if (e.code === "Space") e.preventDefault();

    if (e.code === "Space" && gameState === "running" && canJump) {
      setIsJumping(true);
      setMessage("Jump!");

      setTimeout(() => setIsJumping(false), 600);
      setCanJump(false);
      setTimeout(() => setCanJump(true), 400);
    }
  };

  //  Success
  const handleSuccess = () => {
    setMessage("Nice jump!");
    setCanJump(false);
    setIsJumping(false);
    setBoulderPosition(-100);

    setTimeout(() => {
      setScore((prev) => prev + 1);
    }, 300);

    setTimeout(() => {
      nextQuestion();
    }, 2000);
  };

  const handleGameOver = () => {
    clearInterval(gameLoopRef.current);
    setGameState("over");
    setMessage("Game Over!");
    setCanJump(false);
    setShowRetry(true);
  };

  const handleRetry = () => {
    setScore(0);
    setMessage("");
    setUserInput("");
    setBoulderPosition(-100);
    setIsJumping(false);
    setShowRetry(false);
    setCurrentIndex(0);
    setGameState("prompt");
    setCanJump(false);
  };

  const nextQuestion = () => {
    setCurrentIndex((prev) => {
      const next = prev + 1;
      if (next < questions.length) {
        setGameState("prompt");
        setMessage("");
        setUserInput("");
        setBoulderPosition(-100);
        setIsJumping(false);
        setCanJump(false);
      } else {
        setGameState("finished");
        setMessage("");
      }
      return next;
    });
  };

  const currentQuestion =
    currentIndex < questions.length ? questions[currentIndex] : null;

  return (
    <div
      ref={sceneRef}
      tabIndex={0}
      autoFocus
      onKeyDown={handleKeyPress}
      className="relative flex items-center justify-center w-screen h-screen overflow-hidden 
                 bg-gradient-to-br from-sky-300 via-sky-200 to-white"
    >
      {/* Sun */}
      <div className="absolute top-16 right-32 w-48 h-48 bg-gradient-to-br from-yellow-300 to-orange-200 rounded-full shadow-[0_0_60px_20px_rgba(255,220,100,0.5)] animate-pulse-slow z-0"></div>

      {/* Title */}
      <div className="absolute top-8 left-1/2 transform -translate-x-1/2 z-40">
        <h1 className="text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 via-orange-300 to-yellow-200 drop-shadow-lg tracking-wide">
          Boulder Game
        </h1>
      </div>

      {/* Clouds */}
      <div className="absolute top-10 left-10 w-32 h-8 bg-white/60 rounded-full blur-sm animate-[float_20s_linear_infinite]"></div>
      <div className="absolute top-20 right-20 w-40 h-10 bg-white/70 rounded-full blur-sm animate-[float_25s_linear_infinite_reverse]"></div>

      {/* Game Box */}
      <div className="relative w-[1500px] h-[800px] rounded-3xl overflow-hidden shadow-2xl outline-none flex items-end justify-center
                      bg-gradient-to-br from-sky-200 via-blue-200 to-sky-100 border border-white/20">

        {/*  Trees inside gamebox */}
        <div className="absolute bottom-28 left-40 w-10 h-40 bg-amber-900 rounded-full z-5">
          <div className="absolute -top-16 left-1/2 transform -translate-x-1/2 w-32 h-32 bg-green-600 rounded-full shadow-lg"></div>
        </div>

        <div className="absolute bottom-28 right-60 w-10 h-36 bg-amber-900 rounded-full z-5">
          <div className="absolute -top-14 left-1/2 transform -translate-x-1/2 w-28 h-28 bg-green-500 rounded-full shadow-md"></div>
        </div>

        <div className="absolute bottom-28 left-[600px] w-8 h-32 bg-amber-800 rounded-full z-5">
          <div className="absolute -top-12 left-1/2 transform -translate-x-1/2 w-24 h-24 bg-green-700 rounded-full shadow"></div>
        </div>

        {/* 🌿 Hill */}
        <div className="absolute bottom-28 left-0 w-full h-36 bg-gradient-to-t from-green-700 to-green-500 rounded-t-[100px] shadow-2xl z-10"></div>

        {/* 🌱 Ground */}
        <div className="absolute bottom-0 left-0 w-full h-28 bg-gradient-to-t from-green-800 to-green-600 shadow-inner z-20"></div>

        {/* 🧩 Question */}
        {gameState === "prompt" && currentQuestion && (
          <div className="absolute top-52 left-1/2 transform -translate-x-1/2 text-center z-40">
            <p className="text-blue-800 text-xl font-semibold mb-3 drop-shadow-md">
              {currentQuestion.sentence_parts[0]}
              <span className="text-yellow-500">____</span>
              {currentQuestion.sentence_parts[1]}
            </p>
            <div className="flex justify-center gap-2">
              <input
                type="text"
                value={userInput}
                onChange={(e) => setUserInput(e.target.value)}
                className="px-4 py-2 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-yellow-400"
                placeholder="Type the missing word..."
              />
              <button
                onClick={handleSubmit}
                className="bg-yellow-400 hover:bg-yellow-500 text-black font-bold px-4 py-2 rounded-lg transition"
              >
                Submit
              </button>
            </div>
          </div>
        )}

        {/* Character */}
        {gameState !== "over" && (
          <div
            className={`absolute bottom-28 left-1/2 transform -translate-x-1/2 w-14 h-14 z-30 transition-all duration-300 ${
              isJumping ? "-translate-y-20 scale-110" : ""
            }`}
          >
            <div className="w-full h-full bg-gradient-to-br from-red-500 to-red-600 rounded-md shadow-lg transform rotate-45 border-2 border-red-300 animate-pulse"></div>
          </div>
        )}

        {/* Boulder */}
        {gameState === "running" && (
          <div
            className="absolute bottom-28 w-16 h-16 z-30 transition-transform duration-75"
            style={{
              left: `${boulderPosition}px`,
              transform: `rotate(${boulderRotation}deg)`,
            }}
          >
            <div className="relative w-full h-full bg-gradient-to-br from-gray-800 via-gray-700 to-gray-600 rounded-full shadow-2xl border-2 border-gray-500 overflow-hidden"></div>
          </div>
        )}

        {/* Score */}
        <div className="absolute top-8 left-8 z-40 bg-white/40 backdrop-blur-sm rounded-xl px-4 py-2 border border-white/20 shadow-lg">
          <div className="text-2xl font-bold text-yellow-600 drop-shadow">
            Score: {score}
          </div>
        </div>

        {/*  Message */}
        {message && (
          <div className="absolute top-1/4 left-1/2 transform -translate-x-1/2 z-40 animate-bounce">
            <div className="bg-yellow-300 text-black font-bold px-6 py-3 rounded-full shadow-2xl border-2 border-white/50">
              {message}
            </div>
          </div>
        )}

        {/*  Retry */}
        {showRetry && gameState === "over" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center z-50 bg-black/40 backdrop-blur-sm">
            <h2 className="text-5xl font-bold text-red-400 mb-6 drop-shadow-lg">
              Game Over!
            </h2>
            <button
              onClick={handleRetry}
              className="bg-yellow-400 hover:bg-yellow-500 text-black font-bold px-6 py-3 rounded-lg transition text-xl shadow-lg"
            >
              Retry
            </button>
          </div>
        )}

        {/*  Finished */}
        {gameState === "finished" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center z-50 bg-black/40 backdrop-blur-sm">
            <h2 className="text-5xl font-bold text-green-300 mb-4 drop-shadow-lg">
              🎉 Congratulations! You finished the game!
            </h2>
            <p className="text-white text-xl mb-6">Final Score: {score}</p>
            <button
              onClick={handleRetry}
              className="bg-yellow-400 hover:bg-yellow-500 text-black font-bold px-6 py-3 rounded-lg transition text-xl shadow-lg"
            >
              Play Again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
