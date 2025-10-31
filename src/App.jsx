import { useState } from 'react';
import './App.css';
import NavBar from '../components/NavBar';
import Footer from '../components/Footer';
import Features from '../components/Feautres';
import Header from '../components/Header';

function App() {
  return (
    <div
      style={{
        background: 'linear-gradient(180deg, #D1FAE5 0%, #A7F3D0 100%)', // soft mint gradient
       }}
    >
      <NavBar />
      <Header />
      <Features />
      <Footer />
    </div>
  );
}

export default App;