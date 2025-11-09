import React from "react";
import { motion } from "framer-motion";
// import logo from "../assets/IvyReadLogo.webp"; 

export default function Header() {
  return (
    <div
      style={{
        padding: "100px 32px 60px",
        textAlign: "center",
        background: "linear-gradient(180deg, #A7F3D0 0%, #6EE7B7 100%)",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: "10%",
          left: "15%",
          width: "80px",
          height: "80px",
          backgroundColor: "#FBBF24",
          borderRadius: "50%",
          opacity: 0.4,
          animation: "float 6s ease-in-out infinite",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: "15%",
          right: "10%",
          width: "100px",
          height: "100px",
          backgroundColor: "#60A5FA",
          borderRadius: "50%",
          opacity: 0.4,
          animation: "float 8s ease-in-out infinite",
        }}
      />

      <motion.h1
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.8, type: "spring" }}
        style={{
          fontSize: "3rem",
          color: "#065F46",
          fontFamily: "'Fredoka One', cursive",
        }}
      >
        🌱 Welcome to IvyRead Learning
      </motion.h1>

      <motion.p
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5, duration: 0.6 }}
        style={{
          fontSize: "1.2rem",
          color: "#064E3B",
          maxWidth: "600px",
          margin: "20px auto",
          lineHeight: 1.5,
          fontFamily: "'Poppins', sans-serif",
        }}
      >
        Fun, interactive reading and speaking practice — powered by AI and
        designed by teachers for joyful learning.
      </motion.p>

      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.2 }}
        style={{
          color: "#065F46",
          fontFamily: "'Poppins', sans-serif",
        }}
      >
        📘 Developed by American school teachers
      </motion.p>
    </div>
  );
}