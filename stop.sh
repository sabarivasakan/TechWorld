#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN_DIR="$ROOT_DIR/.run"
BACKEND_PID_FILE="$RUN_DIR/backend.pid"
FRONTEND_PID_FILE="$RUN_DIR/frontend.pid"

stop_pid_tree() {
  local label="$1"
  local pid_file="$2"

  if [[ ! -f "$pid_file" ]]; then
    return 0
  fi

  local pid
  pid="$(cat "$pid_file" 2>/dev/null || true)"
  rm -f "$pid_file"

  if [[ -z "$pid" ]] || ! kill -0 "$pid" 2>/dev/null; then
    return 0
  fi

  # Terminate child workers (e.g. uvicorn reloader child, vite child) then parent cleanly
  pkill -TERM -P "$pid" 2>/dev/null || true
  kill -TERM "$pid" 2>/dev/null || true

  local wait_left=20
  while (( wait_left > 0 )) && kill -0 "$pid" 2>/dev/null; do
    sleep 0.15
    wait_left=$((wait_left - 1))
  done

  if kill -0 "$pid" 2>/dev/null; then
    pkill -KILL -P "$pid" 2>/dev/null || true
    kill -KILL "$pid" 2>/dev/null || true
  fi

  echo "Stopped $label (PID $pid)."
}

kill_by_port() {
  local label="$1"
  local port="$2"
  local pids=""

  if command -v lsof >/dev/null 2>&1; then
    pids="$(lsof -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null || true)"
  elif command -v fuser >/dev/null 2>&1; then
    pids="$(fuser "${port}/tcp" 2>/dev/null || true)"
  elif command -v ss >/dev/null 2>&1; then
    pids="$(ss -lptn "sport = :$port" 2>/dev/null | sed -n 's/.*pid=\([0-9]\+\).*/\1/p' | sort -u || true)"
  fi

  if [[ -n "$pids" ]]; then
    for pid in $pids; do
      kill -TERM "$pid" 2>/dev/null || true
    done
    sleep 0.4
    for pid in $pids; do
      if kill -0 "$pid" 2>/dev/null; then
        kill -KILL "$pid" 2>/dev/null || true
      fi
    done
    echo "Stopped $label listener(s) on port $port ($pids)."
  fi
}

stop_pid_tree "FastAPI backend" "$BACKEND_PID_FILE"
stop_pid_tree "Vite frontend" "$FRONTEND_PID_FILE"

# Catch any stray child listeners started outside PID files
kill_by_port "FastAPI backend" 8000
kill_by_port "Vite frontend" 5173

echo "TechWorld frontend and backend stopped."
