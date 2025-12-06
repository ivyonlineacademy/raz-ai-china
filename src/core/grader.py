import os
import json
import time
import google.generativeai as genai
from dotenv import load_dotenv
from pathlib import Path

# --- IMPORT THE AUDIO HELPER ---
# Make sure your folder structure allows this import. 
# If 'src' is not recognized, you might need: export PYTHONPATH=$PYTHONPATH:.
try:
    from src.core.audio import generate_audio
except ImportError:
    # Fallback if running directly from a different folder
    import sys
    sys.path.append(os.path.dirname(os.path.dirname(os.path.dirname(__file__))))
    from src.core.audio import generate_audio

load_dotenv()
genai.configure(api_key=os.environ.get("GEMINI_API_KEY"))

def upload_audio_to_gemini(audio_path):
    # (Keep your existing upload logic here)
    if not os.path.exists(audio_path):
        print(f"    ERROR: File not found at {audio_path}")
        return None
    
    try:
        sample_file = genai.upload_file(path=audio_path, display_name="Pronunciation Test")
        while sample_file.state.name == "PROCESSING":
            time.sleep(1)
            sample_file = genai.get_file(sample_file.name)
        return sample_file
    except Exception as e:
        print(f"Upload Error: {e}")
        return None

def grade_pronunciation(audio_path, target_word):
    print(f"--- Grading Pronunciation for: '{target_word}' ---")
    
    # 1. Upload
    audio_file = upload_audio_to_gemini(audio_path)
    if not audio_file: return {"error": "Upload failed"}

    # 2. Configure Model (Using Gemini 2.0 Flash)
    model = genai.GenerativeModel(
        'gemini-2.5-flash', 
        generation_config={"response_mime_type": "application/json"}
    )

    prompt = f"""
    You are a strict English pronunciation coach, Your job i to help the student pronounce words flawlessly.
    Listen to the audio. The student is trying to say: "{target_word}".
    
    Return JSON:
    {{
        "score": integer,
        "is_correct": boolean,
        "feedback": "string" (Short, spoken advice. Example: "Great job, but round your lips more.")
    }}
    """

    try:
        response = model.generate_content([prompt, audio_file])
        genai.delete_file(audio_file.name)
        
        result = json.loads(response.text)
        
        # 3. SPEAK THE FEEDBACK
        feedback_text = result.get("feedback")
        if feedback_text:
            # Create a unique filename so we don't overwrite every time
            audio_path = generate_audio(feedback_text, f"feedback_{target_word}.mp3")
            result["audio_path"] = audio_path
            
        return result

    except Exception as e:
        return {"error": str(e)}

# --- RUN IT ---
if __name__ == "__main__":
    # Update to your actual file
    test_path = "testing.mp3"
    
    if os.path.exists(test_path):
        result = grade_pronunciation(test_path, "Literally")
        print("\nFinal Result:")
        print(json.dumps(result, indent=2))
    else:
        print("Test file not found.")