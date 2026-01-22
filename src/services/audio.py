import os
from dotenv import load_dotenv
import dashscope
from dashscope.audio.tts_v2 import SpeechSynthesizer 

load_dotenv()
dashscope.api_key = os.environ.get("DASHSCOPE_API_KEY")

# Configuration
VOICE_MODEL = "cosyvoice-v3-flash"
VOICE_ID = "longxiaochun_v3" 

def generate_audio(text_script, output_filename, settings=None):
    """
    Generates audio using DashScope TTS.
    """
    print(f"🗣️ Generating audio via audi.py: '{text_script[:30]}...'")
    
    if settings is None:
        settings = {"speed": 0.9, "pitch": 1.0}

    # Ensure output directory exists
    output_dir = "audio_output"
    os.makedirs(output_dir, exist_ok=True)
    save_path = os.path.join(output_dir, output_filename)

    try:
        synthesizer = SpeechSynthesizer(
            model=VOICE_MODEL,
            voice=VOICE_ID,
            speech_rate=settings.get("speed", 0.7), 
            pitch_rate=settings.get("pitch", 1.0)
        )

        audio_data = synthesizer.call(text_script)

        # Handle different return types from SDK
        if hasattr(audio_data, 'get_audio_data'):
            content = audio_data.get_audio_data()
        else:
            content = audio_data

        if content:
            with open(save_path, 'wb') as f:
                f.write(content)
            print(f"   + Audio saved to: {save_path}")
            return save_path
        else:
            print("❌ Error: No audio data received.")
            return None

    except Exception as e:
        print(f"❌ CosyVoice Error: {e}")
        return None
