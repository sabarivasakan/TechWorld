"""
conftest.py — makes the `app` package importable when running pytest.

Run the tests from the project root:

    backend/.venv/bin/python -m pytest backend/tests -q
"""

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))
