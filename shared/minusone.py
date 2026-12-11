"""Minus-one (instrumental) copies of the songs in GameShows/audio, made on this computer.

An AI vocal remover (python-audio-separator with the UVR-MDX-NET "Inst HQ 3"
model) takes the singer out of each song and keeps the music. Nothing is
uploaded: it only processes the audio files you already have.

  audio/Love Ballads/13. Right Here Waiting.mp3
    -> minus-one/Love Ballads/13. Right Here Waiting.m4a        the music without the singer
    -> minus-one/Love Ballads/13. Right Here Waiting.vox.json   how loud the singer is, every 20 ms
    -> minus-one/Love Ballads/13. Right Here Waiting.tune.json  the singer's pitch, every 10 ms
    -> minus-one/Love Ballads/13. Right Here Waiting.melody.m4a the minus one + the singer's tune
                                                                played on a soft flute (no words)

The melody version needs the song's lyrics (Make Lyrics.command): they say where
someone is really singing, because the vocal track also catches some bass and piano.
Songs whose lyrics come later get their melody on the next run, in seconds.

The singer's loudness lets the Singing Bee stop the song where the singer
really pauses before the hidden word (the lyric word times from Whisper
are often a little late on singing). Songs that have lyrics go first.

Run it with "Make Minus-One.command" (it sets up the vocal remover the first
time). About 1½ minutes per song on an M2; you can stop and continue later.

  .venv-separator/bin/python shared/minusone.py                 every song
  .venv-separator/bin/python shared/minusone.py "Love Ballads"  one category
  .venv-separator/bin/python shared/minusone.py --check         is it ready?

The game server imports this file only for minus_path()/has_minus(); the
separator itself is loaded inside make() so the server never needs it.
"""
import base64
import json
import os
import shutil
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lyrics  # noqa: E402  (shares ROOT, the song list and path checks)

ROOT = lyrics.ROOT
OUT_DIR = os.path.join(ROOT, "minus-one")
WORK_DIR = os.path.join(OUT_DIR, ".work")
MODEL_DIR = os.path.join(ROOT, "models", "separator")
VENV_PY = os.path.join(ROOT, ".venv-separator", "bin", "python")
MODEL = "UVR-MDX-NET-Inst_HQ_3.onnx"
MDX = {"hop_length": 1024, "segment_size": 256, "overlap": 0.1, "batch_size": 1, "enable_denoise": False}
EXTS = (".m4a", ".mp3", ".wav", ".flac", ".ogg")   # your own minus-one files may use any of these
BITRATE = "128k"


def minus_path(rel, ext=".m4a"):
    """'audio/Love Ballads/x.mp3' -> GameShows/minus-one/Love Ballads/x.m4a"""
    sub = rel.split("/", 1)[1] if rel.startswith("audio/") else rel
    return os.path.join(OUT_DIR, os.path.splitext(sub)[0] + ext)


def find_minus(rel):
    """The minus-one file for a song ('minus-one/…' relative path), or None."""
    for ext in EXTS:
        p = minus_path(rel, ext)
        if os.path.isfile(p):
            return lyrics.nfc(os.path.relpath(p, ROOT).replace(os.sep, "/"))
    return None


def has_minus(rel):
    return find_minus(rel) is not None


def vox_path(rel):
    return minus_path(rel, ".vox.json")


def has_vox(rel):
    return os.path.isfile(vox_path(rel))


VOX_HOP = 0.02


def voice_envelope(wav):
    """The singer's loudness every 20 ms (dB, smoothed), from the separated vocals."""
    import numpy as np
    raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", wav, "-ac", "1", "-ar", "16000",
                          "-f", "s16le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768
    n = len(x) // 160
    rms = np.sqrt((x[: n * 160].reshape(n, 160) ** 2).mean(axis=1) + 1e-12)
    db10 = 20 * np.log10(rms)
    m = len(db10) // 2
    db = db10[: m * 2].reshape(m, 2).max(axis=1)
    db = np.clip(np.convolve(db, np.ones(3) / 3, mode="same"), -80, 0)
    q = np.round((db + 80) * 3).astype(np.uint8)          # 1/3 dB steps, 0..240
    return {"v": 1, "hop": VOX_HOP, "lo": round(float(np.percentile(db, 20)), 2),
            "hi": round(float(np.percentile(db, 95)), 2), "db": base64.b64encode(q.tobytes()).decode("ascii")}


