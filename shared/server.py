#!/usr/bin/env python3
"""GameShows local server.

Serves the GameShows folder at http://localhost:8765 so that:
  * YouTube embeds work (they refuse to play from file:// pages),
  * songs can be seeked to a cue point (HTTP byte ranges; Python's built-in
    server doesn't support them, so the browser couldn't jump to START/FREEZE),
  * /api/library lists GameShows/audio/, one sub-folder per category,
    with each song's title / artist / year / album read from its tags,
  * /api/cover returns a song's album art,
  * /api/lyrics serves a song's timed lyrics, and POST /api/lyrics/fix saves
    the host's fix of a misheard word (only from this platform's own pages).

Only listens on this computer (localhost: 127.0.0.1 and ::1), never on the
network. Start it with "Start Game Shows.command", or: python3 shared/server.py
"""
import json
import os
import re
import socket
import struct
import sys
import threading
import unicodedata
import urllib.parse
import webbrowser
from collections import deque
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lyrics  # noqa: E402  (shared/lyrics.py: word-timed lyrics via whisper.cpp)
import minusone  # noqa: E402  (shared/minusone.py: where the instrumental copies live)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO_DIR = os.path.join(ROOT, "audio")
PORT = int(os.environ.get("GAMESHOWS_PORT", "8765"))
URL = f"http://localhost:{PORT}/"
MEDIA_EXT = {".mp3", ".m4a", ".aac", ".wav", ".ogg", ".oga", ".opus", ".flac",
             ".mp4", ".m4v", ".webm", ".mov"}
TRACK_NO = re.compile(r"^\s*\d+\s*[.\-_)]\s*")
RANGE = re.compile(r"^bytes=(\d*)-(\d*)$")


def nfc(s):
    return unicodedata.normalize("NFC", s)


def natural_key(s):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", s)]


def category_from_folder(name):
    """Each folder in audio/ is a category: 'Love Ballads', '02_OPM Hits' -> 'OPM Hits'.
    A leading number only sets the order."""
    label = TRACK_NO.sub("", name).replace("_", " ")
    return re.sub(r"\s+", " ", label).strip() or name.strip()


# ---------------------------------------------------------------- ID3 tags
# Most mp3s carry their title / artist / album / year and the album cover in
# an ID3 tag at the start of the file. We read it so the games can list songs
# properly and show the cover art. Files without tags fall back to the file
# and folder names.
TEXT_FRAMES = {
    "TIT2": "title", "TT2": "title",
    "TPE1": "artist", "TP1": "artist",
    "TPE2": "albumartist", "TP2": "albumartist",
    "TALB": "album", "TAL": "album",
    "TYER": "year", "TYE": "year", "TDRC": "year",
    "TORY": "oyear", "TOR": "oyear", "TDOR": "oyear",
}
PIC_FRAMES = {"APIC", "PIC"}
COVER_NAMES = ("cover", "folder", "front", "album", "albumart", "artwork")
IMG_EXT = (".jpg", ".jpeg", ".png", ".webp")
IMG_MIME = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}
# "Song (feat. X)", "Song (Live)", "Song - 2011 Remaster", "Song - English Version" -> "Song"
_VERSION_WORDS = (r"(?:\b(?:re-?master(?:ed)?|version|live|edit|mix|mono|stereo|demo|acoustic|instrumental|karaoke"
                  r"|soundtrack|end title|motion picture|theme from)\b|\bfrom\s+[\"“'])")
TITLE_NOISE = [
    re.compile(r"\s*[(\[]\s*(?:feat\.?|ft\.?|featuring|with)\s[^)\]]*[)\]]\s*$", re.I),
    re.compile(r"\s*[(\[][^)\]]*" + _VERSION_WORDS + r"[^)\]]*[)\]]\s*$", re.I),
    re.compile(r"\s+[-–—]\s+[^-–—]*" + _VERSION_WORDS + r"[^-–—]*$", re.I),
]


def syncsafe(b):
    return (b[0] << 21) | (b[1] << 14) | (b[2] << 7) | b[3]


def decode_text(enc, data):
    codec = {0: "latin-1", 1: "utf-16", 2: "utf-16-be", 3: "utf-8"}.get(enc, "latin-1")
    try:
        s = data.decode(codec)
    except UnicodeDecodeError:
        s = data.decode("latin-1", "replace")
    parts = [p.strip() for p in s.split("\x00") if p.strip()]
    return parts[0] if parts else ""


