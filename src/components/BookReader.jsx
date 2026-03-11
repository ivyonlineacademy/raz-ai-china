import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import "./BookReader.css";

const API_BASE = "http://localhost:8000/api/v1";

function normalizeTimings(timings) {
  if (!Array.isArray(timings)) return [];
  return [...timings]
    .filter((t) => typeof t.word_index === "number")
    .sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
}

function BookReader({ bookId, useApi = true }) {
  const navigate = useNavigate();

  const [book, setBook] = useState(null);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState(null);
  const [wordDefinition, setWordDefinition] = useState(null);
  const [loadingDefinition, setLoadingDefinition] = useState(false);
  const [isPlayingDefinition, setIsPlayingDefinition] = useState(false);

  const audioRef = useRef(null);
  const rafRef = useRef(null);
  const definitionAudioRef = useRef(null);
  const definitionRafRef = useRef(null);

  const highlightWord = (index) => {
    document.querySelectorAll(".word-box").forEach((box, i) => {
      if (index !== null && i === index) box.classList.add("highlight");
      else box.classList.remove("highlight");
    });
  };
  const clearHighlights = () => highlightWord(null);

  const stopAudio = () => {
    setIsPlaying(false);
    clearHighlights();
    if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    const a = audioRef.current;
    if (!a) return;
    a.onended = null; a.onerror = null;
    try { a.pause(); a.currentTime = 0; a.removeAttribute("src"); a.load(); } catch {}
  };

  const stopDefinitionAudio = () => {
    setIsPlayingDefinition(false);
    if (definitionRafRef.current) { cancelAnimationFrame(definitionRafRef.current); definitionRafRef.current = null; }
    document.querySelectorAll(".definition-word").forEach((s) => s.classList.remove("highlight-definition"));
    const a = definitionAudioRef.current;
    if (!a) return;
    a.onended = null; a.onerror = null;
    try { a.pause(); a.currentTime = 0; a.removeAttribute("src"); a.load(); } catch {}
  };

  useEffect(() => {
    async function loadBook() {
      try {
        setError(null); setBook(null); setCurrentPageIndex(0); stopAudio();
        const url = useApi ? `${API_BASE}/books/${encodeURIComponent(bookId)}/reading` : null;
        const res = await fetch(url);
        if (!res.ok) throw new Error("Failed to load book");
        setBook(await res.json());
      } catch (e) { setError(e.message || "Failed to load book"); }
    }
    loadBook();
  }, [bookId, useApi]);

  const page = book?.pages?.[currentPageIndex] || null;
  const goToPage = (i) => { stopAudio(); setCurrentPageIndex(i); setWordDefinition(null); };
  const canGoPrev = book ? currentPageIndex > 0 : false;
  const canGoNext = book ? currentPageIndex < book.pages.length - 1 : false;

  const requestAliyunAudio = async (book_id, page_number) => {
    const res = await fetch(`${API_BASE}/book_reader/generate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ book_id, page_number }),
    });
    if (!res.ok) throw new Error(`TTS failed (${res.status})`);
    return res.json();
  };

  const startReadingPage = async () => {
    if (!book || !page) return;
    try {
      stopAudio(); setError(null);
      const tts = await requestAliyunAudio(bookId, page.pageNumber);
      const audioUrl = tts.audio_url;
      const timings = normalizeTimings(tts.timings);
      if (!audioUrl) throw new Error("No audio_url returned");
      const audio = audioRef.current;
      if (!audio) throw new Error("Audio element not available");
      audio.onended = () => stopAudio();
      audio.onerror = () => {
        if (!audio.src) return; stopAudio();
        const c = audio.error?.code;
        setError(c === 2 ? "Network error." : c === 3 ? "Decode error." : c === 4 ? "Not supported." : "Playback error.");
      };
      audio.crossOrigin = "anonymous"; audio.src = audioUrl; audio.load();
      await new Promise((res, rej) => {
        audio.addEventListener("canplay", res, { once: true });
        audio.addEventListener("error", () => rej(new Error("Load failed.")), { once: true });
      });
      await audio.play(); setIsPlaying(true);
      const loop = () => {
        const t = audio.currentTime || 0;
        let active = null;
        for (let i = 0; i < timings.length; i++) {
          const it = timings[i];
          if (typeof it.start !== "number" || typeof it.end !== "number") continue;
          if (t >= it.start && t <= it.end) { active = it.word_index; break; }
          if (t < it.start) break;
        }
        if (active !== null) highlightWord(active); else clearHighlights();
        if (!audio.paused && !audio.ended) rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (e) { stopAudio(); setError(e.message || "Failed to start TTS"); }
  };

  const fetchWordDefinition = async (word) => {
    try {
      setLoadingDefinition(true); setError(null);
      const res = await fetch(`${API_BASE}/book_reader/definition`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word }),
      });
      if (!res.ok) throw new Error(`Failed to fetch definition (${res.status})`);
      setWordDefinition(await res.json());
    } catch (e) { setError(e.message || "Failed to fetch definition"); }
    finally { setLoadingDefinition(false); }
  };

  const requestDefinitionAudio = async (text) => {
    const words = text.split(/\s+/).filter((w) => w.length > 0);
    const res = await fetch(`${API_BASE}/book_reader/generate-definition-audio`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, words }),
    });
    if (!res.ok) throw new Error(`TTS failed (${res.status})`);
    return res.json();
  };

  const startReadingDefinition = async () => {
    if (!wordDefinition) return;
    try {
      stopDefinitionAudio(); setError(null);
      const fullText = `${wordDefinition.word}. ${wordDefinition.definition}. Chinese translation: ${wordDefinition.chinese_translation}`;
      const tts = await requestDefinitionAudio(fullText);
      const audioUrl = tts.audio_url;
      const timings = normalizeTimings(tts.timings);
      if (!audioUrl) throw new Error("No audio_url returned");
      const audio = definitionAudioRef.current;
      if (!audio) throw new Error("Audio element not available");
      audio.onended = () => stopDefinitionAudio();
      audio.onerror = () => { if (!audio.src) return; stopDefinitionAudio(); setError("Failed to play definition audio"); };
      audio.crossOrigin = "anonymous"; audio.src = audioUrl; audio.load();
      await new Promise((res, rej) => {
        audio.addEventListener("canplay", res, { once: true });
        audio.addEventListener("error", () => rej(new Error("Load failed.")), { once: true });
      });
      await audio.play(); setIsPlayingDefinition(true);
      const loop = () => {
        const t = audio.currentTime || 0;
        let active = null;
        for (let i = 0; i < timings.length; i++) {
          const it = timings[i];
          if (typeof it.start !== "number" || typeof it.end !== "number") continue;
          if (t >= it.start && t <= it.end) { active = it.word_index; break; }
          if (t < it.start) break;
        }
        document.querySelectorAll(".definition-word").forEach((span, idx) => {
          if (active !== null && idx === active) span.classList.add("highlight-definition");
          else span.classList.remove("highlight-definition");
        });
        if (!audio.paused && !audio.ended) definitionRafRef.current = requestAnimationFrame(loop);
      };
      definitionRafRef.current = requestAnimationFrame(loop);
    } catch (e) { stopDefinitionAudio(); setError(e.message || "Failed to read definition"); }
  };

  const handleProceedToQuiz = () => { stopAudio(); stopDefinitionAudio(); navigate(`/quiz/${bookId}`); };

  useEffect(() => () => { stopAudio(); stopDefinitionAudio(); }, []);

  const btnBase = {
    borderRadius: 24, border: "none", color: "#fff", fontWeight: 700,
    cursor: "pointer", transition: "all 0.2s", boxShadow: "0 3px 10px rgba(0,0,0,0.15)",
  };

  if (error) return <div style={{ padding: 24, background: "rgba(255,255,255,0.95)", borderRadius: 16, color: "#d32f2f", textAlign: "center" }}>⚠️ {error}</div>;
  if (!book) return <div style={{ padding: 40, background: "rgba(255,255,255,0.95)", borderRadius: 16, textAlign: "center" }}>Loading book...</div>;
  if (!page) return <div style={{ padding: 40, background: "rgba(255,255,255,0.95)", borderRadius: 16, textAlign: "center" }}>No pages found.</div>;

  return (
    <>
      <style>{`
        /* ── Desktop layout: no page scroll ── */
        .br-outer {
          display: flex;
          align-items: flex-start;
          justify-content: center;
          gap: 14px;
          width: 100%;
          /* allow scrolling only for word helper overflow */
          min-height: calc(100vh - 96px);
        }

        /* Fixed width, tall card — image gets most of the space */
        .br-card {
          background: rgba(255,255,255,0.97);
          border-radius: 16px;
          padding: 14px 16px;
          box-shadow: 0 8px 32px rgba(0,0,0,0.12);
          display: flex;
          flex-direction: column;
          width: 560px;
          flex-shrink: 0;
        }

        .br-topbar {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding-bottom: 10px;
          border-bottom: 2px solid #f0f0f0;
          flex-shrink: 0;
        }

        /* Image area: tall enough to show full page */
        .br-page-area {
          height: calc(100vh - 220px);
          min-height: 500px;
          overflow: hidden;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 8px 0;
        }

        /* Word helper */
        .br-word-helper {
          flex-shrink: 0;
          height: 140px;
          display: flex;
          flex-direction: column;
          border-top: 2px solid #f0f0f0;
          padding-top: 8px;
          margin-top: 6px;
          gap: 6px;
        }

        .br-word-helper-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-shrink: 0;
        }

        .br-word-helper-body {
          flex: 1;
          min-height: 0;
          overflow-y: auto;
          background: #f8f9fa;
          border: 2px solid #e8e8e8;
          border-radius: 8px;
          padding: 8px 12px;
          font-size: 13px;
          color: #555;
          line-height: 1.55;
          word-break: break-word;
        }

        .br-nav-btn {
          width: 48px;
          height: 48px;
          border-radius: 50%;
          border: none;
          font-size: 19px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          transition: all 0.2s;
          /* stick nav buttons to top so they're visible without scrolling */
          position: sticky;
          top: calc(50vh - 80px);
        }

        /* ── Mobile: natural scroll, full width ── */
        @media (max-width: 768px) {
          .br-outer {
            height: auto;
            min-height: unset;
            flex-direction: column;
            gap: 10px;
          }
          .br-nav-btn {
            display: none;
          }
          .br-card {
            width: 100%;
          }
          .br-page-area {
            height: auto;
            min-height: unset;
            overflow: visible;
            display: block;
            padding: 6px 0;
          }
          .br-word-helper {
            height: auto;
            max-height: 220px;
          }
          .br-mobile-nav {
            display: flex !important;
          }
        }

        @media (min-width: 769px) {
          .br-mobile-nav {
            display: none !important;
          }
        }
      `}</style>

      <div className="br-outer">
        {/* Left nav — desktop */}
        <button
          className="br-nav-btn"
          onClick={() => canGoPrev && goToPage(currentPageIndex - 1)}
          disabled={!canGoPrev}
          style={{
            background: canGoPrev ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.35)",
            color: canGoPrev ? "#667eea" : "#bbb",
            boxShadow: canGoPrev ? "0 4px 12px rgba(0,0,0,0.15)" : "none",
          }}
          onMouseOver={(e) => { if (canGoPrev) e.currentTarget.style.transform = "scale(1.1)"; }}
          onMouseOut={(e) => { e.currentTarget.style.transform = "scale(1)"; }}
        >◀</button>

        {/* Main card */}
        <div className="br-card">

          {/* Top bar */}
          <div className="br-topbar">
            <span style={{ fontSize: 14, fontWeight: 600, color: "#666" }}>
              Page {page.pageNumber} of {book.pages.length}
            </span>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <button
                onClick={handleProceedToQuiz}
                style={{ ...btnBase, padding: "8px 16px", fontSize: 13, background: "linear-gradient(135deg, #FFB703 0%, #FB8500 100%)" }}
                onMouseOver={(e) => { e.currentTarget.style.transform = "translateY(-1px)"; }}
                onMouseOut={(e) => { e.currentTarget.style.transform = "translateY(0)"; }}
              >🎯 Take Quiz</button>

              <button
                onClick={() => isPlaying ? stopAudio() : startReadingPage()}
                style={{
                  ...btnBase, padding: "8px 18px", fontSize: 13,
                  background: isPlaying
                    ? "linear-gradient(135deg, #f093fb 0%, #f5576c 100%)"
                    : "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
                }}
                onMouseOver={(e) => { e.currentTarget.style.transform = "translateY(-1px)"; }}
                onMouseOut={(e) => { e.currentTarget.style.transform = "translateY(0)"; }}
              >{isPlaying ? "⏸ Stop" : "▶ Read Page"}</button>
            </div>
          </div>

          <audio ref={audioRef} preload="auto" style={{ display: "none" }} />
          <audio ref={definitionAudioRef} preload="auto" style={{ display: "none" }} />

          {/* Page image */}
          <div className="br-page-area">
            <PageWithOverlay page={page} onWordClick={(w) => { stopDefinitionAudio(); fetchWordDefinition(w); }} />
          </div>

          {/* Mobile prev/next */}
          <div className="br-mobile-nav" style={{ justifyContent: "space-between", display: "none", paddingTop: 8 }}>
            <button
              onClick={() => canGoPrev && goToPage(currentPageIndex - 1)}
              disabled={!canGoPrev}
              style={{ ...btnBase, padding: "9px 20px", fontSize: 13, background: canGoPrev ? "linear-gradient(135deg,#667eea,#764ba2)" : "#ccc" }}
            >◀ Prev</button>
            <button
              onClick={() => canGoNext && goToPage(currentPageIndex + 1)}
              disabled={!canGoNext}
              style={{ ...btnBase, padding: "9px 20px", fontSize: 13, background: canGoNext ? "linear-gradient(135deg,#667eea,#764ba2)" : "#ccc" }}
            >Next ▶</button>
          </div>

          {/* Word helper — fixed height strip */}
          <div className="br-word-helper">
            <div className="br-word-helper-header">
              <span style={{ fontSize: 11, fontWeight: 700, color: "#999", textTransform: "uppercase", letterSpacing: "0.8px" }}>
                📖 Word Helper
              </span>
              {wordDefinition && (
                <button
                  onClick={() => isPlayingDefinition ? stopDefinitionAudio() : startReadingDefinition()}
                  style={{
                    ...btnBase, padding: "4px 13px", fontSize: 12,
                    background: isPlayingDefinition
                      ? "linear-gradient(135deg,#f093fb,#f5576c)"
                      : "linear-gradient(135deg,#4CAF50,#45a049)",
                    boxShadow: "0 2px 6px rgba(0,0,0,0.12)",
                  }}
                >{isPlayingDefinition ? "⏸ Stop" : "🔊 Read"}</button>
              )}
            </div>

            <div className="br-word-helper-body">
              {loadingDefinition ? (
                <span style={{ color: "#667eea", fontWeight: 500 }}>🔍 Loading...</span>
              ) : wordDefinition ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#222", borderBottom: "1px solid #eee", paddingBottom: 4 }}>
                    {wordDefinition.word.split(/\s+/).map((w, i) => (
                      <span key={i} className="definition-word" style={{ marginRight: 3 }}>{w}</span>
                    ))}
                  </div>
                  <div style={{ fontSize: 13 }}>
                    {wordDefinition.definition.split(/\s+/).map((w, i) => (
                      <span key={i + wordDefinition.word.split(/\s+/).length} className="definition-word" style={{ marginRight: 3 }}>{w}</span>
                    ))}
                  </div>
                  <div style={{ fontSize: 13, color: "#667eea", fontWeight: 600 }}>
                    中文:{" "}
                    {wordDefinition.chinese_translation.split(/\s+/).map((w, i) => (
                      <span key={i + wordDefinition.word.split(/\s+/).length + wordDefinition.definition.split(/\s+/).length} className="definition-word" style={{ marginRight: 3 }}>{w}</span>
                    ))}
                  </div>
                </div>
              ) : (
                <span style={{ color: "#ccc" }}>Click any word to see its definition.</span>
              )}
            </div>
          </div>

        </div>

        {/* Right nav — desktop */}
        <button
          className="br-nav-btn"
          onClick={() => canGoNext && goToPage(currentPageIndex + 1)}
          disabled={!canGoNext}
          style={{
            background: canGoNext ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.35)",
            color: canGoNext ? "#667eea" : "#bbb",
            boxShadow: canGoNext ? "0 4px 12px rgba(0,0,0,0.15)" : "none",
          }}
          onMouseOver={(e) => { if (canGoNext) e.currentTarget.style.transform = "scale(1.1)"; }}
          onMouseOut={(e) => { e.currentTarget.style.transform = "scale(1)"; }}
        >▶</button>
      </div>
    </>
  );
}

function PageWithOverlay({ page, onWordClick }) {
  const containerRef = useRef(null);
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const [naturalSize, setNaturalSize] = useState({ w: 1, h: 1 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        setContainerSize({ width: e.contentRect.width, height: e.contentRect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const onImgLoad = (e) => setNaturalSize({ w: e.currentTarget.naturalWidth || 1, h: e.currentTarget.naturalHeight || 1 });

  // Replicate object-fit: contain to know exact pixel position of rendered image
  const natRatio = naturalSize.w / naturalSize.h;
  const conRatio = containerSize.width / (containerSize.height || 1);
  let rW, rH;
  if (natRatio > conRatio) { rW = containerSize.width; rH = containerSize.width / natRatio; }
  else { rH = containerSize.height; rW = containerSize.height * natRatio; }
  const offX = (containerSize.width - rW) / 2;
  const offY = (containerSize.height - rH) / 2;

  const pad = 0.05;

  return (
    <div
      ref={containerRef}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        border: "2px solid #e8e8e8",
        borderRadius: 12,
        overflow: "hidden",
        background: "#fff",
        boxShadow: "0 4px 12px rgba(0,0,0,0.07)",
      }}
    >
      <img
        src={page.imageUrl}
        alt={`Page ${page.pageNumber}`}
        onLoad={onImgLoad}
        style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
      />
      <div style={{ position: "absolute", inset: 0 }}>
        {page.words?.map((word, idx) => {
          if (!rW || !rH) return null;
          const wPx = (word.widthPercent / 100) * rW;
          const hPx = (word.heightPercent / 100) * rH;
          const xPx = offX + (word.xPercent / 100) * rW - (wPx * pad) / 2;
          const yPx = offY + (word.yPercent / 100) * rH - (hPx * pad) / 2;
          return (
            <span
              key={idx}
              className="word-box"
              data-index={idx}
              style={{ position: "absolute", left: xPx, top: yPx, width: wPx * (1 + pad), height: hPx * (1 + pad), cursor: "pointer" }}
              onClick={(e) => { onWordClick(word.text); e.stopPropagation(); }}
            />
          );
        })}
      </div>
    </div>
  );
}

export default BookReader;