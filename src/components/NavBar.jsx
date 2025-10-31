import React from "react";

export default function NavBar() {
  return (
    <nav style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100%',
      height: '80px',
      backgroundColor: '#065F46', 
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      padding: '0 16px',
      zIndex: 1000
    }}>
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '32px'
      }}>
        <div style={{
          fontFamily: "'Fredoka One', cursive",
          fontWeight: "bold",
          fontSize: "20px",
          color: '#FFFFFF' 
        }}>
          IvyRead Learning App
        </div>

        
        <div style={{ display: 'flex', gap: '16px' }}>
          <a href="#" style={{ textDecoration: 'none', color: '#D1FAE5', fontWeight: 500 }}>Features</a>
          <a href="#" style={{ textDecoration: 'none', color: '#D1FAE5', fontWeight: 500 }}>About</a>
        </div>

        {/* Buttons */}
        <div style={{ display: 'flex', gap: '12px' }}>
          <button style={{
            padding: '8px 16px',
            borderRadius: "20px",
            border: 'none',
            backgroundColor: '#6EE7B7', 
            color: '#065F46',             
            fontWeight: 500
          }}>Log in</button>
          <button style={{
            padding: '8px 16px',
            borderRadius: "20px",
            border: 'none',
            backgroundColor: '#6EE7B7', 
            color: '#065F46',
            fontWeight: 500
          }}>Sign Up</button>
        </div>
      </div>
    </nav>
  )
}