import React, { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { useAuth } from "../context/AuthContext";

/* ─── shared design tokens ─── */
const GREEN_DARK  = "#065F46";
const GREEN_MID   = "#059669";
const GREEN_LIGHT = "#6EE7B7";
const GREEN_PALE  = "#D1FAE5";

export default function LoginPage() {
  const navigate  = useNavigate();
  const location  = useLocation();
  const { studentLogin } = useAuth();

  const from = location.state?.from?.pathname || null;

  // "picker" | "parent" | "student"
  const [view, setView]       = useState("picker");
  const [error, setError]     = useState("");
  const [loading, setLoading] = useState(false);

  // Parent fields
  const [email, setEmail]     = useState("");
  const [password, setPassword] = useState("");

  // Student fields
  const [sName, setSName]   = useState("");
  const [sDay,  setSDay]    = useState("");
  const [sMon,  setSMon]    = useState("");
  const [sYear, setSYear]   = useState("");

  /* ── Parent login ── */
  const handleParentLogin = async (e) => {
    e.preventDefault();
    setError(""); setLoading(true);
    
    const { error: authErr } = await supabase.auth.signInWithPassword({ email, password });
    
    if (authErr) { 
      setError(authErr.message); 
      setLoading(false); 
      return; 
    }
    
    navigate(from || "/parent", { replace: true });
  };

  /* ── Student login ── */
  const handleStudentLogin = async (e) => {
    e.preventDefault();
    setError(""); setLoading(true);
    if (!sDay || !sMon || !sYear || sYear.length !== 4) {
      setError("Please enter a valid full birthday."); setLoading(false); return;
    }
    // format as YYYY-MM-DD for Postgres date column
    const birthday = `${sYear}-${String(sMon).padStart(2,"0")}-${String(sDay).padStart(2,"0")}`;
    try {
      await studentLogin(sName, birthday);
      navigate(from || "/student-dashboard", { replace: true });
    } catch (err) {
      setError(err.message || "Something went wrong.");
    }
    setLoading(false);
  };

  const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fredoka+One&family=Nunito:wght@400;600;700;800&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        .lp-shell {
          min-height: 100vh;
          background: linear-gradient(180deg, #D1FAE5 0%, #A7F3D0 100%);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 24px;
          font-family: 'Nunito', sans-serif;
        }

        .lp-logo {
          font-family: 'Fredoka One', cursive;
          font-size: 28px;
          color: ${GREEN_DARK};
          margin-bottom: 28px;
          letter-spacing: 0.5px;
          cursor: pointer;
        }

        /* ── Picker ── */
        .lp-picker {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 16px;
          width: 100%;
          max-width: 480px;
        }

        .lp-picker-title {
          font-size: 26px;
          font-weight: 800;
          color: ${GREEN_DARK};
          text-align: center;
          margin-bottom: 8px;
        }

        .lp-picker-sub {
          font-size: 15px;
          color: #047857;
          text-align: center;
          margin-bottom: 12px;
        }

        .lp-role-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 16px;
          width: 100%;
        }

        .lp-role-card {
          background: #fff;
          border: 3px solid transparent;
          border-radius: 24px;
          padding: 36px 20px 28px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
          cursor: pointer;
          transition: all 0.2s cubic-bezier(.34,1.56,.64,1);
          box-shadow: 0 4px 20px rgba(6,95,70,0.1);
          user-select: none;
        }
        .lp-role-card:hover {
          border-color: ${GREEN_MID};
          transform: translateY(-4px);
          box-shadow: 0 12px 32px rgba(6,95,70,0.18);
        }
        .lp-role-card:active { transform: scale(0.97); }

        .lp-role-emoji { font-size: 52px; line-height: 1; }
        .lp-role-label {
          font-size: 18px;
          font-weight: 800;
          color: ${GREEN_DARK};
        }
        .lp-role-desc {
          font-size: 12px;
          color: #059669;
          text-align: center;
          font-weight: 600;
          line-height: 1.4;
        }

        /* ── Form card ── */
        .lp-card {
          background: #fff;
          border-radius: 24px;
          padding: 36px 36px 32px;
          width: 100%;
          max-width: 420px;
          box-shadow: 0 8px 40px rgba(6,95,70,0.13);
          animation: popUp 0.35s cubic-bezier(.34,1.56,.64,1);
        }
        @keyframes popUp {
          from { opacity: 0; transform: translateY(20px) scale(0.96); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }

        .lp-back {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 13px;
          font-weight: 700;
          color: #059669;
          cursor: pointer;
          margin-bottom: 20px;
          width: fit-content;
          transition: opacity 0.15s;
        }
        .lp-back:hover { opacity: 0.7; }

        .lp-card-title {
          font-size: 22px;
          font-weight: 800;
          color: ${GREEN_DARK};
          margin-bottom: 4px;
        }
        .lp-card-sub {
          font-size: 13px;
          color: #6B7280;
          margin-bottom: 24px;
          font-weight: 600;
        }

        .lp-field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; }
        .lp-label {
          font-size: 11px; font-weight: 700; color: #6B7280;
          text-transform: uppercase; letter-spacing: 0.7px;
        }
        .lp-input {
          width: 100%; padding: 12px 14px; border-radius: 12px;
          border: 2px solid #E5E7EB; background: #F9FAFB;
          color: #111; font-size: 15px;
          font-family: 'Nunito', sans-serif; outline: none;
          transition: border-color 0.2s, background 0.2s;
        }
        .lp-input:focus { border-color: ${GREEN_MID}; background: #fff; }

        /* Birthday row */
        .lp-bday-row { display: grid; grid-template-columns: 56px 1fr 80px; gap: 8px; }
        .lp-select {
          width: 100%; padding: 12px 10px; border-radius: 12px;
          border: 2px solid #E5E7EB; background: #F9FAFB;
          color: #111; font-size: 14px;
          font-family: 'Nunito', sans-serif; outline: none;
          cursor: pointer; transition: border-color 0.2s;
        }
        .lp-select:focus { border-color: ${GREEN_MID}; }

        .lp-error {
          background: #FEF2F2; border: 1.5px solid #FCA5A5;
          border-radius: 10px; padding: 10px 14px;
          font-size: 13px; color: #B91C1C; font-weight: 600;
          margin-bottom: 14px;
        }

        .lp-btn {
          width: 100%; padding: 14px; border-radius: 14px; border: none;
          background: ${GREEN_DARK}; color: #fff;
          font-size: 16px; font-weight: 800;
          font-family: 'Nunito', sans-serif; cursor: pointer;
          transition: background 0.2s, transform 0.15s;
          box-shadow: 0 4px 16px rgba(6,95,70,0.3);
          margin-top: 4px;
        }
        .lp-btn:hover:not(:disabled) { background: ${GREEN_MID}; transform: translateY(-1px); }
        .lp-btn:disabled { opacity: 0.55; cursor: not-allowed; }

        .lp-footer {
          text-align: center; margin-top: 20px;
          font-size: 13px; color: #6B7280; font-weight: 600;
        }
        .lp-link { color: ${GREEN_MID}; cursor: pointer; font-weight: 700; }
        .lp-link:hover { text-decoration: underline; }

        @media (max-width: 480px) {
          .lp-role-grid { grid-template-columns: 1fr; }
          .lp-card { padding: 28px 20px 24px; }
        }
      `}</style>

      <div className="lp-shell">
        <div className="lp-logo" onClick={() => navigate("/")}>📚 IvyRead</div>

        {/* ── Role Picker ── */}
        {view === "picker" && (
          <div className="lp-picker">
            <h1 className="lp-picker-title">Welcome back!</h1>
            <p className="lp-picker-sub">Who's using IvyRead today?</p>
            <div className="lp-role-grid">
              <div className="lp-role-card" onClick={() => { setView("student"); setError(""); }}>
                <span className="lp-role-emoji">🎓</span>
                <span className="lp-role-label">I'm a Student</span>
                <span className="lp-role-desc">Enter your name and birthday to continue</span>
              </div>
              <div className="lp-role-card" onClick={() => { setView("parent"); setError(""); }}>
                <span className="lp-role-emoji">🧑‍🏫</span>
                <span className="lp-role-label">I'm a Teacher</span>
                <span className="lp-role-desc">Sign in with your email and password</span>
              </div>
            </div>
            <div className="lp-footer">
              New parent?{" "}
              <span className="lp-link" onClick={() => navigate("/register")}>Create an account</span>
            </div>
          </div>
        )}

        {/* ── Student Form ── */}
        {view === "student" && (
          <div className="lp-card">
            <div className="lp-back" onClick={() => { setView("picker"); setError(""); }}>
              ← Back
            </div>
            <h2 className="lp-card-title">Hi there! 👋</h2>
            <p className="lp-card-sub">Enter your name and birthday to continue</p>

            <form onSubmit={handleStudentLogin}>
              {error && <div className="lp-error">⚠ {error}</div>}

              <div className="lp-field">
                <label className="lp-label">Your Name</label>
                <input
                  className="lp-input"
                  placeholder="e.g. Emma"
                  value={sName}
                  onChange={(e) => setSName(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div className="lp-field">
                <label className="lp-label">Birthday</label>
                <div className="lp-bday-row">
                  <input
                    className="lp-input"
                    placeholder="DD"
                    value={sDay}
                    onChange={(e) => setSDay(e.target.value.replace(/\D/g,"").slice(0,2))}
                    required
                    maxLength={2}
                    style={{ textAlign: "center" }}
                  />
                  <select
                    className="lp-select"
                    value={sMon}
                    onChange={(e) => setSMon(e.target.value)}
                    required
                  >
                    <option value="">Month</option>
                    {MONTHS.map((m, i) => (
                      <option key={m} value={String(i + 1).padStart(2, "0")}>{m}</option>
                    ))}
                  </select>
                  <input
                    className="lp-input"
                    placeholder="YYYY"
                    value={sYear}
                    onChange={(e) => setSYear(e.target.value.replace(/\D/g,"").slice(0,4))}
                    required
                    maxLength={4}
                    style={{ textAlign: "center" }}
                  />
                </div>
              </div>

              <button className="lp-btn" type="submit" disabled={loading}>
                {loading ? "Finding you…" : "Let's go! 🚀"}
              </button>
            </form>
          </div>
        )}

        {/* ── Parent Form ── */}
        {view === "parent" && (
          <div className="lp-card">
            <div className="lp-back" onClick={() => { setView("picker"); setError(""); }}>
              ← Back
            </div>
            <h2 className="lp-card-title">Teacher Sign In</h2>
            <p className="lp-card-sub">Welcome back — sign in to manage your students</p>

            <form onSubmit={handleParentLogin}>
              {error && <div className="lp-error">⚠ {error}</div>}

              <div className="lp-field">
                <label className="lp-label">Email</label>
                <input
                  className="lp-input"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                />
              </div>

              <div className="lp-field">
                <label className="lp-label">Password</label>
                <input
                  className="lp-input"
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                />
              </div>

              <button className="lp-btn" type="submit" disabled={loading}>
                {loading ? "Signing in…" : "Sign In"}
              </button>
            </form>

            <div className="lp-footer">
              No account yet?{" "}
              <span className="lp-link" onClick={() => navigate("/register")}>Create one</span>
            </div>
          </div>
        )}
      </div>
    </>
  );
}