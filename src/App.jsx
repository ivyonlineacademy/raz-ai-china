import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';

import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import NavBar from './components/NavBar';
import Footer from './components/Footer';
import Features from './components/Feautres';
import Header from './components/Header';
import GameScene from './Boulder_Game/GameScene';
import BookReaderPage from './components/BookReaderPage';
import PronunciationGamePage from './pages/PronunciationGamePage';
import BookQuizPage from './components/BookQuizPage';
import Lessons from './pages/Lessons';

// Auth pages
import LoginPage        from './pages/LoginPage';
import RegisterPage     from './pages/RegisterPage';
import StudentDashboard from './pages/StudentDashboard';
import ParentDashboard  from './pages/ParentDashboard';

// Shared page shell (with NavBar)
const PAGE_BG = { background: 'linear-gradient(180deg,#D1FAE5 0%,#A7F3D0 100%)', minHeight: '100vh' };

function WithNav({ children }) {
  return (
    <div style={PAGE_BG}>
      <NavBar />
      <div style={{ paddingTop: 80 }}>{children}</div>
      <Footer />
    </div>
  );
}

function HomePage() {
  return (
    <div style={PAGE_BG}>
      <NavBar />
      <Header />
      <Features />
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        {/* ── Public ── */}
        <Route path="/"         element={<HomePage />} />
        <Route path="/login"    element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        {/* ── Student-only ── */}
        <Route path="/student-dashboard" element={
          <ProtectedRoute allow="student"><StudentDashboard /></ProtectedRoute>
        }/>
        <Route path="/books" element={
          <ProtectedRoute allow="student">
            <div style={PAGE_BG}><NavBar /><div style={{ paddingTop:80 }}><BookReaderPage /></div></div>
          </ProtectedRoute>
        }/>
        <Route path="/game" element={
          <ProtectedRoute allow="student">
            <WithNav><GameScene /></WithNav>
          </ProtectedRoute>
        }/>
        <Route path="/pronunciation-game" element={
          <ProtectedRoute allow="student">
            <WithNav><PronunciationGamePage /></WithNav>
          </ProtectedRoute>
        }/>
        {/* Quiz is accessible to guests too — modal handles identity */}
        <Route path="/quiz/:bookId" element={<BookQuizPage />}/>

        <Route path="/lessons" element={
          <ProtectedRoute allow="student"><Lessons /></ProtectedRoute>
        }/>

        {/* ── Parent-only ── */}
        <Route path="/parent" element={
          <ProtectedRoute allow="parent"><ParentDashboard /></ProtectedRoute>
        }/>

        {/* ── Catch-all ── */}
        <Route path="*" element={<Navigate to="/" replace />}/>
      </Routes>
    </AuthProvider>
  );
}
