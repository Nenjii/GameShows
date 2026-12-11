#!/bin/bash
# Make Lyrics — timed lyrics for every song in GameShows/audio, made on this Mac
# with whisper.cpp (like subtitles; nothing is uploaded). About 1 minute per song
# on an M2. Keeps the Mac awake while it works. Close the window to stop; run it
# again later and it continues with the songs that still have no lyrics.
cd "$(dirname "$0")" || exit 1
if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 is needed. Install it from https://www.python.org/downloads/ and try again."
  read -n 1 -s -r -p "Press any key to close."; exit 1
fi
caffeinate -i python3 shared/lyrics.py "$@"
echo
read -n 1 -s -r -p "  Press any key to close."
