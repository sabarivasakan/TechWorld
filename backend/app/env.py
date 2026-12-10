"""
env.py — lightweight `.env` loader for the Python backend.

Reads environment variables from the project root `.env` (and optional
`backend/.env`) without requiring extra packages. Values already exported in the
shell always take priority over `.env`.
"""

import os
import re
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent


def _parse_env_line(raw_line: str) -> tuple[str, str] | None:
    """Parse one `KEY=VALUE` line from a `.env` file."""

    line = raw_line.strip()
    if not line or line.startswith("#"):
        return None
    if line.startswith("export "):
        line = line.removeprefix("export ").strip()
    if "=" not in line:
        return None

    key, raw_value = line.split("=", 1)
    key = key.strip()
    if not key:
        return None

    value = raw_value.strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in ('"', "'"):
        value = value[1:-1]
    else:
        # Strip inline `# comment` only when preceded by whitespace so `#` in passwords stays intact.
        value = re.split(r"\s+#", value, maxsplit=1)[0].strip()

    return key, value


def load_env_file() -> None:
    """Load non-empty keys from `backend/.env` and root `.env` into `os.environ`."""

    for env_path in (BACKEND_DIR / ".env", PROJECT_ROOT / ".env"):
        if not env_path.is_file():
            continue
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            parsed = _parse_env_line(raw_line)
            if not parsed:
                continue
            key, value = parsed
            if not value:
                continue
            os.environ.setdefault(key, value)
