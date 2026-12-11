#!/bin/bash
# Double-click this file to start Game Shows. It opens in your browser at
# http://localhost:8765 — keep the Terminal window open while you play.
cd "$(dirname "$0")" || exit 1
if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 is needed to run Game Shows. Install it from https://www.python.org/downloads/"
  read -r -p "Press Enter to close…"
  exit 1
fi
exec python3 shared/server.py
