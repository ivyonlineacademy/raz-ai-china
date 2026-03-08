import os
import re
import traceback
from dotenv import load_dotenv
from http import HTTPStatus
import dashscope
from dashscope import MultiModalConversation

# IMPORT YOUR MODULE
import audio 

load_dotenv()
dashscope.api_key = os.environ.get("DASHSCOPE_API_KEY")

def analyze_pronunciation_breakdown(student_audio_path, target_word, reference_demo_path="demo.mp3"):
    print(f"--- 🎧 Analyzing '{target_word}' (Drill Mode: Break It Down) ---")
    
    if not os.path.exists(student_audio_path):
        error_msg = f"Student file not found: {student_audio_path}"
        print(f"❌ ERROR: {error_msg}")
        return {"error": error_msg, "full_details": error_msg}

    # --- 1. SYSTEM PROMPT ---
    system_instruction = """
    You are a strict Drill-Based Pronunciation Coach.
    
    YOUR GOAL: 
    Listen to the student's error, then guide them through a specific "Break Down & Blend" drill.
    
    REQUIRED SCRIPT STRUCTURE (You MUST follow this order):
    1. **Stop & Identify**: "Let's stop here. The word is [Target Word]."
    2. **Isolate & Contrast**: "The sound is [Correct Sound], not [Wrong Sound] like in [Example Word]."
    3. **The Breakdown (CRITICAL)**: "Let's break it up. Say it with me. [Syllable 1]... [Syllable 2]... [Syllable 3]."
    4. **The Blend**: "Now put it back together. [Target Word]."
    
    EXAMPLE OUTPUT:
    SCORE: 60
    SCRIPT: Let's stop here. The word is Literally. The sound is 'ih' like in 'Sit', not 'ee' like in 'See'. Let's break it up. Say it with me. Lit... er... al... ly. Now put it back together. Literally.
    """

    messages = [
        {"role": "system", "content": [{"text": system_instruction}]}
    ]

    # --- 2. THE ONE-SHOT ---
    if os.path.exists(reference_demo_path):
        print(f"✓ Reference demo found: {reference_demo_path}")
        messages.append({
            "role": "user",
            "content": [
                {"audio": reference_demo_path},
                {"text": "Reference Style: Listen to how this coach breaks words down. Mimic this pacing."}
            ]
        })
        messages.append({
            "role": "assistant",
            "content": [{"text": "Understood. I will always include the 'Break it up' step in my script."}]
        })
    else:
        print(f"⚠ Warning: Reference demo not found at {reference_demo_path}")

    # --- 3. THE STUDENT INPUT ---
    messages.append({
        "role": "user",
        "content": [
            {"audio": student_audio_path},
            {"text": f"""
            The student is trying to say "{target_word}".
            1. Listen for the specific mistake.
            2. Write the drill script. 
            3. MAKE SURE to break the word into parts (e.g., "Lit... er... al... ly") before blending it back.
            """}
        ]
    })

    try:
        print("📡 Sending request to API...")
        response = MultiModalConversation.call(model='qwen-audio-turbo-latest', messages=messages)

        if response.status_code == HTTPStatus.OK:
            print("✓ API request successful")
            raw_content = response.output.choices[0].message.content[0]['text']
            print(f"📝 Raw response: {raw_content[:200]}...")  # Print first 200 chars
            return parse_output(raw_content)
        else:
            error_msg = f"API Request Failed with status {response.status_code}"
            full_details = f"Status: {response.status_code}, Message: {response.message}"
            print(f"❌ {error_msg}")
            print(f"📋 Full details: {full_details}")
            return {"error": error_msg, "full_details": full_details, "status_code": response.status_code}

    except Exception as e:
        error_msg = f"Exception: {str(e)}"
        full_traceback = traceback.format_exc()
        print(f"❌ {error_msg}")
        print(f"📋 Full traceback:\n{full_traceback}")
        return {"error": error_msg, "full_details": full_traceback}

def parse_output(raw_text):
    result = {"raw": raw_text, "score": 0, "script": ""}
    
    # Extract Score
    score_match = re.search(r"SCORE:\s*(\d+)", raw_text, re.IGNORECASE)
    if score_match:
        result["score"] = int(score_match.group(1))
        print(f"✓ Score extracted: {result['score']}")
    else:
        print("⚠ No score found in response")

    # Extract Script
    if "SCRIPT:" in raw_text:
        result["script"] = raw_text.split("SCRIPT:")[1].strip()
        print(f"✓ Script extracted ({len(result['script'])} chars)")
    else:
        clean_text = raw_text.replace(f"SCORE: {result['score']}", "").strip()
        result["script"] = clean_text
        print("⚠ No SCRIPT: marker found, using full text")

    return result

# --- MAIN EXECUTION ---
if __name__ == "__main__":
    student_file = "testing.mp3"
    demo_file = "demo.mp3"
    target_word = "Literally"
    
    print("="*50)
    print("🚀 STARTING PRONUNCIATION ANALYSIS")
    print("="*50)
    print(f"📁 Student file: {student_file}")
    print(f"📁 Demo file: {demo_file}")
    print(f"🎯 Target word: {target_word}")
    print("-"*50)
    
    if os.path.exists(student_file):
        print(f"✓ Student file found: {student_file}")
        
        # 1. Analyze
        output = analyze_pronunciation_breakdown(student_file, target_word, demo_file)
        
        print("-"*50)
        if "error" in output:
            print("❌ ANALYSIS FAILED")
            print(f"Error: {output['error']}")
            if "full_details" in output:
                print(f"Details: {output['full_details']}")
            if "status_code" in output:
                print(f"Status code: {output['status_code']}")
        else:
            print("✅ ANALYSIS COMPLETE")
            print("\n" + "="*30)
            print(f"📊 SCORE: {output['score']}")
            print(f"📜 SCRIPT: {output['script']}")
            print("="*30 + "\n")
            
            # 2. Generate Audio using audi.py
            output_filename = f"feedback_{target_word}.mp3"
            print(f"🔊 Generating audio: {output_filename}")
            
            try:
                # Calling the imported function
                audio.generate_audio(
                    text_script=output['script'], 
                    output_filename=output_filename, 
                    settings={"speed": 0.85}
                )
                print(f"✓ Audio generated successfully: {output_filename}")
            except Exception as e:
                print(f"❌ Audio generation failed: {str(e)}")
                traceback.print_exc()
            
    else:
        print(f"❌ ERROR: Student file '{student_file}' not found!")
        print("Please ensure 'testing.mp3' exists in the current directory.")
        print(f"Current directory: {os.getcwd()}")
        print(f"Files in directory: {os.listdir('.')}")