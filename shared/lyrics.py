#!/usr/bin/env python3
"""Timed lyrics for Game Shows, made like subtitles for your own songs.

whisper.cpp transcribes the songs in GameShows/audio on this computer (nothing
is uploaded) and saves word-timed lyrics in GameShows/lyrics/, in the same
folders as the audio:

    audio/Love Ballads/13. Right Here Waiting.mp3
    lyrics/Love Ballads/13. Right Here Waiting.json

The games use them to show the lyrics with a bouncing ball, stop the singer at
the right word by themselves, and keep Guess the Title clips from singing the
title. It's an automatic transcription: some words will be misheard, so the
host still judges answers by ear, and can fix a word in Singing Bee (🔎 Check
the stops, or a click on a word in the Setlist). --force never redoes lyrics
that were fixed by hand.

    python3 shared/lyrics.py                   # every song without lyrics yet
    python3 shared/lyrics.py "Love Ballads"    # one category folder (or part of a file name)
    python3 shared/lyrics.py --force ...       # make them again
    python3 shared/lyrics.py --check           # is everything installed?
"""
import datetime
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO_DIR = os.path.join(ROOT, "audio")
LYRICS_DIR = os.path.join(ROOT, "lyrics")
MODELS_DIR = os.path.join(ROOT, "models")
MEDIA_EXT = {".mp3", ".m4a", ".aac", ".wav", ".ogg", ".oga", ".opus", ".flac",
             ".mp4", ".m4v", ".webm", ".mov"}
# best first; the DTW preset gives accurate per-word times for that model
MODELS = [
    ("ggml-large-v3-turbo-q5_0.bin", "large.v3.turbo"),
    ("ggml-large-v3-turbo-q8_0.bin", "large.v3.turbo"),
    ("ggml-large-v3-turbo.bin", "large.v3.turbo"),
    ("ggml-large-v3.bin", "large.v3"),
    ("ggml-medium.bin", "medium"),
    ("ggml-medium.en.bin", "medium.en"),
    ("ggml-small.bin", "small"),
    ("ggml-small.en.bin", "small.en"),
    ("ggml-base.bin", "base"),
]
MODEL_URL = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin"
TAGALOG_FOLDER = re.compile(r"opm|tagalog|pinoy|pilipino|filipino|kundiman|bisaya|cebuano", re.I)
ANNOTATION = re.compile(r"^\s*[\[(♪*].*[\])♪*]\s*$")
JUNK = ("thank you for watching", "thanks for watching", "subscribe", "subtitles by", "amara org",
        "transcribed by", "copyright", "all rights reserved")
MAX_LINE_WORDS = 10

_gpu = threading.Lock()          # one transcription at a time per process (Metal GPU)


# ------------------------------------------------------------------ setup
def whisper_bin():
    return shutil.which("whisper-cli") or shutil.which("whisper-cpp")


def model_file():
    env = os.environ.get("GAMESHOWS_WHISPER_MODEL")
    if env and os.path.isfile(env):
        name = os.path.basename(env)
        return env, next((p for f, p in MODELS if f == name), None)
    for fname, preset in MODELS:
        path = os.path.join(MODELS_DIR, fname)
        if os.path.isfile(path):
            return path, preset
    return None, None


def vad_file():
    if os.path.isdir(MODELS_DIR):
        for f in sorted(os.listdir(MODELS_DIR)):
            if f.startswith("ggml-silero") and f.endswith(".bin"):
                return os.path.join(MODELS_DIR, f)
    return None


def available():
    """(ok, message) — can this computer make lyrics?"""
    if not shutil.which("ffmpeg"):
        return False, "ffmpeg isn't installed. In Terminal: brew install ffmpeg"
    if not whisper_bin():
        return False, "whisper.cpp isn't installed. In Terminal: brew install whisper-cpp"
    if not model_file()[0]:
        return False, ("The Whisper model is missing. Put ggml-large-v3-turbo-q5_0.bin in "
                       "GameShows/models (download: " + MODEL_URL + ")")
    return True, "Ready"


# ------------------------------------------------------------------ paths
def nfc(s):
    return unicodedata.normalize("NFC", s)


