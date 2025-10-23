from src.core.security import create_access_token

def authenticate_user(email: str, password: str):
    # TODO: Replace with DB lookup
    if email == "student@example.com" and password == "password":
        return create_access_token({"sub": email, "role": "student"})
    return None
