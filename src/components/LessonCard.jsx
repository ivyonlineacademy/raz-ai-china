// src/components/LessonCard.jsx
import React from "react";
import { motion } from "framer-motion";

export default function LessonCard({ lesson, isActive, onClick }) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 120, damping: 18 }}
      onClick={() => onClick(lesson)}
      style={{
        backgroundColor: "#FFFFFF",
        borderRadius: "20px",
        overflow: "hidden",
        cursor: "pointer",
        border: isActive ? "2.5px solid #059669" : "2.5px solid transparent",
        boxShadow: isActive
          ? "0 8px 30px rgba(5,150,105,0.2)"
          : "0 4px 16px rgba(0,0,0,0.07)",
        transition: "border-color 0.2s, box-shadow 0.2s",
        display: "flex",
        flexDirection: "column",
      }}
      whileHover={{
        y: -5,
        boxShadow: "0 12px 32px rgba(0,0,0,0.12)",
      }}
    >
      {/* Colored thumbnail area */}
      <div
        style={{
          background: lesson.color,
          height: "110px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
          fontSize: "52px",
        }}
      >
        {lesson.emoji}
        {/* Play overlay */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(0,0,0,0)",
            transition: "background 0.2s",
          }}
          className="play-overlay"
        >
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "50%",
              background: lesson.accentColor,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 4px 12px rgba(0,0,0,0.2)",
              opacity: isActive ? 1 : 0.85,
            }}
          >
            <span style={{ color: "#fff", fontSize: "16px", marginLeft: "3px" }}>▶</span>
          </div>
        </div>

        {/* Level badge */}
        <div
          style={{
            position: "absolute",
            top: "10px",
            right: "10px",
            background: lesson.accentColor,
            color: "#fff",
            fontSize: "11px",
            fontWeight: 700,
            padding: "3px 10px",
            borderRadius: "50px",
            fontFamily: "'Nunito', sans-serif",
          }}
        >
          {lesson.level}
        </div>
      </div>

      {/* Card body */}
      <div style={{ padding: "16px 18px 20px", flex: 1, display: "flex", flexDirection: "column" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            marginBottom: "8px",
          }}
        >
          <span
            style={{
              fontSize: "11px",
              fontWeight: 700,
              color: lesson.accentColor,
              textTransform: "uppercase",
              letterSpacing: "0.8px",
              fontFamily: "'Nunito', sans-serif",
            }}
          >
            {lesson.category}
          </span>
          <span style={{ color: "#D1D5DB", fontSize: "10px" }}>•</span>
          <span style={{ fontSize: "11px", color: "#9CA3AF", fontWeight: 600, fontFamily: "'Nunito', sans-serif" }}>
            Ages {lesson.ageGroup}
          </span>
        </div>

        <h3
          style={{
            fontFamily: "'Baloo 2', cursive",
            fontWeight: 700,
            fontSize: "1rem",
            color: "#064E3B",
            marginBottom: "6px",
            lineHeight: 1.3,
          }}
        >
          {lesson.title}
        </h3>

        <p
          style={{
            fontSize: "0.83rem",
            color: "#6B7280",
            lineHeight: 1.55,
            flex: 1,
            fontFamily: "'Nunito', sans-serif",
          }}
        >
          {lesson.description}
        </p>

        <div
          style={{
            marginTop: "14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span style={{ fontSize: "12px", color: "#9CA3AF", fontWeight: 600, fontFamily: "'Nunito', sans-serif" }}>
            ⏱ {lesson.duration}
          </span>
          <span
            style={{
              fontSize: "12px",
              fontWeight: 700,
              color: "#059669",
              fontFamily: "'Nunito', sans-serif",
            }}
          >
            {isActive ? "Now Playing ▶" : "Watch Lesson →"}
          </span>
        </div>
      </div>
    </motion.div>
  );
}