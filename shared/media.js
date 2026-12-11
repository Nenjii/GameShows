/* GameShows · shared media layer (used by Singing Bee and Guess the Title)
 *
 * A setlist entry's `src` can be:
 *   • a YouTube link  — played with YouTube's official embedded player (IFrame
 *                       Player API). Nothing is downloaded; YouTube streams it.
 *   • a file path     — e.g. "audio/my-song.mp3", relative to the GameShows folder
 *   • an upload       — a file picked in the setlist editor, kept in this
 *                       browser's IndexedDB and referenced as "idb:<key>"
 *
 * GSMedia.Player wraps all three behind one interface, including
 * playRange(from, to) which pauses precisely at a cue point (the "freeze").
 */
(function (global) {
  "use strict";

  const IS_FILE = location.protocol === "file:";
  const LAUNCH_HINT = "Double-click “Start Game Shows.command” in the GameShows folder. It opens http://localhost:8765.";

  const YT_MSG = {
    2: "That YouTube link looks invalid.",
    5: "YouTube couldn't play this video in the browser.",
    100: "That YouTube video was removed or is private.",
    101: "This video's owner doesn't allow it to play on other sites. Try a different upload of the song.",
    150: "This video's owner doesn't allow it to play on other sites. Try a different upload of the song.",
    153: "YouTube refused to play here. " + LAUNCH_HINT,
  };

  /* ---------- time helpers ---------- */
  function parseTime(v) {
    if (v == null || v === "") return null;
    if (typeof v === "number") return isFinite(v) ? v : null;
    const s = String(v).trim();
    if (!s) return null;
    if (s.includes(":")) {
      const parts = s.split(":").map(Number);
      if (parts.some(n => isNaN(n))) return null;
      return parts.reduce((acc, p) => acc * 60 + p, 0);
    }
    const n = Number(s);
    return isFinite(n) ? n : null;
  }
  function fmtTime(sec) {
    if (sec == null || !isFinite(sec)) return "";
    sec = Math.round(sec * 10) / 10;                 // so 59.96 shows as 1:00.0, not 0:60.0
    const m = Math.floor(sec / 60), s = sec - m * 60;
    return m + ":" + (s < 10 ? "0" : "") + s.toFixed(1);
  }

  /* ---------- source parsing ---------- */
  function parseSource(src) {
    src = (src || "").trim();
    if (!src) return null;
    if (src.startsWith("idb:")) return { type: "idb", key: src.slice(4) };
    const m = src.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    if (m) return { type: "youtube", id: m[1] };
    if (/^[A-Za-z0-9_-]{11}$/.test(src) && !src.includes(".")) return { type: "youtube", id: src };
    return { type: "url", url: src };
  }
  /* "audio/ABBA_ Best Of/3. Gimme! (A Man).mp3" -> safely encoded relative URL.
     Full URLs (http:, blob:, data:) are left alone. */
  function encodePath(u) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return u;
    return u.split("/").map(seg => {
      let raw = seg;
      try { raw = decodeURIComponent(seg); } catch (e) {}
      return encodeURIComponent(raw);
    }).join("/");
  }

  /* Songs in GameShows/audio/<Artist folder>/ — served by shared/server.py */
  let libCache = null;
  async function library(refresh) {
    if (libCache && !refresh) return libCache;
    if (IS_FILE) throw new Error("The song library needs the platform running. " + LAUNCH_HINT);
    let r;
    try { r = await fetch("api/library", { cache: "no-store" }); }
    catch (e) { throw new Error("Couldn't reach the GameShows server. " + LAUNCH_HINT); }
    if (!r.ok) throw new Error("The song library isn't available on this server. " + LAUNCH_HINT);
    libCache = await r.json();
    return libCache;
  }

  /* Album cover embedded in the song (or cover.jpg in its folder). */
  function coverUrl(path) { return "api/cover?path=" + encodeURIComponent(path); }

  /* "Money, Money, Money" and "money money money!" count as the same song. */
  function normTitle(t) {
    return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").trim();
  }

  const LOOSE = "Other songs";
  /* Every song in audio/, ready to play. Each folder is a category ("Love Ballads").
     The same song by the same artist is kept once per category (compilations
     repeat songs); two different songs that share a title are both kept.
     `exclude` = folder names switched off. */
  function autoSongs(lib, exclude) {
    const off = new Set(exclude || []), seen = new Set(), out = [];
    const groups = (lib.folders || []).map(f => ({ folder: f.folder, label: f.label || f.folder, songs: f.songs }));
    if (lib.loose && lib.loose.length) groups.push({ folder: LOOSE, label: LOOSE, songs: lib.loose });
    for (const g of groups) {
      if (off.has(g.folder)) continue;
      for (const s of g.songs) {
        const k = g.folder + "|" + normTitle(s.title) + "|" + normTitle(s.artist);
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({
          id: "lib:" + s.path, src: s.path, title: s.title,
          artist: s.artist || "", album: s.album || "", year: s.year || "",
          cover: s.cover ? coverUrl(s.path) : "", folder: g.folder, category: g.label, lyrics: !!s.lyrics,
          minus: s.minus || "", melody: s.melody || "",
        });
      }
    }
    return out;
  }
  /* [{folder, label, count}] for the "which categories are playing" switches. */
  function libraryFolders(lib) {
    const list = (lib.folders || []).map(f => ({ folder: f.folder, label: f.label || f.folder, count: f.songs.length }));
    if (lib.loose && lib.loose.length) list.push({ folder: LOOSE, label: LOOSE, count: lib.loose.length });
    return list;
  }
  /* ---- Timed lyrics (made on this computer by shared/lyrics.py, like subtitles) ----
     {lines:[{t0,t1,words:[{w,t0,t1}]}]} or null when the song has none yet. */
  const lyricsCache = new Map();
  function parseLyrics(d) {
    const lines = (d.lines || []).map(l => ({ t0: l.t0, t1: l.t1, words: l.w.map(([w, t0, t1]) => ({ w, t0, t1 })) }))
      .filter(l => l.words.length);
    untie(lines);
    const doc = lines.length ? { lines, handFixed: !!d.handFixed } : null;
    if (doc && d.vox) doc.vox = unpackVox(d.vox);
    return doc;
  }
  async function lyrics(path) {
    if (lyricsCache.has(path)) return lyricsCache.get(path);
    try {
      const r = await fetch("api/lyrics?path=" + encodeURIComponent(path), { cache: "no-store" });
      if (!r.ok) return null;
      const doc = parseLyrics(await r.json());
      if (doc) lyricsCache.set(path, doc);
      return doc;
    } catch (e) { return null; }
  }
  /* Fix a word Whisper misheard, saved in the song's lyrics file (shared/lyrics.py fix()).
     fix: {op:"edit", line, word, text} (several words split its time) | {op:"delete", line, word}
     | {op:"restore"} (undo every fix). line/word index doc.lines[line].words[word].
     Resolves to the new lyrics doc; throws an Error with a message for the host. */
  async function fixLyrics(path, fix) {
    const doc = lyricsCache.get(path), w = doc && fix.op !== "restore" && doc.lines[fix.line] && doc.lines[fix.line].words[fix.word];
    let r;
    try {
      r = await fetch("api/lyrics/fix", {
        method: "POST", headers: { "Content-Type": "application/json", "X-GameShows": "1" },
        body: JSON.stringify({ path, ...fix, ...(w ? { expect: w.w } : {}) }),
      });
    } catch (e) { throw new Error("The platform isn't running, so the fix can't be saved."); }
    const d = await r.json().catch(() => null);
    if (!r.ok) {
      lyricsCache.delete(path);   // the page's copy may be stale: load it again next time
      throw new Error((d && d.error) || "Couldn't save the fix.");
    }
    const nd = parseLyrics(d);
    if (nd) lyricsCache.set(path, nd); else lyricsCache.delete(path);
    return nd;
  }
  /* Whisper often gives several words the same start time, or crams them into a few
     hundredths of a second (about 1 word in 7; sometimes a whole outro on one moment).
     Nobody sings that fast, and no cue fits between them: clicking one word marks two.
     So the words of each crammed run are spaced MIN_WORD_GAP apart, inside the time
     before the next word. Words with sensible times never move. Still under 0.15 s apart,
     so the game won't pick a crammed spot to stop the singer (see prompt() in the games). */
  const MIN_WORD_GAP = 0.08;
  function untie(lines) {
    const W = lines.flatMap(l => l.words);
    for (let i = 0; i < W.length;) {
      let j = i + 1;
      while (j < W.length && W[j].t0 - W[j - 1].t0 < MIN_WORD_GAP) j++;
      const k = j - i;
      if (k > 1) {
        const T = W[i].t0, room = j < W.length ? W[j].t0 - T : Infinity;
        const step = Math.min(MIN_WORD_GAP, room / k);
        for (let m = 1; m < k; m++) {
          const w = W[i + m];
          w.t0 = T + step * m;
          w.t1 = Math.max(w.t1, w.t0 + 0.12);
        }
      }
      i = j;
    }
    lines.forEach(l => { l.t0 = l.words[0].t0; l.t1 = Math.max(l.t1, l.words[l.words.length - 1].t1); });
  }
  /* ---- Cue points on the lyrics: one rule everywhere (the lyric markers, the coloured
     regions, "Fill in from the lyrics", and the game), so they all agree on the word.
     A cue belongs in front of the first word that starts at or after it. The player
     pauses ~0.04 s before a cue, so a word starting within CUE_TOL before it isn't heard. */
  const CUE_TOL = 0.05;
  const r2 = x => Math.round(x * 100) / 100;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  /* times: every word's start, in order -> index of the word the cue sits before
     (times.length = after the last word) */
  function wordAtCue(times, t) {
    t = Number(t);
    for (let i = 0; i < times.length; i++) if (times[i] >= t - CUE_TOL - 1e-6) return i;
    return times.length;
  }
  /* FREEZE just before word w: the word before it is sung, w isn't */
  function cueBefore(prev, w) {
    if (!prev) return r2(Math.max(0, w.t0 - 0.1));
    return r2(clamp(Math.max(w.t0 - 0.1, prev.t0 + 0.15), prev.t0 + CUE_TOL + 0.01, w.t0 + CUE_TOL - 0.01));
  }
  /* ---- Where to stop the singer before a hidden word ----
     Whisper puts the start of sung words late: measured on the separated vocals, the
     singer starts a word ~0.2 s before Whisper says (1 word in 4 by over 0.5 s). Stopping
     just before Whisper's time lets the start of the hidden word through. So:
     - with the singer's loudness (doc.vox, made by Make Minus-One), stop in the real dip
       in the singing between the last sung word and the hidden word;
     - without it, stop STOP_EARLY before the word, and only where the word before it
       still gets STOP_HEARD (so lines sung straight through are skipped). */
  const STOP_EARLY = 0.5, STOP_HEARD = 0.25;
  function unpackVox(v) {
    try {
      const bin = atob(v.db), db = new Float32Array(bin.length);
      for (let i = 0; i < bin.length; i++) db[i] = bin.charCodeAt(i) / 3 - 80;
      return { hop: v.hop || 0.02, lo: v.lo, hi: v.hi, db };
    } catch (e) { return null; }
  }
  /* the earliest real dip in the singing between times a and b, or null */
  function voiceDip(vox, a, b) {
    const e = vox.db, h = vox.hop, floor = vox.lo + 0.25 * (vox.hi - vox.lo);
    const i0 = Math.max(1, Math.floor(a / h)), i1 = Math.min(e.length - 2, Math.floor(b / h));
    for (let i = i0; i < i1; i++) {
      if (e[i] > e[i - 1] || e[i] > e[i + 1]) continue;
      let before = -Infinity, after = -Infinity;
      for (let j = Math.floor(a / h); j <= i; j++) before = Math.max(before, e[j]);
      for (let j = i; j < Math.min(e.length, i + 16); j++) after = Math.max(after, e[j]);
      if (e[i] < floor || Math.min(before, after) - e[i] >= 6) return i * h;
    }
    return null;
  }
  /* flat: every word in order; k: the hidden word. -> {t, how: "dip"|"gap"}, or null
     when there's no safe place to stop right before it. */
  function stopBefore(doc, flat, k) {
    const w = flat[k], p = flat[k - 1];
    if (!w || !p || w.t0 - p.t0 < 0.15) return null;
    if (doc && doc.vox) {
      const d = voiceDip(doc.vox, p.t0 + 0.12, w.t0 + 0.05);
      return d == null ? null : { t: r2(Math.min(d, w.t0 - 0.1)), how: "dip" };
    }
    if (w.t0 - p.t0 < STOP_EARLY + STOP_HEARD) return null;
    return { t: r2(Math.max(p.t0 + STOP_HEARD, w.t0 - STOP_EARLY)), how: "gap" };
  }
  /* A FREEZE already chosen (setlist, a click on a word): moved earlier if the hidden word
     would be heard. Never later. */
  function safeFreeze(doc, freeze) {
    const f = Number(freeze);
    if (!doc || !isFinite(f)) return f;
    const flat = doc.lines.flatMap(l => l.words), k = wordAtCue(flat.map(w => w.t0), f);
    const w = flat[k], p = flat[k - 1];
    if (!w) return f;
    const s = stopBefore(doc, flat, k);
    const t = s ? s.t : r2(Math.max(p ? p.t0 + 0.15 : 0, w.t0 - STOP_EARLY));
    return Math.min(f, t);
  }
  /* REVEAL END / CLIP END right after word w, before the next word starts.
     (Whisper rarely knows when a word ends, so the next word's start is the real limit.) */
  function cueAfter(w, next) {
    const want = Math.max(w.t1 || 0, w.t0 + 0.12) + 0.6;
    return r2(clamp(want, w.t0 + CUE_TOL + 0.01, next ? Math.max(w.t0 + CUE_TOL + 0.01, next.t0 + CUE_TOL - 0.01) : Infinity));
  }
  /* The song's "highlight", like a music-app preview: the chorus, found as the part of
     the lyrics that comes back the most. Returns {start, end (line indices), t0, t1,
     hook: Set of every chorus-like line} or null when nothing repeats. */
  const hlCache = new WeakMap();
  function normWord(w) { return normTitle(w).replace(/ /g, ""); }
  function highlight(doc) {
    if (!doc || !doc.lines) return null;
    if (hlCache.has(doc)) return hlCache.get(doc);
    const res = findHighlight(doc.lines);
    hlCache.set(doc, res);
    return res;
  }
  function findHighlight(L) {
    if (L.length < 4) return null;
    const W = [];
    L.forEach((l, li) => l.words.forEach(w => { const n = normWord(w.w); if (n) W.push({ n, t0: w.t0, li }); }));
    const N = 4;
    if (W.length < N * 3) return null;
    // every 4-word phrase that comes back 8+ s later counts as repeated
    const grams = new Map();
    for (let i = 0; i + N <= W.length; i++) {
      const k = W.slice(i, i + N).map(x => x.n).join(" ");
      if (!grams.has(k)) grams.set(k, []);
      grams.get(k).push(i);
    }
    const rep = new Array(W.length).fill(0);
    grams.forEach(pos => {
      const occ = [];
      pos.forEach(i => { if (!occ.length || W[i].t0 - W[occ[occ.length - 1]].t0 >= 8) occ.push(i); });
      if (occ.length < 2) return;
      pos.forEach(i => { for (let k = i; k < i + N; k++) rep[k] = Math.max(rep[k], occ.length); });
    });
    const cnt = L.map(() => ({ n: 0, cov: 0, sum: 0 }));
    W.forEach((w, i) => { const r = cnt[w.li]; r.n++; if (rep[i]) { r.cov++; r.sum += rep[i]; } });
    const level = cnt.map(r => r.n >= 2 && r.cov / r.n >= 0.6 ? r.sum / r.cov : 0);   // how often the line comes back
    const hook = new Set();
    level.forEach((v, li) => { if (v >= 2) hook.add(li); });
    const blocksAt = T => {
      const out = []; let cur = null;
      L.forEach((l, li) => {
        if (level[li] < T) { if (cur) { out.push(cur); cur = null; } return; }
        if (cur && l.t0 - L[cur.end].t1 < 4) { cur.end = li; return; }
        if (cur) out.push(cur);
        cur = { start: li, end: li };
      });
      if (cur) out.push(cur);
      return out.filter(b => b.end > b.start && L[b.end].t1 - L[b.start].t0 >= 8);
    };
    const top = Math.floor(Math.max(0, ...level));
    let core = null;
    for (let T = top; T >= 2 && !core; T--) { const bs = blocksAt(T); if (bs.length >= 2) core = bs[0]; }   // comes back in 2+ places
    for (let T = top; T >= 2 && !core; T--) { const bs = blocksAt(T); if (bs.length) core = bs[0]; }
    if (!core) return null;
    const b = { start: core.start, end: core.end }, MAX = 30;
    while (b.end > b.start && L[b.end].t1 - L[b.start].t0 > MAX) b.end--;
    // grow into the rest of the chorus (up to ~30 s): following lines first, then the ones before
    while (b.end + 1 < L.length && level[b.end + 1] >= 2 && L[b.end + 1].t0 - L[b.end].t1 < 4 && L[b.end + 1].t1 - L[b.start].t0 <= MAX) b.end++;
    while (b.start > 0 && level[b.start - 1] >= 2 && L[b.start].t0 - L[b.start - 1].t1 < 4 && L[b.end].t1 - L[b.start - 1].t0 <= MAX) b.start--;
    const t0 = L[b.start].t0, t1 = L[b.end].t1;
    return t1 - t0 >= 5 ? { start: b.start, end: b.end, t0, t1, hook } : null;
  }
  async function lyricsStatus() {
    try { const r = await fetch("api/lyrics/status", { cache: "no-store" }); return r.ok ? await r.json() : null; }
    catch (e) { return null; }
  }
  /* Queue songs for lyrics (front = jump the line). all = every song in audio/. */
  async function makeLyrics(paths, opts) {
    opts = opts || {};
    try {
      const r = await fetch("api/lyrics/generate", {
        method: "POST", headers: { "Content-Type": "application/json", "X-GameShows": "1" },
        body: JSON.stringify(opts.all ? { all: true } : { paths: paths || [], front: !!opts.front }),
      });
      return r.ok ? await r.json() : null;
    } catch (e) { return null; }
  }
  /* "📝 Lyrics: 37 of 269 songs · [Make lyrics]" with live progress while visible. */
  function lyricsPanel(el, onChange) {
    let timer = null, lastHave = -1;
    const h = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const stop = () => { clearTimeout(timer); timer = null; };
    async function tick() {
      stop();
      const s = await lyricsStatus();
      if (!s) { el.innerHTML = ""; return; }
      const busy = !!(s.current || s.queued), left = s.queued + (s.current ? 1 : 0);
      const now = s.current ? s.current.split("/").pop().replace(/\.[^.]+$/, "").replace(/^\s*\d+\s*[.\-_)]\s*/, "") : "";
      const sub = !s.ready ? h(s.message)
        : busy ? `Making lyrics… ${left} to go${now ? " · now: " + h(now) : ""}. About 1 min per song.`
        : s.have < s.songs ? "Made on this computer from your own songs, like subtitles. About 1 min per song."
        : "Every song has lyrics.";
      const fails = s.failed && s.failed.length ? `<div class="setting-sub" style="color:#ffb3bd">${s.failed.length} couldn't be done: ${h(s.failed.map(f => f.path.split("/").pop()).join(", "))}</div>` : "";
      el.innerHTML = `<div class="setting-row"><div><div class="setting-label">📝 Lyrics: <b>${s.have}</b> of ${s.songs} songs</div><div class="setting-sub">${sub}</div>${fails}</div>` +
        (s.ready && !busy && s.have < s.songs ? `<button class="btn btn-outline btn-sm" type="button" data-make-lyrics>Make lyrics</button>` : "") + `</div>`;
      const b = el.querySelector("[data-make-lyrics]");
      if (b) b.onclick = async () => { b.disabled = true; await makeLyrics(null, { all: true }); tick(); };
      if (s.have !== lastHave) { if (lastHave >= 0 && onChange) onChange(s); lastHave = s.have; }
      if (busy && el.isConnected && el.offsetParent) timer = setTimeout(tick, 3000);
    }
    tick();
    return { refresh: tick, stop };
  }

  /* Everything a game needs about the audio folder, never throws:
     {all, folders, bySrc, error, loaded} */
  async function songLibrary(refresh) {
    try {
      const lib = await library(refresh);
      const all = autoSongs(lib, []);
      const folders = libraryFolders(lib).map(f => ({ ...f, count: all.filter(s => s.folder === f.folder).length }));
      return { all, folders, bySrc: new Map(all.map(s => [s.src, s])), error: "", loaded: true };
    } catch (e) {
      return { all: [], folders: [], bySrc: new Map(), error: e.message, loaded: true };
    }
  }
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  function describe(src, name) {
    const p = parseSource(src);
    if (!p) return { icon: "🎹", label: "Synth singer" };
    if (p.type === "youtube") return { icon: "▶️", label: "YouTube" };
    if (p.type === "idb") return { icon: "📁", label: name || "Uploaded file" };
    return { icon: "🎵", label: p.url.split("/").pop() || "Audio file" };
  }

  /* ---------- uploaded files (IndexedDB) ---------- */
  const DB_NAME = "gameshows-media", STORE = "files";
  let dbPromise = null;
  function db() {
    if (!dbPromise) {
      dbPromise = new Promise((res, rej) => {
        const r = indexedDB.open(DB_NAME, 1);
        r.onupgradeneeded = () => r.result.createObjectStore(STORE);
        r.onsuccess = () => res(r.result);
        r.onerror = () => { dbPromise = null; rej(r.error); };
      });
    }
    return dbPromise;
  }
  async function idb(mode, fn) {
    const d = await db();
    return new Promise((res, rej) => {
      const tx = d.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => res(req ? req.result : undefined);
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error || new Error("The browser refused to store the file (storage may be full)."));
    });
  }
  async function saveFile(file) {
    const key = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    await idb("readwrite", s => s.put({ name: file.name, type: file.type, blob: file }, key));
    return { src: "idb:" + key, name: file.name };
  }
  function getFile(key) { return idb("readonly", s => s.get(key)); }
  function deleteFile(key) { return idb("readwrite", s => s.delete(key)); }
  function pickFile(accept) {
    return new Promise(res => {
      const inp = document.createElement("input");
      inp.type = "file";
      inp.accept = accept || "audio/*,video/*";
      inp.onchange = () => res((inp.files && inp.files[0]) || null);
      inp.oncancel = () => res(null);
      inp.click();
    });
  }

  /* ---------- YouTube IFrame API loader ---------- */
  let ytApi = null;
  function loadYouTubeApi() {
    if (global.YT && global.YT.Player) return Promise.resolve(global.YT);
    if (ytApi) return ytApi;
    ytApi = new Promise((res, rej) => {
      const prev = global.onYouTubeIframeAPIReady;
      global.onYouTubeIframeAPIReady = () => { if (typeof prev === "function") prev(); res(global.YT); };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.onerror = () => { ytApi = null; rej(new Error("Couldn't reach YouTube — check the internet connection.")); };
      document.head.appendChild(s);
    });
    return ytApi;
  }

  /* ---------- Player ---------- */
  class Player {
    constructor(container, opts) {
      this.container = container;
      this.controls = !!(opts && opts.controls);
      this.kind = null;      // "yt" | "el" | null
      this.yt = null;
      this.el = null;
      this.objectUrl = null;
      this.watch = null;
      this.onError = null;   // called for errors that happen after loading
      this.src = null;
      this.ready = false;
    }

    async load(src) {
      this.unload();
      const p = parseSource(src);
      if (!p) throw new Error("No audio source set.");
      let info;
      if (p.type === "youtube") {
        info = await this._loadYouTube(p);
      } else {
        let url = p.type === "url" ? encodePath(p.url) : null;
        if (p.type === "idb") {
          const rec = await getFile(p.key);
          if (!rec) throw new Error("That uploaded file isn't stored in this browser anymore — upload it again.");
          url = this.objectUrl = URL.createObjectURL(rec.blob);
        }
        info = await this._loadElement(url);
      }
      this.src = src;
      this.ready = true;
      return info;
    }

    _loadElement(url) {
      return new Promise((res, rej) => {
        const v = document.createElement("video");
        v.preload = "auto";
        v.playsInline = true;
        v.controls = this.controls;
        v.className = "gs-media-el";
        const done = () => { clearTimeout(timer); v.removeEventListener("loadedmetadata", ok); v.removeEventListener("error", bad); };
        const ok = () => {
          done();
          this.kind = "el";
          const hasVideo = v.videoWidth > 0;
          if (!hasVideo) v.style.display = "none";
          res({ hasVideo, duration: isFinite(v.duration) ? v.duration : null });
        };
        const bad = () => {
          done();
          rej(new Error(IS_FILE
            ? "Couldn't open the audio file. Check the path. " + LAUNCH_HINT
            : "Couldn't open the audio file. Check the file name and that it's inside the GameShows folder."));
        };
        const timer = setTimeout(() => { done(); rej(new Error("The audio file took too long to load.")); }, 20000);
        v.addEventListener("loadedmetadata", ok);
        v.addEventListener("error", bad);
        v.addEventListener("ended", () => this._ended && this._ended());
        v.src = url;
        this.el = v;
        this.container.appendChild(v);
      });
    }

    async _loadYouTube(p) {
      if (IS_FILE) throw new Error("YouTube songs can't play when the HTML file is opened directly. " + LAUNCH_HINT);
      const YT = await loadYouTubeApi();
      return new Promise((res, rej) => {
        const div = document.createElement("div");
        this.container.appendChild(div);
        let settled = false;
        const timer = setTimeout(() => { if (!settled) { settled = true; rej(new Error("YouTube took too long to respond.")); } }, 20000);
        this.kind = "yt";
        this.yt = new YT.Player(div, {
          videoId: p.id,
          width: "100%",
          height: "100%",
          playerVars: {
            playsinline: 1, rel: 0, iv_load_policy: 3, fs: 0,
            controls: this.controls ? 1 : 0,
            disablekb: this.controls ? 0 : 1,
            origin: location.origin,
          },
          events: {
            onReady: () => {
              if (settled) return;
              settled = true; clearTimeout(timer);
              this.el = this.yt.getIframe();
              res({ hasVideo: true, duration: this.yt.getDuration() || null });
            },
            onStateChange: e => { if (e.data === 0 && this._ended) this._ended(); },
            onError: e => {
              const err = new Error(YT_MSG[e.data] || ("YouTube error " + e.data + "."));
              if (!settled) { settled = true; clearTimeout(timer); rej(err); }
              else { this.stopWatch(); if (this.onError) this.onError(err); }
            },
          },
        });
      });
    }

    play() {
      if (this.kind === "yt" && this.yt && this.yt.playVideo) this.yt.playVideo();
      else if (this.kind === "el" && this.el) {
        this.el.play().catch(() => {
          if (this.onError) this.onError(new Error("The browser blocked playback — click anywhere on the page, then press Replay."));
        });
      }
    }
    pause() {
      if (this.kind === "yt" && this.yt && this.yt.pauseVideo) this.yt.pauseVideo();
      else if (this.kind === "el" && this.el) this.el.pause();
    }
    seek(t) {
      t = Math.max(0, t || 0);
      if (this.kind === "yt" && this.yt && this.yt.seekTo) this.yt.seekTo(t, true);
      else if (this.kind === "el" && this.el) this.el.currentTime = t;
    }
    time() {
      if (this.kind === "yt" && this.yt && this.yt.getCurrentTime) return this.yt.getCurrentTime() || 0;
      if (this.kind === "el" && this.el) return this.el.currentTime || 0;
      return 0;
    }
    duration() {
      if (this.kind === "yt" && this.yt && this.yt.getDuration) return this.yt.getDuration() || null;
      if (this.kind === "el" && this.el && isFinite(this.el.duration)) return this.el.duration;
      return null;
    }
    isPlaying() {
      if (this.kind === "yt" && this.yt && this.yt.getPlayerState) { const s = this.yt.getPlayerState(); return s === 1 || s === 3; }
      if (this.kind === "el" && this.el) return !this.el.paused && !this.el.ended;
      return false;
    }

    /* Play from `from` (null = current position) and pause at `to`
       (null = keep playing). onTick(t) fires ~25×/s while playing. */
    playRange(from, to, cb) {
      cb = cb || {};
      this.stopWatch();
      if (!this.ready) return;
      if (from != null) this.seek(from);
      this.play();
      const lead = this.kind === "yt" ? 0.12 : 0.04;   // YouTube pauses a touch late
      const started = performance.now();
      let armed = to == null;
      let finished = false;
      const finish = t => {
        if (finished) return;
        finished = true;
        this.pause();
        this.stopWatch();
        if (cb.onEnd) cb.onEnd(t);
      };
      this._ended = () => finish(this.time());
      this.watch = setInterval(() => {
        const t = this.time();
        // after a seek the reported time can lag; wait until we're before the stop point
        if (!armed) {
          if (t < to - 0.15 || performance.now() - started > 4000) armed = true;
          else return;
        }
        if (cb.onTick) cb.onTick(t);
        if (to != null && t >= to - lead) finish(t);
      }, 40);
    }
    stopWatch() {
      if (this.watch) { clearInterval(this.watch); this.watch = null; }
      this._ended = null;
    }

    unload() {
      this.stopWatch();
      this.ready = false;
      this.src = null;
      if (this.yt) { try { this.yt.destroy(); } catch (e) {} this.yt = null; }
      if (this.el && this.kind === "el") { try { this.el.pause(); this.el.removeAttribute("src"); this.el.load(); } catch (e) {} }
      this.el = null;
      if (this.objectUrl) { URL.revokeObjectURL(this.objectUrl); this.objectUrl = null; }
      this.kind = null;
      this.container.innerHTML = "";
    }
    destroy() { this.unload(); this.onError = null; }
  }

  global.GSMedia = {
    IS_FILE, LAUNCH_HINT,
    parseTime, fmtTime, parseSource, describe, encodePath, library,
    coverUrl, normTitle, autoSongs, libraryFolders, songLibrary, shuffle,
    lyrics, fixLyrics, lyricsStatus, makeLyrics, lyricsPanel, highlight, normWord, stopBefore, safeFreeze,
    CUE_TOL, wordAtCue, cueBefore, cueAfter,
    saveFile, getFile, deleteFile, pickFile,
    Player,
  };
})(window);
