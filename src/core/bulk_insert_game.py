from dotenv import load_dotenv
import os
from supabase import create_client, Client
from typing import List, Dict, Any
import json

# --- Supabase Initialization (Copied from previous script) ---

# !!! IMPORTANT: Update this path if your .env file is elsewhere
load_dotenv("/Users/ahmedismail/Desktop/raz_ai/src/.env")

SUPABASE_URL: str = os.environ.get("SUPABASE_URL")
SUPABASE_KEY: str = os.environ.get("SUPABASE_KEY_SECRET")

supabase: Client = None
if SUPABASE_URL and SUPABASE_KEY:
    try:
        supabase = create_client(SUPABASE_URL, SUPABASE_KEY)
        print("Supabase Client Initialized Successfully.")
    except Exception as e:
        print(f"Error initializing Supabase client: {e}")
else:
    print("Warning: SUPABASE_URL or SUPABASE_KEY_SECRET not found in .env. Client not initialized.")


# --- Helper Function to Load JSON ---

def load_json_file(file_path: str) -> Dict[str, Any]:
    """Safely loads a JSON file from a given path."""
    try:
        with open(file_path, 'r') as f:
            return json.load(f)
    except Exception as e:
        print(f"  -> Error loading JSON from {file_path}: {e}")
        return None

# --- Supabase Data Insertion Functions (Copied from previous script) ---

def insert_and_get_id(client: Client, table_name: str, data: Dict[str, Any]) -> int:
    """Insakerts a single record and returns the ID of the new row."""
    
    # V2 Syntax: Just execute the insert. 
    # The new row is returned in response.data by default.
    response = client.table(table_name).insert(data).execute()
    
    # Check for data in the response
    if response and response.data and len(response.data) > 0:
        # The returned data is a list, get the first item
        return response.data[0]['id']
        
    # Handle failure
    print(f"  -> Error: Insert into {table_name} returned no data. Response: {response}")
    raise Exception(f"Failed to retrieve ID after insert into {table_name}")

def bulk_insert_dependent_content(
    supabase_client: Client, 
    book_title: str,
    point_label: str,
    content_domain: str,
    exercises_data: List[Dict[str, Any]]
) -> int:
    """
    Handles inserting the required parent records (book, learning_point) 
    and then bulk inserts the exercises.
    """
    
    if not supabase_client:
        print("Error: Supabase client is not initialized. Cannot perform insert.")
        return 0

    try:
        # 1. Insert into BOOKS
        print(f"\n1. Inserting Books record: '{book_title}'...")
        book_id = insert_and_get_id(
            supabase_client, 
            'books', 
            {'title': book_title, 'raz_level': 'A'}
        )
        print(f"   -> Book ID created: {book_id}")

        # 2. Insert into LEARNING_POINTS
        print(f"2. Inserting Learning Points record: '{point_label}'...")
        point_id = insert_and_get_id(
            supabase_client, 
            'learning_points',
            {
                'book_id': book_id, 
                'label': point_label, 
                'explanation_md': f'Exercises for {point_label}.',
                'domain': content_domain
            }
        )
        print(f"   -> Learning Point ID created: {point_id}")
        
        # 3. Prepare Exercise Data
        exercises_to_insert = []
        for exercise in exercises_data:
            new_exercise = exercise.copy()
            # We store the *raw* JSON in the payload/answer columns
            new_exercise['payload_json'] = exercise['payload_json']
            new_exercise['answer_key_json'] = exercise['answer_key_json']
            new_exercise['type'] = exercise.get('type', 'cloze_sentence') # Default type
            
            new_exercise['point_id'] = point_id
            new_exercise['domain'] = content_domain
            exercises_to_insert.append(new_exercise)

        # 4. Bulk Insert into EXERCISES
        table_name = 'exercises'
        print(f"3. Bulk inserting {len(exercises_to_insert)} exercise(s) into '{table_name}'...")
        
        response = supabase_client.table(table_name).insert(exercises_to_insert).execute()
        
        if hasattr(response, 'data') and response.data:
            inserted_count = len(response.data)
            print(f"   -> Successfully inserted {inserted_count} records into '{table_name}'.")
            return inserted_count
        
        return 0

    except Exception as e:
        print(f"Supabase API Error during dependent insert: {e}")
        # Re-raise the exception to stop script execution if a critical step fails
        raise