def load_vox(rel):
    try:
        with open(vox_path(rel), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


# ------------------------------------------------------------------ minus one + melody
# Guess the Title's "Minus one + melody": you hear how the song goes, but no words (so no
# title). The pitch comes from the separated vocals (pYIN), kept only where the lyrics say
# someone sings and inside the singer's range, snapped to notes, and struck again on each word.
TUNE_HOP = 0.01
MELODY_SR = 44100


def tune_path(rel):
    return minus_path(rel, ".tune.json")


def melody_path(rel):
    return minus_path(rel, ".melody.m4a")


def has_tune(rel):
    return os.path.isfile(tune_path(rel))


def has_melody(rel):
    return os.path.isfile(melody_path(rel))


def find_melody(rel):
    """The minus one + melody file ('minus-one/…' relative path), or None."""
    p = melody_path(rel)
    return lyrics.nfc(os.path.relpath(p, ROOT).replace(os.sep, "/")) if os.path.isfile(p) else None


def _pcm(path, sr, ch):
    import numpy as np
    raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", path, "-ac", str(ch), "-ar", str(sr),
                          "-f", "f32le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, dtype=np.float32)
    return x.reshape(-1, ch) if ch > 1 else x


def track_tune(wav):
    """The singer's pitch (MIDI) and loudness every 10 ms, from the separated vocals."""
    import numpy as np
    import librosa
    sr = 8000                                       # the tune sits below 1 kHz: 8 kHz is plenty, and fast
    y = _pcm(wav, sr, 1)
    hop = int(sr * TUNE_HOP)
    f0, voiced, _ = librosa.pyin(y, fmin=70, fmax=1000, sr=sr, frame_length=512, hop_length=hop)
    rms = librosa.feature.rms(y=y, frame_length=512, hop_length=hop)[0]
    n = min(len(f0), len(rms))
    hz = np.nan_to_num(f0[:n], nan=0.0)
    midi = np.where(voiced[:n] & (hz > 0), 69 + 12 * np.log2(np.maximum(hz, 1) / 440), 0)
    db = np.clip(20 * np.log10(rms[:n] + 1e-9), -80, 0)
    m16 = np.round(np.clip(midi, 0, 127) * 100).astype("<u2")          # 0 = no pitch
    q = np.round((db + 80) * 3).astype(np.uint8)                       # 1/3 dB steps
    return {"v": 1, "hop": TUNE_HOP, "midi": base64.b64encode(m16.tobytes()).decode("ascii"),
            "db": base64.b64encode(q.tobytes()).decode("ascii")}


def _runs(a):
    """[start, end) of each stretch of non-nan values"""
    import numpy as np
    v = ~np.isnan(a)
    d = np.diff(np.concatenate([[0], v.astype(int), [0]]))
    return list(zip(np.where(d == 1)[0], np.where(d == -1)[0]))


def tune_notes(tune, words):
    """The tune as notes [start s, length s, MIDI, struck on a word] where the lyrics say someone sings.
    words: [[text, start, end], ...] from the lyrics."""
    import numpy as np
    hop = tune["hop"]
    midi = np.frombuffer(base64.b64decode(tune["midi"]), dtype="<u2").astype(float) / 100
    db = np.frombuffer(base64.b64decode(tune["db"]), dtype=np.uint8).astype(float) / 3 - 80
    n = len(midi)
    t = np.arange(n) * hop
    midi[midi <= 0] = np.nan
    near = np.zeros(n, bool)      # from just before a word until the next one (a held note: up to 2.5 s)
    sung = np.zeros(n, bool)
    for i, w in enumerate(words):
        nxt = words[i + 1][1] if i + 1 < len(words) else w[1] + 2
        near[(t >= w[1] - 0.3) & (t < min(nxt, w[1] + 2.5))] = True
        sung[(t >= w[1]) & (t < min(nxt, w[1] + 1.2))] = True
    v = ~np.isnan(midi)
    if not (v & sung).any():
        return []
    reg = np.median(midi[v & sung])                 # the singer's range: bass and piano bleed sit far below
    with np.errstate(invalid="ignore"):
        keep = near & (db > np.percentile(db, 90) - 25) & (np.abs(midi - reg) <= 12)
    m = np.where(keep, midi, np.nan)
    sm = m.copy()                                   # smooth over 50 ms
    for i in np.where(~np.isnan(m))[0]:
        w = m[max(0, i - 2):i + 3]
        sm[i] = np.median(w[~np.isnan(w)])
    for a, b in _runs(sm):                          # blips under 80 ms aren't singing
        if b - a < 8:
            sm[a:b] = np.nan
    # snap to semitones (in the singer's own tuning); vibrato stays one note
    vv = ~np.isnan(sm)
    tune_off = float(np.median(sm[vv] - np.round(sm[vv]))) if vv.any() else 0.0
    nf = np.full(n, np.nan)
    cur, pend, cnt = None, None, 0
    for i in range(n):
        x = sm[i]
        if np.isnan(x):
            cur, pend, cnt = None, None, 0
            continue
        x -= tune_off
        if cur is None:
            cur = round(x)
        elif abs(x - cur) > 0.65:
            nx = round(x)
            cnt = cnt + 1 if nx == pend else 1
            pend = nx
            if cnt >= 3:
                cur, pend, cnt = nx, None, 0
                nf[i - 2:i] = cur
        else:
            pend, cnt = None, 0
        nf[i] = cur
    seq, i = [], 0
    while i < n:
        if np.isnan(nf[i]):
            i += 1
            continue
        j = i
        while j < n and nf[j] == nf[i]:
            j += 1
        seq.append([i * hop, (j - i) * hop, float(nf[i]) + tune_off, 0])
        i = j
    end = lambda s: s[0] + s[1]
    for _ in range(3):
        # short notes far from both neighbours: bleed or a slip
        far = lambda o, s: o is None or abs(o[2] - s[2]) > 6 or abs(o[0] - s[0]) > 1.5
        seq = [s for k, s in enumerate(seq)
               if not (s[1] < 0.25 and far(seq[k - 1] if k else None, s) and far(seq[k + 1] if k + 1 < len(seq) else None, s))]
        out = []                                    # notes under 100 ms join the note they touch
        for s in seq:
            if out and s[1] < 0.1 and s[0] - end(out[-1]) < 0.06:
                out[-1][1] = end(s) - out[-1][0]
                continue
            if out and out[-1][1] < 0.1 and s[0] - end(out[-1]) < 0.06:
                p = out.pop()
                s = [p[0], end(s) - p[0], s[2], 0]
            out.append(s)
        seq, out = out, []
        for s in seq:                               # same note, tiny gap: one note
            if out and abs(out[-1][2] - s[2]) < 0.01 and s[0] - end(out[-1]) < 0.12:
                out[-1][1] = end(s) - out[-1][0]
                continue
            out.append(s)
        seq = out
    for k in range(len(seq) - 1):                   # legato: close gaps under 120 ms
        gap = seq[k + 1][0] - end(seq[k])
        if 0 < gap < 0.12:
            seq[k][1] += gap
    seq = [s for s in seq if s[1] >= 0.06]
    # strike the note again where a new word starts inside it ("wher-ev-er you go")
    out = []
    for s in seq:
        cuts = [w[1] for w in words if s[0] + 0.1 <= w[1] <= end(s) - 0.1]
        a = s[0]
        for c in cuts:
            out.append([a, c - a, s[2], 1 if a > s[0] else s[3]])
            a = c
        out.append([a, end(s) - a, s[2], 1 if a > s[0] else s[3]])
    return out


def _synth(seq, n, sr):
    """A soft flute playing the notes: glides between joined notes, a little vibrato on long ones."""
    import numpy as np
    f = np.zeros(n, np.float32)
    amp = np.zeros(n, np.float32)
    att, rel, glide, join = int(.015 * sr), int(.08 * sr), int(.025 * sr), int(.13 * sr)
    last = None
    for t0, dur, p, struck in seq:
        a, b = int(t0 * sr), min(n, int((t0 + dur) * sr))
        if b <= a:
            continue
        hz = 440 * 2 ** ((p - 69) / 12)
        L = b - a
        tt = np.arange(L) / sr
        seg = np.full(L, hz, np.float32)
        joined = last is not None and a - last[1] < join
        if joined and not struck:
            g = min(glide, L)
            seg[:g] = np.linspace(last[2], hz, g)
        if dur > 0.35:
            seg *= 1 + np.clip((tt - 0.25) / 0.3, 0, 1) * 0.012 * np.sin(2 * np.pi * 5.5 * tt)
        f[a:b] = seg
        env = np.ones(L, np.float32)
        k = min(att, L)
        if struck:
            env[:k] = np.linspace(0.35, 1, k)       # a new word on the same note
        elif not joined:
            env[:k] = np.linspace(0, 1, k)
        amp[a:b] = env
        r = min(n, b + rel)
        amp[b:r] = np.maximum(amp[b:r], np.linspace(1, 0, r - b))
        f[b:r] = np.where(f[b:r] == 0, hz, f[b:r])
        last = (a, b, hz)
    idx = np.where(f > 0, np.arange(n), 0)          # hold the pitch through rests: the phase stays smooth
    np.maximum.accumulate(idx, out=idx)
    f = f[idx]
    f[f == 0] = 261.6
    ph = 2 * np.pi * np.cumsum(f.astype(np.float64)) / sr
    tone = np.sin(ph) + 0.28 * np.sin(2 * ph) + 0.09 * np.sin(3 * ph) + 0.03 * np.sin(4 * ph)
    return (tone * amp).astype(np.float32), amp


def make_melody(rel):
    """Minus one + melody, from the song's minus one, tune and lyrics. Returns (ok, message)."""
    import numpy as np
    inst = find_minus(rel)
    full = lyrics.audio_full(rel)
    if not inst or not full:
        return False, "no minus one yet"
    try:
        with open(tune_path(rel), encoding="utf-8") as f:
            tune = json.load(f)
    except (OSError, ValueError):
        return False, "no tune yet"
    doc = lyrics.load(rel)
    words = [w for l in (doc or {}).get("lines", []) for w in l.get("w", [])]
    if not words:
        return False, "needs the lyrics first (Make Lyrics.command)"
    seq = tune_notes(tune, words)
    if len(seq) < 20:
        return False, "no clear tune found"
    x = _pcm(os.path.join(ROOT, inst), MELODY_SR, 2)
    # a minus one you added yourself may be another recording: the tune would be out of time
    if abs(len(x) / MELODY_SR - len(_pcm(full, 8000, 1)) / 8000) > 0.3:
        return False, "your own minus one is a different recording, so the tune wouldn't line up"
    mel, amp = _synth(seq, len(x), MELODY_SR)
    on = amp > 0.5
    db = np.frombuffer(base64.b64decode(tune["db"]), dtype=np.uint8).astype(float) / 3 - 80
    fr = (np.arange(len(x))[on] / MELODY_SR / tune["hop"]).astype(int)
    fr = fr[fr < len(db)]
    if not len(fr):
        return False, "no clear tune found"
    singer = np.sqrt(np.mean(10 ** (db[fr] / 10)))            # as loud as the singer was
    mel *= 0.9 * singer / max(1e-9, float(np.sqrt(np.mean(mel[on] ** 2))))
    mix = x + mel[:, None]
    peak = float(np.abs(mix).max())
    if peak > 0.98:
        mix *= 0.98 / peak
    out = melody_path(rel)
    tmp = out + ".part.m4a"
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "f32le", "-ar", str(MELODY_SR), "-ac", "2",
                        "-i", "-", "-c:a", "aac", "-b:a", BITRATE, "-movflags", "+faststart", tmp],
                       input=mix.astype(np.float32).tobytes(), capture_output=True)
    if r.returncode != 0 or not os.path.isfile(tmp):
        return False, "couldn't save the melody version"
    os.replace(tmp, out)
    return True, f"{len(seq)} notes"


