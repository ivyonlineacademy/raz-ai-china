import React from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const GREEN_DARK  = "#065F46";
const GREEN_LIGHT = "#6EE7B7";
const GREEN_PALE  = "#D1FAE5";

export default function NavBar() {
  const { isParent, isStudent, parentUser, studentSession, parentSignOut, studentLogout } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    if (isParent)  { await parentSignOut(); }
    if (isStudent) { studentLogout(); }
    navigate("/login");
  };

  return (
    <nav style={{
      position: "fixed", top: 0, left: 0, width: "100%", height: "80px",
      backgroundColor: GREEN_DARK,
      display: "flex", justifyContent: "center", alignItems: "center",
      padding: "0 16px", zIndex: 1000, boxSizing: "border-box",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: "32px", width: "100%", maxWidth: 1100 }}>

        {/* Brand */}
        <div
          style={{ fontFamily: "'Fredoka One', cursive", fontWeight: "bold", fontSize: "20px", color: "#fff", cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 }}
          onClick={() => navigate("/")}
        >
          IvyRead Learning App
        </div>

        {/* Centre nav links */}
        <div style={{ display: "flex", gap: "16px", flex: 1 }}>
          {!isParent && !isStudent && (
            <>
              <a href="#features" style={linkStyle}>Features</a>
              <a href="#about"    style={linkStyle}>About</a>
            </>
          )}
          {isStudent && (
            <>
              <span style={linkStyle} onClick={() => navigate("/student-dashboard")}>Dashboard</span>
              <span style={linkStyle} onClick={() => navigate("/books")}>Books</span>
              <span style={linkStyle} onClick={() => navigate("/game")}>Game</span>
              <span style={linkStyle} onClick={() => navigate("/pronunciation-game")}>Pronunciation</span>
            </>
          )}
          {isParent && (
            <span style={linkStyle} onClick={() => navigate("/parent")}>Dashboard</span>
          )}
        </div>

        {/* Right side */}
        <div style={{ display: "flex", gap: "12px", alignItems: "center", flexShrink: 0 }}>
          {!isParent && !isStudent ? (
            <>
              <button style={btnStyle} onClick={() => navigate("/login")}>Log in</button>
              <button style={btnStyle} onClick={() => navigate("/register")}>Sign Up</button>
            </>
          ) : (
            <>
              <span style={{
                color: GREEN_PALE, fontSize: 13, fontWeight: 700,
                background: "rgba(255,255,255,0.12)",
                padding: "5px 14px", borderRadius: 20, whiteSpace: "nowrap",
              }}>
                {isStudent
                  ? `Hi, ${studentSession?.name} 👋`
                  : `${parentUser?.email?.split("@")[0]} 👨‍👩‍👧`
                }
              </span>
              <button style={{ ...btnStyle, background: GREEN_LIGHT }} onClick={handleSignOut}>
                Sign Out
              </button>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}

const linkStyle = {
  textDecoration: "none", color: GREEN_PALE,
  fontWeight: 600, cursor: "pointer", fontSize: 15,
  background: "none", border: "none", padding: "4px 0",
  transition: "opacity 0.15s",
};

const btnStyle = {
  padding: "8px 16px", borderRadius: "20px", border: "none",
  backgroundColor: "#6EE7B7", color: GREEN_DARK,
  fontWeight: 700, cursor: "pointer", fontSize: 14,
  fontFamily: "inherit", transition: "opacity 0.15s",
};
