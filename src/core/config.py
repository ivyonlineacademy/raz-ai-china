from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    PROJECT_NAME: str = "IvyRead API"
    DATABASE_URL: str = "postgresql://user:password@localhost:5432/ivyread"
    JWT_SECRET: str = "supersecret"
    JWT_ALGORITHM: str = "HS256"

settings = Settings()
