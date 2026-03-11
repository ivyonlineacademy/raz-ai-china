import { useNavigate } from "react-router-dom";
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
      if (!matched) return null;
    }

    cursor = searchIndex;
    return start === null || lastMatch === null ? null : { start, end: lastMatch };
  });
}

function BookReader({ bookId, useApi = true }) {
  const navigate = useNavigate();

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
    if (useApi) return `${BOOKS_API_BASE}/books/${encodeURIComponent(bookId)}/reading`;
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
    document.querySelectorAll(".word-box").forEach((box, i) => {
      if (predicate(i)) box.classList.add("highlight");
      else box.classList.remove("highlight");
    });
  };

  const highlightWord = (index) => highlightWords((i) => index !== null && i === index);
  const highlightSentence = (range) => {
    if (!range) { clearHighlights(); return; }
    highlightWords((i) => i >= range.start && i <= range.end);
  };
  const clearHighlights = () => highlightWords(() => false);

  const cleanupFeedbackAudio = () => {
    if (feedbackAudioRef.current) { feedbackAudioRef.current.pause(); feedbackAudioRef.current = null; }
    if (feedbackAudioUrlRef.current) { URL.revokeObjectURL(feedbackAudioUrlRef.current); feedbackAudioUrlRef.current = null; }
  };

  const stopAudio = () => {
    setIsPlayingModel(false);
    if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    const audio = audioRef.current;
    if (!audio) return;
    audio.onended = null; audio.onerror = null;
    try { audio.pause(); audio.currentTime = 0; audio.removeAttribute("src"); audio.load(); } catch {}
  };

  const stopDefinitionAudio = () => {
    setIsPlayingDefinition(false);
    if (definitionRafRef.current) { cancelAnimationFrame(definitionRafRef.current); definitionRafRef.current = null; }
    document.querySelectorAll(".definition-word").forEach((s) => s.classList.remove("highlight-definition"));
    const audio = definitionAudioRef.current;
    if (!audio) return;
    audio.onended = null; audio.onerror = null;
    try { audio.pause(); audio.currentTime = 0; audio.removeAttribute("src"); audio.load(); } catch {}
  };

  const cleanupRecording = () => {
    if (stopTimeoutRef.current) { clearTimeout(stopTimeoutRef.current); stopTimeoutRef.current = null; }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") mediaRecorderRef.current.stop();
    if (mediaStreamRef.current) { mediaStreamRef.current.getTracks().forEach((t) => t.stop()); mediaStreamRef.current = null; }
    mediaRecorderRef.current = null;
  };

  const resetCoachState = () => {
    stopAudio();
    cleanupRecording();
    cleanupFeedbackAudio();
    clearHighlights();
    if (advanceTimeoutRef.current) { clearTimeout(advanceTimeoutRef.current); advanceTimeoutRef.current = null; }
    setReaderSession(null);
    setCurrentSentenceIndex(0);
    setSentenceFeedback("");
    setSentenceScore(null);
    setCoachStatus("idle");
  };

  useEffect(() => {
    async function loadBook() {
      try {
        setError(null); setBook(null); setCurrentPageIndex(0); resetCoachState();
        const res = await fetch(getBookUrl());
        if (!res.ok) throw new Error(`Failed to load book data from ${url}`);
        setBook(await res.json());
      } catch (e) { setError(e.message || "Failed to load book"); }
    }
    loadBook();
  }, [bookId, useApi]);

  useEffect(() => {
    async function loadReaderSession() {
      if (!page?.pageNumber) return;
      try {
        setLoadingReaderSession(true);
        setError(null);
        stopAudio(); cleanupRecording(); cleanupFeedbackAudio(); clearHighlights();
        setSentenceFeedback(""); setSentenceScore(null); setCoachStatus("idle");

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
        try { data = await res.json(); } catch { data = null; }
        if (!res.ok) throw new Error(data?.detail || `Failed to create reader session (${res.status})`);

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
      stopAudio(); stopDefinitionAudio(); cleanupRecording(); cleanupFeedbackAudio();
      if (advanceTimeoutRef.current) clearTimeout(advanceTimeoutRef.current);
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
      if (!res.ok) throw new Error("Could not generate feedback audio.");
      const audioUrl = URL.createObjectURL(await res.blob());
      const audio = new Audio(audioUrl);
      feedbackAudioUrlRef.current = audioUrl;
      feedbackAudioRef.current = audio;
      audio.onended = () => cleanupFeedbackAudio();
      await audio.play();
    } catch (err) { console.error("Feedback playback failed:", err); }
  };

  const playSentenceModelAudio = async (sentence = currentSentence) => {
    if (!sentence?.model_audio_url) return;
    try {
      stopAudio(); setError(null); setCoachStatus("playing-model");
      highlightSentence(currentSentenceRange);
      const audio = audioRef.current;
      if (!audio) throw new Error("Audio element not available");
      audio.onended = () => { setIsPlayingModel(false); setCoachStatus("ready"); highlightSentence(currentSentenceRange); };
      audio.onerror = () => { stopAudio(); setCoachStatus("idle"); setError("Failed to play sentence audio."); };
      audio.crossOrigin = "anonymous"; audio.src = sentence.model_audio_url; audio.load();
      await new Promise((resolve, reject) => {
        audio.addEventListener("canplay", resolve, { once: true });
        audio.addEventListener("error", () => reject(new Error("Audio failed to load.")), { once: true });
      });
      await audio.play(); setIsPlayingModel(true);
    } catch (e) { stopAudio(); setCoachStatus("idle"); setError(e.message || "Failed to play the model sentence"); }
  };

  const submitSentenceAttempt = async (audioBlob) => {
    if (!readerSession?.session_id || !currentSentence) throw new Error("Reader session is not ready yet.");
    setCoachStatus("grading");

    const formData = new FormData();
    formData.append("audio", audioBlob, "sentence-attempt.webm");
    formData.append("session_id", readerSession.session_id);
    formData.append("child_id", DEFAULT_CHILD_ID);
    formData.append("target_sentence", currentSentence.text);
    formData.append("sentence_index", String(currentSentence.index));
    formData.append("native_language", "Unknown");

    const res = await fetch(`${AI_LOGIC_API_BASE}/reader/assess`, { method: "POST", body: formData });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok) throw new Error(data?.detail || "Sentence assessment failed.");

    setSentenceFeedback(data.feedback || "");
    setSentenceScore(typeof data.score === "number" ? data.score : null);
    if (data.feedback) speakFeedback(data.feedback);

    if (data.passed) {
      setCoachStatus("passed");
      advanceTimeoutRef.current = setTimeout(() => {
        const nextIndex = currentSentenceIndex + 1;
        if (nextIndex >= (readerSession.sentences?.length || 0)) {
          setCoachStatus("complete"); clearHighlights(); return;
        }
        setCurrentSentenceIndex(nextIndex);
        setSentenceFeedback(""); setSentenceScore(null); setCoachStatus("idle");
      }, 1400);
      return;
    }

    setCoachStatus("ready");
    highlightSentence(currentSentenceRange);
  };

  const startRecording = async () => {
    if (!currentSentence) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Audio recording is not supported in this browser. Try Chrome or Safari with microphone access enabled.");
      return;
    }
    if (isRecording) return;

    try {
      setError(null); stopAudio(); cleanupRecording();
      audioChunksRef.current = [];
      setCoachStatus("recording");
      highlightSentence(currentSentenceRange);

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunksRef.current.push(e.data); };
      recorder.onerror = () => { setError("The microphone recording failed. Try again."); setCoachStatus("ready"); cleanupRecording(); };
      recorder.onstop = async () => {
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        cleanupRecording();
        if (!blob.size) { setError("I didn't hear anything. Try speaking a bit louder."); setCoachStatus("ready"); return; }
        try { await submitSentenceAttempt(blob); }
        catch (err) { console.error("Sentence assessment failed:", err); setError(err.message || "The sentence assessment request failed."); setCoachStatus("ready"); }
      };

      recorder.start();
      stopTimeoutRef.current = setTimeout(() => {
        if (recorder.state !== "inactive") recorder.stop();
      }, RECORDING_MS);
    } catch (err) {
      console.error("Error starting recording:", err);
      setError("The microphone is not ready yet. Check permissions and try again.");
      setCoachStatus("ready"); cleanupRecording();
    }
  };

  const fetchWordDefinition = async (word) => {
    try {
      setLoadingDefinition(true); setError(null);
      const res = await fetch(`${BOOKS_API_BASE}/book_reader/definition`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word }),
      });
      if (!res.ok) throw new Error(`Failed to fetch definition (${res.status})`);
      setWordDefinition(await res.json());
    } catch (e) { setError(e.message || "Failed to fetch word definition"); }
    finally { setLoadingDefinition(false); }
  };

  const handleWordClick = (word) => { stopDefinitionAudio(); fetchWordDefinition(word); };

  const requestDefinitionAudio = async (text) => {
    const words = text.split(/\s+/).filter((w) => w.length > 0);
    const res = await fetch(`${BOOKS_API_BASE}/book_reader/generate-definition-audio`, {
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
      audio.onerror = () => { stopDefinitionAudio(); setError("Failed to play definition audio"); };
      audio.crossOrigin = "anonymous"; audio.src = audioUrl; audio.load();
      await new Promise((resolve, reject) => {
        audio.addEventListener("canplay", resolve, { once: true });
        audio.addEventListener("error", () => reject(new Error("Audio failed to load.")), { once: true });
      });
      await audio.play(); setIsPlayingDefinition(true);
      const loop = () => {
        const t = audio.currentTime || 0;
        let activeIndex = null;
        for (let i = 0; i < timings.length; i++) {
          const item = timings[i];
          if (typeof item.start !== "number" || typeof item.end !== "number") continue;
          if (t >= item.start && t <= item.end) { activeIndex = item.word_index; break; }
          if (t < item.start) break;
        }
        document.querySelectorAll(".definition-word").forEach((span, idx) => {
          if (activeIndex !== null && idx === activeIndex) span.classList.add("highlight-definition");
          else span.classList.remove("highlight-definition");
        });
        if (!audio.paused && !audio.ended) definitionRafRef.current = requestAnimationFrame(loop);
      };
      definitionRafRef.current = requestAnimationFrame(loop);
    } catch (e) { stopDefinitionAudio(); setError(e.message || "Failed to read definition"); }
  };

  const handleToggleReadDefinition = () => {
    if (isPlayingDefinition) stopDefinitionAudio();
    else startReadingDefinition();
  };

  const handleProceedToQuiz = () => { stopAudio(); stopDefinitionAudio(); navigate(`/quiz/${bookId}`); };

  useEffect(() => () => { stopAudio(); stopDefinitionAudio(); }, []);

  const btnBase = {
    borderRadius: 24, border: "none", color: "#fff", fontWeight: 700,
    cursor: "pointer", transition: "all 0.2s", boxShadow: "0 3px 10px rgba(0,0,0,0.15)",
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
      <div style={{ padding: 24, background: "rgba(255,255,255,0.95)", borderRadius: 16, color: "#d32f2f", textAlign: "center", boxShadow: "0 8px 32px rgba(0,0,0,0.1)" }}>
        ⚠️ {error}
      </div>
    );
  }
  if (!book) {
    return (
      <div style={{ padding: 40, background: "rgba(255,255,255,0.95)", borderRadius: 16, textAlign: "center", boxShadow: "0 8px 32px rgba(0,0,0,0.1)" }}>
        Loading book...
      </div>
    );
  }
  if (!page) {
    return (
      <div style={{ padding: 40, background: "rgba(255,255,255,0.95)", borderRadius: 16, textAlign: "center", boxShadow: "0 8px 32px rgba(0,0,0,0.1)" }}>
        No pages found.
      </div>
    );
  }

  return (
    <>
      <style>{`
        .br-outer {
          display: flex;
          align-items: flex-start;
          justify-content: center;
          gap: 14px;
          width: 100%;
          min-height: calc(100vh - 96px);
        }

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
          gap: 8px;
        }

        .br-page-area {
          height: calc(100vh - 220px);
          min-height: 500px;
          overflow: hidden;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 8px 0;
        }

        .br-coach-panel {
          flex-shrink: 0;
          border-top: 2px solid #f0f0f0;
          padding-top: 10px;
          margin-top: 6px;
        }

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
          position: sticky;
          top: calc(50vh - 80px);
        }

        @media (max-width: 768px) {
          .br-outer { height: auto; min-height: unset; flex-direction: column; gap: 10px; }
          .br-nav-btn { display: none; }
          .br-card { width: 100%; }
          .br-page-area { height: auto; min-height: unset; overflow: visible; display: block; padding: 6px 0; }
          .br-word-helper { height: auto; max-height: 220px; }
          .br-mobile-nav { display: flex !important; }
        }

        @media (min-width: 769px) {
          .br-mobile-nav { display: none !important; }
        }
      `}</style>

      <div className="br-outer">
        {/* Left nav */}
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

          {/* Top bar: page info + coach controls + quiz button */}
          <div className="br-topbar">
            <span style={{ fontSize: 14, fontWeight: 600, color: "#666", flexShrink: 0 }}>
              Page {page.pageNumber} of {book.pages.length}
            </span>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
              <button
                onClick={() => playSentenceModelAudio()}
                disabled={!currentSentence || loadingReaderSession || isRecording || coachStatus === "grading"}
                style={{
                  ...btnBase, padding: "8px 14px", fontSize: 12,
                  background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
                  opacity: (!currentSentence || loadingReaderSession) ? 0.6 : 1,
                  cursor: (!currentSentence || loadingReaderSession) ? "not-allowed" : "pointer",
                }}
              >{coachButtonLabel}</button>

              <button
                onClick={startRecording}
                disabled={!currentSentence || loadingReaderSession || coachStatus === "playing-model" || coachStatus === "grading" || coachStatus === "complete"}
                style={{
                  ...btnBase, padding: "8px 14px", fontSize: 12,
                  background: isRecording
                    ? "linear-gradient(135deg, #f093fb 0%, #f5576c 100%)"
                    : "linear-gradient(135deg, #4CAF50 0%, #45a049 100%)",
                  opacity: (!currentSentence || loadingReaderSession) ? 0.6 : 1,
                  cursor: (!currentSentence || loadingReaderSession) ? "not-allowed" : "pointer",
                }}
              >{isRecording ? "🎙 Listening..." : "🎙 Say it"}</button>

              <button
                onClick={handleProceedToQuiz}
                style={{ ...btnBase, padding: "8px 14px", fontSize: 12, background: "linear-gradient(135deg, #FFB703 0%, #FB8500 100%)" }}
                onMouseOver={(e) => { e.currentTarget.style.transform = "translateY(-1px)"; }}
                onMouseOut={(e) => { e.currentTarget.style.transform = "translateY(0)"; }}
              >🎯 Take Quiz</button>
            </div>
          </div>

          <audio ref={audioRef} preload="auto" style={{ display: "none" }} />
          <audio ref={definitionAudioRef} preload="auto" style={{ display: "none" }} />

          {/* Page image */}
          <div className="br-page-area">
            <PageWithOverlay page={page} onWordClick={(w) => { stopDefinitionAudio(); handleWordClick(w); }} />
          </div>

          {/* Mobile prev/next */}
          <div className="br-mobile-nav" style={{ justifyContent: "space-between", display: "none", paddingTop: 8 }}>
            <button onClick={() => canGoPrev && goToPage(currentPageIndex - 1)} disabled={!canGoPrev}
              style={{ ...btnBase, padding: "9px 20px", fontSize: 13, background: canGoPrev ? "linear-gradient(135deg,#667eea,#764ba2)" : "#ccc" }}
            >◀ Prev</button>
            <button onClick={() => canGoNext && goToPage(currentPageIndex + 1)} disabled={!canGoNext}
              style={{ ...btnBase, padding: "9px 20px", fontSize: 13, background: canGoNext ? "linear-gradient(135deg,#667eea,#764ba2)" : "#ccc" }}
            >Next ▶</button>
          </div>

          {/* Sentence coach panel */}
          <div className="br-coach-panel">
            <div style={{ padding: "10px 12px", borderRadius: 10, background: "#f8f9fa", border: "2px solid #e9ecef", color: "#444" }}>
              {loadingReaderSession ? (
                <div style={{ fontSize: 13, color: "#999" }}>Preparing sentence coach...</div>
              ) : currentSentence ? (
                <>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#667eea", marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    Sentence {currentSentenceIndex + 1} of {readerSession?.sentences?.length || 0}
                  </div>
                  <div style={{ fontSize: 15, lineHeight: 1.5, fontWeight: 600, marginBottom: 4 }}>
                    {currentSentence.text}
                  </div>
                  <div style={{ fontSize: 12, color: "#888" }}>
                    {coachStatus === "idle" && "Play the sentence, then record the student response."}
                    {coachStatus === "playing-model" && "Listen to the model reading."}
                    {coachStatus === "ready" && "Try the same sentence again. The page will not advance until it is correct."}
                    {coachStatus === "recording" && "Recording now... speak clearly."}
                    {coachStatus === "grading" && "Checking pronunciation..."}
                    {coachStatus === "passed" && "Correct. Moving to the next sentence."}
                    {coachStatus === "complete" && "This page is complete."}
                  </div>
                  {sentenceScore !== null && (
                    <div style={{ marginTop: 5, fontSize: 12, fontWeight: 700, color: "#555" }}>
                      Score: {sentenceScore}
                    </div>
                  )}
                  {sentenceFeedback && (
                    <div style={{ marginTop: 5, fontSize: 13, lineHeight: 1.5, color: "#444" }}>
                      {sentenceFeedback}
                    </div>
                  )}
                </>
              ) : (
                <div style={{ fontSize: 13, color: "#999" }}>No sentences available for this page.</div>
              )}
            </div>
          </div>

          {/* Word helper */}
          <div className="br-word-helper">
            <div className="br-word-helper-header">
              <span style={{ fontSize: 11, fontWeight: 700, color: "#999", textTransform: "uppercase", letterSpacing: "0.8px" }}>
                📖 Word Helper
              </span>
              {wordDefinition && (
                <button
                  onClick={handleToggleReadDefinition}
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

        {/* Right nav */}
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