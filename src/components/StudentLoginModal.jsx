// Shown before a quiz when the user is a guest.
// Lets them quickly enter name+birthday to save their score,
// or skip to continue as guest (student_id = -1).
import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";

const GREEN_DARK = "#065F46";
const GREEN_MID  = "#059669";
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

export default function StudentLoginModal({ onDone }) {
  // onDone(studentId | null) — null means guest
  const { studentLogin } = useAuth();
  const [name,    setName]    = useState("");
  const [day,     setDay]     = useState("");
  const [mon,     setMon]     = useState("");
  const [year,    setYear]    = useState("");
  const [error,   setError]   = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(""); setLoading(true);
    if (!day || !mon || !year || year.length !== 4) {
      setError("Please enter a valid full birthday."); setLoading(false); return;
    }
    const birthday = `${year}-${String(mon).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
    try {
      const student = await studentLogin(name, birthday);
      onDone(student.id);
    } catch (err) {
      setError(err.message || "Something went wrong.");
    }
    setLoading(false);
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800&display=swap');
        .slm-overlay {
          position: fixed; inset: 0;
          background: rgba(0,0,0,0.55);
          backdrop-filter: blur(6px);
          display: flex; align-items: center; justify-content: center;
          z-index: 300; padding: 20px;
          font-family: 'Nunito', sans-serif;
        }
        .slm-card {
          background: #fff; border-radius: 24px;
          padding: 32px 28px 28px; width: 100%; max-width: 380px;
          box-shadow: 0 24px 64px rgba(0,0,0,0.25);
          animation: slmPop 0.35s cubic-bezier(.34,1.56,.64,1);
        }
        @keyframes slmPop { from { opacity:0; transform:scale(0.88); } to { opacity:1; transform:scale(1); } }
        .slm-title { font-size: 20px; font-weight: 800; color: ${GREEN_DARK}; margin-bottom: 4px; }
        .slm-sub { font-size: 13px; color: #6B7280; font-weight: 600; margin-bottom: 20px; line-height: 1.5; }
        .slm-field { display: flex; flex-direction: column; gap: 5px; margin-bottom: 12px; }
        .slm-label { font-size: 11px; font-weight: 700; color: #6B7280; text-transform: uppercase; letter-spacing: 0.6px; }
        .slm-input { width: 100%; padding: 10px 12px; border-radius: 10px; border: 2px solid #E5E7EB; background: #F9FAFB; color: #111; font-size: 14px; font-family: 'Nunito', sans-serif; outline: none; transition: border-color 0.2s; }
        .slm-input:focus { border-color: ${GREEN_MID}; }
        .slm-select { width: 100%; padding: 10px 8px; border-radius: 10px; border: 2px solid #E5E7EB; background: #F9FAFB; color: #111; font-size: 13px; font-family: 'Nunito', sans-serif; outline: none; cursor: pointer; }
        .slm-select:focus { border-color: ${GREEN_MID}; }
        .slm-bday { display: grid; grid-template-columns: 52px 1fr 70px; gap: 6px; }
        .slm-error { background: #FEF2F2; border: 1.5px solid #FCA5A5; border-radius: 8px; padding: 8px 12px; font-size: 12px; color: #B91C1C; font-weight: 600; margin-bottom: 10px; }
        .slm-btn { width: 100%; padding: 12px; border-radius: 12px; border: none; background: ${GREEN_DARK}; color: #fff; font-size: 15px; font-weight: 800; font-family: 'Nunito', sans-serif; cursor: pointer; transition: background 0.2s; box-shadow: 0 3px 12px rgba(6,95,70,0.3); margin-top: 4px; }
        .slm-btn:hover:not(:disabled) { background: ${GREEN_MID}; }
        .slm-btn:disabled { opacity: 0.55; cursor: not-allowed; }
        .slm-skip { width: 100%; margin-top: 10px; padding: 10px; border-radius: 12px; border: 2px solid #E5E7EB; background: #fff; color: #6B7280; font-size: 14px; font-weight: 700; font-family: 'Nunito', sans-serif; cursor: pointer; transition: border-color 0.2s; }
        .slm-skip:hover { border-color: #9CA3AF; color: #374151; }
      `}</style>

      <div className="slm-overlay">
        <div className="slm-card">
          <div className="slm-title">Save your score! 🏆</div>
          <div className="slm-sub">
            Enter your name and birthday so your quiz result gets saved.
            Or skip to play as a guest.
          </div>

          <form onSubmit={handleSubmit}>
            {error && <div className="slm-error">⚠ {error}</div>}
            <div className="slm-field">
              <label className="slm-label">Your Name</label>
              <input className="slm-input" placeholder="e.g. Emma" value={name}
                onChange={(e) => setName(e.target.value)} required autoFocus />
            </div>
            <div className="slm-field">
              <label className="slm-label">Birthday</label>
              <div className="slm-bday">
                <input className="slm-input" placeholder="DD" value={day}
                  onChange={(e) => setDay(e.target.value.replace(/\D/g,"").slice(0,2))}
                  required maxLength={2} style={{ textAlign:"center" }} />
                <select className="slm-select" value={mon}
                  onChange={(e) => setMon(e.target.value)} required>
                  <option value="">Month</option>
                  {MONTHS.map((m,i) => <option key={m} value={String(i+1).padStart(2,"0")}>{m}</option>)}
                </select>
                <input className="slm-input" placeholder="YYYY" value={year}
                  onChange={(e) => setYear(e.target.value.replace(/\D/g,"").slice(0,4))}
                  required maxLength={4} style={{ textAlign:"center" }} />
              </div>
            </div>
            <button className="slm-btn" type="submit" disabled={loading}>
              {loading ? "Just a sec…" : "Save & Play 🚀"}
            </button>
          </form>

          <button className="slm-skip" onClick={() => onDone(null)}>
            Skip — play as guest
          </button>
        </div>
      </div>
    </>
  );
}