import React from "react";
import { motion } from "framer-motion";
import confetti from "canvas-confetti";
import { useNavigate } from "react-router-dom";

const features = [
  {
    emoji: '📖',
    title: 'Reading & Vocabulary',
    desc: 'Interactive books and games that make reading feel like an adventure.',
    bg: '#ECFDF5', border: '#A7F3D0',
    titleColor: '#065F46', btnBg: '#065F46',
  },
  {
    emoji: '🧩',
    title: 'Grammar & Comprehension',
    desc: 'Fun exercises to help kids master grammar and understand stories.',
    bg: '#EFF6FF', border: '#BFDBFE',
    titleColor: '#1D4ED8', btnBg: '#1D4ED8',
  },
  {
    emoji: '🗣️',
    title: 'Speaking & Pronunciation',
    desc: 'AI listens and gives friendly feedback to build speaking confidence.',
    bg: '#FDF2F8', border: '#FBCFE8',
    titleColor: '#9D174D', btnBg: '#9D174D',
  },
  {
    emoji: '🎮',
    title: 'Fun Games',
    desc: 'Learn English while playing games kids actually want to come back to.',
    bg: '#FFFBEB', border: '#FDE68A',
    titleColor: '#92400E', btnBg: '#92400E',
  },
];

export default function Features() {
  const navigate = useNavigate();

  const blastConfetti = () => {
    confetti({
      particleCount: 120,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#FBBF24', '#34D399', '#60A5FA', '#F472B6'],
    });
  };

  return (
    <div style={{ width: '100%', background: '#F0FDF4', padding: '72px 60px', boxSizing: 'border-box' }}>

      {/* Stats bar */}
      <div style={{
        display: 'flex',
        justifyContent: 'center',
        gap: '60px',
        background: '#D1FAE5',
        borderRadius: '20px',
        padding: '28px',
        marginBottom: '72px',
        flexWrap: 'wrap',
      }}>
        {[
          { num: '500+', lbl: 'Books & Stories' },
          { num: '4',    lbl: 'Learning Modes' },
          { num: 'AI',   lbl: 'Powered Feedback' },
          { num: '100%', lbl: 'Teacher Approved' },
        ].map((s, i) => (
          <div key={i} style={{ textAlign: 'center' }}>
            <div style={{ fontFamily: "'Fredoka One', cursive", fontSize: '2rem', color: '#065F46' }}>{s.num}</div>
            <div style={{ fontSize: '13px', color: '#047857', fontWeight: 600, marginTop: '2px' }}>{s.lbl}</div>
          </div>
        ))}
      </div>

      <p style={{
        textAlign: 'center', fontSize: '12px', fontWeight: 800,
        letterSpacing: '0.12em', color: '#059669',
        textTransform: 'uppercase', marginBottom: '10px',
      }}>
        What's inside
      </p>
      <h2 style={{
        textAlign: 'center',
        fontFamily: "'Fredoka One', cursive",
        fontSize: '2.4rem',
        color: '#065F46',
        marginBottom: '10px',
      }}>
        Everything kids love to learn with
      </h2>
      <p style={{
        textAlign: 'center', color: '#6B7280',
        fontSize: '1rem', marginBottom: '48px',
        fontFamily: "'Nunito', sans-serif",
      }}>
        Tap any card to get started!
      </p>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(4, 1fr)',
        gap: '24px',
        maxWidth: '1100px',
        margin: '0 auto',
      }}>
        {features.map((f, i) => (
          <motion.div
            key={i}
            onClick={blastConfetti}
            whileHover={{ translateY: -6 }}
            whileTap={{ scale: 0.97 }}
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.1, type: 'spring', stiffness: 120 }}
            style={{
              background: f.bg,
              border: `2px solid ${f.border}`,
              borderRadius: '24px',
              padding: '32px 24px',
              cursor: 'pointer',
              textAlign: 'center',
            }}>
            <span style={{ fontSize: '48px', display: 'block', marginBottom: '16px' }}>{f.emoji}</span>
            <div style={{
              fontFamily: "'Fredoka One', cursive",
              fontSize: '1.2rem',
              color: f.titleColor,
              marginBottom: '10px',
            }}>
              {f.title}
            </div>
            <p style={{ fontSize: '13px', color: '#6B7280', lineHeight: 1.6, fontFamily: "'Nunito', sans-serif" }}>
              {f.desc}
            </p>
            <button
              style={{
                marginTop: '16px',
                padding: '8px 20px',
                borderRadius: '20px',
                border: 'none',
                background: f.btnBg,
                color: '#fff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                fontFamily: "'Nunito', sans-serif",
              }}>
              Explore →
            </button>
          </motion.div>
        ))}
      </div>

      {/* CTA Banner */}
      <div style={{
        marginTop: '80px',
        background: 'linear-gradient(135deg, #065F46, #047857)',
        borderRadius: '28px',
        padding: '64px 60px',
        textAlign: 'center',
        position: 'relative',
        overflow: 'hidden',
      }}>
        <h2 style={{
          fontFamily: "'Fredoka One', cursive",
          fontSize: '2.6rem',
          color: '#fff',
          marginBottom: '14px',
        }}>
          Ready to start the adventure? 🌟
        </h2>
        <p style={{
          color: '#A7F3D0', fontSize: '1.05rem',
          marginBottom: '32px', fontFamily: "'Nunito', sans-serif",
        }}>
          Join thousands of kids already learning with IvyRead — it's free to get started!
        </p>
        <button
          onClick={() => navigate('/register')}
          style={{
            padding: '18px 48px',
            borderRadius: '36px',
            border: 'none',
            background: '#FBBF24',
            color: '#065F46',
            fontSize: '18px',
            fontWeight: 800,
            cursor: 'pointer',
            fontFamily: "'Nunito', sans-serif",
            boxShadow: '0 5px 0 #D97706',
            transition: 'all .2s',
          }}>
          🚀 Create Free Account
        </button>
      </div>
    </div>
  );
}