def sniff_image(data, mime):
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    mime = (mime or "").lower()
    if not mime.startswith("image/"):
        mime = "image/" + (mime or "jpeg")
    return "image/jpeg" if mime == "image/jpg" else mime


def parse_pic(fid, body):
    """APIC (v2.3/2.4) or PIC (v2.2) frame -> (picture type, mime, bytes)."""
    if len(body) < 6:
        return None
    enc = body[0]
    if fid == "PIC":
        mime, i = "image/" + body[1:4].decode("latin-1").lower(), 4
    else:
        j = body.find(b"\x00", 1)
        if j < 0:
            return None
        mime, i = body[1:j].decode("latin-1", "replace").strip(), j + 1
    if i >= len(body):
        return None
    ptype, i = body[i], i + 1
    if enc in (1, 2):                                   # UTF-16 description ends in 00 00
        while i + 1 < len(body) and not (body[i] == 0 and body[i + 1] == 0):
            i += 2
        i += 2
    else:
        k = body.find(b"\x00", i)
        if k < 0:
            return None
        i = k + 1
    data = body[i:]
    return (ptype, sniff_image(data, mime), data) if data else None


def read_id3(path, want_pic=False):
    """Return (tags dict, best picture or None). Never raises on bad files."""
    info, pics = {}, []
    try:
        with open(path, "rb") as f:
            head = f.read(10)
            if len(head) < 10 or head[:3] != b"ID3":
                return info, None
            ver, flags, size = head[3], head[5], syncsafe(head[6:10])
            if ver not in (2, 3, 4) or not 0 < size < 64 * 1024 * 1024:
                return info, None
            tag = f.read(size)
    except OSError:
        return info, None
    if flags & 0x80 and ver < 4:                        # whole-tag unsynchronisation
        tag = tag.replace(b"\xff\x00", b"\xff")
    pos = 0
    if flags & 0x40 and ver >= 3 and len(tag) >= 4:     # skip extended header
        pos = 4 + struct.unpack(">I", tag[:4])[0] if ver == 3 else syncsafe(tag[:4])
    idlen, hdrlen = (3, 6) if ver == 2 else (4, 10)
    while pos + hdrlen <= len(tag):
        raw_id = tag[pos:pos + idlen]
        if raw_id[0] == 0:                              # padding
            break
        if ver == 2:
            fsize, fflags = int.from_bytes(tag[pos + 3:pos + 6], "big"), 0
        elif ver == 3:
            fsize, fflags = struct.unpack(">I", tag[pos + 4:pos + 8])[0], tag[pos + 9]
        else:
            fsize, fflags = syncsafe(tag[pos + 4:pos + 8]), tag[pos + 9]
        pos += hdrlen
        if fsize <= 0 or pos + fsize > len(tag):
            break
        body, pos = tag[pos:pos + fsize], pos + fsize
        try:
            fid = raw_id.decode("ascii")
        except UnicodeDecodeError:
            break
        if ver == 3 and fflags & 0xE0:                  # compressed / encrypted / grouped
            continue
        if ver == 4:
            if fflags & 0x0C:
                continue
            if fflags & 0x40:
                body = body[1:]
            if fflags & 0x01:
                body = body[4:]
            if fflags & 0x02:
                body = body.replace(b"\xff\x00", b"\xff")
        if not body:
            continue
        if fid in TEXT_FRAMES:
            key = TEXT_FRAMES[fid]
            if key not in info:
                value = decode_text(body[0], body[1:])
                if value:
                    info[key] = value
        elif fid in PIC_FRAMES:
            info["pic"] = True
            if want_pic:
                p = parse_pic(fid, body)
                if p:
                    pics.append(p)
    best = None
    if pics:
        best = next((p for p in pics if p[0] == 3), pics[0])   # 3 = front cover
        best = (best[1], best[2])
    return info, best


def folder_cover(dirpath):
    """cover.jpg / folder.png / ... in the song's folder, if any."""
    try:
        names = os.listdir(dirpath)
    except OSError:
        return None
    for n in names:
        stem, ext = os.path.splitext(n)
        if ext.lower() in IMG_EXT and stem.lower() in COVER_NAMES:
            return os.path.join(dirpath, n)
    return None


_tag_cache, _tag_lock = {}, threading.Lock()