# --- NEW: Directory Processing Function ---

def format_book_title(book_key: str) -> str:
    """Converts 'hermit_crabs' to 'Hermit Crabs'."""
    return book_key.replace('_', ' ').title()

def process_directory_for_exercises(search_directory: str, supabase_client: Client):
    """
    Finds exercise/answer JSON pairs in a directory and uploads them.
    """
    print(f"--- Starting Scan of Directory: {search_directory} ---")
    
    file_map = {} # To store pairs { 'book_key': {'exercise': 'path1', 'answers': 'path2'} }
    
    # --- Loop 1: Find all files and map them by their book key ---
    for filename in os.listdir(search_directory):
        full_path = os.path.join(search_directory, filename)
        
        if not os.path.isfile(full_path):
            continue # Skip sub-directories

        if filename.endswith("_json_exercise.json"):
            book_key = filename.replace("_json_exercise.json", "")
            if book_key not in file_map:
                file_map[book_key] = {}
            file_map[book_key]['exercise'] = full_path
            
        elif filename.endswith("_json_answers.json"):
            book_key = filename.replace("_json_answers.json", "")
            if book_key not in file_map:
                file_map[book_key] = {}
            file_map[book_key]['answers'] = full_path

    print(f"Found {len(file_map)} potential book key(s).")

    # --- Loop 2: Process all complete pairs ---
    total_exercises_inserted = 0
    for book_key, files in file_map.items():
        
        print(f"\n--- Processing Book Key: '{book_key}' ---")
        
        # Check if we have both files
        if 'exercise' not in files or 'answers' not in files:
            print(f"  -> Skipping. Missing file pair.")
            if 'exercise' not in files:
                print(f"     (Missing exercise file)")
            if 'answers' not in files:
                print(f"     (Missing answers file)")
            continue

        # Load the JSON content
        payload_json = load_json_file(files['exercise'])
        answer_key_json = load_json_file(files['answers'])

        if not payload_json or not answer_key_json:
            print(f"  -> Skipping. Failed to load JSON.")
            continue
            
        # Prepare data for insertion
        try:
            BOOK_TITLE = format_book_title(book_key)
            # Get domain from the exercise file, default to 'vocab'
            CONTENT_DOMAIN = payload_json.get('type', 'vocab')
            # Create a point label, e.g., "Hermit Crabs: Core Vocabulary"
            POINT_LABEL = f"{BOOK_TITLE}: Core {CONTENT_DOMAIN.title()}"

            # This is the exercise structure for the database
            EXERCISE_DATA = [
                {
                    "type": "cloze_sentence", # Or get from JSON: payload_json.get('exercise_type')
                    "payload_json": payload_json,
                    "answer_key_json": answer_key_json
                }
            ]

            # Run the insertion function
            inserted_count = bulk_insert_dependent_content(
                supabase_client,
                BOOK_TITLE,
                POINT_LABEL,
                CONTENT_DOMAIN,
                EXERCISE_DATA
            )
            total_exercises_inserted += inserted_count

        except Exception as e:
            print(f"  -> FAILED to insert '{book_key}'. Error: {e}")

    print(f"\n--- Script Finished ---")
    print(f"Total new exercises inserted: {total_exercises_inserted}")


# --- SCRIPT EXECUTION ---

if __name__ == '__main__':
    
    # !!! --- SET THIS VARIABLE --- !!!
    # Set this to the folder containing your JSON files.
    # Example: "/Users/ahmedismail/Desktop/raz_ai/json_exercises"
    DIRECTORY_TO_SEARCH = "../../public/book_data"
    # !!! ------------------------- !!!
    
    if supabase:
        if os.path.isdir(DIRECTORY_TO_SEARCH):
            process_directory_for_exercises(DIRECTORY_TO_SEARCH, supabase)
        else:
            print(f"\nError: Directory not found. Please check your path.")
            print(f"Current path: {DIRECTORY_TO_SEARCH}")
    else:
        print("\nScript failed to run because the Supabase client was not initialized.")