// src/pages/Lessons.jsx
import React, { useState, useRef, useEffect } from "react";
import { motion } from "framer-motion";
import NavBar from "../components/NavBar";
import Footer from "../components/Footer";
import LessonCard from "../components/LessonCard";
import VideoPlayer from "../components/VideoPlayer";
import { supabase } from "../supabaseClient";

const CATEGORIES = ["All", "Reading", "Speaking", "Vocabulary", "Grammar", "Writing"];

export default function Lessons() {
  const [lessons, setLessons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeLesson, setActiveLesson] = useState(null);
  const [activeCategory, setActiveCategory] = useState("All");
  const [search, setSearch] = useState("");
  const playerRef = useRef(null);

  useEffect(() => {
    (async () => {
      const { data, error: fetchError } = await supabase
        .from("videos")
        .select("*")
        .order("created_at", { ascending: true });

      if (fetchError) {
        setError("Could not load lessons.");
      } else {
        // Map snake_case DB fields to camelCase for components
        setLessons(data.map((row) => ({
          id:           row.id,
          title:        row.title,
          description:  row.description,
          category:     row.category,
          ageGroup:     row.age_group,
          duration:     row.duration,
          level:        row.level,
          color:        row.color,
          accentColor:  row.accent_color,
          emoji:        row.emoji,
          supabasePath: row.supabase_path,
        })));
      }
      setLoading(false);
    })();
  }, []);

  const filtered = lessons.filter((l) => {
    const matchCat = activeCategory === "All" || l.category === activeCategory;
    const matchSearch =
      l.title.toLowerCase().includes(search.toLowerCase()) ||
      l.description.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchSearch;
  });

  const handleSelectLesson = (lesson) => {
    // Toggle off if clicking same lesson
    if (activeLesson?.id === lesson.id) {
      setActiveLesson(null);
      return;
    }
    setActiveLesson(lesson);
    // Scroll player into view smoothly
    setTimeout(() => {
      playerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  };

  if (loading) return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(160deg, #ECFDF5 0%, #D1FAE5 100%)" }}>
      <p style={{ fontFamily: "'Nunito', sans-serif", fontWeight: 700, color: "#065F46" }}>Loading lessons…</p>
    </div>
  );

  if (error) return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(160deg, #ECFDF5 0%, #D1FAE5 100%)" }}>
      <p style={{ fontFamily: "'Nunito', sans-serif", fontWeight: 700, color: "#DC2626" }}>{error}</p>
    </div>
  );

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "linear-gradient(160deg, #ECFDF5 0%, #D1FAE5 100%)",
        fontFamily: "'Nunito', sans-serif",
      }}
    >
      <NavBar />

      {/* Page header */}
      <div
        style={{
          background: "linear-gradient(135deg, #064E3B 0%, #065F46 100%)",
          padding: "100px 24px 48px",
          textAlign: "center",
        }}
      >
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
          <h1
            style={{
              fontFamily: "'Baloo 2', cursive",
              fontWeight: 800,
              fontSize: "clamp(2rem, 5vw, 3rem)",
              color: "#FFFFFF",
              margin: "0 0 12px",
            }}
          >
            Video Lessons
          </h1>
          <p
            style={{
              color: "#A7F3D0",
              fontSize: "1.05rem",
              fontWeight: 600,
              maxWidth: "480px",
              margin: "0 auto",
              lineHeight: 1.6,
            }}
          >
            Explore our growing library of engaging video lessons!
          </p>
        </motion.div>
      </div>

      <div style={{ maxWidth: "1140px", margin: "0 auto", padding: "40px 24px 80px" }}>

        {/* Search + Filter bar */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "12px",
            alignItems: "center",
            marginBottom: "36px",
          }}
        >
          {/* Search input */}
          <div style={{ position: "relative", flex: "1 1 220px", maxWidth: "320px" }}>
            <span
              style={{
                position: "absolute",
                left: "14px",
                top: "50%",
                transform: "translateY(-50%)",
                fontSize: "16px",
                color: "#9CA3AF",
              }}
            >
              🔍
            </span>
            <input
              type="text"
              placeholder="Search lessons..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                width: "100%",
                padding: "11px 16px 11px 40px",
                borderRadius: "50px",
                border: "2px solid #D1FAE5",
                background: "#FFFFFF",
                fontSize: "14px",
                fontFamily: "'Nunito', sans-serif",
                fontWeight: 600,
                color: "#064E3B",
                outline: "none",
                boxSizing: "border-box",
              }}
              onFocus={(e) => (e.target.style.borderColor = "#059669")}
              onBlur={(e) => (e.target.style.borderColor = "#D1FAE5")}
            />
          </div>

          {/* Category pills */}
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                style={{
                  padding: "9px 18px",
                  borderRadius: "50px",
                  border: "2px solid",
                  borderColor: activeCategory === cat ? "#059669" : "#D1FAE5",
                  background: activeCategory === cat ? "#059669" : "#FFFFFF",
                  color: activeCategory === cat ? "#FFFFFF" : "#065F46",
                  fontFamily: "'Nunito', sans-serif",
                  fontWeight: 700,
                  fontSize: "13px",
                  cursor: "pointer",
                  transition: "all 0.18s",
                }}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Results count */}
          <span style={{ marginLeft: "auto", fontSize: "13px", color: "#6B7280", fontWeight: 600 }}>
            {filtered.length} lesson{filtered.length !== 1 ? "s" : ""}
          </span>
        </motion.div>

        {/* ── Inline video player ── */}
        <div ref={playerRef}>
          <VideoPlayer lesson={activeLesson} onClose={() => setActiveLesson(null)} />
        </div>

        {/* ── Lesson grid ── */}
        {filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: "60px 0", color: "#6B7280" }}>
            <div style={{ fontSize: "48px", marginBottom: "16px" }}>🔍</div>
            <p style={{ fontWeight: 700, fontSize: "1.1rem" }}>No lessons found.</p>
            <p style={{ fontSize: "14px" }}>Try a different search or category.</p>
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
              gap: "22px",
            }}
          >
            {filtered.map((lesson, i) => (
              <motion.div
                key={lesson.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05, type: "spring", stiffness: 100 }}
              >
                <LessonCard
                  lesson={lesson}
                  isActive={activeLesson?.id === lesson.id}
                  onClick={handleSelectLesson}
                />
              </motion.div>
            ))}
          </div>
        )}
      </div>

      <Footer />
    </div>
  );
}