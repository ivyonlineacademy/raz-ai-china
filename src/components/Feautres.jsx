import { motion } from "framer-motion";
import confetti from "canvas-confetti";

export default function Features() {
  const features = [
    {
      title: "📖 Reading & Vocabulary",
      desc: "Interactive books and games to build reading skills.",
    },
    {
      title: "🧩 Grammar & Comprehension",
      desc: "Exercises to master grammar and understand stories.",
    },
    {
      title: "🗣️ Speaking & Pronunciation",
      desc: "AI-powered feedback to improve speaking skills.",
    },
    {
      title: "🎮 Fun Games",
      desc: "Learn English while having fun with interactive games!",
    },
  ];

  const blastConfetti = () => {
    confetti({
      particleCount: 120,
      spread: 70,
      origin: { y: 0.6 },
      colors: ["#FBBF24", "#34D399", "#60A5FA", "#F472B6"],
    });
  };

  return (
    <div
      style={{
        display: "flex",
        justifyContent: "center",
        flexWrap: "wrap",
        gap: "24px",
        padding: "60px 16px",
        background: "linear-gradient(180deg, #ECFDF5 0%, #D1FAE5 100%)",
      }}
    >
      {features.map((feature, idx) => (
        <motion.button
          key={idx}
          onClick={blastConfetti}
          whileHover={{ scale: 1.08, rotate: 1 }}
          whileTap={{ scale: 0.95 }}
          initial={{ opacity: 0, y: 50 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            delay: idx * 0.2,
            type: "spring",
            stiffness: 100,
          }}
          style={{
            backgroundColor: "#FFFFFF",
            padding: "28px",
            borderRadius: "20px",
            width: "240px",
            textAlign: "center",
            boxShadow: "0 4px 10px rgba(0,0,0,0.1)",
            cursor: "pointer",
            border: "none",
            fontFamily: "'Poppins', sans-serif",
          }}
        >
          <h2 style={{ color: "#065F46", marginBottom: "10px" }}>
            {feature.title}
          </h2>
          <p style={{ color: "#047857" }}>{feature.desc}</p>
        </motion.button>
      ))}
    </div>
  );
}