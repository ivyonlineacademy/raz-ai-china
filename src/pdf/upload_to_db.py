import os
import sys
import json
import mimetypes
from pathlib import Path
from dotenv import load_dotenv
from supabase import create_client, Client
from google import genai

# --- 1. SETUP: LOAD ENVIRONMENT AND CONFIGURE APIS ---

load_dotenv("src/.env")

# Get API keys from .env file
SUPABASE_URL = os.environ.get("SUPABASE_URL")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY_SECRET")
GOOGLE_API_KEY = os.environ.get("GOOGLE_API_KEY")

if not all([SUPABASE_URL, SUPABASE_KEY, GOOGLE_API_KEY]):
    print("Error: Missing environment variables. Please check your .env file.")
    sys.exit(1)

# Initialize Supabase client
supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

# Configure Gemini API


# --- CONFIGURATION ---
# !! IMPORTANT: Change this to your Supabase Storage bucket name
STORAGE_BUCKET_NAME = "book_pictures"
# How many words to upload in a single batch
WORD_INSERT_BATCH_SIZE = 500



client = genai.Client(api_key=GOOGLE_API_KEY)
modelName = "gemini-2.5-flash"


def get_gemini_alt_text(image_path: Path) -> str:
    """
    Uploads an image to Gemini and gets an AI-generated description.
    """
    print(f"  > Generating alt text for {image_path.name}...")

    try:
        # Determine MIME type
        mime_type, _ = mimetypes.guess_type(image_path)
        if mime_type is None:
            mime_type = "application/octet-stream"

        # Upload file to GenAI
        uploaded_file = client.files.upload(file=image_path)

        PROMPT = "Describe this image in one simple sentence for a B1-level English learner."

        # Generate description
        response = client.models.generate_content(
            model=modelName,
            contents=[uploaded_file, PROMPT]
        )

        return response.text.strip().replace("\n", " ")

    except Exception as e:
        print(f"  > Error generating alt text: {e}")

def main():
    # if len(sys.argv) < 3:
    #     print("Usage: python upload_to_db.py <book_id_name> <'Book Title'> [Raz Level]")
    #     print("Example: python upload_to_db.py 'level_a_book' 'A Day at the Park' 'A'")
    #     sys.exit(1)

    book_id_name = "The 100th Day"
    book_title = "The 100th day - tester"
    raz_level = "A"

    # Define file paths
    words_json_path = Path(f"extracted_data/{book_id_name}_words.json")
    images_json_path = Path(f"extracted_data/{book_id_name}_images.json")

    if not words_json_path.exists() or not images_json_path.exists():
        print(f"Error: Could not find JSON files for '{book_id_name}'.")
        print("Did you run 'process_pdf.py' first?")
        sys.exit(1)

    try:
        # --- 2. CHECK FOR DUPLICATE BOOK ---
        print(f"Step 1/4: Checking for existing book with title '{book_title}'...")
        existing_books = supabase.table('books').select("id").eq("title", book_title).execute()

        if existing_books.data:
            new_book_id = existing_books.data[0]['id']
            print(f"  > Book already exists with ID: {new_book_id}. Skipping creation.")
        else:
            # --- 3. CREATE 'BOOK' ENTRY ---
            print(f"  > No existing book found. Creating new entry in 'books' table...")
            book_data, _ = supabase.table('books').insert({
                'title': book_title,
                'raz_level': raz_level
            }).execute()

            new_book_id = book_data[1][0]['id']
            print(f"  > Success! New Book ID: {new_book_id}")

        
        # --- 3. UPLOAD IMAGES ---
        print(f"\nStep 2/4: Processing and uploading images...")
        with open(images_json_path, 'r') as f:
            images_to_process = json.load(f)
        
        image_rows_for_db = []
        for img_data in images_to_process:
            local_path = Path(img_data['local_image_path'])
            if not local_path.exists():
                print(f"  > Warning: Image file {local_path} not found. Skipping.")
                continue

            # A. Generate AI alt text
            alt_text = get_gemini_alt_text(local_path)
            
            # B. Upload image to Supabase Storage
            storage_path = f"{new_book_id}/{local_path.name}"
            print(f"  > Uploading {local_path.name} to Supabase Storage...")
            with open(local_path, 'rb') as f:
                # 'file' argument expects bytes
                supabase.storage.from_(STORAGE_BUCKET_NAME).upload(storage_path, f.read())
            
            # C. Get public URL
            public_url = supabase.storage.from_(STORAGE_BUCKET_NAME).get_public_url(storage_path)
            
            # D. Prepare row for 'images' table
            image_rows_for_db.append({
                "book_id": new_book_id,
                "page_number": img_data['pageNumber'],
                "x_start": img_data['x_start'],
                "y_start": img_data['y_start'],
                "x_end": img_data['x_end'],
                "y_end": img_data['y_end'],
                "image_url": public_url,
                "alt_text": alt_text
            })

        print(f"  > Processed {len(image_rows_for_db)} images.")


        # --- 4. BATCH INSERT IMAGES ---
        print(f"\nStep 3/4: Inserting image metadata into 'images' table...")
        if image_rows_for_db:
            supabase.table('images').insert(image_rows_for_db).execute()
        print(f"  > Success! Inserted {len(image_rows_for_db)} image rows.")


        # --- 5. BATCH INSERT WORDS ---
        print(f"\nStep 4/4: Preparing and inserting 'words' data (this may take a while)...")
        with open(words_json_path, 'r') as f:
            words_to_process = json.load(f)

        word_rows_for_db = []
        
        # Map all camelCase keys from JSON to snake_case keys for the DB
        for word_data in words_to_process:
            word_rows_for_db.append({
                "book_id": new_book_id,
                "page_number": word_data['pageNumber'], # FIX
                "word_text": word_data['wordText'],     # FIX
                "word_order_on_page": word_data['wordOrderOnPage'], # FIX
                "x_start": word_data['x_start'],
                "y_start": word_data['y_start'],
                "x_end": word_data['x_end'],
                "y_end": word_data['y_end']
            })
        
        # Insert words in batches to avoid request-too-large errors
        total_words = len(word_rows_for_db)
        print(f"  > Preparing to insert {total_words} words in batches...")
        
        for i in range(0, total_words, WORD_INSERT_BATCH_SIZE):
            batch = word_rows_for_db[i : i + WORD_INSERT_BATCH_SIZE]
            print(f"  > Inserting word batch {i // WORD_INSERT_BATCH_SIZE + 1}...")
            supabase.table('words').insert(batch).execute()
            
        print(f"\n--- ALL DONE! ---")
        print(f"Successfully uploaded '{book_title}' (Book ID: {new_book_id})")
        print(f"Total Words: {total_words}")
        print(f"Total Images: {len(image_rows_for_db)}")

    except Exception as e:
        print(f"\n--- AN ERROR OCCURRED ---")
        print(f"Error: {e}")
        print("Data may be partially uploaded. Check your Supabase tables.")

if __name__ == "__main__":
    main()