def cached_tags(full):
    try:
        st = os.stat(full)
    except OSError:
        return {}
    key = (st.st_mtime_ns, st.st_size)
    with _tag_lock:
        hit = _tag_cache.get(full)
        if hit and hit[0] == key:
            return hit[1]
    tags = read_id3(full)[0] if full.lower().endswith(".mp3") else {}
    with _tag_lock:
        _tag_cache[full] = (key, tags)
    return tags


def clean_title(t):
    out = t.strip()
    while True:
        prev = out
        for rx in TITLE_NOISE:
            out = rx.sub("", out).strip()
        if out == prev or not out:
            break
    return out or t.strip()


def clean_artist(a):
    """'Air Supply/Mehnaz' -> 'Air Supply & Mehnaz', 'Air Supply/N/a' -> 'Air Supply'."""
    a = re.sub(r"\s*/\s*n\s*/\s*a\s*$", "", a, flags=re.I)
    parts = [p.strip() for p in re.split(r"\s*[/;]\s*", a) if p.strip()]
    if not parts or any(len(p) < 3 for p in parts):   # keep names like "AC/DC"
        return a.strip()
    return " & ".join(dict.fromkeys(parts))


def song_info(full, filename, rel_path):
    stem = os.path.splitext(filename)[0]
    name_title = TRACK_NO.sub("", stem).strip() or stem
    tags = cached_tags(full)
    title = tags.get("title", "")
    artist = tags.get("artist") or tags.get("albumartist") or ""
    if not title:
        title = name_title
        if not artist and " - " in name_title:          # "Artist - Title.mp3"
            a, t = name_title.split(" - ", 1)
            if a.strip() and t.strip():
                artist, title = a.strip(), t.strip()
    year = re.search(r"\d{4}", tags.get("year") or tags.get("oyear") or "")
    song = {
        "title": nfc(clean_title(title)),
        "artist": nfc(clean_artist(artist)) if artist else "",
        "file": nfc(filename),
        "path": nfc(rel_path),
        "cover": bool(tags.get("pic")) or bool(folder_cover(os.path.dirname(full))),
        "lyrics": lyrics.has_lyrics(nfc(rel_path)),
    }
    minus = minusone.find_minus(nfc(rel_path))
    if minus:
        song["minus"] = minus                        # instrumental copy (no singer)
        melody = minusone.find_melody(nfc(rel_path))
        if melody:
            song["melody"] = melody                  # the same + the singer's tune on a flute (no words)
    if tags.get("album"):
        song["album"] = nfc(tags["album"])
    if year:
        song["year"] = int(year.group(0))
    return song


def is_media(name):
    return not name.startswith(".") and os.path.splitext(name)[1].lower() in MEDIA_EXT


def scan_library():
    folders, loose = [], []
    if not os.path.isdir(AUDIO_DIR):
        return {"folders": folders, "loose": loose}
    for entry in sorted(os.listdir(AUDIO_DIR), key=natural_key):
        if entry.startswith("."):
            continue
        full = os.path.join(AUDIO_DIR, entry)
        if os.path.isdir(full):
            songs = []
            for dirpath, dirnames, filenames in os.walk(full):
                dirnames[:] = sorted((d for d in dirnames if not d.startswith(".")), key=natural_key)
                for f in sorted(filenames, key=natural_key):
                    if is_media(f):
                        fp = os.path.join(dirpath, f)
                        rel = os.path.relpath(fp, ROOT).replace(os.sep, "/")
                        songs.append(song_info(fp, f, rel))
            if songs:
                folders.append({"folder": nfc(entry), "label": nfc(category_from_folder(entry)), "songs": songs})
        elif is_media(entry):
            loose.append(song_info(full, entry, "audio/" + entry))
    return {"folders": folders, "loose": loose}


def cover_for(rel_path):
    """(mime, bytes) for a song's album cover, or None. Only inside audio/."""
    audio = os.path.realpath(AUDIO_DIR)
    full = os.path.realpath(os.path.join(ROOT, rel_path.lstrip("/")))
    if not full.startswith(audio + os.sep) or not os.path.isfile(full):
        return None
    if full.lower().endswith(".mp3"):
        pic = read_id3(full, want_pic=True)[1]
        if pic:
            return pic
    img = folder_cover(os.path.dirname(full))
    if img:
        with open(img, "rb") as f:
            return IMG_MIME.get(os.path.splitext(img)[1].lower(), "image/jpeg"), f.read()
    return None