def audio_full(rel):
    """'audio/Love Ballads/x.mp3' -> absolute path, only if it's a song inside audio/."""
    audio = os.path.realpath(AUDIO_DIR)
    full = os.path.realpath(os.path.join(ROOT, rel.lstrip("/")))
    if not full.startswith(audio + os.sep) or not os.path.isfile(full):
        return None
    if os.path.splitext(full)[1].lower() not in MEDIA_EXT:
        return None
    return full


def lyrics_path(rel):
    """'audio/Love Ballads/x.mp3' -> GameShows/lyrics/Love Ballads/x.json"""
    sub = rel.split("/", 1)[1] if rel.startswith("audio/") else rel
    return os.path.join(LYRICS_DIR, os.path.splitext(sub)[0] + ".json")


def has_lyrics(rel):
    return os.path.isfile(lyrics_path(rel))


def all_songs():
    out = []
    for dirpath, dirnames, filenames in os.walk(AUDIO_DIR):
        dirnames[:] = sorted(d for d in dirnames if not d.startswith("."))
        for f in sorted(filenames):
            if not f.startswith(".") and os.path.splitext(f)[1].lower() in MEDIA_EXT:
                out.append(nfc(os.path.relpath(os.path.join(dirpath, f), ROOT).replace(os.sep, "/")))
    nat = lambda s: [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", s)]
    return sorted(out, key=nat)


def language_for(rel):
    env = os.environ.get("GAMESHOWS_LYRICS_LANG")
    if env:
        return env
    return "auto" if TAGALOG_FOLDER.search(rel) else "en"


# ------------------------------------------------------------------ transcription
def _fix(text):
    """whisper.cpp can split one accented letter across two tokens; rejoin the bytes."""
    return text.encode("utf-8", "surrogateescape").decode("utf-8", "replace")


def _norm(s):
    return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", s.lower())).strip()


def _words(seg):
    words, cur = [], None
    for t in seg.get("tokens", []):
        txt = t.get("text", "")
        if txt.startswith("[_") or not txt:
            continue
        dtw = t.get("t_dtw", -1)
        t0 = (dtw * 10 if dtw is not None and dtw >= 0 else t["offsets"]["from"]) / 1000
        t1 = t["offsets"]["to"] / 1000
        if cur is None or txt.startswith(" "):
            if cur:
                words.append(cur)
            cur = {"raw": txt.lstrip(), "t0": t0, "t1": t1}
        else:
            cur["raw"] += txt
            cur["t1"] = t1
    if cur:
        words.append(cur)
    out = []
    for w in words:
        text = _fix(w["raw"]).replace("♪", "").strip()
        if text and re.search(r"\w", text):
            out.append([text, w["t0"], w["t1"]])
    for i, w in enumerate(out):                       # end = next word's start (DTW starts are the accurate part)
        nxt = out[i + 1][1] if i + 1 < len(out) else w[2]
        w[2] = max(w[1] + 0.12, min(w[2], nxt))
    return out


def _split(words):
    """Long segments -> singable lines, cut at the biggest pause / comma."""
    if len(words) <= MAX_LINE_WORDS:
        return [words]
    best, best_score = None, -1
    for i in range(3, len(words) - 2):
        gap = words[i][1] - words[i - 1][2]
        score = gap + (0.4 if re.search(r"[,.!?;:]$", words[i - 1][0]) else 0) - abs(i - len(words) / 2) * 0.03
        if score > best_score:
            best, best_score = i, score
    return _split(words[:best]) + _split(words[best:])


def _lines(data):
    lines = []
    for seg in data.get("transcription", []):
        text = _fix(seg.get("text", "")).strip()
        if not text or ANNOTATION.match(text) or any(j in _norm(text) for j in JUNK):
            continue
        words = _words(seg)
        if not words:
            continue
        dur = words[-1][2] - words[0][1]
        if dur > 20 and len(words) < 4:                 # stretched over an instrumental: not real
            continue
        # also split where the singer pauses for more than a second
        chunk = [words[0]]
        for w in words[1:]:
            if w[1] - chunk[-1][2] > 1.2:
                lines.extend(_split(chunk))
                chunk = []
            chunk.append(w)
        lines.extend(_split(chunk))
    lines.sort(key=lambda ln: ln[0][1])
    # drop a fragment that repeats the line before it at the same moment (decoder stutter)
    dedup = []
    for ln in lines:
        if dedup and abs(ln[0][1] - dedup[-1][0][1]) < 0.05 and [w[0] for w in ln] == [w[0] for w in dedup[-1][:len(ln)]]:
            continue
        dedup.append(ln)
    # glue 1–2 word fragments onto the neighbouring line they belong to
    merged = []
    for ln in dedup:
        if merged:
            prev = merged[-1]
            gap = ln[0][1] - prev[-1][2]
            if (len(ln) <= 2 or len(prev) <= 2) and gap < 1.5 and len(prev) + len(ln) <= MAX_LINE_WORDS + 2:
                prev.extend(ln)
                continue
        merged.append(list(ln))
    out = []
    for ln in merged:
        w = [[x[0], round(x[1], 2), round(x[2], 2)] for x in ln]
        out.append({"t0": w[0][1], "t1": w[-1][2], "w": w})
    return out


def generate(rel, force=False):
    """Transcribe one song. Returns (ok, message). Writes lyrics/<...>.json."""
    full = audio_full(rel)
    if not full:
        return False, "Not a song inside the audio folder"
    out = lyrics_path(rel)
    if os.path.isfile(out) and not force:
        return True, "Already done"
    if os.path.isfile(out) and hand_fixed(rel):
        return True, "Kept: you fixed these lyrics by hand (undo the fixes in Singing Bee to make them again)"
    ok, msg = available()
    if not ok:
        return False, msg
    model, preset = model_file()
    vad = vad_file()
    lang = language_for(rel)
    with _gpu, tempfile.TemporaryDirectory(prefix="gs-lyrics-") as tmp:
        wav = os.path.join(tmp, "a.wav")
        r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", full,
                            "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav],
                           capture_output=True, text=True)
        if r.returncode or not os.path.isfile(wav):
            return False, "Couldn't read the audio file"
        stem = os.path.join(tmp, "out")
        cmd = [whisper_bin(), "-m", model, "-f", wav, "-l", lang, "-ojf", "-of", stem, "-np",
               "-t", str(min(8, os.cpu_count() or 4))]
        if preset:
            cmd += ["-dtw", preset, "-nfa"]              # word timing needs flash attention off
        # Voice detection (Silero) is trained on speech: on songs it drops almost all the
        # singing, so it's off unless asked for.
        if vad and os.environ.get("GAMESHOWS_LYRICS_VAD") == "1":
            cmd += ["--vad", "-vm", vad]
        started = time.time()
        r = subprocess.run(cmd, capture_output=True)
        if r.returncode or not os.path.isfile(stem + ".json"):
            err = r.stderr.decode("utf-8", "replace").strip().splitlines()
            return False, "Whisper failed: " + (err[-1] if err else "unknown error")
        with open(stem + ".json", "rb") as f:
            data = json.loads(f.read().decode("utf-8", "surrogateescape"))
        lines = _lines(data)
        doc = {
            "v": 1, "engine": "whisper.cpp", "model": os.path.basename(model),
            "lang": (data.get("result") or {}).get("language") or lang,
            "made": datetime.datetime.now().isoformat(timespec="seconds"),
            "audio": rel, "lines": lines,
        }
        _save(out, doc)
        words = sum(len(l["w"]) for l in lines)
        return True, f"{len(lines)} lines, {words} words in {time.time() - started:.0f}s"


