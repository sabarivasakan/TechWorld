#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN_DIR="$ROOT_DIR/.run"
BACKEND_PID_FILE="$RUN_DIR/backend.pid"
FRONTEND_PID_FILE="$RUN_DIR/frontend.pid"
BACKEND_LOG="$RUN_DIR/backend.log"
FRONTEND_LOG="$RUN_DIR/frontend.log"

mkdir -p "$RUN_DIR"

is_running() {
  local pid_file="$1"
  if [[ -f "$pid_file" ]]; then
    local pid
    pid="$(cat "$pid_file" 2>/dev/null || true)"
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      return 0
    fi
  fi
  return 1
}

wait_for_http() {
  local url="$1"
  local name="$2"
  local attempts=40
  while (( attempts > 0 )); do
    if curl -fsS --max-time 1 "$url" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.25
    attempts=$((attempts - 1))
  done
  echo "[start.sh] Warning: $name did not respond at $url in time. Check logs in $RUN_DIR." >&2
  return 1
}

# Resolve Python uvicorn binary
if [[ -x "$ROOT_DIR/backend/.venv/bin/uvicorn" ]]; then
  UVICORN_CMD=("$ROOT_DIR/backend/.venv/bin/uvicorn")
elif command -v uvicorn >/dev/null 2>&1; then
  UVICORN_CMD=("uvicorn")
else
  echo "[start.sh] Error: uvicorn not found. Create backend/.venv and install backend/requirements.txt first." >&2
  exit 1
fi

if [[ ! -d "$ROOT_DIR/node_modules" ]]; then
  echo "[start.sh] Error: node_modules not found. Run 'npm install' first." >&2
  exit 1
fi

# Start backend
if is_running "$BACKEND_PID_FILE"; then
  echo "Backend already running (PID $(cat "$BACKEND_PID_FILE"))."
else
  (
    cd "$ROOT_DIR/backend"
    nohup "${UVICORN_CMD[@]}" app.main:app --reload --port 8000 > "$BACKEND_LOG" 2>&1 &
    echo $! > "$BACKEND_PID_FILE"
  )
  wait_for_http "http://127.0.0.1:8000/openapi.json" "FastAPI backend"
  echo "Started FastAPI backend (PID $(cat "$BACKEND_PID_FILE")) -> http://localhost:8000"
fi

# Start frontend
if is_running "$FRONTEND_PID_FILE"; then
  echo "Frontend already running (PID $(cat "$FRONTEND_PID_FILE"))."
else
  (
    cd "$ROOT_DIR"
    nohup npm run dev -- --port 5173 > "$FRONTEND_LOG" 2>&1 &
    echo $! > "$FRONTEND_PID_FILE"
  )
  wait_for_http "http://localhost:5173/" "Vite frontend"
  echo "Started Vite frontend   (PID $(cat "$FRONTEND_PID_FILE")) -> http://localhost:5173"
fi

echo ""
echo "TechWorld is running:"
echo "  Storefront : http://localhost:5173"
echo "  Admin      : http://localhost:5173/admin/login"
echo "  Backend API: http://localhost:8000"
echo "  Logs       : $RUN_DIR/backend.log, $RUN_DIR/frontend.log"
echo "Run ./stop.sh to stop both servers."
