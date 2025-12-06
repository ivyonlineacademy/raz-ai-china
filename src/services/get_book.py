import os
from supabase import create_client, Client
from dotenv import load_dotenv

# Load environment variables
load_dotenv("src/.env")

# 1. Setup Supabase Client
url: str = os.environ.get("SUPABASE_URL")
key: str = os.environ.get("SUPABASE_KEY_SECRET")

if not url or not key:
    raise ValueError("Missing Supabase configuration. Please check your .env file.")

supabase: Client = create_client(url, key)

def get_book_payload(book_id):
    """
    Fetches book, words, and images, then organizes them by page
    into the format the frontend needs.
    """
    
    # 2. Fetch data with Joins
    # We ask for the book, plus all related words and images in one go.
    # Note: This relies on your foreign keys being set up correctly in the DB.
    response = supabase.table('books').select(
        '*, words(*), images(*)'
    ).eq('id', book_id).single().execute()
    
    book_data = response.data
    
    if not book_data:
        return None

    # 3. Initialize a dictionary to group pages efficiently
    # Structure: { 1: {words: [], images: []}, 2: {...} }
    pages_dict = {}

    # --- Helper to ensure page entry exists ---
    def ensure_page(page_num):
        if page_num not in pages_dict:
            pages_dict[page_num] = {
                "page_number": page_num,
                "words": [],
                "images": []
            }

    # --- Process Words ---
    # The SDK returns 'words' as a list inside the book object
    for word in book_data.get('words', []):
        p_num = word['page_number']
        ensure_page(p_num)
        
        # Format the word object for the frontend
        pages_dict[p_num]['words'].append({
            "id": word['id'],
            "text": word['word_text'],
            "order": word['word_order_on_page'],
            "bbox": {
                "x0": word['x_start'],
                "y0": word['y_start'],
                "x1": word['x_end'],
                "y1": word['y_end']
            }
        })

    # --- Process Images ---
    for img in book_data.get('images', []):
        p_num = img['page_number']
        ensure_page(p_num)
        
        pages_dict[p_num]['images'].append({
            "id": img['id'],
            "url": img['image_url'],
            "alt": img['alt_text'],
            "bbox": {
                "x0": img['x_start'],
                "y0": img['y_start'],
                "x1": img['x_end'],
                "y1": img['y_end']
            }
        })

    # 4. Final Polish: Sort and Convert to List
    # We convert the dictionary values to a list and sort by page number
    sorted_pages = sorted(pages_dict.values(), key=lambda x: x['page_number'])

    # Sort words within each page by their order
    for page in sorted_pages:
        page['words'].sort(key=lambda x: x['order'])

    # 5. Construct Final Payload
    final_payload = {
        "book_id": book_data['id'],
        "title": book_data['title'],
        "author": book_data['author'],
        "level": book_data['raz_level'],
        "cover_url": book_data['cover_url'],
        "audio_url": book_data.get('audio_urls_json'), 
        "pages": sorted_pages
    }

    return final_payload

# --- Usage ---
if __name__ == "__main__":
    # Replace with a real ID from your DB
    result = get_book_payload(202) 
    
    import json
    print(json.dumps(result, indent=2))