def available():
    if not os.path.isfile(VENV_PY):
        return False, "The vocal remover isn't installed yet. Double-click “Make Minus-One.command” to set it up."
    if not shutil.which("ffmpeg"):
        return False, "ffmpeg isn't installed. In Terminal: brew install ffmpeg"
    return True, "Ready: python-audio-separator · " + MODEL


_sep = None


def _separator():
    global _sep
    if _sep is None:
        import logging
        os.environ.setdefault("TQDM_DISABLE", "1")
        from audio_separator.separator import Separator
        os.makedirs(WORK_DIR, exist_ok=True)
        _sep = Separator(log_level=logging.ERROR, model_file_dir=MODEL_DIR, output_dir=WORK_DIR,
                         output_format="WAV", mdx_params=MDX)       # both stems: music and singer
        _sep.load_model(model_filename=MODEL)
    return _sep


def is_done(rel):
    return (has_minus(rel) and has_vox(rel) and has_tune(rel)
            and (has_melody(rel) or not lyrics.has_lyrics(rel)))   # the melody waits for the lyrics


def make(rel, force=False):
    """Make the minus-one and the singer's loudness for one song. Returns (ok, message)."""
    full = lyrics.audio_full(rel)
    if not full:
        return False, "not a song in the audio folder"
    want_inst = force or not has_minus(rel)        # your own minus-one file is never replaced
    want_vox = force or not has_vox(rel)
    want_tune = force or not has_tune(rel)
    if not want_inst and not want_vox and not want_tune:
        if lyrics.has_lyrics(rel) and not has_melody(rel):     # the lyrics came after the minus one
            ok, m = make_melody(rel)
            return ok, ("melody ✓ " if ok else "melody: ") + m
        return True, "already done"
    out = minus_path(rel)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    t0 = time.time()
    files = _separator().separate(full)
    wavs = [os.path.join(WORK_DIR, os.path.basename(f)) for f in files]
    try:
        inst = next((w for w in wavs if "(Instrumental)" in os.path.basename(w)), None)
        voc = next((w for w in wavs if "(Vocals)" in os.path.basename(w)), None)
        if want_inst:
            if not inst or not os.path.isfile(inst):
                return False, "the vocal remover gave no instrumental"
            tmp = out + ".part.m4a"
            r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", inst, "-map_metadata", "-1",
                                "-c:a", "aac", "-b:a", BITRATE, "-movflags", "+faststart", tmp],
                               capture_output=True, text=True)
            if r.returncode != 0 or not os.path.isfile(tmp):
                return False, "couldn't save it: " + (r.stderr.strip().splitlines() or ["ffmpeg failed"])[-1]
            os.replace(tmp, out)
        if want_vox:
            if not voc or not os.path.isfile(voc):
                return False, "the vocal remover gave no vocals"
            vp = vox_path(rel)
            with open(vp + ".part", "w", encoding="utf-8") as f:
                json.dump(voice_envelope(voc), f, separators=(",", ":"))
            os.replace(vp + ".part", vp)
        if want_tune:
            if not voc or not os.path.isfile(voc):
                return False, "the vocal remover gave no vocals"
            tp = tune_path(rel)
            with open(tp + ".part", "w", encoding="utf-8") as f:
                json.dump(track_tune(voc), f, separators=(",", ":"))
            os.replace(tp + ".part", tp)
    finally:
        for w in wavs:
            try:
                os.remove(w)
            except OSError:
                pass
    msg = f"{time.time() - t0:.0f} s"
    if lyrics.has_lyrics(rel) and (force or not has_melody(rel)):
        ok, m = make_melody(rel)
        msg += " · melody " + ("✓ " if ok else "✗ ") + m
    return True, msg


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
    songs = lyrics.all_songs()
    if args:
        songs = [s for s in songs if any(a.lower() in s.lower() for a in args)]
    todo = [s for s in songs if force or not is_done(s)]
    todo.sort(key=lambda s: not lyrics.has_lyrics(s))     # songs with lyrics first: the Singing Bee needs their timing
    print(f"\n  🎚  Minus-one: {len(songs) - len(todo)} of {len(songs)} songs done, {len(todo)} to go"
          f" ({sum(lyrics.has_lyrics(s) for s in todo)} with lyrics go first).")
    print(f"      Vocal remover: {MODEL}   (about 1½ min per song on an M2)")
    print("      You can stop any time (close this window) and continue later.\n")
    if todo:
        print("  Loading the vocal remover…", flush=True)
    t_all, done = time.time(), 0
    for i, rel in enumerate(todo, 1):
        name = rel.split("/", 1)[1]
        print(f"  [{i}/{len(todo)}] {name} … ", end="", flush=True)
        try:
            ok, msg = make(rel, force=force)
        except KeyboardInterrupt:
            print("stopped.")
            return 130
        except Exception as e:                            # keep going with the next song
            ok, msg = False, str(e).splitlines()[0] if str(e) else type(e).__name__
        done += ok
        left = len(todo) - i
        eta = (time.time() - t_all) / i * left
        print(("✓ " if ok else "✗ ") + msg + (f"   (~{eta / 3600:.1f} h left)" if left and i >= 2 else ""))
    if todo:
        print(f"\n  Done: {done} made in {(time.time() - t_all) / 60:.0f} min.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except KeyboardInterrupt:
        print("\n  Stopped. Run it again to continue where you left off.")
        sys.exit(130)
