import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const Spinner = () => (
  <div style={{ minHeight: "100vh", background: "linear-gradient(160deg,#0f0c29,#302b63,#24243e)", display: "flex", alignItems: "center", justifyContent: "center" }}>
    <div style={{ width: 48, height: 48, border: "4px solid rgba(255,255,255,0.1)", borderTop: "4px solid #667eea", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
    <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
  </div>
);

export default function ProtectedRoute({ children, allow = "any" }) {
  const { isParent, isStudent, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Spinner />;

  // Not logged in at all
  if (!isParent && !isStudent) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Wrong role guards
  if (allow === "parent"  && !isParent)  return <Navigate to="/student-dashboard" replace />;
  if (allow === "student" && !isStudent) return <Navigate to="/parent" replace />;

  return children;
}