class LyricsQueue:
    """Makes lyrics in the background, one song at a time (they take ~1 min each).
    Songs picked for a setlist jump the line."""

    def __init__(self):
        self.q, self.cv = deque(), threading.Condition()
        self.current, self.done, self.failed, self.thread = None, 0, {}, None

    def add(self, paths, front=False):
        added = 0
        with self.cv:
            for rel in paths:
                rel = nfc(rel)
                if not lyrics.audio_full(rel) or lyrics.has_lyrics(rel) or rel == self.current:
                    continue
                if rel in self.q:
                    if not front:
                        continue
                    self.q.remove(rel)
                (self.q.appendleft if front else self.q.append)(rel)
                self.failed.pop(rel, None)
                added += 1
            if self.q and not (self.thread and self.thread.is_alive()):
                self.thread = threading.Thread(target=self._work, daemon=True)
                self.thread.start()
            self.cv.notify_all()
        return added

    def _work(self):
        while True:
            with self.cv:
                if not self.q:
                    self.current = None
                    return
                rel = self.current = self.q.popleft()
            try:
                ok, msg = lyrics.generate(rel)
            except Exception as e:                # one bad file must not stop the queue
                ok, msg = False, str(e)
            with self.cv:
                if ok:
                    self.done += 1
                else:
                    self.failed[rel] = msg

    def status(self):
        ok, msg = lyrics.available()
        songs = lyrics.all_songs()
        with self.cv:
            return {
                "ready": ok, "message": msg,
                "songs": len(songs), "have": sum(1 for s in songs if lyrics.has_lyrics(s)),
                "current": self.current, "queued": len(self.q), "doneThisRun": self.done,
                "failed": [{"path": k, "error": v} for k, v in list(self.failed.items())[-20:]],
            }


LYRICS_QUEUE = LyricsQueue()


