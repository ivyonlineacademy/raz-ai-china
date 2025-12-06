import os
import platform
from gtts import gTTS

def generate_audio(text, output_filename="feedback.mp3"):
    """
    Converts text to speech, saves it, and optionally plays it (on Mac).
    """
    if not text:
        return None

    print(f"  > 🗣️ Generaring audio for: '{text[:30]}...'")
    
    try:
        # Generate MP3
        tts = gTTS(text=text, lang='en', tld='us')
        
        # Save to absolute path to avoid confusion
        save_path = os.path.abspath(output_filename)
        tts.save(save_path)
        print(f"    + Audio saved to: {save_path}")

        # AUTO-PLAY TRICK (Works on macOS)
        if platform.system() == "Darwin":  # Darwin means macOS
            os.system(f"afplay '{save_path}'")
        
        return save_path

    except Exception as e:
        print(f"TTS Error: {e}")
        return None