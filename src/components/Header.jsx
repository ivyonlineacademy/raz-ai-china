import React from "react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";

export default function Header() {
  const navigate = useNavigate();

  return (
    <div style={{
      width: '100%',
      background: 'linear-gradient(135deg, #065F46 0%, #047857 50%, #059669 100%)',
      padding: '80px 60px 70px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '40px',
      position: 'relative',
      overflow: 'hidden',
      boxSizing: 'border-box',
    }}>
      {/* Blobs */}
      <div style={{
        position: 'absolute', borderRadius: '50%', opacity: 0.12,
        width: '400px', height: '400px', background: '#34D399',
        top: '-100px', left: '-100px',
      }} />
      <div style={{
        position: 'absolute', borderRadius: '50%', opacity: 0.12,
        width: '300px', height: '300px', background: '#FBBF24',
        bottom: '-80px', right: '200px',
      }} />

      {/* Left */}
      <motion.div
        initial={{ opacity: 0, x: -30 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.7 }}
        style={{ flex: 1, position: 'relative', zIndex: 1 }}>

        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: '6px',
          background: 'rgba(251,191,36,0.25)',
          border: '1.5px solid rgba(251,191,36,0.5)',
          color: '#FBBF24',
          padding: '6px 16px', borderRadius: '24px',
          fontSize: '13px', fontWeight: 700, marginBottom: '22px',
        }}>
          ⭐ Made by American school teachers
        </div>

        <h1 style={{
          fontFamily: "'Fredoka One', cursive",
          fontSize: '3.8rem',
          color: '#fff',
          lineHeight: 1.1,
          marginBottom: '20px',
        }}>
          Reading is<br />
          <span style={{ color: '#6EE7B7' }}>an Adventure!</span>
        </h1>

        <p style={{
          fontSize: '1.1rem',
          color: '#A7F3D0',
          lineHeight: 1.7,
          marginBottom: '36px',
          maxWidth: '480px',
          fontFamily: "'Nunito', sans-serif",
        }}>
          Fun books, cool games, and AI-powered speaking practice — all in one place your kids will love.
        </p>

        <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
          <button
            onClick={() => navigate('/register')}
            style={{
              padding: '16px 36px',
              borderRadius: '32px',
              border: 'none',
              background: '#FBBF24',
              color: '#065F46',
              fontSize: '16px',
              fontWeight: 800,
              cursor: 'pointer',
              fontFamily: "'Nunito', sans-serif",
              boxShadow: '0 4px 0 #D97706',
              transition: 'all .2s',
            }}>
            🚀 Start for Free!
          </button>
          <button
            onClick={() => navigate('/login')}
            style={{
              padding: '16px 36px',
              borderRadius: '32px',
              border: '2px solid rgba(255,255,255,0.4)',
              background: 'rgba(255,255,255,0.1)',
              color: '#fff',
              fontSize: '16px',
              fontWeight: 700,
              cursor: 'pointer',
              fontFamily: "'Nunito', sans-serif",
              transition: 'all .2s',
            }}>
            Log in
          </button>
        </div>
      </motion.div>

      {/* Right: activity cards */}
      <motion.div
        initial={{ opacity: 0, x: 30 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.7, delay: 0.2 }}
        style={{
          flex: '0 0 340px',
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '14px',
          position: 'relative',
          zIndex: 1,
        }}>
        {[
          { emoji: '📚', label: 'Read Books' },
          { emoji: '🎮', label: 'Play Games' },
          { emoji: '🗣️', label: 'Speak Up' },
          { emoji: '🏆', label: 'Earn Badges' },
        ].map((item, i) => (
          <motion.div
            key={i}
            whileHover={{ translateY: -4, rotate: -1 }}
            style={{
              background: 'rgba(255,255,255,0.12)',
              border: '1.5px solid rgba(255,255,255,0.2)',
              borderRadius: '20px',
              padding: '20px 14px',
              textAlign: 'center',
              cursor: 'pointer',
            }}>
            <span style={{ fontSize: '36px', display: 'block', marginBottom: '8px' }}>{item.emoji}</span>
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#D1FAE5', fontFamily: "'Nunito', sans-serif" }}>{item.label}</span>
          </motion.div>
        ))}
      </motion.div>
    </div>
  );
}