def load(rel):
    p = lyrics_path(rel)
    if not os.path.isfile(p):
        return None
    with open(p, encoding="utf-8") as f:
        return json.load(f)


# ------------------------------------------------------------------ hand fixes
# Whisper mishears some words. The host can fix one word at a time in the game:
# change it (typing several words splits its time between them) or delete it.
# The first fix keeps a copy of the lyrics as Whisper made them, so "undo all
# fixes" can bring them back:  lyrics/.before-fixes/<same path>.json
_fix_lock = threading.Lock()
FIX_MAX_WORDS = 8


def backup_path(rel):
    return os.path.join(LYRICS_DIR, ".before-fixes", os.path.relpath(lyrics_path(rel), LYRICS_DIR))


def hand_fixed(rel):
    return os.path.isfile(backup_path(rel))


def _save(path, doc):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".part"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)


def fix(rel, op, line=None, word=None, text="", expect=None):
    """op: 'edit' (word -> text), 'delete', or 'restore' (undo every fix).
    expect is the word as the page shows it, so a stale page can't change the wrong word.
    Returns the new lyrics, or raises ValueError with a message for the host."""
    out = lyrics_path(rel)
    with _fix_lock:
        if op == "restore":
            b = backup_path(rel)
            if not os.path.isfile(b):
                raise ValueError("These lyrics have no fixes to undo.")
            os.replace(b, out)
            top = os.path.join(LYRICS_DIR, ".before-fixes")
            d = os.path.dirname(b)
            while d.startswith(top):               # tidy up the empty backup folders
                try:
                    os.rmdir(d)
                except OSError:
                    break
                d = os.path.dirname(d)
            return load(rel)
        doc = load(rel)
        if not doc:
            raise ValueError("This song has no lyrics yet.")
        lines = doc.get("lines") or []
        if not isinstance(line, int) or not isinstance(word, int) or not 0 <= line < len(lines) \
                or not 0 <= word < len(lines[line]["w"]):
            raise ValueError("That word isn't in the lyrics any more. Close and open the song again.")
        ws = lines[line]["w"]
        if expect is not None and ws[word][0] != expect:
            raise ValueError("The lyrics changed since this page loaded them. Close and open the song again.")
        if op == "edit":
            parts = str(text or "").split()
            if not parts or not any(re.search(r"\w", p) for p in parts):
                raise ValueError("Type the word as it's sung (or delete it).")
            if len(parts) > FIX_MAX_WORDS or len(" ".join(parts)) > 80:
                raise ValueError(f"That's too long for one word (at most {FIX_MAX_WORDS} words).")
            t0, t1 = ws[word][1], ws[word][2]
            # the word's time is shared by the new words, by their length
            sizes = [len(p) + 1 for p in parts]
            total, acc, new = sum(sizes), 0, []
            for p, s in zip(parts, sizes):
                a = t0 + (t1 - t0) * acc / total
                acc += s
                new.append([p, round(a, 2), round(t0 + (t1 - t0) * acc / total, 2)])
            ws[word:word + 1] = new
        elif op == "delete":
            del ws[word]
            if not ws:
                del lines[line]
        else:
            raise ValueError("Unknown fix.")
        if line < len(lines) and lines[line]["w"]:
            ln = lines[line]
            ln["t0"], ln["t1"] = ln["w"][0][1], ln["w"][-1][2]
        b = backup_path(rel)
        if not os.path.isfile(b):
            os.makedirs(os.path.dirname(b), exist_ok=True)
            shutil.copy2(out, b)
        doc["fixed"] = int(doc.get("fixed") or 0) + 1
        doc["fixedAt"] = datetime.datetime.now().isoformat(timespec="seconds")
        _save(out, doc)
        return doc


