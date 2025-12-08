import { Routes, Route, useParams } from 'react-router-dom';
// import './App.css';
import NavBar from './components/NavBar';
import Footer from './components/Footer';
import Features from './components/Feautres';
import Header from './components/Header';
import GameScene from './Boulder_Game/GameScene';
import BookReader from './components/BookReader';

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

// Reader page: /books/:bookId
function BookReaderPage() {
  const { bookId } = useParams();

  return (
    <div
      style={{
        background: 'linear-gradient(180deg, #D1FAE5 0%, #A7F3D0 100%)',
        minHeight: '100vh',
      }}
    >
      <NavBar />
      <div style={{ padding: '24px 16px' }}>
        {bookId ? (
          <BookReader bookId={bookId} useApi={false} />
          // TODO: useApi={true} once /api/books/:bookId/reading exists and is connected to supa
        ) : (
          <div>No book selected.</div>
        )}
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

      {/* Game route */}
      <Route path="/game" element={<GamePage />} />

      {/* Reader route */}
      <Route path="/books/:bookId" element={<BookReaderPage />} />
    </Routes>
  );
}

export default App;
