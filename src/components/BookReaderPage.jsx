import React, { useEffect, useMemo, useState } from "react";
import BookReader from "./BookReader";

const API_BASE = "http://localhost:8000/api/v1";

export default function BooksReaderPage() {
  const [books, setBooks] = useState([]);
  const [selectedRaz, setSelectedRaz] = useState("");
  const [selectedBookId, setSelectedBookId] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(null);

  useEffect(() => {
    async function loadBooks() {
      try {
        setErr(null); setLoading(true);
        const res = await fetch(`${API_BASE}/books/get-books`);
        if (!res.ok) throw new Error(`Failed to load books (${res.status})`);
        const data = await res.json();
        setBooks(Array.isArray(data) ? data : []);
        if (Array.isArray(data) && data.length) {
          const firstRaz = (data[0].raz_level || "unknown").toLowerCase();
          setSelectedRaz(firstRaz);
          setSelectedBookId(String(data[0].id));
        }
      } catch (e) { setErr(e.message || "Failed to load books"); }
      finally { setLoading(false); }
    }
    loadBooks();
  }, []);

  const razLevels = useMemo(() => {
    const seen = new Set(); const out = [];
    for (const b of books) {
      const lvl = (b.raz_level || "unknown").toLowerCase();
      if (!seen.has(lvl)) { seen.add(lvl); out.push(lvl); }
    }
    return out;
  }, [books]);

  const booksForSelectedRaz = useMemo(() =>
    !selectedRaz ? [] : books.filter((b) => (b.raz_level || "unknown").toLowerCase() === selectedRaz),
    [books, selectedRaz]
  );

  useEffect(() => {
    if (!selectedRaz) { setSelectedBookId(""); return; }
    const list = booksForSelectedRaz;
    if (!list.length) { setSelectedBookId(""); return; }
    if (!list.some((b) => String(b.id) === String(selectedBookId))) setSelectedBookId(String(list[0].id));
  }, [selectedRaz, booksForSelectedRaz]);

  const selectedBook = useMemo(() =>
    books.find((b) => String(b.id) === String(selectedBookId)) || null,
    [books, selectedBookId]
  );

  if (loading) return <div style={{ padding: 16, color: "#fff" }}>Loading books…</div>;
  if (err) return <div style={{ padding: 16, color: "#f44" }}>{err}</div>;

  return (
    <>
      <style>{`
        /* ── Page shell ── */
        .brp-shell {
          display: flex;
          min-height: 100vh;
          overflow-x: hidden;
          padding: 20px;
          box-sizing: border-box;
          gap: 20px;
          align-items: flex-start;
        }

        /* Sidebar: sticky so it stays visible while page scrolls */
        .brp-sidebar {
          width: 280px;
          flex-shrink: 0;
          display: flex;
          flex-direction: column;
          gap: 14px;
          position: sticky;
          top: 20px;
          max-height: calc(100vh - 40px);
          overflow-y: auto;
        }

        /* Reader area: centres the fixed-width book card */
        .brp-reader {
          flex: 1;
          min-width: 0;
          display: flex;
          align-items: flex-start;
          justify-content: center;
        }

        /* ── Mobile: vertical stack, natural scroll ── */
        @media (max-width: 768px) {
          .brp-shell {
            flex-direction: column;
            height: auto;
            overflow: visible;
            padding: 14px;
          }
          .brp-sidebar {
            width: 100%;
          }
          .brp-reader {
            width: 100%;
          }
        }
      `}</style>

      <div className="brp-shell">
        {/* ── Sidebar ── */}
        <div className="brp-sidebar">
          <h1 style={{ fontSize: 28, fontWeight: 800, color: "#fff", margin: 0 }}>Reader</h1>

          {/* Book selection card */}
          <div style={{
            display: "flex", flexDirection: "column", gap: 14,
            padding: 18, borderRadius: 14,
            background: "rgba(255,255,255,0.95)",
            boxShadow: "0 8px 32px rgba(0,0,0,0.1)",
          }}>
            <div>
              <label style={labelStyle}>Reading Level</label>
              <select value={selectedRaz} onChange={(e) => setSelectedRaz(e.target.value)} style={selectStyle}>
                {razLevels.length === 0
                  ? <option value="">No levels</option>
                  : razLevels.map((lvl) => <option key={lvl} value={lvl}>Level {lvl.toUpperCase()}</option>)
                }
              </select>
            </div>

            <div>
              <label style={labelStyle}>Book Title</label>
              <select
                value={selectedBookId}
                onChange={(e) => setSelectedBookId(e.target.value)}
                disabled={!booksForSelectedRaz.length}
                style={{ ...selectStyle, opacity: booksForSelectedRaz.length ? 1 : 0.55, cursor: booksForSelectedRaz.length ? "pointer" : "not-allowed" }}
              >
                {!booksForSelectedRaz.length
                  ? <option value="">No books available</option>
                  : booksForSelectedRaz.map((b) => <option key={b.id} value={String(b.id)}>{b.title}</option>)
                }
              </select>
            </div>

            {selectedBook && (
              <div style={{ fontSize: 12, color: "#888", background: "#f8f9fa", borderRadius: 6, padding: "7px 10px" }}>
                <strong>Book ID:</strong> {selectedBook.id}
              </div>
            )}
          </div>

          {/* How to use */}
          <div style={{
            padding: 16, borderRadius: 14, fontSize: 13, color: "#555", lineHeight: 1.7,
            background: "rgba(255,255,255,0.88)", boxShadow: "0 4px 12px rgba(0,0,0,0.07)",
          }}>
            <strong style={{ display: "block", marginBottom: 6, fontSize: 14, color: "#333" }}>How to Use</strong>
            <div>• Select a reading level</div>
            <div>• Choose a book</div>
            <div>• Click <em>Read Page</em> to hear it</div>
            <div>• Words highlight as they're read</div>
            <div>• Click any word for its definition</div>
          </div>
        </div>

        {/* ── Reader area ── */}
        <div className="brp-reader">
          {selectedBook
            ? <BookReader bookId={selectedBook.id} useApi={true} />
            : (
              <div style={{
                flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
                background: "rgba(255,255,255,0.95)", borderRadius: 16, padding: 40,
                textAlign: "center", color: "#999", fontSize: 17,
                boxShadow: "0 8px 32px rgba(0,0,0,0.1)",
              }}>
                ← Select a book to start reading
              </div>
            )
          }
        </div>
      </div>
    </>
  );
}

const labelStyle = {
  display: "block", fontSize: 11, fontWeight: 700, color: "#888",
  marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.7px",
};

const selectStyle = {
  width: "100%", padding: "10px 12px", borderRadius: 8,
  border: "2px solid #e8e8e8", fontSize: 14, fontWeight: 500,
  background: "#fff", cursor: "pointer", outline: "none",
  transition: "border-color 0.2s",
};
