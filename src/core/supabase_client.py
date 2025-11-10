from dotenv import load_dotenv
import os
from pathlib import Path
from supabase import create_client, Client

BASE_DIR = Path(__file__).resolve().parents[1]
ENV_PATH = BASE_DIR / ".env"
load_dotenv(ENV_PATH)

SUPABASE_URL: str = os.environ.get("SUPABASE_URL")
SUPABASE_KEY: str = os.environ.get("SUPABASE_KEY_SECRET")

# Initialize the client once at the module level (Singleton pattern)
try:
    supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)
    print("Supabase Client Initialized.")
except Exception as e:
    # Handle initialization error gracefully
    print(f"Error initializing Supabase client: {e}")
    supabase = None

def get_supabase_client() -> Client:
    """FastAPI Dependency to inject the Supabase Client."""
    if not supabase:
        # Raise HTTP exception if client failed to initialize
        raise Exception("Supabase client is unavailable.")
    return supabase