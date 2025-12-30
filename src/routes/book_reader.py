# src/routes/book_reader.py
from fastapi import APIRouter
from services.reader import AudioRequest, AudioResponse, generate_audio as generate_audio_service

router = APIRouter()

@router.post("/generate", response_model=AudioResponse)
def generate_audio_endpoint(req: AudioRequest):
    return generate_audio_service(req)
