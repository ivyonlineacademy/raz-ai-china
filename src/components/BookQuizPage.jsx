import React, { useEffect, useState, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";

const API_BASE = "http://localhost:8000/api/v1";

const OPTION_THEMES = [
  { bg: "#E63946", icon: "▲" },
  { bg: "#2196F3", icon: "◆" },
  { bg: "#FF9800", icon: "●" },
  { bg: "#4CAF50", icon: "■" },
];

export default function BookQuizPage() {
  const { bookId } = useParams();
  const navigate = useNavigate();

  const [questions, setQuestions] = useState([]);
  const [current, setCurrent] = useState(0);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const [selected, setSelected] = useState(null);
  const [isCorrect, setIsCorrect] = useState(null);
  const [timeLeft, setTimeLeft] = useState(20);
  const [timerActive, setTimerActive] = useState(false);
  const [streak, setStreak] = useState(0);
  const [showStreak, setShowStreak] = useState(false);
  const [answers, setAnswers] = useState([]);
  const timerRef = useRef(null);
  const scoreRef = useRef(0);
  const answersRef = useRef([]);

  useEffect(() => {
    fetch(`${API_BASE}/quiz/${bookId}`)
      .then((res) => res.json())
      .then((data) => { setQuestions(data.questions); setTimerActive(true); });
  }, [bookId]);

  useEffect(() => {
    if (!timerActive || selected !== null) return;
    if (timeLeft <= 0) { handleAnswer(null); return; }
    timerRef.current = setTimeout(() => setTimeLeft((t) => t - 1), 1000);
    return () => clearTimeout(timerRef.current);
  }, [timeLeft, timerActive, selected]);

  const handleAnswer = (choice) => {
    if (selected !== null) return;
    clearTimeout(timerRef.current);
    setTimerActive(false);
    setSelected(choice);

    const q = questions[current];
    const correct = choice !== null && choice === q.correct_answer;
    setIsCorrect(correct);

    const newEntry = { question: q.prompt, chosen: choice, correct: q.correct_answer, wasCorrect: correct };
    const newAnswers = [...answersRef.current, newEntry];
    answersRef.current = newAnswers;
    setAnswers(newAnswers);

    if (correct) {
      const newScore = scoreRef.current + 1;
      scoreRef.current = newScore;
      setScore(newScore);
      const newStreak = streak + 1;
      setStreak(newStreak);
      if (newStreak >= 2) setShowStreak(true);
    } else {
      setStreak(0);
    }

    setTimeout(() => {
      setShowStreak(false);
      if (current + 1 < questions.length) {
        setCurrent((c) => c + 1);
        setSelected(null);
        setIsCorrect(null);
        setTimeLeft(20);
        setTimerActive(true);
      } else {
        setFinished(true);
        submitScore(scoreRef.current, newAnswers.length);
      }
    }, 1800);
  };

  const submitScore = async (finalScore, total) => {
    await fetch(`${API_BASE}/quiz/submit-score`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ student_id: -1, book_id: parseInt(bookId), correct_count: finalScore, total_questions: total }),
    });
  };

  const timerPct = (timeLeft / 20) * 100;
  const timerColor = timeLeft > 10 ? "#4CAF50" : timeLeft > 5 ? "#FF9800" : "#E63946";

  // Loading Page
  if (!questions.length) return (
    <div style={{ minHeight: "100vh", background: "#0f0c29", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 20, fontFamily: "Nunito, sans-serif" }}>
      <div style={{ width: 52, height: 52, border: "5px solid rgba(255,255,255,0.1)", borderTop: "5px solid #667eea", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
      <div style={{ color: "#fff", fontSize: 20, fontWeight: 700, letterSpacing: 1 }}>Loading Quiz…</div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );

  // Quiz Results
  if (finished) {
    const pct = Math.round((scoreRef.current / questions.length) * 100);
    const emoji = pct === 100 ? "🏆" : pct >= 70 ? "⭐" : pct >= 40 ? "👍" : "📚";
    const msg = pct === 100 ? "Perfect Score!" : pct >= 70 ? "Great Job!" : pct >= 40 ? "Good Effort!" : "Keep Practicing!";

    return (
      <>
        <style>{`
          @keyframes popIn { from { transform: scale(0.6); opacity: 0; } to { transform: scale(1); opacity: 1; } }
          .results-screen {
            min-height: 100vh;
            background: linear-gradient(160deg, #0f0c29 0%, #302b63 50%, #24243e 100%);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 24px;
            font-family: Nunito, sans-serif;
          }
          .results-card {
            background: rgba(255,255,255,0.06);
            border: 1px solid rgba(255,255,255,0.12);
            backdrop-filter: blur(20px);
            border-radius: 24px;
            padding: 40px 36px;
            width: 100%;
            max-width: 680px;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 16px;
            box-shadow: 0 20px 60px rgba(0,0,0,0.4);
            animation: popIn 0.4s cubic-bezier(.34,1.56,.64,1);
          }
          .review-list { width: 100%; display: flex; flex-direction: column; gap: 8px; max-height: 40vh; overflow-y: auto; }
          .review-row { display: flex; gap: 10px; align-items: flex-start; background: rgba(255,255,255,0.06); border-radius: 10px; padding: 10px 14px; }
          @media (max-width: 480px) { .results-card { padding: 28px 18px; } }
        `}</style>
        <div className="results-screen">
          <div className="results-card">
            <div style={{ fontSize: 72, lineHeight: 1 }}>{emoji}</div>
            <h1 style={{ fontSize: 32, fontWeight: 900, color: "#fff", margin: 0 }}>{msg}</h1>
            <div style={{ width: 120, height: 120, borderRadius: "50%", background: "linear-gradient(135deg,#667eea,#764ba2)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 8px 32px rgba(102,126,234,0.5)" }}>
              <span style={{ fontSize: 44, fontWeight: 900, color: "#fff", lineHeight: 1 }}>{scoreRef.current}</span>
              <span style={{ fontSize: 15, color: "rgba(255,255,255,0.65)", fontWeight: 700 }}>/{questions.length}</span>
            </div>
            <div style={{ fontSize: 17, color: "rgba(255,255,255,0.55)", fontWeight: 700 }}>{pct}% correct</div>

            <div className="review-list">
              {answersRef.current.map((a, i) => (
                <div key={i} className="review-row" style={{ borderLeft: `4px solid ${a.wasCorrect ? "#4CAF50" : "#E63946"}` }}>
                  <span style={{ fontSize: 15, fontWeight: 800, color: a.wasCorrect ? "#4CAF50" : "#E63946", flexShrink: 0 }}>{a.wasCorrect ? "✓" : "✗"}</span>
                  <div>
                    <div style={{ fontSize: 13, color: "rgba(255,255,255,0.8)", fontWeight: 600 }}>Q{i + 1}: {a.question}</div>
                    {!a.wasCorrect && <div style={{ fontSize: 12, color: "#4CAF50", marginTop: 2, fontWeight: 700 }}>Correct answer: {a.correct}</div>}
                    {!a.wasCorrect && a.chosen && <div style={{ fontSize: 12, color: "#E63946", fontWeight: 600 }}>Your answer: {a.chosen}</div>}
                    {!a.wasCorrect && !a.chosen && <div style={{ fontSize: 12, color: "#FF9800", fontWeight: 600 }}>⏱ Time ran out</div>}
                  </div>
                </div>
              ))}
            </div>

            <button
              onClick={() => navigate("/books")}
              style={{ marginTop: 8, padding: "14px 44px", borderRadius: 50, border: "none", background: "linear-gradient(135deg,#667eea,#764ba2)", color: "#fff", fontSize: 16, fontWeight: 800, cursor: "pointer", boxShadow: "0 6px 24px rgba(102,126,234,0.45)", fontFamily: "Nunito, sans-serif" }}
            >Back to Books</button>
          </div>
        </div>
      </>
    );
  }

  // Quiz
  const q = questions[current];
  const progress = (current / questions.length) * 100;

  return (
    <>
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes popIn { from { transform: translateX(-50%) scale(0.7); opacity: 0; } to { transform: translateX(-50%) scale(1); opacity: 1; } }
        @keyframes fadeSlide { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }

        .quiz-shell {
          min-height: 100vh;
          background: linear-gradient(160deg, #0f0c29 0%, #302b63 50%, #24243e 100%);
          display: flex;
          flex-direction: column;
          align-items: center;
          font-family: Nunito, sans-serif;
          padding: 16px 16px 32px;
          box-sizing: border-box;
        }

        /* On bigger screens, centre a wider content column */
        .quiz-content {
          width: 100%;
          max-width: 900px;
          display: flex;
          flex-direction: column;
          flex: 1;
          gap: 0;
        }

        .quiz-topbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 0 6px;
        }

        .quiz-progress {
          width: 100%;
          height: 6px;
          background: rgba(255,255,255,0.1);
          border-radius: 99px;
          overflow: hidden;
          margin-bottom: 16px;
        }

        .quiz-progress-fill {
          height: 100%;
          background: linear-gradient(90deg, #667eea, #764ba2);
          border-radius: 99px;
          transition: width 0.6s ease;
        }

        .quiz-question-card {
          background: rgba(255,255,255,0.07);
          backdrop-filter: blur(12px);
          border: 1px solid rgba(255,255,255,0.1);
          border-radius: 20px;
          padding: 24px 28px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 14px;
          box-shadow: 0 8px 40px rgba(0,0,0,0.3);
          margin-bottom: 20px;
          animation: fadeSlide 0.3s ease;
        }

        .quiz-question-img {
          max-height: 220px;
          max-width: 100%;
          border-radius: 12px;
          object-fit: contain;
        }

        .quiz-question-text {
          font-size: clamp(18px, 3vw, 26px);
          font-weight: 800;
          color: #fff;
          text-align: center;
          line-height: 1.35;
        }

        /* 2-col grid on all screen sizes; stacks if very narrow */
        .quiz-options {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 14px;
          flex: 1;
        }

        .quiz-opt-btn {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: clamp(14px, 2.5vw, 22px) clamp(14px, 2.5vw, 24px);
          border-radius: 16px;
          border: none;
          color: #fff;
          font-size: clamp(15px, 2vw, 20px);
          font-weight: 700;
          font-family: Nunito, sans-serif;
          text-align: left;
          transition: transform 0.2s, opacity 0.3s, background 0.3s;
          box-shadow: 0 4px 20px rgba(0,0,0,0.3);
          cursor: pointer;
          min-height: clamp(60px, 8vh, 90px);
        }

        .quiz-opt-btn:hover:not(:disabled) { transform: translateY(-2px) scale(1.01); }

        .streak-banner {
          position: fixed;
          top: 72px;
          left: 50%;
          transform: translateX(-50%);
          background: linear-gradient(135deg, #FF9800, #FF5722);
          color: #fff;
          padding: 12px 36px;
          border-radius: 40px;
          font-size: 22px;
          font-weight: 800;
          z-index: 100;
          box-shadow: 0 8px 32px rgba(255,87,34,0.5);
          animation: popIn 0.3s cubic-bezier(.34,1.56,.64,1);
          white-space: nowrap;
        }

        /* Timer pill */
        .timer-wrap { position: relative; width: 68px; height: 68px; display: flex; align-items: center; justify-content: center; }

        @media (max-width: 480px) {
          .quiz-options { grid-template-columns: 1fr 1fr; gap: 10px; }
          .quiz-question-card { padding: 16px 14px; }
        }
      `}</style>

      <div className="quiz-shell">
        {showStreak && <div className="streak-banner">🔥 {streak} in a row!</div>}

        <div className="quiz-content">
          {/* Top bar */}
          <div className="quiz-topbar">
            <div style={{ background: "rgba(255,255,255,0.1)", borderRadius: 20, padding: "7px 16px", display: "flex", alignItems: "baseline", gap: 2 }}>
              <span style={{ fontSize: 22, fontWeight: 900, color: "#fff" }}>{current + 1}</span>
              <span style={{ fontSize: 14, color: "rgba(255,255,255,0.5)", fontWeight: 700 }}>/{questions.length}</span>
            </div>

            {/* Circular countdown */}
            <div className="timer-wrap">
              <svg width="68" height="68" style={{ transform: "rotate(-90deg)", position: "absolute" }}>
                <circle cx="34" cy="34" r="28" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="6" />
                <circle cx="34" cy="34" r="28" fill="none" stroke={timerColor} strokeWidth="6"
                  strokeDasharray={`${2 * Math.PI * 28}`}
                  strokeDashoffset={`${2 * Math.PI * 28 * (1 - timerPct / 100)}`}
                  style={{ transition: "stroke-dashoffset 0.9s linear, stroke 0.3s" }}
                />
              </svg>
              <span style={{ fontSize: 20, fontWeight: 900, color: timerColor, transition: "color 0.3s", zIndex: 1 }}>{timeLeft}</span>
            </div>

            <div style={{ background: "rgba(255,255,255,0.1)", borderRadius: 20, padding: "7px 16px", fontSize: 17, fontWeight: 800, color: "#FFD700", minWidth: 64, textAlign: "center" }}>
              ⭐ {score}
            </div>
          </div>

          {/* Progress */}
          <div className="quiz-progress">
            <div className="quiz-progress-fill" style={{ width: `${progress}%` }} />
          </div>

          {/* Question card */}
          <div className="quiz-question-card" key={current}>
            {q.image_url && <img src={q.image_url} alt="question" className="quiz-question-img" />}
            <div className="quiz-question-text">{q.prompt}</div>
          </div>

          {/* Options */}
          <div className="quiz-options">
            {q.options.map((opt, i) => {
              const theme = OPTION_THEMES[i % OPTION_THEMES.length];
              let bg = theme.bg;
              let scale = "scale(1)";
              let opacity = 1;

              if (selected !== null) {
                if (opt === q.correct_answer) { bg = "#4CAF50"; scale = "scale(1.03)"; }
                else if (opt === selected && !isCorrect) { bg = "#E63946"; scale = "scale(0.97)"; opacity = 0.7; }
                else { opacity = 0.35; }
              }

              return (
                <button key={i} className="quiz-opt-btn" onClick={() => handleAnswer(opt)} disabled={selected !== null}
                  style={{ background: bg, transform: scale, opacity, cursor: selected !== null ? "default" : "pointer" }}
                >
                  <span style={{ fontSize: 18, flexShrink: 0, opacity: 0.85 }}>{theme.icon}</span>
                  <span style={{ flex: 1, lineHeight: 1.3 }}>{opt}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}