class Handler(SimpleHTTPRequestHandler):
    # browsers play these reliably only with the standard types
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      ".m4a": "audio/mp4", ".aac": "audio/aac", ".opus": "audio/ogg", ".flac": "audio/flac"}
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, fmt, *args):  # keep the Terminal window quiet
        pass

    def end_headers(self):
        self.send_header("Accept-Ranges", "bytes")
        path = urllib.parse.urlsplit(self.path).path
        if path.endswith((".html", ".js", ".json", "/")):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_GET(self):
        parts = urllib.parse.urlsplit(self.path)
        if parts.path == "/api/library":
            return self.send_json(scan_library())
        if parts.path == "/api/lyrics":
            rel = urllib.parse.parse_qs(parts.query).get("path", [""])[0]
            doc = lyrics.load(nfc(rel)) if rel and lyrics.audio_full(rel) else None
            if not doc:
                return self.send_error(HTTPStatus.NOT_FOUND, "No lyrics yet")
            return self.send_json(self.with_vox(rel, doc))
        if parts.path == "/api/lyrics/status":
            return self.send_json(LYRICS_QUEUE.status())
        if parts.path == "/api/minusone/status":
            ok, msg = minusone.available()
            songs = lyrics.all_songs()
            return self.send_json({"ready": ok, "message": msg, "songs": len(songs),
                                   "have": sum(1 for x in songs if minusone.has_minus(x)),
                                   "melody": sum(1 for x in songs if minusone.has_melody(x))})
        if parts.path == "/api/cover":
            return self.send_cover(urllib.parse.parse_qs(parts.query).get("path", [""])[0])
        if parts.path == "/api/ping.js":            # lets a double-clicked HTML file find the server
            body = b"/* Game Shows is running */"
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/javascript")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
            return
        if self.headers.get("Range") and self.send_range():
            return
        super().do_GET()

    def send_cover(self, rel_path):
        try:
            pic = cover_for(rel_path) if rel_path else None
        except OSError:
            pic = None
        if not pic:
            self.send_error(HTTPStatus.NOT_FOUND, "No cover")
            return
        mime, data = pic
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "max-age=86400")
        self.end_headers()
        self.wfile.write(data)

    @staticmethod
    def with_vox(rel, doc):
        vox = minusone.load_vox(nfc(rel))          # the singer's loudness, where Make Minus-One has run
        doc = {**doc, "handFixed": lyrics.hand_fixed(nfc(rel))}
        return {**doc, "vox": vox} if vox else doc

    def do_POST(self):
        parts = urllib.parse.urlsplit(self.path)
        # The custom header means a web page on another site can't trigger this
        # (browsers block cross-site requests that carry it).
        if parts.path not in ("/api/lyrics/generate", "/api/lyrics/fix") or self.headers.get("X-GameShows") != "1":
            return self.send_error(HTTPStatus.NOT_FOUND)
        try:
            n = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(min(n, 1_000_000)) or b"{}")
            if not isinstance(body, dict):
                raise ValueError
        except (ValueError, json.JSONDecodeError):
            return self.send_error(HTTPStatus.BAD_REQUEST, "Bad JSON")
        if parts.path == "/api/lyrics/fix":
            return self.fix_lyrics(body)
        paths = lyrics.all_songs() if body.get("all") else [p for p in body.get("paths", []) if isinstance(p, str)]
        LYRICS_QUEUE.add(paths, front=bool(body.get("front")))
        return self.send_json(LYRICS_QUEUE.status())

    def fix_lyrics(self, body):
        """Hand-fix one word of a song's lyrics: {path, op: edit|delete|restore, line, word, text, expect}"""
        rel = body.get("path")
        if not isinstance(rel, str) or not lyrics.audio_full(rel):
            return self.send_json({"error": "Not a song in the audio folder."}, HTTPStatus.BAD_REQUEST)
        rel = nfc(rel)
        num = lambda v: v if isinstance(v, int) and not isinstance(v, bool) else None
        expect = body.get("expect")
        try:
            doc = lyrics.fix(rel, body.get("op"), num(body.get("line")), num(body.get("word")),
                             str(body.get("text") or ""), expect if isinstance(expect, str) else None)
        except ValueError as e:
            return self.send_json({"error": str(e)}, HTTPStatus.CONFLICT)
        except OSError:
            return self.send_json({"error": "Couldn't save the lyrics file."}, HTTPStatus.INTERNAL_SERVER_ERROR)
        return self.send_json(self.with_vox(rel, doc))

    def send_json(self, data, status=HTTPStatus.OK):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def send_range(self):
        """Serve a single byte range (206). Returns False to fall back to a normal 200."""
        fpath = self.translate_path(self.path)
        if not os.path.isfile(fpath):
            return False
        m = RANGE.match(self.headers["Range"].strip())
        if not m or m.group(1) == m.group(2) == "":
            return False
        size = os.path.getsize(fpath)
        if m.group(1) == "":                       # "bytes=-500": last 500 bytes
            start, end = max(0, size - int(m.group(2))), size - 1
        else:
            start = int(m.group(1))
            end = int(m.group(2)) if m.group(2) else size - 1
        if start >= size or start > end:
            self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
            self.send_header("Content-Range", f"bytes */{size}")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return True
        end = min(end, size - 1)
        length = end - start + 1
        self.send_response(HTTPStatus.PARTIAL_CONTENT)
        self.send_header("Content-Type", self.guess_type(fpath))
        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(length))
        self.end_headers()
        with open(fpath, "rb") as f:
            f.seek(start)
            remaining = length
            while remaining > 0:
                chunk = f.read(min(256 * 1024, remaining))
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    break
                remaining -= len(chunk)
        return True


class LocalServer(ThreadingHTTPServer):
    daemon_threads = True
    # the games fetch many lyrics / covers at once; the default backlog of 5 can drop one
    request_queue_size = 64


class LocalServer6(LocalServer):
    address_family = socket.AF_INET6


def main():
    # "localhost" can mean 127.0.0.1 or ::1 depending on the browser, so listen on
    # both. Both are loopback addresses: nobody else on the Wi-Fi can connect.
    try:
        servers = [LocalServer(("127.0.0.1", PORT), Handler)]
    except OSError:
        print(f"Game Shows is already running at {URL}")
        if "--no-open" not in sys.argv:
            webbrowser.open(URL)
        return
    try:
        servers.append(LocalServer6(("::1", PORT), Handler))
    except OSError:
        pass                                        # no IPv6 loopback: 127.0.0.1 is enough
    for extra in servers[1:]:
        threading.Thread(target=extra.serve_forever, daemon=True).start()
    print("")
    print("  🎤  GAME SHOWS is running at " + URL)
    print("      Keep this window open during the party.")
    print("      To stop: close this window or press Ctrl+C.")
    print("")
    if "--no-open" not in sys.argv:
        threading.Timer(0.6, lambda: webbrowser.open(URL)).start()
    try:
        servers[0].serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        for s in servers:
            s.server_close()
        print("\n  Game Shows stopped.")


if __name__ == "__main__":
    main()