# ------------------------------------------------------------------ command line
def main(argv):
    force = "--force" in argv
    args = [a for a in argv if not a.startswith("--")]
    ok, msg = available()
    if "--check" in argv:
        print(msg)
        return 0 if ok else 1
    if not ok:
        print("  ⚠ " + msg)
        return 1
    songs = all_songs()
    if args:
        songs = [s for s in songs if any(a.lower() in s.lower() for a in args)]
    todo = [s for s in songs if force or not has_lyrics(s)]
    print(f"\n  📝  Lyrics: {len(songs) - len(todo)} of {len(songs)} songs done, {len(todo)} to go.")
    print("      Model: " + os.path.basename(model_file()[0]) + "   (about 40 s per song on an M2)")
    print("      You can stop any time (Ctrl+C) and continue later.\n")
    t_all = time.time()
    for i, rel in enumerate(todo, 1):
        name = rel.split("/", 1)[1]
        print(f"  [{i}/{len(todo)}] {name} … ", end="", flush=True)
        try:
            ok, msg = generate(rel, force=force)
        except KeyboardInterrupt:
            print("stopped.")
            return 130
        except Exception as e:                           # keep going with the next song
            ok, msg = False, str(e)
        print(("✓ " if ok else "✗ ") + msg)
    if todo:
        print(f"\n  Done in {(time.time() - t_all) / 60:.1f} min.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except KeyboardInterrupt:
        print("\n  Stopped. Run it again to continue where you left off.")
        sys.exit(130)
