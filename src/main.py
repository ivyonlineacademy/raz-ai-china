from dotenv import load_dotenv
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).parent))
load_dotenv(dotenv_path=Path(__file__).parent / ".env")

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from src.routes import (
    auth, student, books, vocab, grammar, quiz,
    speaking, reports, teacher, parent, exercises, book_reader
)

app = FastAPI(title="IvyRead Backend", version="1.0.0")

# Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Routers
app.include_router(exercises.router, prefix="/api/v1/exercises", tags=["Exercises"])
app.include_router(book_reader.router, prefix="/api/v1/book_reader", tags=["Bookreader"])
app.include_router(books.router, prefix="/api/v1/books", tags=["Books"])
app.include_router(quiz.router, prefix="/api/v1/quiz", tags=["Quiz"])
app.include_router(auth.router, prefix="/api/v1/auth", tags=["Auth"])

#app.include_router(student.router, prefix="/api/v1/student", tags=["Student"])
#app.include_router(vocab.router, prefix="/api/v1/vocab", tags=["Vocabulary"])
#app.include_router(grammar.router, prefix="/api/v1/grammar", tags=["Grammar"])
#app.include_router(speaking.router, prefix="/api/v1/speaking", tags=["Speaking"])
#app.include_router(reports.router, prefix="/api/v1/reports", tags=["Reports"])
#app.include_router(teacher.router, prefix="/api/v1/teacher", tags=["Teacher"])
#app.include_router(parent.router, prefix="/api/v1/parent", tags=["Parent"])

@app.get("/")
def root():
    return {"message": "IvyRead Backend API is running!"}
