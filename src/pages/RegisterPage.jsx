// Parent-only registration (students don't register — they log in by name)
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../supabaseClient";

const GREEN_DARK = "#065F46";
const GREEN_MID  = "#059669";

export default function RegisterPage() {
  const navigate = useNavigate();
  const [email,    setEmail]    = useState("");
  const [password, setPassword] = useState("");
  const [confirm,  setConfirm]  = useState("");
  const [error,    setError]    = useState("");
  const [loading,  setLoading]  = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (password !== confirm)  { setError("Passwords do not match.");            return; }
    if (password.length < 6)   { setError("Password must be at least 6 chars."); return; }
    setLoading(true);

    const { data, error: signUpErr } = await supabase.auth.signUp({
      email, password,
      options: { data: { role: "parent" } },
    });
    if (signUpErr) { setError(signUpErr.message); setLoading(false); return; }

    // Upsert public.users row (trigger also does this, belt-and-suspenders)
    await supabase.from("users").upsert(
      { id: data.user.id, email, role: "parent", status: "active" },
      { onConflict: "id" }
    );

    navigate("/parent", { replace: true });
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fredoka+One&family=Nunito:wght@400;600;700;800&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        .rp-shell {
          min-height: 100vh;
          background: linear-gradient(180deg, #D1FAE5 0%, #A7F3D0 100%);
          display: flex; flex-direction: column; align-items: center;
          justify-content: center; padding: 24px;
          font-family: 'Nunito', sans-serif;
        }
        .rp-logo { font-family: 'Fredoka One', cursive; font-size: 28px; color: ${GREEN_DARK}; margin-bottom: 28px; cursor: pointer; }
        .rp-card { background: #fff; border-radius: 24px; padding: 36px 36px 32px; width: 100%; max-width: 420px; box-shadow: 0 8px 40px rgba(6,95,70,0.13); animation: popUp 0.35s cubic-bezier(.34,1.56,.64,1); }
        @keyframes popUp { from { opacity:0; transform:translateY(20px) scale(0.96); } to { opacity:1; transform:translateY(0) scale(1); } }
        .rp-title { font-size: 22px; font-weight: 800; color: ${GREEN_DARK}; margin-bottom: 4px; }
        .rp-sub { font-size: 13px; color: #6B7280; font-weight: 600; margin-bottom: 24px; }
        .rp-badge { display: inline-flex; align-items: center; gap: 6px; background: #D1FAE5; color: ${GREEN_DARK}; font-size: 12px; font-weight: 700; padding: 5px 12px; border-radius: 20px; margin-bottom: 20px; }
        .rp-field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; }
        .rp-label { font-size: 11px; font-weight: 700; color: #6B7280; text-transform: uppercase; letter-spacing: 0.7px; }
        .rp-input { width: 100%; padding: 12px 14px; border-radius: 12px; border: 2px solid #E5E7EB; background: #F9FAFB; color: #111; font-size: 15px; font-family: 'Nunito', sans-serif; outline: none; transition: border-color 0.2s; }
        .rp-input:focus { border-color: ${GREEN_MID}; }
        .rp-error { background: #FEF2F2; border: 1.5px solid #FCA5A5; border-radius: 10px; padding: 10px 14px; font-size: 13px; color: #B91C1C; font-weight: 600; margin-bottom: 14px; }
        .rp-btn { width: 100%; padding: 14px; border-radius: 14px; border: none; background: ${GREEN_DARK}; color: #fff; font-size: 16px; font-weight: 800; font-family: 'Nunito', sans-serif; cursor: pointer; transition: background 0.2s, transform 0.15s; box-shadow: 0 4px 16px rgba(6,95,70,0.3); margin-top: 4px; }
        .rp-btn:hover:not(:disabled) { background: ${GREEN_MID}; transform: translateY(-1px); }
        .rp-btn:disabled { opacity: 0.55; cursor: not-allowed; }
        .rp-footer { text-align: center; margin-top: 20px; font-size: 13px; color: #6B7280; font-weight: 600; }
        .rp-link { color: ${GREEN_MID}; cursor: pointer; font-weight: 700; }
        .rp-link:hover { text-decoration: underline; }
        @media (max-width: 480px) { .rp-card { padding: 28px 20px 24px; } }
      `}</style>

      <div className="rp-shell">
        <div className="rp-logo" onClick={() => navigate("/")}>📚 IvyRead</div>
        <div className="rp-card">
          <div className="rp-badge">Teacher Account</div>
          <h2 className="rp-title">Create your account</h2>
          <p className="rp-sub">You'll be able to add students and view their progress</p>

          <form onSubmit={handleSubmit}>
            {error && <div className="rp-error">⚠ {error}</div>}
            <div className="rp-field">
              <label className="rp-label">Email</label>
              <input className="rp-input" type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            </div>
            <div className="rp-field">
              <label className="rp-label">Password</label>
              <input className="rp-input" type="password" placeholder="Min 6 characters" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <div className="rp-field">
              <label className="rp-label">Confirm Password</label>
              <input className="rp-input" type="password" placeholder="Repeat password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            </div>
            <button className="rp-btn" type="submit" disabled={loading}>
              {loading ? "Creating account…" : "Create Account"}
            </button>
          </form>

          <div className="rp-footer">
            Already have an account?{" "}
            <span className="rp-link" onClick={() => navigate("/login")}>Sign in</span>
          </div>
        </div>
      </div>
    </>
  );
}