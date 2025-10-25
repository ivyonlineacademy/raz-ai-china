from fastapi.testclient import TestClient
from src.main import app

client = TestClient(app)

def test_login():
    response = client.post("/api/v1/auth/login", params={"email": "student@example.com", "password": "password"})
    assert response.status_code == 200
    assert "access_token" in response.json()


