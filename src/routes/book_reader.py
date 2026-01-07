# src/routes/book_reader.py
from fastapi import APIRouter
from services.reader import (
    AudioRequest, AudioResponse, generate_audio as generate_audio_service, 
    WordDefinitionRequest, WordDefinitionResponse, get_word_definition as get_definition_service, 
    DefinitionAudioRequest, generate_definition_audio as generate_definition_audio_service
)

router = APIRouter()

@router.post("/generate", response_model=AudioResponse)
def generate_audio_endpoint(req: AudioRequest):
    return generate_audio_service(req)

@router.post("/definition", response_model=WordDefinitionResponse)
def get_word_definition_endpoint(req: WordDefinitionRequest):
    """
    Get definition and Chinese translation for a word.
    Response:
    {
        "word": "dog",
        "definition": "A small animal with fur that people keep as a pet...",
        "chinese_translation": "狗",
        "formatted_text": "dog - A small animal... (狗)",
        "audio_text": "dog. A small animal... Chinese translation: 狗"
    }
    """
    return get_definition_service(req.word)

@router.post("/generate-definition-audio", response_model=AudioResponse)
def generate_definition_audio_endpoint(req: DefinitionAudioRequest):
    return generate_definition_audio_service(req)
