import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { supabase } from "../supabaseClient";

const GREEN_DARK = "#065F46";
const GREEN_MID  = "#059669";

export default function StudentDashboard() {
  const { studentSession, studentLogout } = useAuth();
  const navigate = useNavigate();
  const [quizResults, setQuizResults] = useState([]);
  const [loading, setLoading]         = useState(true);

  useEffect(() => {
    async function loadResults() {
      if (!studentSession?.id) { setLoading(false); return; }
      
      // Get quiz results
      const { data: results } = await supabase
        .from("quiz_results")
        .select("book_id, correct_count, total_questions")
        .eq("named_student_id", studentSession.id)
        .order("book_id");

      if (!results || results.length === 0) {
        setQuizResults([]);
        setLoading(false);
        return;
      }

      // Get book details separately
      const bookIds = [...new Set(results.map(r => r.book_id))];
      const { data: books } = await supabase
        .from("books")
        .select("id, title, raz_level")
        .in("id", bookIds);

      const booksMap = {};
      (books || []).forEach(b => { booksMap[b.id] = b; });

      const merged = results.map(r => ({
        ...r,
        books: booksMap[r.book_id] || null
      }));

      setQuizResults(merged);
      setLoading(false);
    }
    loadResults();
  }, [studentSession]);

  const pct = (r) => r.total_questions
    ? Math.round((r.correct_count / r.total_questions) * 100) : 0;

  const scoreColor = (p) => p >= 80 ? GREEN_MID : p >= 50 ? "#D97706" : "#DC2626";

  const totalCorrect = quizResults.reduce((a, r) => a + r.correct_count, 0);
  const totalQ       = quizResults.reduce((a, r) => a + r.total_questions, 0);
  const avgPct       = totalQ ? Math.round((totalCorrect / totalQ) * 100) : null;

  const handleLogout = () => { studentLogout(); navigate("/login"); };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fredoka+One&family=Nunito:wght@400;600;700;800&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'Nunito', sans-serif; }

        .sd-shell {
          min-height: 100vh;
          background: linear-gradient(180deg, #D1FAE5 0%, #A7F3D0 100%);
          font-family: 'Nunito', sans-serif;
        }

        .sd-nav {
          background: ${GREEN_DARK};
          padding: 0 24px;
          height: 70px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          position: sticky; top: 0; z-index: 50;
        }

        .sd-brand { font-family: 'Fredoka One', cursive; font-size: 20px; color: #fff; cursor: pointer; }

        .sd-nav-right { display: flex; align-items: center; gap: 16px; }

        .sd-greeting {
          font-size: 14px; font-weight: 700; color: #D1FAE5;
          background: rgba(255,255,255,0.12);
          padding: 6px 14px; border-radius: 20px;
        }

        .sd-signout {
          padding: 7px 16px; border-radius: 20px; border: none;
          background: #6EE7B7; color: ${GREEN_DARK};
          font-weight: 700; font-size: 13px; cursor: pointer;
          font-family: 'Nunito', sans-serif;
          transition: opacity 0.15s;
        }
        .sd-signout:hover { opacity: 0.85; }

        .sd-body {
          max-width: 900px;
          margin: 0 auto;
          padding: 32px 20px 48px;
        }

        .sd-welcome {
          font-size: 30px;
          font-weight: 800;
          color: ${GREEN_DARK};
          margin-bottom: 6px;
        }

        .sd-welcome-sub {
          font-size: 15px;
          color: #047857;
          font-weight: 600;
          margin-bottom: 32px;
        }

        /* Quick actions */
        .sd-actions {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
          gap: 16px;
          margin-bottom: 36px;
        }

        .sd-action-card {
          background: #fff;
          border-radius: 20px;
          padding: 24px 20px;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 10px;
          cursor: pointer;
          box-shadow: 0 4px 16px rgba(6,95,70,0.1);
          border: 2.5px solid transparent;
          transition: all 0.2s;
        }
        .sd-action-card:hover {
          border-color: ${GREEN_MID};
          transform: translateY(-3px);
          box-shadow: 0 10px 28px rgba(6,95,70,0.16);
        }

        .sd-action-icon { font-size: 32px; }
        .sd-action-label { font-size: 16px; font-weight: 800; color: ${GREEN_DARK}; }
        .sd-action-desc  { font-size: 12px; font-weight: 600; color: #6B7280; }

        /* Stats */
        .sd-stats {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
          gap: 14px;
          margin-bottom: 32px;
        }

        .sd-stat {
          background: #fff;
          border-radius: 16px;
          padding: 18px 16px;
          box-shadow: 0 2px 10px rgba(6,95,70,0.08);
        }

        .sd-stat-label { font-size: 11px; font-weight: 700; color: #9CA3AF; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 6px; }
        .sd-stat-value { font-size: 28px; font-weight: 800; color: ${GREEN_DARK}; }

        /* Quiz history */
        .sd-section-title {
          font-size: 17px; font-weight: 800; color: ${GREEN_DARK};
          margin-bottom: 14px;
        }

        .sd-quiz-row {
          background: #fff;
          border-radius: 14px;
          padding: 14px 18px;
          display: grid;
          grid-template-columns: 1fr auto auto;
          align-items: center;
          gap: 16px;
          margin-bottom: 10px;
          box-shadow: 0 2px 8px rgba(6,95,70,0.07);
          cursor: pointer;
          transition: transform 0.15s, box-shadow 0.15s;
        }
        .sd-quiz-row:hover { transform: translateX(4px); box-shadow: 0 4px 16px rgba(6,95,70,0.12); }

        .sd-bar-bg { height: 6px; border-radius: 99px; background: #E5E7EB; margin-top: 5px; overflow: hidden; }
        .sd-bar-fill { height: 100%; border-radius: 99px; transition: width 0.5s ease; }

        .sd-empty { text-align: center; padding: 40px 20px; color: #9CA3AF; font-size: 15px; font-weight: 600; }
      `}</style>

      <div className="sd-shell">
        {/* Nav */}
        <nav className="sd-nav">
          <span className="sd-brand" onClick={() => navigate("/")}>📚 IvyRead</span>
          <div className="sd-nav-right">
            <span className="sd-greeting">Hi, {studentSession?.name} 👋</span>
            <button className="sd-signout" onClick={handleLogout}>Sign Out</button>
          </div>
        </nav>

        <div className="sd-body">
          <h1 className="sd-welcome">Welcome back, {studentSession?.name}! 🌟</h1>
          <p className="sd-welcome-sub">Ready to keep reading and learning today?</p>

          {/* Quick actions */}
          <div className="sd-actions">
            <div className="sd-action-card" onClick={() => navigate("/books")}>
              <span className="sd-action-icon">📖</span>
              <span className="sd-action-label">Read Books</span>
              <span className="sd-action-desc">Continue your reading journey</span>
            </div>
            <div className="sd-action-card" onClick={() => navigate("/game")}>
              <span className="sd-action-icon">🪨</span>
              <span className="sd-action-label">Play Game</span>
              <span className="sd-action-desc">Practice while you play</span>
            </div>
            <div className="sd-action-card" onClick={() => navigate("/pronunciation-game")}>
              <span className="sd-action-icon">🎙️</span>
              <span className="sd-action-label">Pronunciation</span>
              <span className="sd-action-desc">Practice speaking out loud</span>
            </div>
          </div>

          {/* Stats */}
          {!loading && quizResults.length > 0 && (
            <>
              <div className="sd-stats">
                <div className="sd-stat">
                  <div className="sd-stat-label">Quizzes done</div>
                  <div className="sd-stat-value">{quizResults.length}</div>
                </div>
                <div className="sd-stat">
                  <div className="sd-stat-label">Overall score</div>
                  <div className="sd-stat-value" style={{ color: scoreColor(avgPct) }}>{avgPct}%</div>
                </div>
                <div className="sd-stat">
                  <div className="sd-stat-label">Correct answers</div>
                  <div className="sd-stat-value">{totalCorrect}/{totalQ}</div>
                </div>
              </div>

              {/* Quiz history */}
              <div className="sd-section-title">📊 Quiz History</div>
              {quizResults.map((r, i) => {
                const p = pct(r);
                return (
                  <div key={i} className="sd-quiz-row" onClick={() => navigate(`/quiz/${r.book_id}`)}>
                    <div>
                      <div style={{ fontWeight: 700, color: GREEN_DARK, fontSize: 14 }}>
                        {r.books?.title || `Book #${r.book_id}`}
                      </div>
                      <div style={{ fontSize: 12, color: "#9CA3AF", marginTop: 2 }}>
                        Level {(r.books?.raz_level || "?").toUpperCase()}
                      </div>
                      <div className="sd-bar-bg">
                        <div className="sd-bar-fill" style={{ width: `${p}%`, background: scoreColor(p) }} />
                      </div>
                    </div>
                    <div style={{ fontSize: 13, color: "#9CA3AF", whiteSpace: "nowrap" }}>
                      {r.correct_count}/{r.total_questions}
                    </div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: scoreColor(p), minWidth: 48, textAlign: "right" }}>
                      {p}%
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {!loading && quizResults.length === 0 && (
            <div className="sd-empty">
              No quiz results yet — try a book and take a quiz! 📚
            </div>
          )}
        </div>
      </div>
    </>
  );
}