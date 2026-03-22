// src/App.jsx
import React from 'react';
import { Routes, Route } from 'react-router-dom';
// import './App.css';

import NavBar from './components/NavBar';
import Footer from './components/Footer';
import Features from './components/Feautres';
import Header from './components/Header';
import GameScene from './Boulder_Game/GameScene';
import BookReaderPage from './components/BookReaderPage';
import PronunciationGamePage from './pages/PronunciationGamePage';
import LoginPage from './components/LoginPage';
import SignupPage from './components/Signup';


// Home page: /
function HomePage() {
  return (
    <div
      style={{
        background: 'linear-gradient(180deg, #D1FAE5 0%, #A7F3D0 100%)',
        minHeight: '100vh',
      }}
    >
      <NavBar />
      <Header />
      <Features />
      <Footer />
    </div>
  );
}

// Boulder game page: /game
function GamePage() {
  return (
    <div
      style={{
        background: 'linear-gradient(180deg, #D1FAE5 0%, #A7F3D0 100%)',
        minHeight: '100vh',
      }}
    >
      <NavBar />
      <div style={{ padding: '24px 16px' }}>
        <GameScene />
      </div>
      <Footer />
    </div>
  );
}

function App() {
  return (
    <Routes>
      {/* Landing page */}
      <Route path="/" element={<HomePage />} />

      {/* Boulder Game route */}
      <Route path="/game" element={<GamePage />} />

      {/* Reader route */}
      <Route path="/books" element={<BookReaderPage />} />

      {/* Pronunciation Game route*/}
      <Route path="/pronunciation-game" element={<PronunciationGamePage />} />
      {/* Login */}
      <Route path="/login" element={<LoginPage />} />
<Route path="/signup" element={<SignupPage />} />
    </Routes>
  );
}

export default App;
