import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { supabase } from "../supabaseClient";

const GREEN_DARK  = "#065F46";
const GREEN_MID   = "#059669";
const GREEN_LIGHT = "#6EE7B7";
const GREEN_PALE  = "#D1FAE5";

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

function fmtBirthday(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${parseInt(d)} ${MONTHS[parseInt(m) - 1]} ${y}`;
}

function scoreColor(p) { return p >= 80 ? GREEN_MID : p >= 50 ? "#D97706" : "#DC2626"; }

export default function ParentDashboard() {
  const { parentUser, parentProfile, parentSignOut } = useAuth();
  const navigate = useNavigate();

  const [students,      setStudents]      = useState([]);
  const [selected,      setSelected]      = useState(null);
  const [report,        setReport]        = useState(null);
  const [pronReport,    setPronReport]    = useState(null);
  const [reportLoading, setReportLoading] = useState(false);

  // Add student form
  const [addName,    setAddName]    = useState("");
  const [addDay,     setAddDay]     = useState("");
  const [addMon,     setAddMon]     = useState("");
  const [addYear,    setAddYear]    = useState("");
  const [addError,   setAddError]   = useState("");
  const [addLoading, setAddLoading] = useState(false);

  // Duplicate confirmation
  const [dupStudent, setDupStudent] = useState(null);

  const loadStudents = async () => {
    const { data } = await supabase
      .from("parent_students")
      .select("student_id, students(id, name, birthday)")
      .eq("parent_id", parentProfile.id);
    setStudents(data?.map((r) => r.students).filter(Boolean) ?? []);
  };

  useEffect(() => { if (parentProfile) loadStudents(); }, [parentProfile]);

  // ── Add student ──────────────────────────────────────────────────────────
  const handleAddStudent = async (e) => {
    e.preventDefault();
    setAddError(""); setAddLoading(true); setDupStudent(null);

    if (!addDay || !addMon || !addYear || addYear.length !== 4) {
      setAddError("Please enter a valid full birthday."); setAddLoading(false); return;
    }

    const birthday = `${addYear}-${String(addMon).padStart(2,"0")}-${String(addDay).padStart(2,"0")}`;
    const name     = addName.trim();

    const { data: existing } = await supabase
      .from("students")
      .select("id, name, birthday, parent_id")
      .ilike("name", name)
      .eq("birthday", birthday)
      .maybeSingle();

    if (existing) {
      const alreadyLinked = students.some((s) => s.id === existing.id);
      if (alreadyLinked) {
        setAddError(`${existing.name} is already in your student list.`);
        setAddLoading(false); return;
      }
      setDupStudent(existing);
      setAddLoading(false); return;
    }

    await createAndLink(name, birthday);
    setAddLoading(false);
  };

  const createAndLink = async (name, birthday) => {
    const { data: newStudent, error } = await supabase
      .from("students")
      .insert({ name, birthday, parent_id: parentProfile.id })
      .select("id, name, birthday")
      .single();
    if (error) { setAddError(error.message); return; }
    await linkStudent(newStudent.id);
  };

  const linkStudent = async (studentId) => {
    await supabase.from("students")
      .update({ parent_id: parentProfile.id })
      .eq("id", studentId);
    await supabase.from("parent_students").upsert({
      parent_id: parentProfile.id, student_id: studentId,
    }, { onConflict: "parent_id,student_id" });
    setAddName(""); setAddDay(""); setAddMon(""); setAddYear("");
    setDupStudent(null);
    loadStudents();
  };

  // ── Load report ──────────────────────────────────────────────────────────
  const loadReport = async (student) => {
    setSelected(student); setReport(null); setPronReport(null); setReportLoading(true);

    // Quiz results
    const { data: results } = await supabase
      .from("quiz_results")
      .select("book_id, correct_count, total_questions")
      .eq("named_student_id", student.id)
      .order("book_id");

    if (results && results.length > 0) {
      const bookIds = [...new Set(results.map(r => r.book_id))];
      const { data: books } = await supabase
        .from("books").select("id, title, raz_level").in("id", bookIds);
      const booksMap = {};
      (books || []).forEach(b => { booksMap[b.id] = b; });
      setReport(results.map(r => ({ ...r, books: booksMap[r.book_id] || null })));
    } else {
      setReport([]);
    }

    // Pronunciation scores — average per book
    const { data: pronScores } = await supabase
      .from("reading_sentence_scores")
      .select("book_id, score")
      .eq("student_id", student.id);

    if (pronScores && pronScores.length > 0) {
      const pronByBook = {};
      pronScores.forEach(s => {
        if (!pronByBook[s.book_id]) pronByBook[s.book_id] = [];
        pronByBook[s.book_id].push(s.score);
      });

      const pronSummary = Object.entries(pronByBook).map(([bookId, scores]) => ({
        book_id: parseInt(bookId),
        avg_score: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
        sentence_count: scores.length,
      }));

      const pronBookIds = pronSummary.map(p => p.book_id);
      const { data: pb } = await supabase
        .from("books").select("id, title, raz_level").in("id", pronBookIds);
      const pronBooks = {};
      (pb || []).forEach(b => { pronBooks[b.id] = b; });

      setPronReport(pronSummary.map(p => ({ ...p, books: pronBooks[p.book_id] || null })));
    } else {
      setPronReport([]);
    }

    setReportLoading(false);
  };

  const pct = (r) => r.total_questions
    ? Math.round((r.correct_count / r.total_questions) * 100) : 0;

  const handleSignOut = async () => { await parentSignOut(); navigate("/login"); };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fredoka+One&family=Nunito:wght@400;600;700;800&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'Nunito', sans-serif; }

        .pd-shell { min-height: 100vh; background: linear-gradient(180deg,#D1FAE5 0%,#A7F3D0 100%); font-family: 'Nunito', sans-serif; }
        .pd-nav { background: ${GREEN_DARK}; height: 70px; padding: 0 24px; display: flex; align-items: center; justify-content: space-between; position: sticky; top: 0; z-index: 50; }
        .pd-brand { font-family: 'Fredoka One', cursive; font-size: 20px; color: #fff; cursor: pointer; }
        .pd-nav-right { display: flex; align-items: center; gap: 12px; }
        .pd-email { font-size: 13px; color: ${GREEN_PALE}; font-weight: 600; }
        .pd-signout { padding: 7px 16px; border-radius: 20px; border: none; background: ${GREEN_LIGHT}; color: ${GREEN_DARK}; font-weight: 700; font-size: 13px; cursor: pointer; font-family: 'Nunito', sans-serif; transition: opacity 0.15s; }
        .pd-signout:hover { opacity: 0.85; }

        .pd-body { max-width: 1000px; margin: 0 auto; padding: 32px 20px 48px; }
        .pd-title { font-size: 26px; font-weight: 800; color: ${GREEN_DARK}; margin-bottom: 24px; }

        .pd-grid { display: grid; grid-template-columns: 300px 1fr; gap: 20px; }
        @media (max-width: 700px) { .pd-grid { grid-template-columns: 1fr; } }

        .pd-card { background: #fff; border-radius: 20px; padding: 22px; box-shadow: 0 4px 20px rgba(6,95,70,0.1); }

        .pd-field { display: flex; flex-direction: column; gap: 5px; margin-bottom: 12px; }
        .pd-label { font-size: 11px; font-weight: 700; color: #6B7280; text-transform: uppercase; letter-spacing: 0.6px; }
        .pd-input { width: 100%; padding: 10px 12px; border-radius: 10px; border: 2px solid #E5E7EB; background: #F9FAFB; color: #111; font-size: 14px; font-family: 'Nunito', sans-serif; outline: none; transition: border-color 0.2s; }
        .pd-input:focus { border-color: ${GREEN_MID}; }
        .pd-select { width: 100%; padding: 10px 8px; border-radius: 10px; border: 2px solid #E5E7EB; background: #F9FAFB; color: #111; font-size: 13px; font-family: 'Nunito', sans-serif; outline: none; cursor: pointer; transition: border-color 0.2s; }
        .pd-select:focus { border-color: ${GREEN_MID}; }
        .pd-bday-row { display: grid; grid-template-columns: 48px 1fr 68px; gap: 6px; }

        .pd-error { background: #FEF2F2; border: 1.5px solid #FCA5A5; border-radius: 8px; padding: 8px 12px; font-size: 12px; color: #B91C1C; font-weight: 600; margin-bottom: 10px; }
        .pd-btn { width: 100%; padding: 11px; border-radius: 12px; border: none; background: ${GREEN_DARK}; color: #fff; font-size: 14px; font-weight: 800; font-family: 'Nunito', sans-serif; cursor: pointer; transition: background 0.2s; box-shadow: 0 3px 12px rgba(6,95,70,0.25); }
        .pd-btn:hover:not(:disabled) { background: ${GREEN_MID}; }
        .pd-btn:disabled { opacity: 0.55; cursor: not-allowed; }

        .pd-student-item { display: flex; align-items: center; justify-content: space-between; padding: 11px 13px; border-radius: 12px; border: 2px solid transparent; background: #F9FAFB; cursor: pointer; transition: all 0.18s; margin-bottom: 8px; }
        .pd-student-item:hover { border-color: ${GREEN_MID}; background: #ECFDF5; }
        .pd-student-item.active { border-color: ${GREEN_MID}; background: #D1FAE5; }

        .pd-bar-bg { height: 6px; border-radius: 99px; background: #E5E7EB; margin-top: 5px; overflow: hidden; }
        .pd-bar-fill { height: 100%; border-radius: 99px; transition: width 0.5s ease; }

        .pd-report-row { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: 16px; padding: 13px 16px; border-radius: 12px; background: #F9FAFB; border: 1.5px solid #E5E7EB; margin-bottom: 10px; }

        .pd-section-title { font-size: 15px; font-weight: 800; color: ${GREEN_DARK}; margin: 20px 0 12px; }

        .pd-modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.35); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; z-index: 200; padding: 20px; }
        .pd-modal { background: #fff; border-radius: 20px; padding: 32px 28px; max-width: 400px; width: 100%; box-shadow: 0 20px 60px rgba(0,0,0,0.2); animation: popUp 0.3s cubic-bezier(.34,1.56,.64,1); }
        @keyframes popUp { from { opacity:0; transform: scale(0.92); } to { opacity:1; transform: scale(1); } }
        .pd-modal-title { font-size: 18px; font-weight: 800; color: ${GREEN_DARK}; margin-bottom: 10px; }
        .pd-modal-body  { font-size: 14px; color: #374151; line-height: 1.6; margin-bottom: 20px; font-weight: 600; }
        .pd-modal-highlight { background: ${GREEN_PALE}; border-radius: 8px; padding: 10px 14px; margin: 12px 0; font-size: 14px; font-weight: 700; color: ${GREEN_DARK}; }
        .pd-modal-btns { display: flex; gap: 10px; }
        .pd-modal-btn-confirm { flex: 1; padding: 11px; border-radius: 12px; border: none; background: ${GREEN_DARK}; color: #fff; font-size: 14px; font-weight: 800; font-family: 'Nunito', sans-serif; cursor: pointer; transition: background 0.2s; }
        .pd-modal-btn-confirm:hover { background: ${GREEN_MID}; }
        .pd-modal-btn-cancel  { flex: 1; padding: 11px; border-radius: 12px; border: 2px solid #E5E7EB; background: #fff; color: #374151; font-size: 14px; font-weight: 700; font-family: 'Nunito', sans-serif; cursor: pointer; }
        .pd-modal-btn-cancel:hover { border-color: #9CA3AF; }
      `}</style>

      {/* Duplicate confirmation modal */}
      {dupStudent && (
        <div className="pd-modal-overlay">
          <div className="pd-modal">
            <div className="pd-modal-title">Student already exists</div>
            <div className="pd-modal-body">
              A student with this name and birthday was found:
              <div className="pd-modal-highlight">
                👤 {dupStudent.name}<br />
                🎂 {fmtBirthday(dupStudent.birthday)}
              </div>
              Would you like to link this student to your class?
            </div>
            <div className="pd-modal-btns">
              <button className="pd-modal-btn-confirm" onClick={() => linkStudent(dupStudent.id)}>Yes, link them</button>
              <button className="pd-modal-btn-cancel"  onClick={() => setDupStudent(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      <div className="pd-shell">
        <nav className="pd-nav">
          <span className="pd-brand" onClick={() => navigate("/")}>📚 IvyRead</span>
          <div className="pd-nav-right">
            <span className="pd-email">{parentUser?.email}</span>
            <button className="pd-signout" onClick={handleSignOut}>Sign Out</button>
          </div>
        </nav>

        <div className="pd-body">
          <h1 className="pd-title">Teacher Dashboard 👩‍🏫</h1>

          <div className="pd-grid">
            {/* LEFT */}
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

              {/* Add student */}
              <div className="pd-card">
                <div style={{ fontSize: 15, fontWeight: 800, color: GREEN_DARK, marginBottom: 14 }}>➕ Add Student</div>
                <form onSubmit={handleAddStudent}>
                  {addError && <div className="pd-error">⚠ {addError}</div>}
                  <div className="pd-field">
                    <label className="pd-label">Student Name</label>
                    <input className="pd-input" placeholder="e.g. Emma" value={addName} onChange={(e) => setAddName(e.target.value)} required />
                  </div>
                  <div className="pd-field">
                    <label className="pd-label">Birthday</label>
                    <div className="pd-bday-row">
                      <input className="pd-input" placeholder="DD" value={addDay}
                        onChange={(e) => setAddDay(e.target.value.replace(/\D/g,"").slice(0,2))}
                        required maxLength={2} style={{ textAlign:"center" }} />
                      <select className="pd-select" value={addMon} onChange={(e) => setAddMon(e.target.value)} required>
                        <option value="">Month</option>
                        {MONTHS.map((m,i) => <option key={m} value={String(i+1).padStart(2,"0")}>{m}</option>)}
                      </select>
                      <input className="pd-input" placeholder="YYYY" value={addYear}
                        onChange={(e) => setAddYear(e.target.value.replace(/\D/g,"").slice(0,4))}
                        required maxLength={4} style={{ textAlign:"center" }} />
                    </div>
                  </div>
                  <button className="pd-btn" type="submit" disabled={addLoading}>
                    {addLoading ? "Checking…" : "Add Student"}
                  </button>
                </form>
              </div>

              {/* Student list */}
              <div className="pd-card">
                <div style={{ fontSize: 15, fontWeight: 800, color: GREEN_DARK, marginBottom: 14 }}>👧 My Students</div>
                {students.length === 0
                  ? <p style={{ fontSize: 13, color: "#9CA3AF", fontWeight: 600 }}>No students added yet.</p>
                  : students.map((s) => (
                    <div key={s.id}
                      className={`pd-student-item${selected?.id === s.id ? " active" : ""}`}
                      onClick={() => loadReport(s)}
                    >
                      <div>
                        <div style={{ fontWeight: 700, color: GREEN_DARK, fontSize: 14 }}>{s.name}</div>
                        <div style={{ fontSize: 11, color: "#9CA3AF", fontWeight: 600 }}>🎂 {fmtBirthday(s.birthday)}</div>
                      </div>
                      <span style={{ fontSize: 12, color: GREEN_MID, fontWeight: 700 }}>View →</span>
                    </div>
                  ))
                }
              </div>
            </div>

            {/* RIGHT — report */}
            <div className="pd-card">
              {!selected ? (
                <div style={{ display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", height:300, gap:12, color:"#9CA3AF" }}>
                  <span style={{ fontSize: 48 }}>📊</span>
                  <p style={{ fontSize: 15, fontWeight: 600 }}>Select a student to view their report</p>
                </div>
              ) : reportLoading ? (
                <div style={{ display:"flex", alignItems:"center", justifyContent:"center", height:200 }}>
                  <div style={{ width:32, height:32, border:"3px solid #E5E7EB", borderTop:`3px solid ${GREEN_MID}`, borderRadius:"50%", animation:"spin 0.8s linear infinite" }} />
                  <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
                </div>
              ) : (
                <>
                  {/* Student header */}
                  <div style={{ marginBottom: 20 }}>
                    <h2 style={{ fontSize: 20, fontWeight: 800, color: GREEN_DARK }}>{selected.name}'s Report</h2>
                    <div style={{ fontSize: 12, color: "#9CA3AF", fontWeight: 600, marginTop: 2 }}>🎂 {fmtBirthday(selected.birthday)}</div>

                    {/* Summary stats */}
                    {report && report.length > 0 && (() => {
                      const totalCorrect = report.reduce((a,r) => a + r.correct_count, 0);
                      const totalQ       = report.reduce((a,r) => a + r.total_questions, 0);
                      const avg          = totalQ ? Math.round((totalCorrect / totalQ) * 100) : 0;
                      const pronAvg      = pronReport && pronReport.length > 0
                        ? Math.round(pronReport.reduce((a,r) => a + r.avg_score, 0) / pronReport.length)
                        : null;
                      return (
                        <div style={{ display:"flex", gap:12, marginTop:14, flexWrap:"wrap" }}>
                          {[
                            ["Quizzes", report.length],
                            ["Quiz Avg", `${avg}%`],
                            ["Correct", `${totalCorrect}/${totalQ}`],
                            ...(pronAvg !== null ? [["Pron Avg", `${pronAvg}%`]] : []),
                          ].map(([l,v],i) => (
                            <div key={i} style={{ background: GREEN_PALE, borderRadius:12, padding:"10px 16px", minWidth:90 }}>
                              <div style={{ fontSize:10, fontWeight:700, color:GREEN_MID, textTransform:"uppercase", letterSpacing:"0.5px", marginBottom:4 }}>{l}</div>
                              <div style={{ fontSize:22, fontWeight:800, color:GREEN_DARK }}>{v}</div>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Quiz results */}
                  {report && report.length > 0 && (
                    <>
                      <div className="pd-section-title">🎯 Quiz Results</div>
                      {report.map((r, i) => {
                        const p = pct(r);
                        return (
                          <div key={i} className="pd-report-row">
                            <div>
                              <div style={{ fontWeight:700, color:GREEN_DARK, fontSize:14 }}>{r.books?.title || `Book #${r.book_id}`}</div>
                              <div style={{ fontSize:11, color:"#9CA3AF", marginTop:2 }}>Level {(r.books?.raz_level||"?").toUpperCase()}</div>
                              <div className="pd-bar-bg">
                                <div className="pd-bar-fill" style={{ width:`${p}%`, background:scoreColor(p) }} />
                              </div>
                            </div>
                            <div style={{ fontSize:13, color:"#9CA3AF", whiteSpace:"nowrap" }}>{r.correct_count}/{r.total_questions}</div>
                            <div style={{ fontSize:20, fontWeight:800, color:scoreColor(p), minWidth:48, textAlign:"right" }}>{p}%</div>
                          </div>
                        );
                      })}
                    </>
                  )}

                  {/* Pronunciation scores */}
                  {pronReport && pronReport.length > 0 && (
                    <>
                      <div className="pd-section-title">🎙️ Pronunciation Scores</div>
                      {pronReport.map((r, i) => (
                        <div key={i} className="pd-report-row">
                          <div>
                            <div style={{ fontWeight:700, color:GREEN_DARK, fontSize:14 }}>{r.books?.title || `Book #${r.book_id}`}</div>
                            <div style={{ fontSize:11, color:"#9CA3AF", marginTop:2 }}>
                              {r.sentence_count} sentence{r.sentence_count !== 1 ? "s" : ""} graded · Level {(r.books?.raz_level||"?").toUpperCase()}
                            </div>
                            <div className="pd-bar-bg">
                              <div className="pd-bar-fill" style={{ width:`${r.avg_score}%`, background:scoreColor(r.avg_score) }} />
                            </div>
                          </div>
                          <div style={{ fontSize:13, color:"#9CA3AF", whiteSpace:"nowrap" }}>{r.sentence_count} sentences</div>
                          <div style={{ fontSize:20, fontWeight:800, color:scoreColor(r.avg_score), minWidth:48, textAlign:"right" }}>{r.avg_score}%</div>
                        </div>
                      ))}
                    </>
                  )}

                  {/* Empty state */}
                  {report && report.length === 0 && pronReport && pronReport.length === 0 && (
                    <p style={{ fontSize:14, color:"#9CA3AF", fontWeight:600 }}>No results yet for this student.</p>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}