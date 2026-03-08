import React, { useEffect, useMemo, useRef, useState } from "react";
import "./BookReader.css";

const BOOKS_API_BASE = "http://localhost:8000/api/v1";
const AI_LOGIC_API_BASE = import.meta.env.VITE_AI_LOGIC_API_BASE || "http://localhost:8000";
const DEFAULT_CHILD_ID = "book-reader";
const RECORDING_MS = 5000;

function normalizeTimings(timings) {
  if (!Array.isArray(timings)) return [];
  return [...timings]
    .filter((t) => typeof t.word_index === "number")
    .sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
}

function normalizeToken(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9']/g, "");
}

function buildSentenceRanges(pageWords, sentences) {
  if (!Array.isArray(pageWords) || !Array.isArray(sentences)) return [];

  const normalizedWords = pageWords.map((word, index) => ({
    index,
    token: normalizeToken(word?.text),
  }));

  let cursor = 0;

  return sentences.map((sentence) => {
    const tokens = String(sentence?.text || "")
      .split(/\s+/)
      .map(normalizeToken)
      .filter(Boolean);

    if (!tokens.length) return null;

    let start = null;
    let lastMatch = null;
    let searchIndex = cursor;

    for (const token of tokens) {
      let matched = false;
      while (searchIndex < normalizedWords.length) {
        if (normalizedWords[searchIndex].token === token) {
          if (start === null) start = normalizedWords[searchIndex].index;
          lastMatch = normalizedWords[searchIndex].index;
          searchIndex += 1;
          matched = true;
          break;
        }
        searchIndex += 1;
      }

      if (!matched) {
        return null;
      }
    }

    cursor = searchIndex;
    return start === null || lastMatch === null ? null : { start, end: lastMatch };
  });
}

