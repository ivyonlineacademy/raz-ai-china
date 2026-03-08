// BookReaderPage.jsx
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
        setErr(null);
        setLoading(true);

        const res = await fetch(`${API_BASE}/books/get-books`);
        if (!res.ok) throw new Error(`Failed to load books (${res.status})`);
        const data = await res.json();

        setBooks(Array.isArray(data) ? data : []);

        // Pick default raz + book
        if (Array.isArray(data) && data.length) {
          const firstRaz = (data[0].raz_level || "unknown").toLowerCase();
          setSelectedRaz(firstRaz);
          setSelectedBookId(String(data[0].id));
        } else {
          setSelectedRaz("");
          setSelectedBookId("");
        }
      } catch (e) {
        setErr(e.message || "Failed to load books");
      } finally {
        setLoading(false);
      }
    }

    loadBooks();
  }, []);

  const razLevels = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const b of books) {
      const lvl = (b.raz_level || "unknown").toLowerCase();
      if (!seen.has(lvl)) {
        seen.add(lvl);
        out.push(lvl);
      }
    }
    return out;
  }, [books]);

  const booksForSelectedRaz = useMemo(() => {
    if (!selectedRaz) return [];
    return books.filter(
      (b) => (b.raz_level || "unknown").toLowerCase() === selectedRaz
    );
  }, [books, selectedRaz]);

  // If raz changes, auto-pick the first book in that raz
  useEffect(() => {
    if (!selectedRaz) {
      setSelectedBookId("");
      return;
    }
    const list = booksForSelectedRaz;
    if (!list.length) {
      setSelectedBookId("");
      return;
    }
    // Keep existing selection if it still belongs to this raz, else pick first
    const stillValid = list.some((b) => String(b.id) === String(selectedBookId));
    if (!stillValid) setSelectedBookId(String(list[0].id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRaz, booksForSelectedRaz]);

  const selectedBook = useMemo(() => {
    return books.find((b) => String(b.id) === String(selectedBookId)) || null;
  }, [books, selectedBookId]);

  if (loading) return <div style={{ padding: 16 }}>Loading books…</div>;
  if (err) return <div style={{ padding: 16, color: "red" }}>{err}</div>;

  return (
    <div style={{ 
      display: "flex", 
      minHeight: "100vh",
      padding: 24
    }}>
      {/* Left Sidebar - Book Selection */}
      <div style={{
        width: 320,
        marginRight: 24,
        display: "flex",
        flexDirection: "column",
        gap: 16
      }}>
        <h1 style={{ 
          fontSize: 32, 
          fontWeight: 700,
          color: "#fff",
          margin: 0,
          marginBottom: 8
        }}>
          Reader
        </h1>

        {/* Book Selection Card */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 16,
            padding: 20,
            border: "1px solid rgba(255,255,255,0.2)",
            borderRadius: 12,
            background: "rgba(255,255,255,0.95)",
            boxShadow: "0 8px 32px rgba(0,0,0,0.1)"
          }}
        >
          <div>
            <label style={{ 
              display: "block",
              fontSize: 13, 
              fontWeight: 600,
              color: "#555",
              marginBottom: 8,
              textTransform: "uppercase",
              letterSpacing: "0.5px"
            }}>
              Reading Level
            </label>
            <select
              value={selectedRaz}
              onChange={(e) => setSelectedRaz(e.target.value)}
              style={{ 
                width: "100%",
                padding: 12,
                borderRadius: 8,
                border: "2px solid #e0e0e0",
                fontSize: 15,
                fontWeight: 500,
                background: "#fff",
                cursor: "pointer",
                transition: "border-color 0.2s"
              }}
            >
              {razLevels.length === 0 ? (
                <option value="">No levels</option>
              ) : (
                razLevels.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    Level {lvl.toUpperCase()}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label style={{ 
              display: "block",
              fontSize: 13, 
              fontWeight: 600,
              color: "#555",
              marginBottom: 8,
              textTransform: "uppercase",
              letterSpacing: "0.5px"
            }}>
              Book Title
            </label>
            <select
              value={selectedBookId}
              onChange={(e) => setSelectedBookId(e.target.value)}
              disabled={!booksForSelectedRaz.length}
              style={{ 
                width: "100%",
                padding: 12,
                borderRadius: 8,
                border: "2px solid #e0e0e0",
                fontSize: 15,
                fontWeight: 500,
                background: "#fff",
                cursor: booksForSelectedRaz.length ? "pointer" : "not-allowed",
                opacity: booksForSelectedRaz.length ? 1 : 0.6,
                transition: "border-color 0.2s"
              }}
            >
              {!booksForSelectedRaz.length ? (
                <option value="">No books available</option>
              ) : (
                booksForSelectedRaz.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.title}
                  </option>
                ))
              )}
            </select>
          </div>

          {selectedBook && (
            <div style={{
              padding: 12,
              background: "#f8f9fa",
              borderRadius: 8,
              fontSize: 13,
              color: "#666"
            }}>
              <strong>Book ID:</strong> {selectedBook.id}
            </div>
          )}
        </div>

        {/* Info Card */}
        <div style={{
          padding: 20,
          background: "rgba(255,255,255,0.9)",
          borderRadius: 12,
          fontSize: 14,
          color: "#555",
          lineHeight: 1.6,
          boxShadow: "0 4px 12px rgba(0,0,0,0.08)"
        }}>
          <h3 style={{ margin: "0 0 8px 0", fontSize: 16, color: "#333" }}>
            How to Use:
          </h3>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            <li>Select a reading level</li>
            <li>Choose a book</li>
            <li>Play one sentence at a time</li>
            <li>Repeat the sentence into the microphone</li>
            <li>The page only advances when the sentence is correct</li>
          </ul>
        </div>
      </div>

      {/* Right Side - Book Reader */}
      <div style={{ 
        flex: 1,
        display: "flex",
        alignItems: "center",
        justifyContent: "center"
      }}>
        {selectedBook ? (
          <BookReader bookId={selectedBook.id} useApi={true} />
        ) : (
          <div style={{ 
            padding: 40,
            background: "rgba(255,255,255,0.95)",
            borderRadius: 16,
            textAlign: "center",
            color: "#666",
            fontSize: 18,
            boxShadow: "0 8px 32px rgba(0,0,0,0.1)"
          }}>
            ← Select a book to start reading
          </div>
        )}
      </div>
    </div>
  );
}
