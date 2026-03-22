import React, { useState } from "react";
import { useNavigate } from "react-router-dom";

const floatingShapes = [
  { emoji: "📚", top: "8%", left: "5%", size: 36, delay: "0s", duration: "6s" },
  { emoji: "⭐", top: "15%", right: "8%", size: 28, delay: "1s", duration: "5s" },
  { emoji: "🦋", top: "55%", left: "3%", size: 32, delay: "2s", duration: "7s" },
  { emoji: "🌟", top: "70%", right: "5%", size: 30, delay: "0.5s", duration: "6.5s" },
  { emoji: "🎨", top: "35%", left: "7%", size: 26, delay: "1.5s", duration: "5.5s" },
  { emoji: "🌈", top: "80%", left: "12%", size: 34, delay: "3s", duration: "8s" },
  { emoji: "✏️", top: "25%", right: "4%", size: 24, delay: "2.5s", duration: "6s" },
  { emoji: "🎯", top: "88%", right: "10%", size: 28, delay: "1s", duration: "7s" },
];

export default function SignupPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("student");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSignup = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);

    try {
      const res = await fetch("http://localhost:8000/api/v1/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, role }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (data.detail?.toLowerCase().includes("already") || data.detail?.toLowerCase().includes("exists")) {
          setError("An account with this email already exists. Try logging in or sign up with a different account.");
        } else {
          setError(data.detail || "Signup failed");
        }
        setLoading(false);
        return;
      }

      setSuccess("You're in! Taking you to login...");
      setTimeout(() => navigate("/login"), 1500);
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

        .signup-wrapper {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          font-family: 'Nunito', sans-serif;
          padding: 20px;
          position: relative;
          overflow: hidden;
        }

        .signup-floating-emoji {
          position: fixed;
          pointer-events: none;
          user-select: none;
          animation: signupFloat var(--duration) ease-in-out infinite;
          animation-delay: var(--delay);
          opacity: 0.6;
          z-index: 0;
        }

        @keyframes signupFloat {
          0%, 100% { transform: translateY(0px) rotate(-5deg); }
          50% { transform: translateY(-18px) rotate(5deg); }
        }

        .signup-card {
          background: rgba(255,255,255,0.97);
          backdrop-filter: blur(24px);
          border-radius: 32px;
          padding: 48px 44px;
          width: 100%;
          max-width: 440px;
          box-shadow: 0 32px 80px rgba(0,0,0,0.18), 0 8px 24px rgba(124,58,237,0.12), inset 0 1px 0 rgba(255,255,255,0.9);
          border: 1px solid rgba(255,255,255,0.6);
          position: relative;
          z-index: 10;
          animation: cardIn 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) both;
        }

        @keyframes cardIn {
          from { opacity: 0; transform: translateY(40px) scale(0.95); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }

        .signup-logo-area {
          text-align: center;
          margin-bottom: 20px;
        }

        .signup-logo-icon {
          font-size: 52px;
          display: block;
          margin-bottom: 8px;
          animation: bounceIn 0.8s cubic-bezier(0.34, 1.56, 0.64, 1) 0.2s both;
        }

        @keyframes bounceIn {
          from { opacity: 0; transform: scale(0.3); }
          to { opacity: 1; transform: scale(1); }
        }

        .signup-logo-title {
          font-family: 'Fredoka One', cursive;
          font-size: 32px;
          color: #065F46;
        }

        .signup-logo-subtitle {
          font-size: 13px;
          color: #a855f7;
          font-weight: 800;
          margin-top: 4px;
          letter-spacing: 1.5px;
          text-transform: uppercase;
        }

        .signup-fun-fact {
          background: #f5f3ff;
          border: 2px solid #ede9fe;
          border-radius: 14px;
          padding: 12px 16px;
          margin-bottom: 20px;
          font-size: 13px;
          color: #065F46;
          font-weight: 700;
          text-align: center;
        }

        .signup-role-toggle {
          display: flex;
          background: #f5f3ff;
          border-radius: 16px;
          padding: 4px;
          margin-bottom: 20px;
          border: 2px solid #ede9fe;
        }

        .signup-role-btn {
          flex: 1;
          padding: 10px;
          border: none;
          border-radius: 12px;
          font-family: 'Nunito', sans-serif;
          font-size: 14px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.25s ease;
          background: transparent;
          color: #9ca3af;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
        }

        .signup-role-btn.active {
          background: #065F46;
          color: white;
          box-shadow: 0 4px 12px rgba(6,95,70,0.3);
          transform: scale(1.02);
        }

        .signup-field-group { margin-bottom: 16px; }

        .signup-field-label {
          display: block;
          font-size: 12px;
          font-weight: 800;
          color: #065F46;
          margin-bottom: 7px;
          text-transform: uppercase;
          letter-spacing: 1px;
        }

        .signup-field-wrapper { position: relative; }

        .signup-field-icon {
          position: absolute;
          left: 14px;
          top: 50%;
          transform: translateY(-50%);
          font-size: 17px;
          pointer-events: none;
        }

        .signup-field-input {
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

        .signup-field-input:focus {
          border-color: #a855f7;
          background: white;
          box-shadow: 0 0 0 4px rgba(168,85,247,0.12);
        }

        .signup-field-input::placeholder {
          color: #c4b5fd;
          font-weight: 600;
        }

        .signup-submit-btn {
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

        .signup-submit-btn:hover:not(:disabled) {
          transform: translateY(-2px);
          box-shadow: 0 10px 28px rgba(6,95,70,0.4);
        }

        .signup-submit-btn:disabled { opacity: 0.7; cursor: not-allowed; }

        .signup-error {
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

        .signup-success {
          background: #f0fdf4;
          border: 2px solid #6ee7b7;
          color: #065F46;
          border-radius: 12px;
          padding: 10px 14px;
          font-size: 14px;
          font-weight: 700;
          margin-top: 12px;
          text-align: center;
        }

        .signup-divider {
          display: flex;
          align-items: center;
          gap: 10px;
          margin: 18px 0;
          color: #d8b4fe;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 1px;
        }

        .signup-divider::before, .signup-divider::after {
          content: '';
          flex: 1;
          height: 2px;
          background: #ede9fe;
          border-radius: 2px;
        }

        .signup-login-link {
          text-align: center;
          font-size: 14px;
          color: #6b7280;
          font-weight: 600;
        }

        .signup-login-link span {
          color: #7c3aed;
          font-weight: 800;
          cursor: pointer;
          text-decoration: underline;
          text-decoration-style: dotted;
        }

        .signup-login-link span:hover { color: #a855f7; }
      `}</style>

      <div className="signup-wrapper">
        {floatingShapes.map((s, i) => (
          <span
            key={i}
            className="signup-floating-emoji"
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

        <div className="signup-card">
          <div className="signup-logo-area">
            <span className="signup-logo-icon">🌱</span>
            <div className="signup-logo-title">IvyRead</div>
            <div className="signup-logo-subtitle">Start your journey</div>
          </div>

          <div className="signup-fun-fact">
            🎉 Kids who read for fun score higher in every subject at school!
          </div>

          <div className="signup-role-toggle">
            <button
              type="button"
              className={`signup-role-btn ${role === "student" ? "active" : ""}`}
              onClick={() => setRole("student")}
            >
              🎒 I'm a Student
            </button>
            <button
              type="button"
              className={`signup-role-btn ${role === "parent" ? "active" : ""}`}
              onClick={() => setRole("parent")}
            >
              👨‍👩‍👧 I'm a Parent
            </button>
          </div>

          <form onSubmit={handleSignup}>
            <div className="signup-field-group">
              <label className="signup-field-label">Email Address</label>
              <div className="signup-field-wrapper">
                <span className="signup-field-icon">✉️</span>
                <input
                  className="signup-field-input"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="signup-field-group">
              <label className="signup-field-label">Password</label>
              <div className="signup-field-wrapper">
                <span className="signup-field-icon">🔒</span>
                <input
                  className="signup-field-input"
                  type="password"
                  placeholder="Create a strong password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            <button className="signup-submit-btn" type="submit" disabled={loading}>
              {loading ? "Creating account..." : "🚀 Create My Account"}
            </button>
          </form>

          {error && <div className="signup-error">⚠️ {error}</div>}
          {success && <div className="signup-success">🎉 {success}</div>}

          <div className="signup-divider">OR</div>

          <div className="signup-login-link">
            Already have an account?{" "}
            <span onClick={() => navigate("/login")}>Log in here</span>
          </div>
        </div>
      </div>
    </>
  );
}