function BookReader({ bookId, useApi = true }) {
  const [book, setBook] = useState(null);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [isPlayingModel, setIsPlayingModel] = useState(false);
  const [error, setError] = useState(null);
  const [wordDefinition, setWordDefinition] = useState(null);
  const [loadingDefinition, setLoadingDefinition] = useState(false);
  const [isPlayingDefinition, setIsPlayingDefinition] = useState(false);
  const [readerSession, setReaderSession] = useState(null);
  const [loadingReaderSession, setLoadingReaderSession] = useState(false);
  const [currentSentenceIndex, setCurrentSentenceIndex] = useState(0);
  const [sentenceFeedback, setSentenceFeedback] = useState("");
  const [sentenceScore, setSentenceScore] = useState(null);
  const [coachStatus, setCoachStatus] = useState("idle");

  const audioRef = useRef(null);
  const rafRef = useRef(null);
  const definitionAudioRef = useRef(null);
  const definitionRafRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const stopTimeoutRef = useRef(null);
  const feedbackAudioRef = useRef(null);
  const feedbackAudioUrlRef = useRef(null);
  const advanceTimeoutRef = useRef(null);

  const getBookUrl = () => {
    if (useApi) {
      return `${BOOKS_API_BASE}/books/${encodeURIComponent(bookId)}/reading`;
    }
    return null;
  };

  const page = book?.pages?.[currentPageIndex] || null;
  const sentenceRanges = useMemo(() => {
    return buildSentenceRanges(page?.words || [], readerSession?.sentences || []);
  }, [page, readerSession]);
  const currentSentence = readerSession?.sentences?.[currentSentenceIndex] || null;
  const currentSentenceRange = sentenceRanges[currentSentenceIndex] || null;
  const canGoPrev = book ? currentPageIndex > 0 : false;
  const canGoNext = book ? currentPageIndex < book.pages.length - 1 : false;
  const isRecording = coachStatus === "recording";

  const highlightWords = (predicate) => {
    const boxes = document.querySelectorAll(".word-box");
    boxes.forEach((box, i) => {
      if (predicate(i)) {
        box.classList.add("highlight");
      } else {
        box.classList.remove("highlight");
      }
    });
  };

  const highlightWord = (index) => {
    highlightWords((i) => index !== null && i === index);
  };

  const highlightSentence = (range) => {
    if (!range) {
      clearHighlights();
      return;
    }
    highlightWords((i) => i >= range.start && i <= range.end);
  };

  const clearHighlights = () => highlightWords(() => false);

  const cleanupFeedbackAudio = () => {
    if (feedbackAudioRef.current) {
      feedbackAudioRef.current.pause();
      feedbackAudioRef.current = null;
    }

    if (feedbackAudioUrlRef.current) {
      URL.revokeObjectURL(feedbackAudioUrlRef.current);
      feedbackAudioUrlRef.current = null;
    }
  };

  const stopAudio = () => {
    setIsPlayingModel(false);

    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const audio = audioRef.current;
    if (!audio) return;

    audio.onended = null;
    audio.onerror = null;

    try {
      audio.pause();
      audio.currentTime = 0;
      audio.removeAttribute("src");
      audio.load();
    } catch {}
  };

  const stopDefinitionAudio = () => {
    setIsPlayingDefinition(false);

    if (definitionRafRef.current) {
      cancelAnimationFrame(definitionRafRef.current);
      definitionRafRef.current = null;
    }

    const spans = document.querySelectorAll(".definition-word");
    spans.forEach((span) => span.classList.remove("highlight-definition"));

    const audio = definitionAudioRef.current;
    if (!audio) return;

    audio.onended = null;
    audio.onerror = null;

    try {
      audio.pause();
      audio.currentTime = 0;
      audio.removeAttribute("src");
      audio.load();
    } catch {}
  };

  const cleanupRecording = () => {
    if (stopTimeoutRef.current) {
      clearTimeout(stopTimeoutRef.current);
      stopTimeoutRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }

    mediaRecorderRef.current = null;
  };

  const resetCoachState = () => {
    stopAudio();
    cleanupRecording();
    cleanupFeedbackAudio();
    clearHighlights();

    if (advanceTimeoutRef.current) {
      clearTimeout(advanceTimeoutRef.current);
      advanceTimeoutRef.current = null;
    }

    setReaderSession(null);
    setCurrentSentenceIndex(0);
    setSentenceFeedback("");
    setSentenceScore(null);
    setCoachStatus("idle");
  };

  useEffect(() => {
    async function loadBook() {
      try {
        setError(null);
        setBook(null);
        setCurrentPageIndex(0);
        resetCoachState();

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

  useEffect(() => {
    async function loadReaderSession() {
      if (!page?.pageNumber) return;

      try {
        setLoadingReaderSession(true);
        setError(null);
        stopAudio();
        cleanupRecording();
        cleanupFeedbackAudio();
        clearHighlights();
        setSentenceFeedback("");
        setSentenceScore(null);
        setCoachStatus("idle");

        const res = await fetch(`${AI_LOGIC_API_BASE}/reader/session/new`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            book_id: Number(bookId),
            page_number: page.pageNumber,
            child_id: DEFAULT_CHILD_ID,
            native_language: "Unknown",
          }),
        });

        let data = null;
        try {
          data = await res.json();
        } catch {
          data = null;
        }

        if (!res.ok) {
          throw new Error(data?.detail || `Failed to create reader session (${res.status})`);
        }

        setReaderSession(data);
        setCurrentSentenceIndex(0);
      } catch (e) {
        setReaderSession(null);
        setError(e.message || "Failed to prepare sentence coach");
      } finally {
        setLoadingReaderSession(false);
      }
    }

    loadReaderSession();
  }, [bookId, page?.pageNumber]);

  useEffect(() => {
    if (coachStatus === "recording" || coachStatus === "grading") return;
    highlightSentence(currentSentenceRange);
  }, [coachStatus, currentSentenceRange]);

  useEffect(() => {
    return () => {
      stopAudio();
      stopDefinitionAudio();
      cleanupRecording();
      cleanupFeedbackAudio();
      if (advanceTimeoutRef.current) {
        clearTimeout(advanceTimeoutRef.current);
      }
    };
  }, []);

  const goToPage = (newIndex) => {
    stopDefinitionAudio();
    setWordDefinition(null);
    setError(null);
    resetCoachState();
    setCurrentPageIndex(newIndex);
  };

  const speakFeedback = async (text) => {
    if (!text) return;

    cleanupFeedbackAudio();

    try {
      const res = await fetch(`${AI_LOGIC_API_BASE}/tts?text=${encodeURIComponent(text)}`);
      if (!res.ok) {
        throw new Error("Could not generate feedback audio.");
      }

      const audioBlob = await res.blob();
      const audioUrl = URL.createObjectURL(audioBlob);
      const audio = new Audio(audioUrl);

      feedbackAudioUrlRef.current = audioUrl;
      feedbackAudioRef.current = audio;

      audio.onended = () => {
        cleanupFeedbackAudio();
      };

      await audio.play();
    } catch (err) {
      console.error("Feedback playback failed:", err);
    }
  };

  const playSentenceModelAudio = async (sentence = currentSentence) => {
    if (!sentence?.model_audio_url) return;

    try {
      stopAudio();
      setError(null);
      setCoachStatus("playing-model");
      highlightSentence(currentSentenceRange);

      const audio = audioRef.current;
      if (!audio) throw new Error("Audio element not available");

      audio.onended = () => {
        setIsPlayingModel(false);
        setCoachStatus("ready");
        highlightSentence(currentSentenceRange);
      };

      audio.onerror = () => {
        stopAudio();
        setCoachStatus("idle");
        setError("Failed to play sentence audio.");
      };

      audio.crossOrigin = "anonymous";
      audio.src = sentence.model_audio_url;
      audio.load();

      await new Promise((resolve, reject) => {
        const ok = () => resolve();
        const bad = () => reject(new Error("Audio failed to load."));
        audio.addEventListener("canplay", ok, { once: true });
        audio.addEventListener("error", bad, { once: true });
      });

      await audio.play();
      setIsPlayingModel(true);
    } catch (e) {
      stopAudio();
      setCoachStatus("idle");
      setError(e.message || "Failed to play the model sentence");
    }
  };

  const submitSentenceAttempt = async (audioBlob) => {
    if (!readerSession?.session_id || !currentSentence) {
      throw new Error("Reader session is not ready yet.");
    }

    setCoachStatus("grading");

    const formData = new FormData();
    formData.append("audio", audioBlob, "sentence-attempt.webm");
    formData.append("session_id", readerSession.session_id);
    formData.append("child_id", DEFAULT_CHILD_ID);
    formData.append("target_sentence", currentSentence.text);
    formData.append("sentence_index", String(currentSentence.index));
    formData.append("native_language", "Unknown");

    const res = await fetch(`${AI_LOGIC_API_BASE}/reader/assess`, {
      method: "POST",
      body: formData,
    });

    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok) {
      throw new Error(data?.detail || "Sentence assessment failed.");
    }

    setSentenceFeedback(data.feedback || "");
    setSentenceScore(typeof data.score === "number" ? data.score : null);

    if (data.feedback) {
      speakFeedback(data.feedback);
    }

    if (data.passed) {
      setCoachStatus("passed");
      advanceTimeoutRef.current = setTimeout(() => {
        const nextIndex = currentSentenceIndex + 1;
        if (nextIndex >= (readerSession.sentences?.length || 0)) {
          setCoachStatus("complete");
          clearHighlights();
          return;
        }

        setCurrentSentenceIndex(nextIndex);
        setSentenceFeedback("");
        setSentenceScore(null);
        setCoachStatus("idle");
      }, 1400);
      return;
    }

    setCoachStatus("ready");
    highlightSentence(currentSentenceRange);
  };

  const startRecording = async () => {
    if (!currentSentence) return;

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(
        "Audio recording is not supported in this browser. Try Chrome or Safari with microphone access enabled."
      );
      return;
    }

    if (isRecording) return;

    try {
      setError(null);
      stopAudio();
      cleanupRecording();
      audioChunksRef.current = [];
      setCoachStatus("recording");
      highlightSentence(currentSentenceRange);

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);

      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        setError("The microphone recording failed. Try again.");
        setCoachStatus("ready");
        cleanupRecording();
      };

      recorder.onstop = async () => {
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });

        cleanupRecording();

        if (!blob.size) {
          setError("I didn’t hear anything. Try speaking a bit louder.");
          setCoachStatus("ready");
          return;
        }

        try {
          await submitSentenceAttempt(blob);
        } catch (err) {
          console.error("Sentence assessment failed:", err);
          setError(err.message || "The sentence assessment request failed.");
          setCoachStatus("ready");
        }
      };

      recorder.start();
      stopTimeoutRef.current = setTimeout(() => {
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      }, RECORDING_MS);
    } catch (err) {
      console.error("Error starting recording:", err);
      setError("The microphone is not ready yet. Check permissions and try again.");
      setCoachStatus("ready");
      cleanupRecording();
    }
  };

  const fetchWordDefinition = async (word) => {
    try {
      setLoadingDefinition(true);
      setError(null);

      const res = await fetch(`${BOOKS_API_BASE}/book_reader/definition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word }),
      });

      if (!res.ok) {
        throw new Error(`Failed to fetch definition (${res.status})`);
      }

      const data = await res.json();
      setWordDefinition(data);

      setTimeout(() => {
        const wordHelperElement = document.getElementById("word-helper-section");
        if (wordHelperElement) {
          wordHelperElement.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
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
    stopDefinitionAudio();
    fetchWordDefinition(word);
  };

  const requestDefinitionAudio = async (text) => {
    const words = text.split(/\s+/).filter((w) => w.length > 0);

    const res = await fetch(`${BOOKS_API_BASE}/book_reader/generate-definition-audio`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        words,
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

      const wordPart = wordDefinition.word;
      const defPart = wordDefinition.definition;
      const chinesePart = `Chinese translation: ${wordDefinition.chinese_translation}`;
      const fullText = `${wordPart}. ${defPart}. ${chinesePart}`;

      const tts = await requestDefinitionAudio(fullText);
      const audioUrl = tts.audio_url;
      const timings = normalizeTimings(tts.timings);

      if (!audioUrl) throw new Error("No audio_url returned from TTS");

      const audio = definitionAudioRef.current;
      if (!audio) throw new Error("Audio element not available");

      audio.onended = () => stopDefinitionAudio();
      audio.onerror = () => {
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

      const loop = () => {
        const t = audio.currentTime || 0;
        let activeIndex = null;

        for (let i = 0; i < timings.length; i += 1) {
          const item = timings[i];
          if (typeof item.start !== "number" || typeof item.end !== "number") continue;
          if (t >= item.start && t <= item.end) {
            activeIndex = item.word_index;
            break;
          }
          if (t < item.start) break;
        }

        const spans = document.querySelectorAll(".definition-word");
        spans.forEach((span, idx) => {
          if (activeIndex !== null && idx === activeIndex) {
            span.classList.add("highlight-definition");
          } else {
            span.classList.remove("highlight-definition");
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

  const coachButtonLabel = (() => {
    if (coachStatus === "playing-model") return "Playing sentence...";
    if (coachStatus === "recording") return "Listening...";
    if (coachStatus === "grading") return "Checking...";
    if (coachStatus === "complete") return "Page complete";
    return "Play sentence";
  })();

  if (error) {
    return (
      <div
        style={{
          padding: 24,
          background: "rgba(255,255,255,0.95)",
          borderRadius: 16,
          color: "#d32f2f",
          textAlign: "center",
          boxShadow: "0 8px 32px rgba(0,0,0,0.1)",
        }}
      >
        ⚠️ {error}
      </div>
    );
  }

  if (!book) {
    return (
      <div
        style={{
          padding: 40,
          background: "rgba(255,255,255,0.95)",
          borderRadius: 16,
          textAlign: "center",
          boxShadow: "0 8px 32px rgba(0,0,0,0.1)",
        }}
      >
        Loading book...
      </div>
    );
  }

  if (!page) {
    return (
      <div
        style={{
          padding: 40,
          background: "rgba(255,255,255,0.95)",
          borderRadius: 16,
          textAlign: "center",
          boxShadow: "0 8px 32px rgba(0,0,0,0.1)",
        }}
      >
        No pages found.
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 20,
      }}
    >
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
          flexShrink: 0,
        }}
      >
        ◀
      </button>

      <div
        style={{
          background: "rgba(255,255,255,0.95)",
          borderRadius: 16,
          padding: 24,
          boxShadow: "0 8px 32px rgba(0,0,0,0.1)",
          display: "flex",
          flexDirection: "column",
          gap: 20,
          minWidth: 500,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            paddingBottom: 16,
            borderBottom: "2px solid #f0f0f0",
            gap: 16,
          }}
        >
          <div
            style={{
              fontSize: 16,
              fontWeight: 600,
              color: "#555",
            }}
          >
            Page {page.pageNumber} of {book.pages.length}
          </div>

          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <button
              onClick={() => playSentenceModelAudio()}
              disabled={!currentSentence || loadingReaderSession || isRecording || coachStatus === "grading"}
              style={{
                padding: "12px 20px",
                borderRadius: 24,
                border: "none",
                background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
                color: "#fff",
                fontSize: 15,
                fontWeight: 600,
                cursor: !currentSentence || loadingReaderSession ? "not-allowed" : "pointer",
                opacity: !currentSentence || loadingReaderSession ? 0.7 : 1,
              }}
            >
              {coachButtonLabel}
            </button>
            <button
              onClick={startRecording}
              disabled={
                !currentSentence ||
                loadingReaderSession ||
                coachStatus === "playing-model" ||
                coachStatus === "grading" ||
                coachStatus === "complete"
              }
              style={{
                padding: "12px 20px",
                borderRadius: 24,
                border: "none",
                background: "linear-gradient(135deg, #4CAF50 0%, #45a049 100%)",
                color: "#fff",
                fontSize: 15,
                fontWeight: 600,
                cursor: !currentSentence || loadingReaderSession ? "not-allowed" : "pointer",
                opacity: !currentSentence || loadingReaderSession ? 0.7 : 1,
              }}
            >
              {isRecording ? "Recording..." : "Say it"}
            </button>
          </div>
        </div>

        <audio ref={audioRef} preload="auto" />
        <audio ref={definitionAudioRef} preload="auto" />

        <div
          style={{
            padding: 16,
            borderRadius: 12,
            background: "#f8f9fa",
            border: "2px solid #e9ecef",
            color: "#444",
          }}
        >
          {loadingReaderSession ? (
            <div>Preparing sentence coach...</div>
          ) : currentSentence ? (
            <>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#667eea", marginBottom: 8 }}>
                Sentence {currentSentenceIndex + 1} of {readerSession?.sentences?.length || 0}
              </div>
              <div style={{ fontSize: 18, lineHeight: 1.5, fontWeight: 600 }}>
                {currentSentence.text}
              </div>
              <div style={{ marginTop: 10, fontSize: 13, color: "#666" }}>
                {coachStatus === "idle" && "Play the sentence, then record the student response."}
                {coachStatus === "playing-model" && "Listen to the model reading."}
                {coachStatus === "ready" && "Try the same sentence again. The page will not advance until it is correct."}
                {coachStatus === "recording" && "Recording now... speak clearly."}
                {coachStatus === "grading" && "Checking pronunciation..."}
                {coachStatus === "passed" && "Correct. Moving to the next sentence."}
                {coachStatus === "complete" && "This page is complete."}
              </div>
              {sentenceScore !== null && (
                <div style={{ marginTop: 8, fontSize: 13, fontWeight: 600, color: "#555" }}>
                  Score: {sentenceScore}
                </div>
              )}
              {sentenceFeedback && (
                <div style={{ marginTop: 8, fontSize: 14, lineHeight: 1.5, color: "#444" }}>
                  {sentenceFeedback}
                </div>
              )}
            </>
          ) : (
            <div>No sentences available for this page.</div>
          )}
        </div>

        <PageWithOverlay page={page} onWordClick={handleWordClick} />

        <div id="word-helper-section">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 8,
            }}
          >
            <h3
              style={{
                fontSize: 15,
                fontWeight: 600,
                margin: 0,
                color: "#555",
                textTransform: "uppercase",
                letterSpacing: "0.5px",
              }}
            >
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
                  transition: "all 0.2s",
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
              wordBreak: "break-word",
            }}
          >
            {loadingDefinition ? (
              <div style={{ color: "#667eea", fontWeight: 500 }}>🔍 Loading definition...</div>
            ) : wordDefinition ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div
                  style={{
                    fontSize: 18,
                    fontWeight: 700,
                    color: "#333",
                    borderBottom: "2px solid #e0e0e0",
                    paddingBottom: 8,
                  }}
                >
                  {wordDefinition.word.split(/\s+/).map((word, idx) => (
                    <span key={idx} className="definition-word" style={{ marginRight: 4 }}>
                      {word}
                    </span>
                  ))}
                </div>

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

                <div
                  style={{
                    fontSize: 15,
                    color: "#667eea",
                    fontWeight: 600,
                    marginTop: 4,
                  }}
                >
                  中文:{" "}
                  {wordDefinition.chinese_translation.split(/\s+/).map((word, idx) => (
                    <span
                      key={
                        idx +
                        wordDefinition.word.split(/\s+/).length +
                        wordDefinition.definition.split(/\s+/).length
                      }
                      className="definition-word"
                      style={{ marginRight: 4 }}
                    >
                      {word}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  height: "100%",
                  color: "#999",
                }}
              >
                Click a word to learn more about it.
              </div>
            )}
          </div>
        </div>
      </div>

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
          flexShrink: 0,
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
        flexShrink: 0,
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
