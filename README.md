# Backend

This folder contains the FastAPI backend.

## Folder Structure

- **`routes/` – API Endpoints**  
  Contains all FastAPI route definitions (e.g., `/auth`, `/student`, `/teacher`).  
  Each file maps incoming requests to the appropriate service logic.

- **`models/` – Database Models**  
  Defines database schemas and relationships using ORM models.  
  Each model represents a database table or entity.

- **`services/` – Business Logic & Helpers**  
  Contains the core logic of the backend.  
  Routes call services to process data, apply rules, or interact with external APIs.

- **`utils/` – Utility Functions**  
  Includes helper functions and constants shared across the backend (e.g., JWT utils, formatters, error handlers).

- **`tests/` – Unit & Integration Tests**  
  Contains automated tests to ensure code stability and correctness.  
  Run these before merging new features into `dev`.

## Guidelines

- Always update README when adding new routes/services.
- Test new functionality in `tests/` before merging.
- Keep modules modular and reusable.

