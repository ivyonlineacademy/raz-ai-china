import React from "react";

export default function Footer() {
  return (
    <div style={{
      width: '100%',
      background: '#065F46',
      padding: '24px 60px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      boxSizing: 'border-box',
      flexWrap: 'wrap',
      gap: '8px',
    }}>
      <div style={{
        fontFamily: "'Fredoka One', cursive",
        fontSize: '20px',
        color: '#fff',
      }}>
        🌱 IvyRead
      </div>
      <span style={{ fontSize: '13px', color: '#6EE7B7', fontWeight: 600, fontFamily: "'Nunito', sans-serif" }}>
        © 2025 IvyRead Learning
      </span>
      <span style={{ fontSize: '12px', color: '#A7F3D0', fontFamily: "'Nunito', sans-serif" }}>
        📘 Developed by American school teachers
      </span>
    </div>
  );
}
