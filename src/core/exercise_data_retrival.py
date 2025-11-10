from dotenv import load_dotenv
import os
from supabase import create_client, Client
from typing import Dict, Any, List
import json

# --- Supabase Initialization ---
print("Initializing Read Script...")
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
    print("Warning: SUPABASE_URL or SUPABASE_KEY_SECRET not found. Client not initialized.")

# --- NEW: JSON Formatting Function ---

def _format_game_data(raw_data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Takes the full, complex data from Supabase and flattens it
    into a simple dictionary for the frontend.
    """
    
    # Handle empty or malformed data
    if not raw_data:
        return {}
        
    book_data = raw_data.get('books', {})
    exercise_list = raw_data.get('exercises', [])

    # 1. Re-format the exercises into a clean list
    clean_exercises = []
    for ex in exercise_list:
        clean_exercises.append({
            "exercise_id": ex.get('id'),
            "type": ex.get('type'),
            "domain": ex.get('domain'),
            "payload": ex.get('payload_json', {}),
            "answers": ex.get('answer_key_json', {})
        })

    # 2. Build the final, simple dictionary
    clean_data = {
        "point_id": raw_data.get('id'),
        "point_label": raw_data.get('label'),
        "book_id": book_data.get('id'),
        "book_title": book_data.get('title'),
        "exercises": clean_exercises
    }
    
    return clean_data

# --- FUNCTION 1 (Step 1: Find points by book) ---

def get_points_for_book(supabase_client: Client, book_title: str) -> List[Dict[str, Any]]:
    """
    Finds all learning points associated with an exact book title.
    Returns a clean list of points.
    """
    
    BOOK_TABLE = 'books'
    POINT_TABLE = 'learning_points' # or 'grammar_points'

    try:
        # This query is already clean, it only selects the fields we need.
        response = supabase_client.table(BOOK_TABLE) \
                                  .select(f"*, {POINT_TABLE}(id, label, domain)") \
                                  .eq("title", book_title) \
                                  .maybe_single() \
                                  .execute()

        if response.data and response.data.get(POINT_TABLE):
            return response.data[POINT_TABLE]
        else:
            print(f"No learning points found for book: {book_title}")
            return []
            
    except Exception as e:
        print(f"Error fetching points for book: {e}")
        return []

# --- FUNCTION 2 (Step 2: Get full exercise data) ---

def get_full_learning_point(supabase_client: Client, point_id: int) -> Dict[str, Any]:
    """
    Fetches all data for a learning point and formats it 
    into a simple, frontend-ready dictionary.
    """
    
    POINT_TABLE = 'learning_points' # or 'grammar_points'
    BOOK_TABLE = 'books'
    EXERCISE_TABLE = 'exercises' # or 'grammar_exercises'
    EXERCISE_FK = 'fk_exercises_point_id' # or 'grammar_exercises_grammar_point_id_fkey'

    try:
        # 1. Fetch ALL data from the database
        select_query = f"*, {BOOK_TABLE}(*), {EXERCISE_TABLE}!{EXERCISE_FK}(*)"
    
        response = supabase_client.table(POINT_TABLE) \
                                  .select(select_query) \
                                  .eq("id", point_id) \
                                  .maybe_single() \
                                  .execute()

        if response.data:
            # 2. Format the raw data into a clean dictionary
            return _format_game_data(response.data)
        else:
            print(f"No data found for point_id: {point_id}")
            return None
            
    except Exception as e:
        print(f"Error fetching data from Supabase: {e}")
        return None

def get_book_exercises(supabase_client: Client, book_title: str) -> List[Dict[str, Any]]:
    """
    For a given book title, fetch ALL learning points and expand each one
    into the full game-ready structure.
    """
    # Get all points for this book
    points = get_points_for_book(supabase_client, book_title)
    if not points:
      return []

    results: List[Dict[str, Any]] = []

    # Get the full exercise data for each point
    for point in points:
        point_id = point.get("id")
        if not point_id:
            continue

        full_point = get_full_learning_point(supabase_client, point_id)
        if full_point:
            results.append(full_point)

    return results

# --- SCRIPT EXECUTION ---

# if __name__ == '__main__':

#     # !!! --- SET THIS VARIABLE --- !!!
#     TEST_BOOK_TITLE = "Hermit Crabs" 
    
#     if supabase:
#         print(f"\n--- STEP 1: Finding points for book: '{TEST_BOOK_TITLE}' ---")
        
#         available_points = get_points_for_book(supabase, TEST_BOOK_TITLE)
        
#         if available_points:
#             print(f"Successfully found {len(available_points)} learning point(s):")
#             print(json.dumps(available_points, indent=2))
            
#             # --- Test Step 2 with the formatter ---
#             first_point_id = available_points[0]['id']
#             print(f"\n--- STEP 2: Fetching CLEAN data for first point (ID: {first_point_id}) ---")
            
#             # This function now returns the clean, formatted data
#             game_data = get_full_learning_point_py(supabase, first_point_id)
            
#             if game_data:
#                 print("--- Successfully Fetched and Formatted Game Data ---")
#                 print(json.dumps(game_data, indent=2))
#             else:
#                 print(f"Could not fetch full data for ID {first_point_id}.")
                
#         else:
#             print(f"Could not find any data for book '{TEST_BOOK_TITLE}'.")
#     else:
#         print("\nScript failed to run because the Supabase client was not initialized.")