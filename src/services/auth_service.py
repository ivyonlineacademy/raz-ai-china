from typing import Optional
import sys
import os
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from core.supabase_client import get_supabase_client
from core import security

# We'll use this dependency function to get the client instance
supabase = get_supabase_client() 

def authenticate_user(email: str, password: str) -> Optional[str]:
    """
    Authenticates a user against Supabase Auth. 
    If successful, generates a custom short-lived JWT for the FastAPI session.
    """
    if not supabase:
        # Supabase client failed initialization, handle gracefully
        return False
        
    try:
        # Use Supabase's built-in sign_in_with_password
        auth_response = supabase.auth.sign_in_with_password(
            {
                "email": email,
                "password": password
            }
        )
        
        # Check for successful authentication
        if auth_response.session and auth_response.user:
            user = auth_response.user
            
            # --- Business Logic: Generate short-lived local JWT ---
            # Your TDD specifies short-lived JWT + refresh tokens.
            # We use the Supabase user ID (UUID) and role for the local JWT payload.
            # Note: The Supabase token itself is the long-lived refresh mechanism.
            
            payload = {
                "sub": user.id, # Subject is the user's UUID
                "role": user.user_metadata.get("role", "student") # Get role from metadata
            }
            
            # Create a short-lived local access token (e.g., 30 minutes)
            access_token = security.create_access_token(
                data=payload,
                expires_minutes=30 
            )
            
            # In a full implementation, you'd save the Supabase refresh_token 
            # to a secured, httpOnly cookie for rotation.
            return True
           
        return False # Authentication failed
        
    except Exception as e:
        print(f"Supabase login error: {e}")
        return e


s_email = "student_test_10@example.com"
password = "SecurePassword123"

authenticate_user(s_email, password)