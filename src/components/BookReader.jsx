import React, { useEffect, useRef, useState } from "react";
import "./BookReader.css";

const API_BASE = "http://localhost:8000/api/v1";

function normalizeTimings(timings) {
  if (!Array.isArray(timings)) return [];
  return [...timings]
    .filter((t) => typeof t.word_index === "number")
    .sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
}

function BookReader({ bookId, useApi = true }) {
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

  const getBookUrl = () => {
    if (useApi) {
      return `${API_BASE}/books/${encodeURIComponent(bookId)}/reading`;
    }
  };

  const highlightWord = (index) => {
    const boxes = document.querySelectorAll(".word-box");
    boxes.forEach((box, i) => {
      if (index !== null && i === index) box.classList.add("highlight");
      else box.classList.remove("highlight");
    });
  };

  const clearHighlights = () => highlightWord(null);

  const stopAudio = () => {
    setIsPlaying(false);
    clearHighlights();

    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const a = audioRef.current;
    if (!a) return;

    a.onended = null;
    a.onerror = null;

    try {
      a.pause();
      a.currentTime = 0;
      a.removeAttribute("src");
      a.load();
    } catch {}
  };

  const stopDefinitionAudio = () => {
    setIsPlayingDefinition(false);

    if (definitionRafRef.current) {
      cancelAnimationFrame(definitionRafRef.current);
      definitionRafRef.current = null;
    }

    // Clear all highlights in definition
    const spans = document.querySelectorAll('.definition-word');
    spans.forEach(span => span.classList.remove('highlight-definition'));

    const a = definitionAudioRef.current;
    if (!a) return;

    a.onended = null;
    a.onerror = null;

    try {
      a.pause();
      a.currentTime = 0;
      a.removeAttribute("src");
      a.load();
    } catch {}
  };

  useEffect(() => {
    async function loadBook() {
      try {
        setError(null);
        setBook(null);
        setCurrentPageIndex(0);
        stopAudio();

        const url = getBookUrl();
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Failed to load book data from ${url}`);
        const data = await res.json();
        setBook(data);
      } catch (e) {
        setError(e.message || "Failed to load book");
      }
    }

    loadBook();
  }, [bookId, useApi]);

  const page = book?.pages?.[currentPageIndex] || null;

  const goToPage = (newIndex) => {
    stopAudio();
    setCurrentPageIndex(newIndex);
    setWordDefinition(null); // Clear definition when changing pages
  };

  const canGoPrev = book ? currentPageIndex > 0 : false;
  const canGoNext = book ? currentPageIndex < book.pages.length - 1 : false;

  const requestAliyunAudio = async (book_id, page_number) => {
    const res = await fetch(`${API_BASE}/book_reader/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ book_id, page_number }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`TTS failed (${res.status}). ${txt}`);
    }
    return res.json();
  };

  const startReadingPage = async () => {
    if (!book || !page) return;

    try {
      stopAudio();
      setError(null);

      const pageNumber = page.pageNumber;
      const tts = await requestAliyunAudio(bookId, pageNumber);
      const audioUrl = tts.audio_url;
      const timings = normalizeTimings(tts.timings);

      if (!audioUrl) throw new Error("No audio_url returned from TTS");

      const audio = audioRef.current;
      if (!audio) throw new Error("Audio element not available");

      audio.onended = () => stopAudio();
      audio.onerror = () => {
        const mediaErr = audio.error;
        if (!audio.src) return;

        stopAudio();
        const code = mediaErr?.code;
        const msg =
          code === 1 ? "Audio aborted." :
          code === 2 ? "Network error loading audio." :
          code === 3 ? "Audio decode error." :
          code === 4 ? "Audio source not supported." :
          "Audio playback error.";
        setError(msg);
      };

      audio.crossOrigin = "anonymous";
      audio.src = audioUrl;
      audio.load();

      await new Promise((resolve, reject) => {
        const ok = () => resolve();
        const bad = () => reject(new Error("Audio failed to load."));
        audio.addEventListener("canplay", ok, { once: true });
        audio.addEventListener("error", bad, { once: true });
      });

      await audio.play();
      setIsPlaying(true);

      const loop = () => {
        const t = audio.currentTime || 0;
        let activeIndex = null;

        for (let i = 0; i < timings.length; i++) {
          const it = timings[i];
          if (typeof it.start !== "number" || typeof it.end !== "number") continue;
          if (t >= it.start && t <= it.end) {
            activeIndex = it.word_index;
            break;
          }
          if (t < it.start) break;
        }

        if (activeIndex !== null) highlightWord(activeIndex);
        else clearHighlights();

        if (!audio.paused && !audio.ended) {
          rafRef.current = requestAnimationFrame(loop);
        }
      };

      rafRef.current = requestAnimationFrame(loop);
    } catch (e) {
      stopAudio();
      setError(e.message || "Failed to start TTS");
    }
  };

  const handleToggleRead = () => {
    if (isPlaying) stopAudio();
    else startReadingPage();
  };

  const fetchWordDefinition = async (word) => {
    try {
      setLoadingDefinition(true);
      setError(null);
      
      const res = await fetch(`${API_BASE}/book_reader/definition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word }),
      });
      
      if (!res.ok) {
        throw new Error(`Failed to fetch definition (${res.status})`);
      }
      
      const data = await res.json();
      setWordDefinition(data);
      
      // Auto-scroll to Word Helper section after definition loads
      setTimeout(() => {
        const wordHelperElement = document.getElementById("word-helper-section");
        if (wordHelperElement) {
          wordHelperElement.scrollIntoView({ 
            behavior: "smooth", 
            block: "nearest" 
          });
        }
      }, 100);
      
    } catch (e) {
      console.error("Error fetching definition:", e);
      setError(e.message || "Failed to fetch word definition");
    } finally {
      setLoadingDefinition(false);
    }
  };

  const handleWordClick = (word) => {
    console.log("Word clicked:", word);
    stopDefinitionAudio(); // Stop any playing definition audio
    fetchWordDefinition(word);
  };

  const requestDefinitionAudio = async (text) => {
    const words = text.split(/\s+/).filter(w => w.length > 0);
    
    const res = await fetch(`${API_BASE}/book_reader/generate-definition-audio`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ 
        text: text,
        words: words 
      }),
    });
    
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`TTS failed (${res.status}). ${txt}`);
    }
    
    return res.json();
  };

  const startReadingDefinition = async () => {
    if (!wordDefinition) return;

    try {
      stopDefinitionAudio();
      setError(null);

      // Build text for UI
      const wordPart = wordDefinition.word;
      const defPart = wordDefinition.definition;
      const chinesePart = "Chinese translation: " + wordDefinition.chinese_translation;
      const fullText = `${wordPart}. ${defPart}. ${chinesePart}`;
      
      const tts = await requestDefinitionAudio(fullText);
      const audioUrl = tts.audio_url;
      const timings = normalizeTimings(tts.timings);

      if (!audioUrl) throw new Error("No audio_url returned from TTS");

      const audio = definitionAudioRef.current;
      if (!audio) throw new Error("Audio element not available");

      audio.onended = () => stopDefinitionAudio();
      audio.onerror = () => {
        const mediaErr = audio.error;
        if (!audio.src) return;

        stopDefinitionAudio();
        setError("Failed to play definition audio");
      };

      audio.crossOrigin = "anonymous";
      audio.src = audioUrl;
      audio.load();

      await new Promise((resolve, reject) => {
        const ok = () => resolve();
        const bad = () => reject(new Error("Audio failed to load."));
        audio.addEventListener("canplay", ok, { once: true });
        audio.addEventListener("error", bad, { once: true });
      });

      await audio.play();
      setIsPlayingDefinition(true);

      // Highlight words as they're read
      const loop = () => {
        const t = audio.currentTime || 0;
        let activeIndex = null;

        for (let i = 0; i < timings.length; i++) {
          const it = timings[i];
          if (typeof it.start !== "number" || typeof it.end !== "number") continue;
          if (t >= it.start && t <= it.end) {
            activeIndex = it.word_index;
            break;
          }
          if (t < it.start) break;
        }

        // Highlight the active word
        const spans = document.querySelectorAll('.definition-word');
        spans.forEach((span, idx) => {
          if (activeIndex !== null && idx === activeIndex) {
            span.classList.add('highlight-definition');
          } else {
            span.classList.remove('highlight-definition');
          }
        });

        if (!audio.paused && !audio.ended) {
          definitionRafRef.current = requestAnimationFrame(loop);
        }
      };

      definitionRafRef.current = requestAnimationFrame(loop);
    } catch (e) {
      stopDefinitionAudio();
      setError(e.message || "Failed to read definition");
    }
  };

  const handleToggleReadDefinition = () => {
    if (isPlayingDefinition) stopDefinitionAudio();
    else startReadingDefinition();
  };

  useEffect(() => {
    return () => {
      stopAudio();
      stopDefinitionAudio();
    };
  }, []);

  if (error) {
    return (
      <div style={{ 
        padding: 24, 
        background: "rgba(255,255,255,0.95)",
        borderRadius: 16,
        color: "#d32f2f",
        textAlign: "center",
        boxShadow: "0 8px 32px rgba(0,0,0,0.1)"
      }}>
        ⚠️ {error}
      </div>
    );
  }

  if (!book) {
    return (
      <div style={{ 
        padding: 40,
        background: "rgba(255,255,255,0.95)",
        borderRadius: 16,
        textAlign: "center",
        boxShadow: "0 8px 32px rgba(0,0,0,0.1)"
      }}>
        Loading book...
      </div>
    );
  }

  if (!page) {
    return (
      <div style={{ 
        padding: 40,
        background: "rgba(255,255,255,0.95)",
        borderRadius: 16,
        textAlign: "center",
        boxShadow: "0 8px 32px rgba(0,0,0,0.1)"
      }}>
        No pages found.
      </div>
    );
  }

  return (
    <div style={{ 
      display: "flex", 
      alignItems: "center",
      gap: 20
    }}>
      {/* Left Arrow */}
      <button
        onClick={() => canGoPrev && goToPage(currentPageIndex - 1)}
        disabled={!canGoPrev}
        style={{
          width: 56,
          height: 56,
          borderRadius: "50%",
          border: "none",
          background: canGoPrev ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.4)",
          color: canGoPrev ? "#667eea" : "#999",
          fontSize: 24,
          cursor: canGoPrev ? "pointer" : "not-allowed",
          boxShadow: canGoPrev ? "0 4px 12px rgba(0,0,0,0.15)" : "none",
          transition: "all 0.2s",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0
        }}
        onMouseOver={(e) => {
          if (canGoPrev) {
            e.currentTarget.style.transform = "scale(1.1)";
            e.currentTarget.style.boxShadow = "0 6px 20px rgba(0,0,0,0.2)";
          }
        }}
        onMouseOut={(e) => {
          e.currentTarget.style.transform = "scale(1)";
          e.currentTarget.style.boxShadow = canGoPrev ? "0 4px 12px rgba(0,0,0,0.15)" : "none";
        }}
      >
        ◀
      </button>

      {/* Book Content */}
      <div style={{
        background: "rgba(255,255,255,0.95)",
        borderRadius: 16,
        padding: 24,
        boxShadow: "0 8px 32px rgba(0,0,0,0.1)",
        display: "flex",
        flexDirection: "column",
        gap: 20,
        minWidth: 500
      }}>
        {/* Page Info & Controls */}
        <div style={{ 
          display: "flex", 
          justifyContent: "space-between",
          alignItems: "center",
          paddingBottom: 16,
          borderBottom: "2px solid #f0f0f0"
        }}>
          <div style={{ 
            fontSize: 16,
            fontWeight: 600,
            color: "#555"
          }}>
            Page {page.pageNumber} of {book.pages.length}
          </div>

          <button 
            onClick={handleToggleRead}
            style={{
              padding: "12px 28px",
              borderRadius: 24,
              border: "none",
              background: isPlaying 
                ? "linear-gradient(135deg, #f093fb 0%, #f5576c 100%)"
                : "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
              color: "#fff",
              fontSize: 15,
              fontWeight: 600,
              cursor: "pointer",
              boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
              transition: "all 0.2s"
            }}
            onMouseOver={(e) => {
              e.currentTarget.style.transform = "translateY(-2px)";
              e.currentTarget.style.boxShadow = "0 6px 20px rgba(0,0,0,0.2)";
            }}
            onMouseOut={(e) => {
              e.currentTarget.style.transform = "translateY(0)";
              e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.15)";
            }}
          >
            {isPlaying ? "⏸ Stop" : "▶ Read Page"}
          </button>
        </div>

        {/* Audio elements */}
        <audio ref={audioRef} preload="auto" />
        <audio ref={definitionAudioRef} preload="auto" />

        {/* Page Display */}
        <PageWithOverlay page={page} onWordClick={handleWordClick} />

        {/* Word Helper */}
        <div id="word-helper-section">
          <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 8
          }}>
            <h3 style={{ 
              fontSize: 15,
              fontWeight: 600,
              margin: 0,
              color: "#555",
              textTransform: "uppercase",
              letterSpacing: "0.5px"
            }}>
              📖 Word Helper
            </h3>
            
            {wordDefinition && (
              <button
                onClick={handleToggleReadDefinition}
                style={{
                  padding: "6px 16px",
                  borderRadius: 16,
                  border: "none",
                  background: isPlayingDefinition
                    ? "linear-gradient(135deg, #f093fb 0%, #f5576c 100%)"
                    : "linear-gradient(135deg, #4CAF50 0%, #45a049 100%)",
                  color: "#fff",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                  boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
                  transition: "all 0.2s"
                }}
                onMouseOver={(e) => {
                  e.currentTarget.style.transform = "translateY(-1px)";
                  e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.2)";
                }}
                onMouseOut={(e) => {
                  e.currentTarget.style.transform = "translateY(0)";
                  e.currentTarget.style.boxShadow = "0 2px 8px rgba(0,0,0,0.15)";
                }}
              >
                {isPlayingDefinition ? "⏸ Stop" : "🔊 Read"}
              </button>
            )}
          </div>
          
          <div
            id="tutor-content"
            style={{
              fontSize: 14,
              background: "#f8f9fa",
              border: "2px solid #e0e0e0",
              borderRadius: 8,
              padding: 16,
              minHeight: 80,
              color: "#666",
              lineHeight: 1.6,
              overflowY: "auto",
              wordBreak: "break-word"
            }}
          >
            {loadingDefinition ? (
              <div style={{ color: "#667eea", fontWeight: 500 }}>
                🔍 Loading definition...
              </div>
            ) : wordDefinition ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {/* Word Title */}
                <div style={{ 
                  fontSize: 18, 
                  fontWeight: 700, 
                  color: "#333",
                  borderBottom: "2px solid #e0e0e0",
                  paddingBottom: 8
                }}>
                  {wordDefinition.word.split(/\s+/).map((word, idx) => (
                    <span key={idx} className="definition-word" style={{ marginRight: 4 }}>
                      {word}
                    </span>
                  ))}
                </div>
                
                {/* English Definition */}
                <div style={{ fontSize: 14, lineHeight: 1.5 }}>
                  {wordDefinition.definition.split(/\s+/).map((word, idx) => (
                    <span 
                      key={idx + wordDefinition.word.split(/\s+/).length} 
                      className="definition-word" 
                      style={{ marginRight: 4 }}
                    >
                      {word}
                    </span>
                  ))}
                </div>
                
                {/* Chinese Translation */}
                <div style={{ 
                  fontSize: 15,
                  color: "#667eea",
                  fontWeight: 600,
                  marginTop: 4
                }}>
                  中文: {wordDefinition.chinese_translation.split(/\s+/).map((word, idx) => (
                    <span 
                      key={idx + wordDefinition.word.split(/\s+/).length + wordDefinition.definition.split(/\s+/).length} 
                      className="definition-word" 
                      style={{ marginRight: 4 }}
                    >
                      {word}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div style={{ 
                display: "flex", 
                alignItems: "center", 
                justifyContent: "center",
                height: "100%",
                color: "#999"
              }}>
                Click a word to learn more about it.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right Arrow */}
      <button
        onClick={() => canGoNext && goToPage(currentPageIndex + 1)}
        disabled={!canGoNext}
        style={{
          width: 56,
          height: 56,
          borderRadius: "50%",
          border: "none",
          background: canGoNext ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.4)",
          color: canGoNext ? "#667eea" : "#999",
          fontSize: 24,
          cursor: canGoNext ? "pointer" : "not-allowed",
          boxShadow: canGoNext ? "0 4px 12px rgba(0,0,0,0.15)" : "none",
          transition: "all 0.2s",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0
        }}
        onMouseOver={(e) => {
          if (canGoNext) {
            e.currentTarget.style.transform = "scale(1.1)";
            e.currentTarget.style.boxShadow = "0 6px 20px rgba(0,0,0,0.2)";
          }
        }}
        onMouseOut={(e) => {
          e.currentTarget.style.transform = "scale(1)";
          e.currentTarget.style.boxShadow = canGoNext ? "0 4px 12px rgba(0,0,0,0.15)" : "none";
        }}
      >
        ▶
      </button>
    </div>
  );
}

function PageWithOverlay({ page, onWordClick }) {
  const [aspectRatio, setAspectRatio] = useState(null);

  useEffect(() => {
    setAspectRatio(null);
  }, [page.imageUrl]);

  const onImageLoad = (e) => {
    const img = e.currentTarget;
    const ratio = img.naturalHeight / img.naturalWidth;
    setAspectRatio(ratio || 1.4);
  };

  const padFactor = 0.05;
  const containerWidth = 500;
  const containerHeight = aspectRatio ? containerWidth * aspectRatio : containerWidth * 1.4;

  return (
    <div
      style={{
        position: "relative",
        width: containerWidth,
        maxWidth: containerWidth,
        height: containerHeight,
        border: "2px solid #e0e0e0",
        borderRadius: 12,
        overflow: "hidden",
        background: "#fff",
        margin: "0 auto",
        boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
        flexShrink: 0
      }}
    >
      <img
        src={page.imageUrl}
        alt={`Page ${page.pageNumber}`}
        onLoad={onImageLoad}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          display: "block",
        }}
      />

      <div style={{ position: "absolute", inset: 0 }}>
        {page.words?.map((word, idx) => {
          const width = word.widthPercent;
          const height = word.heightPercent;
          const left = word.xPercent - (width * padFactor) / 2;
          const top = word.yPercent - (height * padFactor) / 2;

          const safeLeft = Math.max(left, 0);
          const safeTop = Math.max(top, 0);

          return (
            <span
              key={idx}
              className="word-box"
              data-index={idx}
              data-word={word.text}
              style={{
                position: "absolute",
                left: `${safeLeft}%`,
                top: `${safeTop}%`,
                width: `${width * (1 + padFactor)}%`,
                height: `${height * (1 + padFactor)}%`,
                cursor: "pointer",
              }}
              onClick={(e) => {
                onWordClick(word.text);
                e.stopPropagation();
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

export default BookReader;