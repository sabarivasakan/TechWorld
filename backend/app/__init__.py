"""TechWorld backend package.

This package contains the FastAPI application, database helpers, security
helpers and API routes. Start it with:

    uvicorn app.main:app --reload --port 8000

(run that command from inside the `backend/` folder)
"""

from app.env import load_env_file

load_env_file()
