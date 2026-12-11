#!/bin/bash
# Make Minus-One — an instrumental copy (no singer) of every song in GameShows/audio,
# made on this Mac by an AI vocal remover (python-audio-separator). Nothing is uploaded.
# About 1½ minutes per song on an M2. Keeps the Mac awake while it works.
# Close the window to stop; run it again later and it continues where it left off.
cd "$(dirname "$0")" || exit 1
VENV=".venv-separator"

if [ ! -x "$VENV/bin/audio-separator" ]; then
  echo
  echo "  First time: installing the vocal remover (about 1 GB, a few minutes)…"
  PY=""
  for c in python3.12 python3.13 python3.11 /opt/homebrew/bin/python3.12 /opt/homebrew/bin/python3.13 /opt/homebrew/bin/python3.11; do
    if command -v "$c" >/dev/null 2>&1; then PY="$(command -v "$c")"; break; fi
  done
  if [ -z "$PY" ]; then
    echo "  It needs Python 3.11, 3.12 or 3.13. In Terminal: brew install python@3.12"
    read -n 1 -s -r -p "  Press any key to close."; exit 1
  fi
  if command -v uv >/dev/null 2>&1; then
    uv venv --python "$PY" "$VENV" && uv pip install --python "$VENV/bin/python" "audio-separator[cpu]" audioread
  else
    "$PY" -m venv "$VENV" && "$VENV/bin/pip" install "audio-separator[cpu]" audioread
  fi || { echo "  Setup failed (see above)."; read -n 1 -s -r -p "  Press any key to close."; exit 1; }
fi
if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "  ffmpeg is needed. In Terminal: brew install ffmpeg"
  read -n 1 -s -r -p "  Press any key to close."; exit 1
fi

caffeinate -i "$VENV/bin/python" shared/minusone.py "$@"
echo
read -n 1 -s -r -p "  Press any key to close."
