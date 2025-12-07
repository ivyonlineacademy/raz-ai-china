import React, { useEffect, useState } from "react";

function BookReader({ bookId, useApi = false }) {
  const [book, setBook] = useState(null);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState(null);

  const getBookUrl = () => {
    if (useApi) {
      // TODO: backend endpoint to be implemented
      return `/api/books/${encodeURIComponent(bookId)}/reading`;
    }
    // static JSON for testing from public/
    return `/book_data/${bookId}_assets/${bookId}-reading.json`;
  };

  // Load book data when bookId/useApi changes
  useEffect(() => {
    async function loadBook() {
      try {
        setError(null);
        setBook(null);
        setCurrentPageIndex(0);

        const url = getBookUrl();
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error(`Failed to load book data from ${url}`);
        }
        const data = await res.json();
        setBook(data);
      } catch (e) {
        console.error(e);
        setError(e.message || "Failed to load book");
      }
    }

    loadBook();
  }, [bookId, useApi]);

  const clearHighlights = () => highlightWord(null);

  const highlightWord = (index) => {
    const boxes = document.querySelectorAll(".word-box");
    boxes.forEach((box, i) => {
      if (index !== null && i === index) {
        box.classList.add("highlight");
      } else {
        box.classList.remove("highlight");
      }
    });
  };

  const stopReading = () => {
    setSpeaking(false);
    setIsPlaying(false);
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    clearHighlights();
  };

  const startReadingPage = () => {
    if (!("speechSynthesis" in window)) {
      alert("Text-to-speech not supported in this browser.");
      return;
    }
    if (!book) return;

    const page = book.pages[currentPageIndex];
    const words = page.words || [];

    if (words.length === 0) {
      const u = new SpeechSynthesisUtterance(page.text);
      u.lang = "en-US";
      window.speechSynthesis.speak(u);
      return;
    }

    stopReading();
    setSpeaking(true);
    setIsPlaying(true);

    let idx = 0;

    const speakNext = () => {
      // we can't rely on `speaking` here because the updates are async,
      // so we just let it run whole page and stopReading() will cancel speechSynthesis
      if (idx >= words.length) {
        stopReading();
        return;
      }

      const w = words[idx];
      highlightWord(idx);

      const utterance = new SpeechSynthesisUtterance(w.text);
      utterance.lang = "en-US";

      utterance.onend = () => {
        idx++;
        speakNext();
      };

      utterance.onerror = () => {
        idx++;
        speakNext();
      };

      window.speechSynthesis.speak(utterance);
    };

    speakNext();
  };

  const handleToggleRead = () => {
    if (isPlaying) {
      stopReading();
    } else {
      startReadingPage();
    }
  };

  const goToPage = (newIndex) => {
    stopReading();
    setCurrentPageIndex(newIndex);
  };

  if (error) {
    return <div style={{ padding: 16, color: "red" }}>{error}</div>;
  }

  if (!book) {
    return (
      <div style={{ padding: 16 }}>
        Loading book <strong>{bookId}</strong>…
      </div>
    );
  }

  const page = book.pages[currentPageIndex];
  const totalPages = book.pages.length;
  const canGoPrev = currentPageIndex > 0;
  const canGoNext = currentPageIndex < totalPages - 1;

  return (
    <div
      style={{
        maxWidth: 480,
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        gap: 16,
      }}
    >
      <div>
        <h2 style={{ marginBottom: 4 }}>{book.title}</h2>
        <div style={{ color: "#555", fontSize: 14 }}>
          Book ID: <code>{book.book_id}</code>
        </div>
      </div>

      {/* Controls */}
      <div
        style={{
          display: "flex",
          gap: 8,
          alignItems: "center",
        }}
      >
        <button
          onClick={() => canGoPrev && goToPage(currentPageIndex - 1)}
          disabled={!canGoPrev}
        >
          ◀ Prev
        </button>
        <span style={{ minWidth: 120, textAlign: "center" }}>
          Page {page.pageNumber} / {totalPages}
        </span>
        <button
          onClick={() => canGoNext && goToPage(currentPageIndex + 1)}
          disabled={!canGoNext}
        >
          Next ▶
        </button>
        <button onClick={handleToggleRead}>
          {isPlaying ? "Stop" : "Read Page"}
        </button>
      </div>

      {/* Page container */}
      <PageWithOverlay page={page} />

      {/* TODO: implement teaching AI? This is just placeholder for now (could cause some problems so feel free to delte)*/}
      <div style={{ marginTop: 8 }}>
        <h3 style={{ fontSize: 16, marginBottom: 4 }}>Word Helper</h3>
        <div
          id="tutor-content"
          style={{
            fontSize: 14,
            background: "#fff",
            border: "1px solid #ccc",
            borderRadius: 8,
            padding: 8,
            minHeight: 80,
          }}
        >
          Click a word to learn more about it. (Connect /api/tutor/explain-word
          here.)
        </div>
      </div>
    </div>
  );
}

function PageWithOverlay({ page }) {
  const [aspectRatio, setAspectRatio] = useState(null);

  useEffect(() => {
    setAspectRatio(null);
  }, [page.imageUrl]);

  const onImageLoad = (e) => {
    const img = e.currentTarget;
    const ratio = img.naturalHeight / img.naturalWidth;
    setAspectRatio(ratio || 1.4);
  };

  const padFactor = 0.2;
  const containerWidth = 400;
  const containerHeight = aspectRatio
    ? containerWidth * aspectRatio
    : containerWidth * 1.4;

  return (
    <div
      style={{
        position: "relative",
        width: containerWidth,
        height: containerHeight,
        border: "1px solid #ccc",
        borderRadius: 8,
        overflow: "hidden",
        background: "#fff",
        margin: "0 auto",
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

      <div
        style={{
          position: "absolute",
          inset: 0,
        }}
      >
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
                const wordText = word.text;
                const tutor = document.getElementById("tutor-content");
                if (tutor) {
                  tutor.textContent = `Selected "${wordText}". (Connect tutor api here for word explanations, examples, etc.)`;
                }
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
