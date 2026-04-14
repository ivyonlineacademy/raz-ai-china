import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { supabase } from "../supabaseClient";

export default function VideoPlayer({ lesson, onClose }) {
  const videoRef = useRef(null);
  const [videoUrl, setVideoUrl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!lesson?.supabasePath) return;

    setVideoUrl(null);
    setError(null);
    setLoading(true);

    const { data, error: storageError } = supabase.storage
      .from("lesson-videos")
      .getPublicUrl(lesson.supabasePath);

    if (storageError) {
      setError("Could not load video.");
    } else {
      setVideoUrl(data.publicUrl);
    }
    setLoading(false);
  }, [lesson?.supabasePath]);

  if (!lesson) return null;

  return (
    <AnimatePresence>
      <motion.div
        key="player"
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -16 }}
        transition={{ type: "spring", stiffness: 120, damping: 18 }}
        style={{
          background: "#064E3B",
          borderRadius: "24px",
          overflow: "hidden",
          boxShadow: "0 20px 60px rgba(6,78,59,0.35)",
          marginBottom: "40px",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "18px 24px",
            background: "rgba(0,0,0,0.2)",
          }}
        >
          <div>
            <h2
              style={{
                fontFamily: "'Baloo 2', cursive",
                fontWeight: 800,
                fontSize: "1.15rem",
                color: "#FFFFFF",
                margin: 0,
              }}
            >
              {lesson.title}
            </h2>
            <p
              style={{
                fontSize: "13px",
                color: "#A7F3D0",
                margin: 0,
                fontFamily: "'Nunito', sans-serif",
                fontWeight: 600,
              }}
            >
              {lesson.category} · Ages {lesson.ageGroup} · {lesson.duration}
            </p>
          </div>

          <button
            onClick={onClose}
            style={{
              background: "rgba(255,255,255,0.12)",
              border: "none",
              borderRadius: "50%",
              width: "36px",
              height: "36px",
              cursor: "pointer",
              color: "#FFFFFF",
              fontSize: "18px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "background 0.2s",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.22)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.12)")}
            title="Close player"
          >
            ×
          </button>
        </div>

        {/* Video */}
        <div
          style={{
            position: "relative",
            paddingBottom: "56.25%",
            height: 0,
            background: "#000",
          }}
        >
          {loading && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#A7F3D0",
                fontFamily: "'Nunito', sans-serif",
                fontWeight: 700,
              }}
            >
              Loading…
            </div>
          )}
          {error && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#FCA5A5",
                fontFamily: "'Nunito', sans-serif",
                fontWeight: 700,
              }}
            >
              {error}
            </div>
          )}
          {videoUrl && (
            <video
              ref={videoRef}
              src={videoUrl}
              controls
              autoPlay
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                height: "100%",
              }}
            />
          )}
        </div>

        {/* Description */}
        <div style={{ padding: "16px 24px", background: "rgba(0,0,0,0.15)" }}>
          <p
            style={{
              color: "#D1FAE5",
              fontSize: "14px",
              fontFamily: "'Nunito', sans-serif",
              fontWeight: 600,
              margin: 0,
            }}
          >
            {lesson.description}
          </p>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
