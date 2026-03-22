// src/components/LoginPage.jsx
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";

const floatingShapes = [
  { emoji: "📖", top: "10%", left: "4%", size: 38, delay: "0s", duration: "6s" },
  { emoji: "⭐", top: "18%", right: "6%", size: 28, delay: "1s", duration: "5s" },
  { emoji: "🦉", top: "60%", left: "3%", size: 34, delay: "2s", duration: "7s" },
  { emoji: "🌟", top: "72%", right: "5%", size: 30, delay: "0.5s", duration: "6.5s" },
  { emoji: "🎓", top: "38%", left: "6%", size: 28, delay: "1.5s", duration: "5.5s" },
  { emoji: "🌈", top: "82%", left: "10%", size: 32, delay: "3s", duration: "8s" },
  { emoji: "✨", top: "28%", right: "4%", size: 24, delay: "2.5s", duration: "6s" },
  { emoji: "🍀", top: "88%", right: "9%", size: 28, delay: "1s", duration: "7s" },
];

export default function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("http://localhost:8000/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.detail || "Login failed");
        setLoading(false);
        return;
      }

      if (data.role === "student") navigate("/books");
      else if (data.role === "parent") navigate("/parent-dashboard");
      else navigate("/");
    } catch (err) {
      setError("Server error. Try again.");
      setLoading(false);
      console.error(err);
    }
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800;900&family=Fredoka+One&display=swap');

        .login-wrapper {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          font-family: 'Nunito', sans-serif;
          padding: 20px;
          position: relative;
          overflow: hidden;
        }

        .login-floating-emoji {
          position: fixed;
          pointer-events: none;
          user-select: none;
          animation: loginFloat var(--duration) ease-in-out infinite;
          animation-delay: var(--delay);
          opacity: 0.6;
          z-index: 0;
        }

        @keyframes loginFloat {
          0%, 100% { transform: translateY(0px) rotate(-5deg); }
          50% { transform: translateY(-18px) rotate(5deg); }
        }

        .login-card {
          background: rgba(255,255,255,0.95);
          backdrop-filter: blur(20px);
          border-radius: 32px;
          padding: 48px 44px;
          width: 100%;
          max-width: 440px;
          box-shadow: 0 24px 80px rgba(0,0,0,0.2), 0 4px 16px rgba(0,0,0,0.08);
          position: relative;
          z-index: 10;
          animation: cardIn 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) both;
        }

        @keyframes cardIn {
          from { opacity: 0; transform: translateY(40px) scale(0.95); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }

        .login-logo-area {
          text-align: center;
          margin-bottom: 24px;
        }

        .login-logo-icon {
          font-size: 56px;
          display: block;
          margin-bottom: 8px;
          animation: bounceIn 0.8s cubic-bezier(0.34, 1.56, 0.64, 1) 0.2s both;
        }

        @keyframes bounceIn {
          from { opacity: 0; transform: scale(0.3); }
          to { opacity: 1; transform: scale(1); }
        }

        .login-logo-title {
          font-family: 'Fredoka One', cursive;
          font-size: 34px;
          color: #065F46;
        }

        .login-logo-subtitle {
          font-size: 13px;
          color: #a855f7;
          font-weight: 800;
          margin-top: 4px;
          letter-spacing: 1.5px;
          text-transform: uppercase;
        }

        .login-fun-fact {
          background: #f5f3ff;
          border: 2px solid #ede9fe;
          border-radius: 14px;
          padding: 12px 16px;
          margin-bottom: 24px;
          font-size: 13px;
          color: #065F46;
          font-weight: 700;
          text-align: center;
        }

        .login-field-group { margin-bottom: 18px; }

        .login-field-label {
          display: block;
          font-size: 12px;
          font-weight: 800;
          color: #065F46;
          margin-bottom: 7px;
          text-transform: uppercase;
          letter-spacing: 1px;
        }

        .login-field-wrapper { position: relative; }

        .login-field-icon {
          position: absolute;
          left: 14px;
          top: 50%;
          transform: translateY(-50%);
          font-size: 17px;
          pointer-events: none;
        }

        .login-field-input {
          width: 100%;
          padding: 13px 14px 13px 44px;
          border-radius: 14px;
          border: 2px solid #ede9fe;
          font-family: 'Nunito', sans-serif;
          font-size: 15px;
          font-weight: 600;
          color: #1f2937;
          background: #faf5ff;
          outline: none;
          transition: all 0.2s ease;
        }

        .login-field-input:focus {
          border-color: #a855f7;
          background: white;
          box-shadow: 0 0 0 4px rgba(168,85,247,0.12);
        }

        .login-field-input::placeholder {
          color: #c4b5fd;
          font-weight: 600;
        }

        .login-submit-btn {
          width: 100%;
          padding: 15px;
          border-radius: 16px;
          border: none;
          background: linear-gradient(135deg, #065F46 0%, #059669 100%);
          color: white;
          font-family: 'Fredoka One', cursive;
          font-size: 20px;
          cursor: pointer;
          margin-top: 8px;
          transition: all 0.2s ease;
          box-shadow: 0 6px 20px rgba(6,95,70,0.3);
        }

        .login-submit-btn:hover:not(:disabled) {
          transform: translateY(-2px);
          box-shadow: 0 10px 28px rgba(6,95,70,0.4);
        }

        .login-submit-btn:disabled { opacity: 0.7; cursor: not-allowed; }

        .login-error {
          background: #fef2f2;
          border: 2px solid #fecaca;
          color: #dc2626;
          border-radius: 12px;
          padding: 10px 14px;
          font-size: 14px;
          font-weight: 700;
          margin-top: 12px;
          text-align: center;
          animation: shake 0.4s ease;
        }

        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-6px); }
          75% { transform: translateX(6px); }
        }

        .login-divider {
          display: flex;
          align-items: center;
          gap: 10px;
          margin: 22px 0;
          color: #d8b4fe;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 1px;
        }

        .login-divider::before, .login-divider::after {
          content: '';
          flex: 1;
          height: 2px;
          background: #ede9fe;
          border-radius: 2px;
        }

        .login-signup-link {
          text-align: center;
          font-size: 14px;
          color: #6b7280;
          font-weight: 600;
        }

        .login-signup-link span {
          color: #7c3aed;
          font-weight: 800;
          cursor: pointer;
          text-decoration: underline;
          text-decoration-style: dotted;
        }

        .login-signup-link span:hover { color: #a855f7; }
      `}</style>

      <div className="login-wrapper">
        {floatingShapes.map((s, i) => (
          <span
            key={i}
            className="login-floating-emoji"
            style={{
              top: s.top,
              left: s.left,
              right: s.right,
              fontSize: s.size,
              "--delay": s.delay,
              "--duration": s.duration,
            }}
          >
            {s.emoji}
          </span>
        ))}

        <div className="login-card">
          <div className="login-logo-area">
            <span className="login-logo-icon">📚</span>
            <div className="login-logo-title">IvyRead</div>
            <div className="login-logo-subtitle">Welcome back!</div>
          </div>

          <div className="login-fun-fact">
            🌟 Reading just 20 minutes a day exposes you to 1.8 million words a year!
          </div>

          <form onSubmit={handleLogin}>
            <div className="login-field-group">
              <label className="login-field-label">Email Address</label>
              <div className="login-field-wrapper">
                <span className="login-field-icon">✉️</span>
                <input
                  className="login-field-input"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="login-field-group">
              <label className="login-field-label">Password</label>
              <div className="login-field-wrapper">
                <span className="login-field-icon">🔒</span>
                <input
                  className="login-field-input"
                  type="password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            <button className="login-submit-btn" type="submit" disabled={loading}>
              {loading ? "Logging in..." : "✨ Let's Read!"}
            </button>
          </form>

          {error && <div className="login-error">⚠️ {error}</div>}

          <div className="login-divider">OR</div>

          <div className="login-signup-link">
            New to IvyRead?{" "}
            <span onClick={() => navigate("/signup")}>Create a free account</span>
          </div>
        </div>
      </div>
    </>
  );
}
