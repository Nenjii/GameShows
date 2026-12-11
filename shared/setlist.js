/* GameShows · setlist storage + host editor (shared by the music games)
 *
 * Each game creates one editor with a config describing its fields, cue
 * points and validation. Songs are saved in this browser (localStorage) and
 * can be exported/imported as JSON. On first run, if a file named like
 * `seedUrl` sits next to the game, it is loaded as the starting setlist.
 */
(function (global) {
  "use strict";
  const M = global.GSMedia;

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const round1 = t => Math.round(t * 10) / 10;

  function readStore(key) {
    try { const v = JSON.parse(localStorage.getItem(key) || "null"); return Array.isArray(v) ? v : null; }
    catch (e) { return null; }
  }
  function writeStore(key, list) {
    try { localStorage.setItem(key, JSON.stringify(list)); return true; }
    catch (e) { return false; }
  }

  const STYLE = `
.gse{width:100%;max-width:1180px;margin:0 auto;color:var(--fg,#f0e6ff);font-family:var(--font-body,system-ui,sans-serif)}
.gse-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap;margin-bottom:12px}
.gse-head h2{font-family:var(--font-display,Impact,sans-serif);color:var(--gold,#ffd700);font-size:clamp(1.3rem,3vw,1.8rem)}
.gse-intro{color:var(--fg-dim,#8b7eb0);font-size:.88rem;max-width:720px;margin-top:4px;line-height:1.45}
.gse-actions{display:flex;gap:8px;flex-wrap:wrap}
.gse-note{font-size:.85rem;margin:0 0 10px;min-height:1.2em;color:var(--fg-dim,#8b7eb0)}
.gse-note.err,.gse-msg.err{color:#ff6b7a}
.gse-warn{background:rgba(255,68,85,.12);border:1px solid rgba(255,68,85,.4);border-radius:12px;padding:10px 14px;font-size:.88rem;margin-bottom:12px}
.gse-body{display:grid;grid-template-columns:300px 1fr;gap:16px;align-items:start}
.gse-list{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:12px;display:flex;flex-direction:column;gap:10px;max-height:calc(100vh - 210px);overflow-y:auto}
.gse-group-h{font-family:var(--font-display,Impact,sans-serif);font-size:.78rem;letter-spacing:1px;text-transform:uppercase;color:var(--cyan,#00e5ff);margin:6px 2px 6px;display:flex;align-items:center;gap:8px}
.gse-group-h .gse-gl{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gse-group-h .gse-gn{color:var(--fg-dim,#8b7eb0)}
.gse-clr{border:1px solid rgba(255,255,255,.16);background:transparent;color:var(--fg-dim,#8b7eb0);border-radius:50px;padding:3px 9px;font:600 .68rem var(--font-body,system-ui,sans-serif);letter-spacing:0;text-transform:none;cursor:pointer;white-space:nowrap}
.gse-clr:hover{border-color:#ff4455;color:#ff6b7a}
.gse-row{display:flex;align-items:center;gap:7px;margin-bottom:6px}
.gse-row .gse-item{margin-bottom:0;flex:1;min-width:0}
.gse-row.ticked .gse-item:not(.sel){background:rgba(255,215,0,.06);border-color:rgba(255,215,0,.3)}
.gse-tick{flex-shrink:0;width:22px;height:22px;padding:0;border-radius:6px;border:2px solid rgba(255,255,255,.3);background:transparent;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;color:#1a0a2e;font:900 .8rem/1 var(--font-body,system-ui,sans-serif);transition:background .12s,border-color .12s}
.gse-tick:hover{border-color:var(--gold,#ffd700)}
.gse-tick[aria-checked=true]{background:var(--gold,#ffd700);border-color:var(--gold,#ffd700)}
.gse-tick[aria-checked=true]::after{content:"✓"}
.gse-tick[aria-checked=mixed]{border-color:var(--gold,#ffd700)}
.gse-tick[aria-checked=mixed]::after{content:"–";color:var(--gold,#ffd700)}
.gse-tick:focus-visible,.gse-clr:focus-visible{outline:2px solid var(--cyan,#00e5ff);outline-offset:2px}
.gse-bulk{display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:12px;border:1px solid rgba(255,215,0,.35);background:rgba(255,215,0,.07)}
.gse-bulk[hidden]{display:none}
.gse-bulk-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.gse-bulk-top b{color:var(--gold,#ffd700);font-size:.88rem}
.gse-bulk-btns{display:flex;gap:6px;flex-wrap:wrap}
.gse-bulk-btns .gse-hlbtn{flex:1 1 100%}
.gse-fixed{display:flex;align-items:center;cursor:default;opacity:.92}
.gse-fixed-hint{display:block;margin-top:4px;font-size:.72rem;color:var(--fg-dim,#8b7eb0)}
.gse-switch{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;padding:8px 10px;border-radius:12px;border:1px solid rgba(255,215,0,.35);background:rgba(255,215,0,.06);color:inherit;font:inherit;text-align:left;cursor:pointer}
.gse-switch b{display:block;font-size:.84rem;color:var(--gold,#ffd700)}
.gse-switch small{display:block;font-size:.72rem;color:var(--fg-dim,#8b7eb0);margin-top:2px}
.gse-switch[aria-checked=false] b{color:inherit}
.gse-sw{flex:none;position:relative;width:38px;height:22px;border-radius:11px;background:rgba(255,255,255,.2);transition:background .2s}
.gse-sw::after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .2s}
.gse-switch[aria-checked=true] .gse-sw{background:var(--gold,#ffd700)}
.gse-switch[aria-checked=true] .gse-sw::after{transform:translateX(16px);background:#1a1030}
.gse-switch:focus-visible{outline:2px solid var(--gold,#ffd700);outline-offset:2px}
.gse-bulk-btns select{flex:1;min-width:120px;width:auto;padding:6px 10px;font-size:.8rem}
.gse-link{border:0;background:none;color:var(--fg-dim,#8b7eb0);font:inherit;font-size:.78rem;text-decoration:underline;cursor:pointer;padding:2px}
.gse-link:hover{color:var(--fg,#f0e6ff)}
.gse-empty{font-size:.8rem;color:var(--fg-dim,#8b7eb0);padding:4px 6px 8px}
.gse-item{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:9px 10px;border-radius:10px;border:1px solid transparent;background:rgba(255,255,255,.04);color:inherit;cursor:pointer;margin-bottom:6px;font:inherit}
.gse-item:hover{border-color:rgba(255,255,255,.2)}
.gse-item.sel{border-color:var(--gold,#ffd700);background:rgba(255,215,0,.08)}
.gse-item-main{display:flex;flex-direction:column;min-width:0}
.gse-item-main b{font-size:.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gse-item-main small{font-size:.74rem;color:var(--fg-dim,#8b7eb0);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gse-dot{width:10px;height:10px;border-radius:50%;flex-shrink:0;background:#00ff88}
.gse-dot.warn{background:#ffb020}.gse-dot.err{background:#ff4455}
.gse-form{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:18px;max-height:calc(100vh - 210px);overflow-y:auto}
.gse-placeholder{color:var(--fg-dim,#8b7eb0);text-align:center;padding:60px 20px}
.gse-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}
.gse-f{display:flex;flex-direction:column;gap:4px;font-size:.78rem;color:var(--fg-dim,#8b7eb0)}
.gse-f.wide{grid-column:1/-1;margin-top:8px}
.gse-in{width:100%;padding:9px 12px;border-radius:10px;border:1.5px solid rgba(255,255,255,.14);background:rgba(0,0,0,.25);color:var(--fg,#f0e6ff);font:inherit;font-size:.92rem;outline:none}
.gse-in:focus{border-color:var(--gold,#ffd700)}
textarea.gse-in{resize:vertical;min-height:52px}
select.gse-in option{background:#1a0a3a}
.gse-sec{font-family:var(--font-display,Impact,sans-serif);font-size:.9rem;letter-spacing:1px;margin:18px 0 8px;color:var(--fg,#f0e6ff)}
.gse-sec small{font-family:var(--font-body,system-ui);font-size:.72rem;color:var(--fg-dim,#8b7eb0);letter-spacing:0;margin-left:8px}
.gse-src-row{display:flex;gap:8px;flex-wrap:wrap}
.gse-src-row .gse-in{flex:1;min-width:220px}
.gse-hint{font-size:.76rem;color:var(--fg-dim,#8b7eb0);margin-top:6px;line-height:1.4}
.gse-player{position:relative;margin-top:10px;width:min(100%,520px);aspect-ratio:16/9;background:#000;border-radius:12px;overflow:hidden;border:1px solid rgba(255,255,255,.12)}
.gse-frame{position:absolute;inset:0}
.gse-frame iframe,.gse-frame video{position:absolute;inset:0;width:100%;height:100%;border:0}
.gse-noplayer{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:16px;color:var(--fg-dim,#8b7eb0);font-size:.85rem;pointer-events:none}
.gse-media{display:flex;flex-wrap:wrap;gap:12px;margin-top:10px;align-items:flex-start}
.gse-media .gse-player{margin-top:0;flex:0 1 520px}
.gse-media.audio .gse-player{flex:0 1 260px}
.gse-btn.gse-hlbtn{border-color:var(--gold,#ffd700);color:var(--gold,#ffd700)}
.gse-btn.gse-hlbtn:disabled{opacity:.45;cursor:default}
.gse-media.audio .gse-lyr{height:340px}
.gse-lyr{position:relative;flex:1 1 280px;min-width:260px;height:300px;display:flex;flex-direction:column;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.12);border-radius:12px;overflow:hidden}
.gse-lyr-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border-bottom:1px solid rgba(255,255,255,.1)}
.gse-lyr-head b{font-family:var(--font-display,Impact,sans-serif);font-size:.85rem;letter-spacing:.5px}
.gse-lyr-head small{color:var(--fg-dim,#8b7eb0);font-size:.72rem;flex:1;min-width:90px}
.gse-legend{display:flex;gap:10px;flex-wrap:wrap;padding:6px 10px;font-size:.7rem;color:var(--fg-dim,#8b7eb0);border-bottom:1px solid rgba(255,255,255,.07)}
.gse-legend span{display:inline-flex;align-items:center;gap:4px}
.gse-legend i{display:inline-block;width:10px;height:10px;border-radius:3px}
.gse-lyr-body{position:relative;flex:1;overflow-y:auto;padding:6px 8px 12px;line-height:1.6;scroll-behavior:smooth}
.gse-lyr-msg{color:var(--fg-dim,#8b7eb0);font-size:.85rem;padding:22px 8px;text-align:center;line-height:1.55}
.gse-ln{display:flex;gap:8px;padding:1px 4px;border-radius:6px;border-left:3px solid transparent}
.gse-ln.hook{border-left-color:rgba(255,215,0,.25)}
.gse-ln.hl{background:rgba(255,215,0,.08);border-left-color:var(--gold,#ffd700)}
.gse-hl-tag{font-size:.68rem;font-weight:700;color:var(--gold,#ffd700);margin:8px 0 1px 4px;letter-spacing:.3px}
.gse-ln-t{flex-shrink:0;width:38px;border:0;background:none;padding:.2em 0 0;text-align:left;color:var(--fg-dim,#8b7eb0);font:500 .68rem var(--font-body,system-ui,sans-serif);font-variant-numeric:tabular-nums;cursor:pointer}
.gse-ln-t:hover{color:var(--cyan,#00e5ff)}
.gse-ln-w{flex:1;min-width:0;font-size:.88rem}
.gse-w{cursor:pointer;border-radius:4px;padding:0 1px;transition:background .1s,color .1s}
.gse-w:hover{background:rgba(255,255,255,.14)}
.gse-w.rg0{color:var(--cyan,#00e5ff)}
.gse-w.rg1{background:rgba(255,107,157,.28);color:#fff}
.gse-w.ttl{text-decoration:underline wavy #ff6b7a;text-underline-offset:3px}
.gse-w.now{background:var(--gold,#ffd700);color:#1a0a2e}
.gse-w.picked{outline:2px solid var(--cyan,#00e5ff)}
.gse-mk{font:800 .6rem/1 var(--font-body,system-ui,sans-serif);font-style:normal;padding:2px 5px;border-radius:5px;margin:0 3px 0 1px;vertical-align:2px;color:#1a0a2e;white-space:nowrap}
.gse-mk.k0{background:var(--cyan,#00e5ff)}.gse-mk.k1{background:#ff6b9d}.gse-mk.k2{background:#00ff88}
.gse-wmenu{position:absolute;z-index:5;min-width:220px;max-width:calc(100% - 12px);background:var(--surface,#1a0a3a);border:1px solid rgba(255,255,255,.22);border-radius:10px;box-shadow:0 14px 34px rgba(0,0,0,.55);padding:6px;display:flex;flex-direction:column}
.gse-wmenu-h{font-size:.72rem;color:var(--fg-dim,#8b7eb0);padding:3px 8px 5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gse-wmenu>button{text-align:left;border:0;background:none;color:inherit;font:inherit;font-size:.84rem;padding:7px 10px;border-radius:7px;cursor:pointer}
.gse-wmenu>button:hover,.gse-wmenu>button:focus-visible{background:rgba(255,215,0,.16);outline:none}
.gse-wmenu>button b{display:inline-block;min-width:18px;font-size:.72rem;color:var(--gold,#ffd700)}
.gse-wmenu.fix{gap:6px;padding:8px;min-width:250px}
.gse-wmenu .gse-fixin{width:100%;font-size:.95rem}
.gse-fixhint{font-size:.72rem;color:var(--fg-dim,#8b7eb0);padding:0 2px}
.gse-fixbtns{display:flex;gap:6px;flex-wrap:wrap}
.gse-transport{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:10px}
.gse-clock{font-family:var(--font-display,Impact,sans-serif);color:var(--cyan,#00e5ff);margin-left:8px;font-size:1rem;min-width:110px}
.gse-msg{font-size:.85rem;margin-top:8px;min-height:1.2em;color:var(--fg-dim,#8b7eb0)}
.gse-msg.ok{color:#00ff88}
.gse-cue{display:grid;grid-template-columns:minmax(150px,1fr) 110px auto auto;gap:8px;align-items:center;margin-bottom:8px}
.gse-cue label{font-size:.9rem;font-weight:600;display:flex;flex-direction:column}
.gse-cue label small{font-weight:400;font-size:.72rem;color:var(--fg-dim,#8b7eb0)}
.gse-tests{display:flex;gap:8px;flex-wrap:wrap;margin-top:4px}
.gse-valid{margin-top:14px;display:flex;flex-direction:column;gap:6px}
.gse-v{font-size:.85rem;padding:8px 12px;border-radius:10px;background:rgba(255,255,255,.05)}
.gse-v.err{background:rgba(255,68,85,.12)}.gse-v.warn{background:rgba(255,176,32,.12)}.gse-v.ok{background:rgba(0,255,136,.1)}
.gse-foot{display:flex;justify-content:space-between;align-items:center;margin-top:16px}
.gse-saved{font-size:.8rem;color:#00ff88;opacity:0;transition:opacity .3s}
.gse-saved.show{opacity:1}
.gse-btn{border:1.5px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:var(--fg,#f0e6ff);border-radius:50px;padding:8px 16px;font-family:var(--font-display,Impact,sans-serif);font-size:.8rem;letter-spacing:.4px;cursor:pointer;white-space:nowrap}
.gse-btn:hover{border-color:var(--gold,#ffd700);color:var(--gold,#ffd700)}
.gse-btn.sm{padding:6px 12px;font-size:.74rem}
.gse-btn.gold{background:linear-gradient(180deg,#fff1a8,#ffd700,#b8960f);color:#1a0a2e;border-color:transparent}
.gse-btn.gold:hover{color:#1a0a2e;filter:brightness(1.08)}
.gse-btn.add{width:100%;border-style:dashed}
.gse-btn.danger:hover{border-color:#ff4455;color:#ff4455}
.gse-lib-ov{position:fixed;inset:0;z-index:180;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:16px}
.gse-lib{width:min(720px,100%);max-height:86vh;display:flex;flex-direction:column;background:var(--surface,#1a0a3a);border:1px solid rgba(255,255,255,.14);border-radius:18px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.6)}
.gse-lib-head{display:flex;gap:8px;align-items:center;padding:14px 16px;border-bottom:1px solid rgba(255,255,255,.1)}
.gse-lib-head h3{font-family:var(--font-display,Impact,sans-serif);color:var(--gold,#ffd700);font-size:1.05rem;white-space:nowrap}
.gse-lib-head .gse-in{flex:1;min-width:0}
.gse-lib-hint{padding:8px 16px 0;font-size:.8rem;color:var(--fg-dim,#8b7eb0)}
.gse-lib-body{overflow-y:auto;padding:0 16px 12px;flex:1}
.gse-lib-gh{display:flex;align-items:center;gap:10px;position:sticky;top:0;background:var(--surface,#1a0a3a);padding:12px 0 6px;z-index:1}
.gse-lib-gh b{font-family:var(--font-display,Impact,sans-serif);font-size:1rem;color:var(--cyan,#00e5ff)}
.gse-lib-gh small{color:var(--fg-dim,#8b7eb0);font-size:.75rem;flex:1}
.gse-lib-row{display:flex;gap:6px;margin-bottom:4px}
.gse-lib-play{width:36px;flex-shrink:0;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:inherit;cursor:pointer;font-size:.8rem}
.gse-lib-play:hover{border-color:var(--cyan,#00e5ff)}
.gse-lib-pick{flex:1;display:flex;align-items:baseline;gap:10px;text-align:left;padding:8px 12px;border-radius:8px;border:1px solid transparent;background:rgba(255,255,255,.04);color:inherit;font:inherit;cursor:pointer;min-width:0}
.gse-lib-pick:hover{border-color:var(--gold,#ffd700)}
.gse-lib-pick{user-select:none;-webkit-user-select:none}
.gse-lib-pick span{font-weight:600;font-size:.9rem;white-space:nowrap}
.gse-lib-pick small{color:var(--fg-dim,#8b7eb0);font-size:.72rem;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gse-lib-pick em{font-style:normal;font-size:.72rem;color:#00ff88;white-space:nowrap}
.gse-lib-chk{flex-shrink:0;align-self:center;width:20px;height:20px;border-radius:6px;border:2px solid rgba(255,255,255,.35);display:inline-flex;align-items:center;justify-content:center;font-size:.78rem;font-weight:900;color:#1a0a3a;transition:background .12s,border-color .12s}
.gse-lib-pick.on{border-color:var(--gold,#ffd700);background:rgba(255,215,0,.1)}
.gse-lib-pick.on .gse-lib-chk{background:var(--gold,#ffd700);border-color:var(--gold,#ffd700)}
.gse-lib-pick.on .gse-lib-chk::after{content:"✓"}
.gse-lib-pick:focus-visible{outline:2px solid var(--cyan,#00e5ff);outline-offset:1px}
.gse-lib-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 16px;border-top:1px solid rgba(255,255,255,.1);background:rgba(255,215,0,.05)}
.gse-lib-bar .gse-lib-n{flex:1;min-width:120px;font-weight:700;color:var(--gold,#ffd700)}
.gse-lib-bar .gse-lib-n.none{color:var(--fg-dim,#8b7eb0);font-weight:400}
.gse-lib-bar select{width:auto}
.gse-lib-msg{padding:30px 10px;text-align:center;color:var(--fg-dim,#8b7eb0);line-height:1.5}
.gse-lib-msg.err{color:#ff6b7a}
.gse-lib-foot{padding:10px 16px;border-top:1px solid rgba(255,255,255,.1);font-size:.76rem;color:var(--fg-dim,#8b7eb0)}
@media(max-width:820px){.gse-body{grid-template-columns:1fr}.gse-list,.gse-form{max-height:none}.gse-cue{grid-template-columns:1fr 100px;}.gse-cue .gse-btn{grid-column:auto}}
`;
  function injectCss() {
    if (document.getElementById("gse-style")) return;
    const s = document.createElement("style");
    s.id = "gse-style";
    s.textContent = STYLE;
    document.head.appendChild(s);
  }

  class SetlistEditor {
    constructor(cfg) {
      this.cfg = cfg;
      this.list = [];
      this.selId = null;
      this.ticked = new Set();   // songs ticked in the list (to move or remove together)
      this.chorusSkip = new Set();   // songs with no chorus line that fits: don't retry them on every pass
      this.lastTick = null;
      this.root = null;
      this.player = null;
      this.loadedFor = null;
      this.saveTimer = null;
      this.clock = null;
      this._key = this.onKey.bind(this);
    }

    /* ----- storage ----- */
    async init() {
      const cfg = this.cfg;
      let list = readStore(cfg.storageKey);
      if (!list && cfg.seedUrl && !M.IS_FILE) {
        try {
          const r = await fetch(cfg.seedUrl, { cache: "no-store" });
          if (r.ok) {
            const j = await r.json();
            const arr = Array.isArray(j) ? j : j.songs;
            if (Array.isArray(arr)) {
              list = arr.filter(x => x && typeof x === "object").map(x => ({ ...cfg.blank(x[this.groupKey]), ...x, id: x.id || uid() }));
              writeStore(cfg.storageKey, list);
            }
          }
        } catch (e) { /* no seed file — fine */ }
      }
      this.list = list || [];
      this.fillPending({ all: true });   // songs without a stop point, and those whose lyrics were made since last time
      this.safetyPass();
      return this.list;
    }
    get groupKey() { return this.cfg.groupField ? this.cfg.groupField.key : null; }
    /* the words for the ✨ chorus features: Singing Bee's, unless the game gives its own (cfg.chorusText) */
    get chorusText() {
      return {
        point: "a stop point",                  // what a song set by hand has
        on: "a line of the chorus",             // "✨ 3 set on …"
        replace: "a chorus line",
        hlTitle: "Set Start, Freeze and Reveal end on a line of the chorus",
        bulkTitle: "Set Start, Freeze, Reveal end and the words on a line of each song's chorus",
        skip: "no chorus line fits the round for",
        again: "another line",
        ...(this.cfg.chorusText || {}),
      };
    }
    get sel() { return this.list.find(e => e.id === this.selId) || null; }
    statusOf(e) {
      const v = this.cfg.validate(e);
      if (v.some(x => x.level === "err")) return "err";
      if (v.some(x => x.level === "warn")) return "warn";
      return "ok";
    }
    persist() {
      clearTimeout(this.saveTimer);
      this.saveTimer = setTimeout(() => this.flushSave(), 250);
    }
    flushSave() {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
      const ok = writeStore(this.cfg.storageKey, this.list);
      this.flash(ok ? "Saved ✓" : "⚠ Couldn't save — browser storage is full");
      if (this.cfg.onChange) this.cfg.onChange(this.list);
    }

    /* ----- lifecycle ----- */
    open(root) {
      injectCss();
      this.root = root;
      this.isOpen = true;
      if (!this.sel && this.list.length) this.selId = this.list[0].id;
      this.renderShell();
      this.renderList();
      this.renderForm();
      document.addEventListener("keydown", this._key);
      this.clock = setInterval(() => this.tickClock(), 100);
      const waiting = this.list.filter(e => e.autoChorus).map(e => e.src);
      if (waiting.length && this.cfg.makeLyrics && !M.IS_FILE) M.makeLyrics(waiting);   // still in the queue (it's lost if the launcher restarted)
      this.fillPending({ all: true });
      this.safetyPass();
    }
    close() {
      this.isOpen = false;
      clearTimeout(this.pendTimer);
      this.closeLibrary();
      clearTimeout(this.lyrPoll); this.closeWordMenu(); this.lyr = null;
      document.removeEventListener("keydown", this._key);
      clearInterval(this.clock);
      if (this.saveTimer) this.flushSave();
      if (this.player) { this.player.destroy(); this.player = null; }
      this.loadedFor = null;
      if (this.root) this.root.innerHTML = "";
      if (this.cfg.onClose) this.cfg.onClose();
    }

    q(s) { return this.root.querySelector(s); }
    flash(t) {
      const el = this.root && this.q(".gse-saved");
      if (!el) return;
      el.textContent = t;
      el.classList.add("show");
      clearTimeout(this._ft);
      this._ft = setTimeout(() => el.classList.remove("show"), 1400);
    }
    note(t, cls) { const el = this.q(".gse-note"); if (el) { el.textContent = t; el.className = "gse-note " + (cls || ""); } }
    msg(t, cls) { const el = this.q(".gse-msg"); if (el) { el.textContent = t; el.className = "gse-msg " + (cls || ""); } }

    /* ----- rendering ----- */
    renderShell() {
      const cfg = this.cfg;
      this.root.innerHTML = `
<div class="gse">
  <div class="gse-head">
    <div><h2>${esc(cfg.heading)}</h2><p class="gse-intro">${cfg.intro || ""}</p></div>
    <div class="gse-actions">
      <button class="gse-btn" data-act="import" title="Load songs from a setlist .json file">⬆ Import</button>
      <button class="gse-btn" data-act="export" title="Save your setlist as a .json file">⬇ Export</button>
      <button class="gse-btn gold" data-act="done">✓ Done</button>
    </div>
  </div>
  ${M.IS_FILE ? `<div class="gse-warn">⚠ You opened this page by double-clicking the HTML file, so <b>YouTube links can't play</b> and saved songs won't carry over. Close this tab and double-click <b>Start Game Shows.command</b> in the GameShows folder.</div>` : ""}
  <p class="gse-note"></p>
  <div class="gse-body">
    <aside class="gse-list">
      <button class="gse-btn gold" data-act="libnew">🎵 Add from song library</button>
      <button class="gse-btn add" data-act="add">＋ Add song (YouTube / upload)</button>
      ${cfg.highlightPlan && cfg.chorusAll ? `<button class="gse-switch" data-act="chorus-all" role="switch" aria-checked="${this.autoOn()}" title="Also in ⚙ Game Settings"><span><b>✨ Chorus for every song</b><small>Songs without ${esc(this.chorusText.point)} get their chorus by themselves</small></span><i class="gse-sw" aria-hidden="true"></i></button>` : ""}
      <div class="gse-bulk" hidden aria-live="polite"></div>
      <div class="gse-items"></div>
    </aside>
    <section class="gse-form"></section>
  </div>
</div>`;
      this.root.onclick = e => this.onClick(e);
      this.root.oninput = e => this.onInput(e);
      this.root.onchange = e => this.onChangeEv(e);
    }

    get groups() { return this.cfg.groupField ? this.cfg.groupField.options : [{ value: null, label: "Songs" }]; }
    groupSongs(g) { const gk = this.groupKey; return this.list.filter(e => !gk || Number(e[gk]) === g.value); }
    /* the songs in the order the list shows them (round by round) */
    listOrder() { return this.groups.flatMap(g => this.groupSongs(g)); }
    renderList() {
      this.q(".gse-items").innerHTML = this.groups.map((g, gi) => {
        const es = this.groupSongs(g), name = esc(g.label);
        return `<div class="gse-group" data-gi="${gi}"><div class="gse-group-h">` +
          (es.length ? `<button class="gse-tick" data-gtick="${gi}" role="checkbox" aria-checked="false" aria-label="Tick every song in ${name}" title="Tick every song in ${name}"></button>` : "") +
          `<span class="gse-gl">${name}</span><span class="gse-gn">${es.length}</span>` +
          (es.length ? `<button class="gse-clr" data-gclear="${gi}" title="Remove every song in ${name}">Clear all</button>` : "") + `</div>` +
          (es.length ? es.map(e => this.itemHtml(e)).join("") : `<div class="gse-empty">No songs yet</div>`) + `</div>`;
      }).join("");
      this.syncTicks();
    }
    itemHtml(e) {
      const d = M.describe(e.src, e.srcName), title = e.title || "Untitled song";
      return `<div class="gse-row" data-row="${esc(e.id)}">
      <button class="gse-tick" data-tick="${esc(e.id)}" role="checkbox" aria-checked="false" aria-label="Tick ${esc(title)}"></button>
      <button class="gse-item ${e.id === this.selId ? "sel" : ""}" data-id="${esc(e.id)}">
        <span class="gse-dot ${this.statusOf(e)}"></span>
        <span class="gse-item-main"><b>${esc(title)}</b><small>${esc(e.artist || "—")} · ${d.icon} ${esc(d.label)}</small></span>
      </button></div>`;
    }
    /* ----- ticking songs to move or remove several at once ----- */
    tickSong(id, range) {
      const on = !this.ticked.has(id);
      let ids = [id];
      if (range && this.lastTick && this.lastTick !== id) {   // shift-click: every song in between
        const order = this.listOrder().map(e => e.id), a = order.indexOf(this.lastTick), b = order.indexOf(id);
        if (a >= 0 && b >= 0) ids = order.slice(Math.min(a, b), Math.max(a, b) + 1);
      }
      ids.forEach(x => on ? this.ticked.add(x) : this.ticked.delete(x));
      this.lastTick = id;
      this.syncTicks();
    }
    tickGroup(gi) {
      const g = this.groups[gi];
      if (!g) return;
      const ids = this.groupSongs(g).map(e => e.id), all = ids.length && ids.every(id => this.ticked.has(id));
      ids.forEach(id => all ? this.ticked.delete(id) : this.ticked.add(id));
      this.syncTicks();
    }
    /* update the tick boxes and the bar without redrawing the list (keeps focus and scroll) */
    syncTicks() {
      if (!this.root) return;
      const have = new Set(this.list.map(e => e.id));
      [...this.ticked].forEach(id => { if (!have.has(id)) this.ticked.delete(id); });
      this.root.querySelectorAll(".gse-row").forEach(r => {
        const on = this.ticked.has(r.dataset.row);
        r.classList.toggle("ticked", on);
        const t = r.querySelector("[data-tick]"); if (t) t.setAttribute("aria-checked", String(on));
      });
      this.root.querySelectorAll("[data-gtick]").forEach(b => {
        const ids = this.groupSongs(this.groups[Number(b.dataset.gtick)]).map(e => e.id), n = ids.filter(id => this.ticked.has(id)).length;
        b.setAttribute("aria-checked", n && n === ids.length ? "true" : n ? "mixed" : "false");
      });
      const bar = this.q(".gse-bulk"), n = this.ticked.size;
      if (!bar) return;
      bar.hidden = !n;
      if (!n) { bar.innerHTML = ""; return; }
      const gf = this.cfg.groupField;
      bar.innerHTML = `<div class="gse-bulk-top"><b>✓ ${n} song${n === 1 ? "" : "s"} ticked</b><button class="gse-link" data-act="untick">Untick</button></div>
      <div class="gse-bulk-btns">${this.cfg.highlightPlan ? `<button class="gse-btn sm gse-hlbtn" data-act="chorus-ticked" title="${esc(this.chorusText.bulkTitle)}">✨ Use the chorus</button>` : ""}${gf ? `<select class="gse-in" data-bulk="move" aria-label="Move the ticked songs to another ${esc(gf.label.toLowerCase())}"><option value="">Move to…</option>${gf.options.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join("")}</select>` : ""}<button class="gse-btn sm danger" data-act="remove-ticked">🗑 Remove ${n}</button></div>`;
    }
    moveTicked(value) {
      const gk = this.groupKey, opt = this.cfg.groupField.options.find(o => o.value === value);
      if (!gk || !opt) return;
      const moving = this.list.filter(e => this.ticked.has(e.id));
      moving.forEach(e => { e[gk] = value; });
      this.ticked.clear();
      this.flushSave();
      this.renderList();
      if (this.sel && moving.includes(this.sel)) {          // the song open in the editor moved too
        const s = this.q(`.gse-form [data-field="${gk}"]`);
        if (s) s.value = String(value);
      }
      this.note(`Moved ${moving.length} song${moving.length === 1 ? "" : "s"} to ${opt.label}.`);
    }
    /* remove several songs at once (ticked ones, or a whole round) */
    removeSongs(ids, question) {
      const set = new Set(ids.filter(id => this.list.some(e => e.id === id)));
      if (!set.size || !confirm(question)) return;
      const order = this.listOrder(), selGone = set.has(this.selId);
      let next = null;
      if (selGone) {
        const i = order.findIndex(e => e.id === this.selId);
        next = order.slice(i + 1).find(e => !set.has(e.id)) || order.slice(0, i).reverse().find(e => !set.has(e.id)) || null;
      }
      const gone = this.list.filter(e => set.has(e.id));
      for (let i = this.list.length - 1; i >= 0; i--) if (set.has(this.list[i].id)) this.list.splice(i, 1);
      gone.forEach(e => { if ((e.src || "").startsWith("idb:") && !this.list.some(x => x.src === e.src)) M.deleteFile(e.src.slice(4)).catch(() => {}); });
      set.forEach(id => this.ticked.delete(id));
      if (selGone) this.selId = next ? next.id : null;
      this.flushSave();
      this.renderList();
      if (selGone) this.renderForm();
      this.note(`Removed ${gone.length} song${gone.length === 1 ? "" : "s"} from the setlist.`);
    }
    clearGroup(gi) {
      const g = this.groups[gi], es = g ? this.groupSongs(g) : [];
      if (!es.length) return;
      this.removeSongs(es.map(e => e.id), `Remove all ${es.length} song${es.length === 1 ? "" : "s"} from ${g.label}?`);
    }

    fieldHtml(f, e) {
      // fixed: the value comes from somewhere else for this song (e.g. the category from its folder)
      const fx = f.fixed && f.fixed(e);
      if (fx) return `<div class="gse-f" data-fixed="${esc(f.key)}"><span>${esc(f.label)}</span><div class="gse-in gse-fixed">${esc(fx.text)}</div>${fx.hint ? `<small class="gse-fixed-hint">${esc(fx.hint)}</small>` : ""}</div>`;
      const v = e[f.key] == null ? "" : e[f.key];
      const num = f.type === "number" || f.numeric ? ' data-num="1"' : "";
      if (f.type === "select") {
        return `<label class="gse-f"><span>${esc(f.label)}</span><select class="gse-in" data-field="${f.key}"${num}>` +
          f.options.map(o => `<option value="${esc(o.value)}" ${String(o.value) === String(v) ? "selected" : ""}>${esc(o.label)}</option>`).join("") +
          `</select></label>`;
      }
      if (f.type === "textarea") {
        return `<label class="gse-f wide"><span>${esc(f.label)}</span><textarea class="gse-in" data-field="${f.key}" rows="2" placeholder="${esc(f.placeholder || "")}">${esc(v)}</textarea></label>`;
      }
      return `<label class="gse-f ${f.wide ? "wide" : ""}"><span>${esc(f.label)}</span><input class="gse-in" data-field="${f.key}"${num} ${f.type === "number" ? 'type="number"' : ""} value="${esc(v)}" placeholder="${esc(f.placeholder || "")}"></label>`;
    }

    renderForm() {
      const form = this.q(".gse-form");
      clearTimeout(this.lyrPoll); this.closeWordMenu(); this.lyr = null;
      if (this.player) { this.player.destroy(); this.player = null; }
      this.loadedFor = null;
      const e = this.sel, cfg = this.cfg;
      if (!e) {
        form.innerHTML = `<div class="gse-placeholder">No songs yet.<br><br>Click <b>＋ Add song</b> to start your setlist.</div>`;
        return;
      }
      const groupSel = cfg.groupField
        ? this.fieldHtml({ key: cfg.groupField.key, label: cfg.groupField.label, type: "select", numeric: true, options: cfg.groupField.options }, e)
        : "";
      form.innerHTML = `
<div class="gse-grid">${groupSel}${cfg.fields.map(f => this.fieldHtml(f, e)).join("")}</div>
<div class="gse-sec">🎵 Audio source</div>
<div class="gse-src-row">
  <input class="gse-in" data-field="src" value="${esc(e.src || "")}" placeholder="Pick from the library, paste a YouTube link, or a path like audio/Artist/song.mp3">
  <button class="gse-btn" data-act="load">Load</button>
  <button class="gse-btn" data-act="libpick">🎵 Library</button>
  <button class="gse-btn" data-act="upload">📁 Upload</button>
</div>
<div class="gse-hint">${cfg.sourceHint || ""}</div>
<div class="gse-media">
  <div class="gse-player"><div class="gse-frame"></div><div class="gse-noplayer">No audio loaded yet</div></div>
  <div class="gse-lyr" aria-label="Song lyrics">
    <div class="gse-lyr-head"><b>📝 Lyrics</b><small>Click a word to set a cue there</small><span class="gse-lyr-act"></span></div>
    ${cfg.lyricRegions && cfg.lyricRegions.length ? `<div class="gse-legend">${cfg.lyricRegions.map((r, i) => `<span><i style="background:${i ? "rgba(255,107,157,.6)" : "var(--cyan,#00e5ff)"}"></i>${esc(r)}</span>`).join("")}${cfg.markTitle ? `<span><i style="background:#ff6b7a"></i>title is sung</span>` : ""}</div>` : ""}
    <div class="gse-lyr-body"><div class="gse-lyr-msg">Looking for lyrics…</div></div>
  </div>
</div>
<div class="gse-transport">
  <button class="gse-btn sm" data-act="seek" data-d="-5">⏪ 5s</button>
  <button class="gse-btn sm" data-act="seek" data-d="-1">−1s</button>
  <button class="gse-btn sm gold" data-act="toggle">▶ Play</button>
  <button class="gse-btn sm" data-act="seek" data-d="1">+1s</button>
  <button class="gse-btn sm" data-act="seek" data-d="5">5s ⏩</button>
  <span class="gse-clock"></span>
</div>
<div class="gse-msg"></div>
<div class="gse-sec">⏱ Cue points <small>Space = play/pause · ${cfg.cues.map(c => c.hotkey + " = set " + esc(c.label)).join(" · ")} · ←/→ = ∓1s (click outside the video first)</small></div>
${cfg.cues.map(c => `<div class="gse-cue">
  <label>${esc(c.label)}<small>${esc(c.hint || "")}</small></label>
  <input class="gse-in" data-cue="${c.key}" value="${esc(M.fmtTime(e[c.key]))}" placeholder="m:ss.s">
  <button class="gse-btn sm" data-act="setcue" data-cue="${c.key}">Set = now (${c.hotkey})</button>
  <button class="gse-btn sm" data-act="gocue" data-cue="${c.key}">Go</button>
</div>`).join("")}
<div class="gse-tests">${cfg.tests.map((t, i) => `<button class="gse-btn" data-act="test" data-i="${i}">${esc(t.label)}</button>`).join("")}</div>
${cfg.lyricFields && cfg.lyricFields.length ? `<div class="gse-sec">📝 Lyrics</div>${cfg.fillFromLyrics && e.src ? `<div class="gse-tests"><button class="gse-btn" data-act="fill-lyrics" title="Uses the song's timed lyrics and your FREEZE point">📝 Fill in from the song's lyrics</button></div>` : ""}<div class="gse-grid">${cfg.lyricFields.map(f => this.fieldHtml(f, e)).join("")}</div>` : ""}
<div class="gse-valid"></div>
<div class="gse-foot"><button class="gse-btn danger" data-act="delete">🗑 Delete song</button><span class="gse-saved"></span></div>`;
      this.player = new M.Player(this.q(".gse-frame"), { controls: true });
      this.player.onError = err => this.msg(err.message, "err");
      this.renderValid();
      if (e.src) this.loadSrc();
      const body = this.q(".gse-lyr-body");
      ["wheel", "touchmove", "keydown"].forEach(t => body.addEventListener(t, () => { if (this.lyr) this.lyr.userScroll = Date.now(); }, { passive: true }));
      this.loadLyrics();
    }

    /* ----- the song's lyrics beside the player (made on this computer by shared/lyrics.py) ----- */
    async loadLyrics() {
      const e = this.sel, body = this.q(".gse-lyr-body"), act = this.q(".gse-lyr-act");
      clearTimeout(this.lyrPoll);
      this.closeWordMenu();
      this.lyr = null;
      if (!e || !body) return;
      const src = e.src || "";
      const say = html => { body.innerHTML = `<div class="gse-lyr-msg">${html}</div>`; if (act) act.innerHTML = ""; };
      if (!src) return say("Pick a song from the library and its lyrics show here.");
      if (M.IS_FILE) return say("Start the game with <b>Start Game Shows.command</b> to see the lyrics.");
      if (!src.startsWith("audio/")) return say("Lyrics are made for songs in the <b>audio</b> folder. This song is a YouTube link or an upload.");
      const doc = await M.lyrics(src);
      if (this.sel !== e || e.src !== src) return;
      if (doc) {
        this.lyr = { src, doc, hl: M.highlight(doc), now: -1, userScroll: 0 };
        this.renderLyrics();
        if (this.lyr.hl) this.scrollLyricsTo(this.lyr.hl.start, false);
        return;
      }
      const st = await M.lyricsStatus();
      if (this.sel !== e || e.src !== src) return;
      const failed = st && (st.failed || []).find(f => f.path === src);
      if (st && st.current === src) say("📝 Making the lyrics for this song now (about a minute).<br>They'll show up here by themselves.");
      else if (failed) return say(`⚠ Couldn't make lyrics for this song: ${esc(failed.error)}`);
      else if (st && !st.ready) return say(esc(st.message || "Lyrics can't be made on this computer."));
      else if (e.autoChorus) say("⏳ This song is waiting for its lyrics (about a minute per song in the line).<br>✨ When they're made, it's set on a line of its chorus by itself.");
      else {
        say(`No lyrics for this song yet.<br><br><button class="gse-btn sm gold" data-act="make-lyrics">📝 Make them now</button><br><small>About a minute. Or run <b>Make Lyrics.command</b> to do every song.</small>`);
        return;
      }
      this.lyrPoll = setTimeout(() => { if (this.sel === e && e.src === src) this.loadLyrics(); }, 4000);
    }
    async makeLyricsNow() {
      const e = this.sel;
      if (!e || !e.src) return;
      const st = await M.makeLyrics([e.src], { front: true });
      if (!st || !st.ready) { this.msg("Lyrics can't be made on this computer: " + (st ? st.message : "the platform isn't running."), "err"); return; }
      const body = this.q(".gse-lyr-body");
      if (body) body.innerHTML = `<div class="gse-lyr-msg">📝 Making the lyrics for this song (about a minute).<br>They'll show up here by themselves.</div>`;
      const src = e.src;
      clearTimeout(this.lyrPoll);
      this.lyrPoll = setTimeout(() => { if (this.sel === e && e.src === src) this.loadLyrics(); }, 4000);
    }
    /* where each cue sits in the lyrics, and the stretch of words between cues */
    cueSpans(e) {
      const cues = this.cfg.cues, out = [];
      for (let i = 0; i + 1 < cues.length; i++) {
        const from = e[cues[i].key];
        if (from == null || from === "") continue;
        let to = e[cues[i + 1].key];
        if (to == null || to === "") {
          const t = this.cfg.tests.find(x => x.from === cues[i].key && x.to === cues[i + 1].key && x.fallbackLen);
          to = t ? Number(from) + t.fallbackLen : null;
        }
        if (to != null && Number(to) > Number(from)) out.push({ from: Number(from), to: Number(to), cls: "rg" + i });
      }
      return out;
    }
    titleHits(doc, title) {
      const hit = new Set();
      if (!title) return hit;
      const keys = [title, String(title).replace(/\([^)]*\)|\[[^\]]*\]/g, " ")]
        .map(t => t.split(/\s+/).map(M.normWord).filter(Boolean))
        .filter(k => k.length > 1 || (k[0] || "").length >= 4);
      const flat = [];
      doc.lines.forEach((l, li) => l.words.forEach((w, wi) => flat.push({ n: M.normWord(w.w), k: li + ":" + wi })));
      keys.forEach(k => {
        for (let i = 0; i + k.length <= flat.length; i++) {
          let ok = true;
          for (let j = 0; j < k.length && ok; j++) ok = flat[i + j].n === k[j];
          if (ok) for (let j = 0; j < k.length; j++) hit.add(flat[i + j].k);
        }
      });
      return hit;
    }
    renderLyrics() {
      const L = this.lyr, e = this.sel, body = this.q(".gse-lyr-body"), act = this.q(".gse-lyr-act");
      if (!L || !e || !body) return;
      this.closeWordMenu();
      const { doc, hl } = L, cfg = this.cfg;
      const title = cfg.markTitle ? this.titleHits(doc, e.title) : null;
      // cue markers go in front of the word the cue sits before; regions run from cue to cue
      // (same rule as "Fill in from the lyrics" and the game: M.wordAtCue)
      const flat = [];
      doc.lines.forEach((l, li) => l.words.forEach((w, wi) => flat.push({ li, wi, t0: w.t0 })));
      const times = flat.map(x => x.t0), at = v => M.wordAtCue(times, v);
      const spans = this.cueSpans(e).map(s => ({ a: at(s.from), b: at(s.to), cls: s.cls }));
      const marks = new Map();
      cfg.cues.forEach((c, ci) => {
        const v = e[c.key];
        if (v == null || v === "" || (c.key === "start" && !Number(v) && !e.freeze && !e.end)) return;
        const i = at(v), k = i < flat.length ? flat[i].li + ":" + flat[i].wi : "end";
        marks.set(k, (marks.get(k) || "") + `<i class="gse-mk k${ci}" title="${esc(c.label)} · ${M.fmtTime(v)}">${esc(c.hotkey || c.label)}</i>`);
      });
      let html = "", j = 0;
      doc.lines.forEach((ln, li) => {
        const inHl = hl && li >= hl.start && li <= hl.end;
        if (inHl && li === hl.start) html += `<div class="gse-hl-tag">✨ Highlight · the chorus</div>`;
        html += `<div class="gse-ln${inHl ? " hl" : ""}${hl && hl.hook.has(li) ? " hook" : ""}" data-li="${li}"><button class="gse-ln-t" data-lt="${li}" title="Play from this line">${M.fmtTime(ln.t0).replace(/\.\d$/, "")}</button><span class="gse-ln-w">`;
        ln.words.forEach((w, wi) => {
          const k = li + ":" + wi, n = j++, sp = spans.find(s => n >= s.a && n < s.b);
          html += (marks.get(k) || "") + `<span class="gse-w${sp ? " " + sp.cls : ""}${title && title.has(k) ? " ttl" : ""}" data-w="${k}">${esc(w.w)}</span> `;
        });
        html += `</span></div>`;
      });
      if (marks.has("end")) html += `<div class="gse-ln"><span class="gse-ln-t"></span><span class="gse-ln-w">${marks.get("end")}</span></div>`;
      const keep = body.scrollTop;
      body.innerHTML = html;
      body.scrollTop = keep;
      L.els = [...body.querySelectorAll(".gse-w")];
      L.times = times;
      L.now = -1;
      if (act) act.innerHTML = (hl ? `<button class="gse-btn sm" data-act="play-hl" title="Play the chorus (${M.fmtTime(hl.t0)}–${M.fmtTime(hl.t1)})">▶ Highlight</button>` : "") +
        (cfg.highlightPlan ? `<button class="gse-btn sm gse-hlbtn" data-act="use-hl" title="${hl ? esc(this.chorusText.hlTitle) : "No chorus found in these lyrics"}"${hl ? "" : " disabled"}>✨ Use the chorus</button>` : "") +
        (doc.handFixed ? `<button class="gse-btn sm" data-act="undo-fixes" title="Go back to the lyrics as Whisper made them">↩ Undo my fixes</button>` : "");
      this.followLyrics(true);
    }
    scrollLyricsTo(li, smooth) {
      const body = this.q(".gse-lyr-body"), ln = body && body.querySelector(`.gse-ln[data-li="${li}"]`);
      if (!ln) return;
      const tag = ln.previousElementSibling && ln.previousElementSibling.classList.contains("gse-hl-tag") ? ln.previousElementSibling : ln;
      const top = Math.max(0, tag.offsetTop - 8);
      if (smooth) body.scrollTo({ top, behavior: "smooth" }); else { body.style.scrollBehavior = "auto"; body.scrollTop = top; body.style.scrollBehavior = ""; }
    }
    /* light up the word being sung while the song plays, and keep it in view */
    followLyrics(force) {
      const L = this.lyr;
      if (!L || !L.els || !this.player || !this.player.ready || this.loadedFor !== L.src) return;
      const t = this.player.time();
      let i = -1;
      for (let k = 0; k < L.times.length && L.times[k] <= t + 0.05; k++) i = k;
      if (i === L.now && !force) return;
      if (L.els[L.now]) L.els[L.now].classList.remove("now");
      L.now = i;
      const el = L.els[i];
      if (!el) return;
      el.classList.add("now");
      if (this.player.isPlaying() && Date.now() - L.userScroll > 4000) {
        const body = this.q(".gse-lyr-body"), ln = el.closest(".gse-ln");
        const y = ln.offsetTop, h = body.clientHeight;
        if (y < body.scrollTop + 20 || y > body.scrollTop + h * 0.6) body.scrollTo({ top: Math.max(0, y - h * 0.3), behavior: "smooth" });
      }
    }
    /* click a word: play from it, or put a cue there */
    openWordMenu(span) {
      const L = this.lyr, box = this.q(".gse-lyr");
      if (!L || !box) return;
      this.closeWordMenu();
      const [li, wi] = span.dataset.w.split(":").map(Number), w = L.doc.lines[li].words[wi];
      const how = c => c.lyric || (c.key === "freeze" ? "before" : c.key === "end" ? "after" : "lead");
      const label = c => ({ before: `${c.label} just before this word`, after: `${c.label} right after this word`, lead: `${c.label} here` })[how(c)];
      const menu = document.createElement("div");
      menu.className = "gse-wmenu";
      menu.setAttribute("role", "menu");
      menu.innerHTML = `<div class="gse-wmenu-h">“${esc(w.w)}” · ${M.fmtTime(w.t0)}</div>
        <button role="menuitem" data-wm="play">▶ Play from here</button>` +
        this.cfg.cues.map(c => `<button role="menuitem" data-wm="cue" data-k="${esc(c.key)}"><b>${esc(c.hotkey || "")}</b> ${esc(label(c))}</button>`).join("") +
        `<button role="menuitem" data-wm="fix" title="Whisper misheard it? Change or delete this word in the song's lyrics">✏ Fix this word</button>`;
      menu.dataset.w = span.dataset.w;
      box.appendChild(menu);
      const r = span.getBoundingClientRect(), br = box.getBoundingClientRect();
      let top = r.bottom - br.top + 4;
      if (top + menu.offsetHeight > br.height - 4) top = Math.max(4, r.top - br.top - menu.offsetHeight - 4);
      menu.style.top = top + "px";
      menu.style.left = Math.max(6, Math.min(r.left - br.left, br.width - menu.offsetWidth - 6)) + "px";
      span.classList.add("picked");
      this.menu = { el: menu, span };
      menu.querySelector("button").focus({ preventScroll: true });
    }
    closeWordMenu() {
      if (!this.menu) return;
      this.menu.el.remove();
      this.menu.span.classList.remove("picked");
      this.menu = null;
    }
    /* ✏ Fix this word: the menu turns into a small form (the fix is saved in the song's lyrics file) */
    openFixForm() {
      const L = this.lyr, m = this.menu;
      if (!L || !m) return;
      const [li, wi] = m.el.dataset.w.split(":").map(Number), w = L.doc.lines[li].words[wi];
      m.el.classList.add("fix");
      m.el.innerHTML = `<div class="gse-wmenu-h">✏ Fix “${esc(w.w)}” · ${M.fmtTime(w.t0)}</div>
        <input class="gse-in gse-fixin" maxlength="80" value="${esc(w.w)}" aria-label="The word as it's sung" spellcheck="false">
        <div class="gse-fixhint">Type it as it's sung. Several words share its time.</div>
        <div class="gse-fixbtns"><button class="gse-btn sm gold" data-wm="fix-save">Save</button><button class="gse-btn sm" data-wm="fix-del">🗑 Delete</button><button class="gse-btn sm" data-wm="fix-cancel">Cancel</button></div>`;
      const box = this.q(".gse-lyr"), br = box.getBoundingClientRect(), mr = m.el.getBoundingClientRect();
      if (mr.bottom > br.bottom - 4) m.el.style.top = Math.max(4, br.height - m.el.offsetHeight - 4) + "px";
      const inp = m.el.querySelector("input");
      inp.focus(); inp.select();
    }
    async saveFix(op) {
      const L = this.lyr, m = this.menu, e = this.sel;
      if (!L || !m || !e) return;
      const [li, wi] = m.el.dataset.w.split(":").map(Number), w = L.doc.lines[li].words[wi];
      const text = op === "delete" ? "" : m.el.querySelector("input").value.trim().replace(/\s+/g, " ");
      if (op === "edit" && text === w.w) { this.closeWordMenu(); return; }
      if (op === "edit" && !/[\p{L}\p{N}]/u.test(text)) { this.msg("Type the word as it's sung, or press 🗑 Delete.", "err"); return; }
      m.el.querySelectorAll("button,input").forEach(x => x.disabled = true);
      const src = L.src, fill = this.cfg.fillFromLyrics, hasFz = e.freeze != null && e.freeze !== "";
      // lyric fields still as filled in from the lyrics? then they get the fixed words too
      const old = fill && hasFz ? fill(e, L.doc) : null;
      const auto = typeof old === "object" && (this.cfg.lyricFields || []).every(f => old[f.key] === e[f.key]);
      try {
        const doc = await M.fixLyrics(src, { op, line: li, word: wi, text });
        let note = op === "delete" ? "🗑 Word deleted from the lyrics." : "✏ Lyrics fixed.";
        const now = auto && doc && fill(e, doc);
        if (now && typeof now === "object" && this.sel === e) {
          const upd = {};
          (this.cfg.lyricFields || []).forEach(f => { if (now[f.key] !== e[f.key]) upd[f.key] = now[f.key]; });
          if (Object.keys(upd).length) { this.applyUpdate(upd); note += " The lyric fields are updated too."; }
        }
        this.msg(note, "ok");
      } catch (err) { this.msg("⚠ " + err.message, "err"); }
      this.closeWordMenu();
      if (this.sel === e && e.src === src) await this.reloadLyrics();
    }
    async undoFixes() {
      const L = this.lyr;
      if (!L || !confirm("Undo every fix you made to this song's lyrics, and go back to the lyrics as Whisper made them?")) return;
      try { await M.fixLyrics(L.src, { op: "restore" }); this.msg("↩ The lyrics are back as Whisper made them.", "ok"); }
      catch (err) { this.msg("⚠ " + err.message, "err"); }
      await this.reloadLyrics();
    }
    /* show the song's lyrics again after a fix, keeping the scroll position */
    async reloadLyrics() {
      const body = this.q(".gse-lyr-body"), keep = body ? body.scrollTop : 0;
      await this.loadLyrics();
      const b = this.q(".gse-lyr-body");
      if (b) b.scrollTop = keep;
    }
    onWordMenu(b) {
      const L = this.lyr, m = this.menu, e = this.sel;
      if (!L || !m || !e) return;
      const wm = b.dataset.wm;
      if (wm === "fix") return this.openFixForm();
      if (wm === "fix-save") return this.saveFix("edit");
      if (wm === "fix-del") return this.saveFix("delete");
      if (wm === "fix-cancel") return this.closeWordMenu();
      const [li, wi] = m.el.dataset.w.split(":").map(Number);
      this.closeWordMenu();
      const flat = [];
      L.doc.lines.forEach(l => l.words.forEach(w => flat.push(w)));
      const w = L.doc.lines[li].words[wi], at = flat.indexOf(w), prev = flat[at - 1], next = flat[at + 1];
      if (b.dataset.wm === "play") {
        if (!this.needPlayer()) return;
        this.player.stopWatch();
        this.player.seek(Math.max(0, w.t0 - 1));
        this.player.play();
        return;
      }
      const c = this.cfg.cues.find(x => x.key === b.dataset.k);
      if (!c) return;
      const how = c.lyric || (c.key === "freeze" ? "before" : c.key === "end" ? "after" : "lead");
      const safe = how === "before" && M.stopBefore(L.doc, flat, at);
      const t = how === "before" ? M.safeFreeze(L.doc, M.cueBefore(prev, w))
        : how === "after" ? M.cueAfter(w, next)
        : round1(Math.max(0, w.t0 - 1.2));
      const upd = { [c.key]: t };
      let extra = how === "before" && !safe ? " ⚠ The singer goes straight into this word, so the stop is a little early to keep it hidden. Press ▶ Test to check." : "";
      // Freeze picked from the lyrics: type the words in too — when the fields are empty, or
      // still hold what was filled in for the old Freeze (so they never go stale)
      if (c.key === "freeze" && this.cfg.fillFromLyrics) {
        const old = e.freeze != null && e.freeze !== "" ? this.cfg.fillFromLyrics(e, L.doc) : null;
        const auto = (!e.lead && !e.answer) || (typeof old === "object" && old.lead === e.lead && old.answer === e.answer);
        const fill = auto && this.cfg.fillFromLyrics({ ...e, freeze: t }, L.doc);
        if (typeof fill === "object") { Object.assign(upd, fill); extra += " The lyric fields are filled in too."; }
        else if (!auto) extra += " Your typed lyric fields were kept: press 📝 Fill in from the song's lyrics to replace them.";
      }
      // where Whisper put many words on one moment, no time can sit exactly on this word
      const landed = M.wordAtCue(L.times, t), off = (how === "before" && landed !== at) || (how === "after" && landed !== at + 1);
      if (off) extra += " ⚠ The lyric timing is jumbled around this word, so the cue can't sit exactly on it. Press ▶ Test and adjust by ear.";
      this.applyUpdate(upd);
      this.msg(`${c.label} set at ${M.fmtTime(t)}.${extra}`, off || (how === "before" && !safe) ? "err" : "ok");
    }
    /* change some fields of the open song without reloading the player */
    applyUpdate(upd) {
      const e = this.sel;
      if (!e) return;
      Object.assign(e, upd);
      for (const k in upd) {
        const f = this.root.querySelector(`.gse-form [data-field="${k}"]`);
        if (f && k !== "src") f.value = upd[k] == null ? "" : upd[k];
        const c = this.root.querySelector(`.gse-form .gse-in[data-cue="${k}"]`);
        if (c) c.value = M.fmtTime(upd[k]);
      }
      this.persist(); this.renderValid(); this.refreshItem(e); this.renderLyrics();
    }
    useHighlight() {
      const L = this.lyr, e = this.sel;
      if (!L || !e || !this.cfg.highlightPlan) return;
      const upd = this.cfg.highlightPlan(e, L.doc, L.hl);
      if (typeof upd === "string") { this.msg(upd, "err"); return; }
      this.applyUpdate(upd);
      const first = this.cfg.cues[0];
      const w = L.doc.lines.findIndex(l => l.t1 >= Number(e[first.key]));
      if (w >= 0) this.scrollLyricsTo(w, true);
      this.msg(`✨ Set on the chorus: ${this.cfg.cues.map(c => `${c.label} ${M.fmtTime(e[c.key])}`).join(" · ")}. Press ▶ Test to hear it, or ✨ again for ${this.chorusText.again}.`, "ok");
    }
    /* ----- ✨ the chorus for many songs at once ----- */
    /* has the host (or ✨) already set a stop point or typed the words? */
    isPrepared(e) {
      const b = this.cfg.blank(this.groupKey ? e[this.groupKey] : null), set = v => v != null && v !== "";
      return this.cfg.cues.some(c => set(e[c.key]) && String(e[c.key]) !== String(b[c.key])) ||
        (this.cfg.lyricFields || []).some(f => String(e[f.key] || "").trim() !== "");
    }
    /* Set each song on a line of its chorus. Songs whose lyrics aren't made yet are marked
       autoChorus and get theirs when the lyrics are ready (fillPending). */
    async applyChorus(es, opts) {
      opts = opts || {};
      const r = { ok: [], wait: [], skip: [], nolyr: [] };
      if (!this.cfg.highlightPlan || !es.length) return r;
      const local = e => (e.src || "").startsWith("audio/") && !M.IS_FILE;
      const docs = await Promise.all(es.map(e => local(e) ? M.lyrics(e.src) : null));
      es.forEach((e, i) => {
        if (!this.list.includes(e)) return;                  // removed while the lyrics loaded
        const doc = docs[i];
        if (!doc) {
          if (local(e) && !this.isPrepared(e)) { e.autoChorus = true; r.wait.push(e); }
          else r.nolyr.push(e);
          return;
        }
        delete e.autoChorus;
        const upd = this.cfg.highlightPlan(e, doc, M.highlight(doc));
        if (typeof upd === "string") { r.skip.push(e); return; }
        this.setFields(e, upd);
        r.ok.push(e);
      });
      if (r.wait.length && opts.queue) M.makeLyrics(r.wait.map(e => e.src), { front: true });
      if (r.ok.length || r.wait.length) this.flushSave();
      if (this.isOpen && r.wait.includes(this.sel) && !this.lyr) this.loadLyrics();   // say it's waiting, and watch for the lyrics
      this.watchPending();
      return r;
    }
    /* change a song's fields; the open song also updates its form and lyrics */
    setFields(e, upd) {
      if (this.isOpen && e === this.sel) { this.applyUpdate(upd); if (!this.lyr) this.loadLyrics(); return; }
      Object.assign(e, upd);
      if (this.isOpen) this.refreshItem(e);
    }
    chorusNote(r, lead, tail) {
      const s = n => (n === 1 ? "" : "s"), parts = [];
      const T = this.chorusText;
      if (r.ok.length) parts.push(`✨ ${r.ok.length} set on ${T.on}`);
      if (r.wait.length) parts.push(`⏳ ${r.wait.length} still need${r.wait.length === 1 ? "s" : ""} lyrics (about a minute each) and get${r.wait.length === 1 ? "s" : ""} the chorus by itself when they're made`);
      const names = es => es.slice(0, 3).map(e => "“" + (e.title || "Untitled song") + "”").join(", ") + (es.length > 3 ? ` and ${es.length - 3} more` : "");
      if (r.skip.length) parts.push(`${T.skip} ${names(r.skip)}: set ${r.skip.length === 1 ? "it" : "those"} by hand`);
      if (r.nolyr.length) parts.push(`${names(r.nolyr)} ${r.nolyr.length === 1 ? "has" : "have"} no lyrics, so ${r.nolyr.length === 1 ? "it was" : "they were"} left as ${r.nolyr.length === 1 ? "it was" : "they were"} (only songs in the audio folder get lyrics)`);
      const bad = r.skip.length + r.nolyr.length;
      if (this.isOpen) this.note((lead || "") + (parts.length ? parts.join(" · ") + "." : "Nothing changed.") + (tail || ""), bad && !r.ok.length && !r.wait.length ? "err" : "");
    }
    /* ✨ on the ticked songs */
    async chorusTicked() {
      const es = this.listOrder().filter(e => this.ticked.has(e.id));
      if (!es.length) return;
      const done = es.filter(e => this.isPrepared(e)), n = es.length - done.length;
      let todo = es;
      if (done.length && !confirm(`${done.length} of the ticked songs already ha${done.length === 1 ? "s" : "ve"} ${this.chorusText.point}.\n\nOK: replace ${done.length === 1 ? "it" : "them"} with ${this.chorusText.replace} too.\nCancel: keep ${done.length === 1 ? "it" : "them"}${n ? ` and only do the other ${n}` : ""}.`)) todo = es.filter(e => !done.includes(e));
      if (!todo.length) { this.note("Nothing changed."); return; }
      this.note(`✨ Finding the chorus in ${todo.length} song${todo.length === 1 ? "" : "s"}…`);
      this.chorusNote(await this.applyChorus(todo, { queue: true }));
    }
    /* is "✨ Chorus for every song" on? (a game without that switch: always) */
    autoOn() { return !!this.cfg.highlightPlan && (!this.cfg.chorusAll || !!this.cfg.chorusAll.get()); }
    /* Songs waiting for their lyrics get their chorus once the lyrics are made.
       all: also every audio-folder song that has no stop point yet. say: report even when nothing changed. */
    async fillPending(opts) {
      opts = opts || {};
      if (!this.cfg.highlightPlan || M.IS_FILE) return;
      if (!this.autoOn()) opts = {};          // switch off: only finish the songs you pressed ✨ for
      if (this._filling) { if (opts.all) this._again = opts; return; }
      const local = e => (e.src || "").startsWith("audio/");
      const es = this.list.filter(e => e.autoChorus || (opts.all && local(e) && !this.isPrepared(e) && !this.chorusSkip.has(e.id)));
      const kept = "Songs you set by hand are kept: to change them too, tick them and press ✨ Use the chorus.";
      if (!es.length) { if (opts.say && this.isOpen) this.note(`✨ Chorus for every song is on. Every song already has ${this.chorusText.point}. ` + kept); return; }
      this._filling = true;
      let r = { ok: [], wait: [], skip: [], nolyr: [] }, dropped = 0;
      try {
        const todo = [];
        es.forEach(e => { if (this.isPrepared(e)) { delete e.autoChorus; dropped++; } else todo.push(e); });   // set by hand meanwhile
        r = await this.applyChorus(todo, { queue: !!opts.all });
        if (r.wait.length) {                                  // lyrics that can't be made: stop waiting for them
          const st = await M.lyricsStatus();
          const bad = new Set(st ? (st.ready ? (st.failed || []).map(f => f.path) : r.wait.map(e => e.src)) : []);
          r.wait.forEach(e => { if (bad.has(e.src)) { delete e.autoChorus; r.nolyr.push(e); dropped++; } });
          r.wait = r.wait.filter(e => e.autoChorus);
        }
        r.skip.concat(r.nolyr).forEach(e => this.chorusSkip.add(e.id));
        if (dropped) this.flushSave();
      } finally { this._filling = false; }
      if (opts.say) this.chorusNote(r, "✨ Chorus for every song is on: ", " " + kept);
      else if (opts.all ? r.ok.length || r.wait.length : r.ok.length || r.skip.length || r.nolyr.length) this.chorusNote(opts.all ? r : { ...r, wait: [] }, !opts.all && r.ok.length ? "Lyrics ready: " : "");
      this.watchPending();
      const again = this._again; this._again = null;
      if (again) this.fillPending(again);
    }
    /* Stops that would let the hidden word be heard (Whisper's word times run late on
       singing) are moved earlier, using the lyrics and, where made, the singer's loudness. */
    async safetyPass() {
      if (!this.cfg.safeCue || M.IS_FILE || this._safe) return;
      this._safe = true;
      try {
        const es = this.list.filter(e => (e.src || "").startsWith("audio/") && e.freeze != null && e.freeze !== "");
        const docs = await Promise.all(es.map(e => M.lyrics(e.src)));
        let n = 0;
        es.forEach((e, i) => {
          if (!docs[i] || !this.list.includes(e)) return;
          const upd = this.cfg.safeCue(e, docs[i]);
          if (upd) { this.setFields(e, upd); n++; }
        });
        if (n) {
          this.flushSave();
          if (this.isOpen) this.note(`🛡 Moved the stop a little earlier on ${n} song${n === 1 ? "" : "s"}, so the singer can't give the hidden word away. (The lyric timing runs a little late on singing.)`);
        }
      } finally { this._safe = false; }
    }
    /* the ✨ switch was flipped (in the setlist or in the game's ⚙ settings) */
    chorusChanged() {
      this.syncChorusSwitch();
      if (this.autoOn()) { this.chorusSkip.clear(); this.fillPending({ all: true, say: true }); return; }
      clearTimeout(this.pendTimer);
      let n = 0;
      this.list.forEach(e => { if (e.autoChorus) { delete e.autoChorus; n++; } });
      if (n) this.flushSave();
      if (!this.isOpen) return;
      this.note("✨ Chorus for every song is off. Songs you add are left for you to set. ✨ Use the chorus still works on any song.");
      if (this.sel && !this.lyr) this.loadLyrics();
    }
    syncChorusSwitch() {
      const b = this.isOpen && this.q(".gse-switch[data-act=chorus-all]");
      if (b) b.setAttribute("aria-checked", String(this.autoOn()));
    }
    watchPending() {
      clearTimeout(this.pendTimer);
      if (this.isOpen && this.list.some(e => e.autoChorus)) this.pendTimer = setTimeout(() => this.fillPending(), 8000);
    }
    playHighlight() {
      const L = this.lyr;
      if (!L || !L.hl || !this.needPlayer()) return;
      this.msg(`▶ Playing the highlight ${M.fmtTime(L.hl.t0)} → ${M.fmtTime(L.hl.t1)}…`);
      this.player.playRange(Math.max(0, L.hl.t0 - 0.5), L.hl.t1 + 0.8, { onEnd: () => this.msg("That's the highlight ✓", "ok") });
    }

    renderValid() {
      const e = this.sel, el = this.q(".gse-valid");
      if (!e || !el) return;
      const v = this.cfg.validate(e);
      const icon = { err: "⛔", warn: "⚠️", info: "ℹ️" };
      el.innerHTML = (v.length ? v : []).map(x => `<div class="gse-v ${x.level}">${icon[x.level] || ""} ${esc(x.msg)}</div>`).join("") +
        (v.some(x => x.level === "err" || x.level === "warn") ? "" : `<div class="gse-v ok">✅ Ready to play</div>`);
    }
    /* redraw the fields whose value depends on the song's source */
    refreshFixed(e) {
      (this.cfg.fields || []).filter(f => f.fixed).forEach(f => {
        const box = this.root.querySelector(`.gse-form [data-fixed="${f.key}"]`) || (this.root.querySelector(`.gse-form [data-field="${f.key}"]`) || { closest: () => null }).closest(".gse-f");
        if (box) box.outerHTML = this.fieldHtml(f, e);
      });
    }
    refreshItem(e) {
      const row = this.root.querySelector(`.gse-row[data-row="${CSS.escape(e.id)}"]`);
      if (!row) return;
      const on = this.ticked.has(e.id);
      row.outerHTML = this.itemHtml(e);
      if (on) this.syncTicks();
    }

    /* ----- player ----- */
    async loadSrc() {
      const e = this.sel;
      if (!e || !this.player) return;
      const ph = this.q(".gse-noplayer");
      if (!e.src) { this.player.unload(); this.loadedFor = null; ph.textContent = "No audio loaded yet"; ph.style.display = ""; return; }
      this.msg("Loading…");
      ph.textContent = "Loading…"; ph.style.display = "";
      try {
        const info = await this.player.load(e.src);
        if (this.sel !== e) return;
        this.loadedFor = e.src;
        ph.textContent = info.hasVideo ? "" : "🎵 Audio loaded (no video)";
        ph.style.display = info.hasVideo ? "none" : "";
        const media = this.q(".gse-media");
        if (media) media.classList.toggle("audio", !info.hasVideo);   // no picture: give the lyrics the room
        this.msg("Loaded ✓" + (info.duration ? " · length " + M.fmtTime(info.duration) : "") + " — press Play, then mark your cue points.", "ok");
      } catch (err) {
        if (this.sel !== e) return;
        this.loadedFor = null;
        ph.textContent = "Couldn't load this source";
        this.msg(err.message, "err");
      }
    }
    tickClock() {
      const c = this.root && this.q(".gse-clock");
      if (!c || !this.player) return;
      if (!this.player.ready) { c.textContent = ""; return; }
      const d = this.player.duration();
      c.textContent = M.fmtTime(this.player.time()) + (d ? " / " + M.fmtTime(d) : "");
      const tb = this.q('[data-act="toggle"]');
      if (tb) tb.textContent = this.player.isPlaying() ? "⏸ Pause" : "▶ Play";
      this.followLyrics();
    }
    needPlayer() {
      if (this.player && this.player.ready) return true;
      this.msg("Load the audio source first.", "err");
      return false;
    }
    /* Lyrics made on this computer (shared/lyrics.py) fill the lyric fields around FREEZE. */
    async fillFromLyrics(e) {
      const doc = await global.GSMedia.lyrics(e.src);
      if (!doc) {
        const st = await global.GSMedia.makeLyrics([e.src], { front: true });
        this.msg(st && st.ready
          ? "This song has no lyrics yet. They're being made now (about a minute). Press the button again after that."
          : "Lyrics can't be made on this computer: " + (st ? st.message : "the platform isn't running."), "err");
        return;
      }
      const upd = this.cfg.fillFromLyrics(e, doc);
      if (typeof upd === "string") { this.msg(upd, "err"); return; }
      this.applyUpdate(upd);
      this.flushSave();
      this.msg("Filled in from the lyrics. They're an automatic transcription, so check the words.");
    }
    setCue(key) {
      const e = this.sel;
      if (!e || !this.needPlayer()) return;
      const t = round1(this.player.time());
      e[key] = t;
      const inp = this.root.querySelector(`[data-cue="${key}"].gse-in`);
      if (inp) inp.value = M.fmtTime(t);
      const c = this.cfg.cues.find(x => x.key === key);
      this.msg(`${c ? c.label : key} set at ${M.fmtTime(t)}`, "ok");
      this.persist(); this.renderValid(); this.refreshItem(e); this.renderLyrics();
    }
    runTest(i) {
      const e = this.sel, t = this.cfg.tests[i];
      if (!e || !t || !this.needPlayer()) return;
      const label = k => (this.cfg.cues.find(c => c.key === k) || { label: k }).label;
      const from = e[t.from] != null ? e[t.from] : 0;
      let to = e[t.to];
      if (to == null) {
        if (t.fallbackLen) to = from + t.fallbackLen;
        else { this.msg(`Set the ${label(t.to)} point first.`, "err"); return; }
      }
      if (to <= from) { this.msg(`${label(t.to)} must come after ${label(t.from)}.`, "err"); return; }
      this.msg(`Testing ${M.fmtTime(from)} → ${M.fmtTime(to)}…`);
      this.player.playRange(from, to, { onEnd: () => this.msg("Test finished ✓ — it stopped here.", "ok") });
    }

    /* ----- events ----- */
    async onClick(ev) {
      const wm = ev.target.closest("[data-wm]");
      if (wm && this.menu) return this.onWordMenu(wm);
      const word = ev.target.closest(".gse-w");
      if (word && this.root.contains(word)) return this.menu && this.menu.span === word ? this.closeWordMenu() : this.openWordMenu(word);
      if (this.menu && !ev.target.closest(".gse-wmenu")) this.closeWordMenu();
      const lt = ev.target.closest("[data-lt]");
      if (lt && this.lyr) {
        const ln = this.lyr.doc.lines[Number(lt.dataset.lt)];
        if (ln && this.needPlayer()) { this.player.stopWatch(); this.player.seek(Math.max(0, ln.t0 - 1)); this.player.play(); }
        return;
      }
      const tick = ev.target.closest("[data-tick],[data-gtick],[data-gclear]");
      if (tick && this.root.contains(tick)) {
        if (tick.dataset.tick != null) return this.tickSong(tick.dataset.tick, ev.shiftKey);
        if (tick.dataset.gtick != null) return this.tickGroup(Number(tick.dataset.gtick));
        return this.clearGroup(Number(tick.dataset.gclear));
      }
      const item = ev.target.closest("[data-id]");
      if (item && this.root.contains(item)) {
        if (this.saveTimer) this.flushSave();
        this.selId = item.dataset.id;
        this.renderList(); this.renderForm();
        return;
      }
      const b = ev.target.closest("[data-act]");
      if (!b) return;
      const e = this.sel, act = b.dataset.act;
      if (act === "done") return this.close();
      if (act === "add") return this.addSong();
      if (act === "libnew") return this.openLibrary("new");
      if (act === "libpick" && e) return this.openLibrary("replace");
      if (act === "export") return this.exportList();
      if (act === "import") return this.importList();
      if (act === "untick") { this.ticked.clear(); return this.syncTicks(); }
      if (act === "chorus-ticked") return this.chorusTicked();
      if (act === "chorus-all") return this.cfg.chorusAll && this.cfg.chorusAll.set(!this.cfg.chorusAll.get());
      if (act === "remove-ticked") { const n = this.ticked.size; return this.removeSongs([...this.ticked], `Remove the ${n} ticked song${n === 1 ? "" : "s"} from the setlist?`); }
      if (!e) return;
      if (act === "load") return this.loadSrc();
      if (act === "upload") return this.upload();
      if (act === "toggle") { if (!this.needPlayer()) return; this.player.stopWatch(); this.player.isPlaying() ? this.player.pause() : this.player.play(); return; }
      if (act === "seek") { if (!this.needPlayer()) return; this.player.seek(this.player.time() + Number(b.dataset.d)); return; }
      if (act === "setcue") return this.setCue(b.dataset.cue);
      if (act === "gocue") { if (!this.needPlayer()) return; const t = e[b.dataset.cue]; if (t == null) { this.msg("That cue isn't set yet.", "err"); return; } this.player.stopWatch(); this.player.seek(t); return; }
      if (act === "test") return this.runTest(Number(b.dataset.i));
      if (act === "fill-lyrics" && e) return this.fillFromLyrics(e);
      if (act === "make-lyrics") return this.makeLyricsNow();
      if (act === "undo-fixes") return this.undoFixes();
      if (act === "use-hl") return this.useHighlight();
      if (act === "play-hl") return this.playHighlight();
      if (act === "delete") return this.deleteSong();
    }
    onInput(ev) {
      const t = ev.target, e = this.sel;
      if (!e || !t.dataset || !t.dataset.field) return;
      const key = t.dataset.field;
      let v = t.value;
      if (t.dataset.num) v = v === "" ? "" : Number(v);
      e[key] = v;
      this.persist();
      this.renderValid();
      if (key === this.groupKey) this.renderList(); else this.refreshItem(e);
      if (key === "title" && this.cfg.markTitle) { clearTimeout(this._tt); this._tt = setTimeout(() => this.renderLyrics(), 300); }
    }
    onChangeEv(ev) {
      const t = ev.target, e = this.sel;
      if (t.dataset && t.dataset.bulk === "move") { if (t.value !== "") this.moveTicked(Number(t.value)); return; }
      if (!e) return;
      if (t.dataset && t.dataset.cue && t.classList.contains("gse-in")) {
        const key = t.dataset.cue;
        const val = M.parseTime(t.value);
        e[key] = val == null ? null : round1(val);
        t.value = M.fmtTime(e[key]);
        this.persist(); this.renderValid(); this.refreshItem(e); this.renderLyrics();
        return;
      }
      if (t.dataset && t.dataset.field === "src") { delete e.srcName; this.refreshItem(e); this.refreshFixed(e); this.loadSrc(); this.loadLyrics(); }
    }
    onKey(ev) {
      if (this.lib) { if (ev.key === "Escape") this.closeLibrary(); return; }
      if (this.menu) {
        if (ev.key === "Escape") { this.closeWordMenu(); return; }
        if (ev.key === "Enter" && ev.target.classList && ev.target.classList.contains("gse-fixin")) { ev.preventDefault(); this.saveFix("edit"); return; }
        if (ev.target.closest && ev.target.closest(".gse-wmenu")) return;   // Enter/Space pick the menu item
      }
      if (!this.root || !this.root.isConnected || !this.sel) return;
      const tag = (ev.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.code === "Space") {
        ev.preventDefault();
        if (!this.needPlayer()) return;
        this.player.stopWatch();
        this.player.isPlaying() ? this.player.pause() : this.player.play();
        return;
      }
      if (ev.code === "ArrowLeft" || ev.code === "ArrowRight") {
        if (!this.needPlayer()) return;
        ev.preventDefault();
        const d = (ev.code === "ArrowLeft" ? -1 : 1) * (ev.shiftKey ? 5 : 1);
        this.player.seek(this.player.time() + d);
        return;
      }
      const cue = this.cfg.cues.find(c => c.hotkey && c.hotkey.toLowerCase() === (ev.key || "").toLowerCase());
      if (cue) { ev.preventDefault(); this.setCue(cue.key); }
    }

    /* ----- actions ----- */
    addSong() {
      const gk = this.groupKey;
      const group = gk ? (this.sel ? Number(this.sel[gk]) : this.cfg.groupField.options[0].value) : null;
      const e = { id: uid(), ...this.cfg.blank(group) };
      this.list.push(e);
      this.selId = e.id;
      this.persist();
      this.renderList(); this.renderForm();
      const first = this.q('.gse-form [data-field="title"]');
      if (first) first.focus();
    }
    /* ----- song library (GameShows/audio/<Artist>/) ----- */
    async openLibrary(mode) {
      this.closeLibrary();
      const ov = document.createElement("div");
      ov.className = "gse-lib-ov";
      ov.innerHTML = `<div class="gse-lib" role="dialog" aria-label="Song library">
  <div class="gse-lib-head">
    <h3>🎵 Song library</h3>
    <input class="gse-in gse-lib-q" placeholder="Search songs or artists…" aria-label="Search songs or artists">
    <button class="gse-btn sm" data-lib="refresh" title="Rescan the audio folder">🔄</button>
    <button class="gse-btn sm" data-lib="close" aria-label="Close">✕</button>
  </div>
  <div class="gse-lib-hint">${mode === "replace" ? "Pick the audio for this song." : "Tick the songs you want, then press <b>＋ Add</b>. Shift-click ticks every song in between. ▶ previews a song."}</div>
  <div class="gse-lib-body"><div class="gse-lib-msg">Reading the audio folder…</div></div>
  ${mode === "replace" ? "" : this.libBarHtml()}
  <div class="gse-lib-foot">${mode !== "replace" && this.autoOn() ? "✨ Each song you add is set on a line of its chorus by itself. You can change it afterwards. " : ""}Add more by putting songs in <b>GameShows/audio/&lt;Category&gt;/</b> (one folder per category), then press 🔄.</div>
</div>`;
      this.root.appendChild(ov);
      this.lib = { ov, mode, data: null, groups: [], byPath: new Map(), visible: [], last: null, audio: null, playing: null };
      if (!this.libPicked) this.libPicked = [];   // ticked songs (in tick order); kept if the library is closed without adding
      ov.addEventListener("click", ev => {
        ev.stopPropagation();
        if (ev.target === ov) return this.closeLibrary();
        this.onLibClick(ev);
      });
      ov.addEventListener("input", ev => { ev.stopPropagation(); if (ev.target.classList.contains("gse-lib-q")) this.renderLib(); });
      ov.addEventListener("change", ev => ev.stopPropagation());
      ov.querySelector(".gse-lib-q").focus();
      await this.loadLib(false);
    }
    async loadLib(refresh) {
      const lib = this.lib;
      if (!lib) return;
      const body = lib.ov.querySelector(".gse-lib-body");
      if (refresh) body.innerHTML = `<div class="gse-lib-msg">Rescanning…</div>`;
      try {
        const data = await M.library(refresh);
        if (this.lib !== lib) return;
        lib.data = data;
        this.renderLib();
      } catch (err) {
        if (this.lib === lib) body.innerHTML = `<div class="gse-lib-msg err">${esc(err.message)}</div>`;
      }
    }
    renderLib() {
      const lib = this.lib;
      if (!lib || !lib.data) return;
      const q = lib.ov.querySelector(".gse-lib-q").value.trim().toLowerCase();
      const used = new Set(this.list.map(e => e.src));
      const groups = [...(lib.data.folders || [])];
      if (lib.data.loose && lib.data.loose.length) groups.push({ folder: "Loose files in audio/", label: "Other songs", songs: lib.data.loose });
      lib.groups = groups;
      lib.byPath = new Map();
      groups.forEach(g => g.songs.forEach(s => lib.byPath.set(s.path, { s, g })));
      const multi = lib.mode !== "replace";
      const picked = new Set(this.libPicked);
      lib.visible = [];
      const html = groups.map((g, gi) => {
        const hay = ((g.label || "") + " " + g.folder).toLowerCase();
        const songs = g.songs.filter(s => !q || hay.includes(q) || (s.title + " " + (s.artist || "")).toLowerCase().includes(q));
        if (!songs.length) return "";
        songs.forEach(s => lib.visible.push(s.path));
        return `<div class="gse-lib-group" data-g="${gi}">
  <div class="gse-lib-gh"><b>${esc(g.label || g.folder)}</b><small>${esc(g.folder)} · ${g.songs.length} song${g.songs.length === 1 ? "" : "s"}</small>${multi ? `<button class="gse-btn sm" data-lib="gall" data-g="${gi}"></button>` : ""}</div>
  ${songs.map(s => `<div class="gse-lib-row">
    <button class="gse-lib-play" data-lib="preview" data-path="${esc(s.path)}" aria-label="Preview ${esc(s.title)}">${lib.playing === s.path ? "⏸" : "▶"}</button>
    <button class="gse-lib-pick${multi && picked.has(s.path) ? " on" : ""}" data-lib="pick" data-g="${gi}" data-path="${esc(s.path)}"${multi ? ` role="checkbox" aria-checked="${picked.has(s.path)}"` : ""}>${multi ? `<i class="gse-lib-chk" aria-hidden="true"></i>` : ""}<span>${esc(s.title)}</span><small>${esc([s.artist, s.year].filter(Boolean).join(" · ") || s.file)}</small>${used.has(s.path) ? "<em>✓ in setlist</em>" : ""}</button>
  </div>`).join("")}
</div>`;
      }).join("");
      const empty = groups.length
        ? "No songs match your search."
        : "The audio folder is empty.<br>Put songs in <b>GameShows/audio/&lt;Category&gt;/</b> and press 🔄.";
      lib.ov.querySelector(".gse-lib-body").innerHTML = html || `<div class="gse-lib-msg">${empty}</div>`;
      if (multi) this.libSync();
    }
    onLibClick(ev) {
      const b = ev.target.closest("[data-lib]");
      if (!b || !this.lib) return;
      const act = b.dataset.lib;
      if (act === "close") return this.closeLibrary();
      if (act === "refresh") return this.loadLib(true);
      if (act === "preview") return this.previewLib(b.dataset.path);
      if (act === "clear") { this.libPicked = []; this.lib.last = null; return this.libSync(); }
      if (act === "add") return this.addPicked();
      const g = this.lib.groups[Number(b.dataset.g)];
      if (!g) return;
      if (act === "gall") return this.libTickGroup(Number(b.dataset.g));
      if (act === "pick") {
        if (this.lib.mode !== "replace") return this.libTick(b.dataset.path, ev.shiftKey);
        const s = g.songs.find(x => x.path === b.dataset.path); if (s) this.pickLib(s, g);
      }
    }
    /* ----- ticking several songs at once ----- */
    libBarHtml() {
      const gf = this.cfg.groupField;
      const cur = this.groupKey ? (this.sel ? Number(this.sel[this.groupKey]) : gf.options[0].value) : null;
      return `<div class="gse-lib-bar">
    <span class="gse-lib-n none" aria-live="polite">No songs ticked yet</span>
    ${gf ? `<label class="gse-lib-to">Add to <select class="gse-in gse-lib-group-sel" aria-label="${esc(gf.label)} for the added songs">${gf.options.map(o => `<option value="${esc(o.value)}"${o.value === cur ? " selected" : ""}>${esc(o.label)}</option>`).join("")}</select></label>` : ""}
    <button class="gse-btn sm" data-lib="clear">Clear</button>
    <button class="gse-btn gold" data-lib="add" disabled>＋ Add</button>
  </div>`;
    }
    libTick(path, range) {
      const lib = this.lib, picked = new Set(this.libPicked);
      const on = !picked.has(path);
      let paths = [path];
      if (range && lib.last && lib.last !== path) {     // shift-click: everything between the last click and this one
        const a = lib.visible.indexOf(lib.last), b = lib.visible.indexOf(path);
        if (a >= 0 && b >= 0) paths = lib.visible.slice(Math.min(a, b), Math.max(a, b) + 1);
      }
      paths.forEach(p => { if (on) picked.add(p); else picked.delete(p); });
      this.libPicked = on ? this.libPicked.concat(paths.filter(p => !this.libPicked.includes(p))) : this.libPicked.filter(p => picked.has(p));
      lib.last = path;
      this.libSync();
    }
    libTickGroup(gi) {
      const lib = this.lib, used = new Set(this.list.map(e => e.src));
      const rows = [...lib.ov.querySelectorAll(`.gse-lib-group[data-g="${gi}"] .gse-lib-pick`)].map(r => r.dataset.path);
      const fresh = rows.filter(p => !used.has(p));            // songs already in the setlist aren't ticked again
      const picked = new Set(this.libPicked);
      if (fresh.length && fresh.every(p => picked.has(p))) this.libPicked = this.libPicked.filter(p => !fresh.includes(p));
      else this.libPicked = this.libPicked.concat(fresh.filter(p => !picked.has(p)));
      this.libSync();
    }
    /* update the ticks, the group buttons and the Add bar without redrawing the list */
    libSync() {
      const lib = this.lib;
      if (!lib) return;
      this.libPicked = this.libPicked.filter(p => !lib.data || lib.byPath.has(p));   // songs removed from the folder
      const picked = new Set(this.libPicked), used = new Set(this.list.map(e => e.src)), n = this.libPicked.length;
      lib.ov.querySelectorAll(".gse-lib-pick[role=checkbox]").forEach(r => {
        const on = picked.has(r.dataset.path);
        r.classList.toggle("on", on); r.setAttribute("aria-checked", String(on));
      });
      lib.ov.querySelectorAll(".gse-lib-group").forEach(grp => {
        const btn = grp.querySelector("[data-lib=gall]");
        if (!btn) return;
        const fresh = [...grp.querySelectorAll(".gse-lib-pick")].map(r => r.dataset.path).filter(p => !used.has(p));
        btn.hidden = !fresh.length;
        btn.textContent = fresh.length && fresh.every(p => picked.has(p)) ? "☐ Untick all" : `☑ Tick all (${fresh.length})`;
      });
      const label = lib.ov.querySelector(".gse-lib-n"), add = lib.ov.querySelector("[data-lib=add]");
      if (label) { label.textContent = n ? `✓ ${n} song${n === 1 ? "" : "s"} ticked` : "No songs ticked yet"; label.classList.toggle("none", !n); }
      if (add) { add.disabled = !n; add.textContent = n ? `＋ Add ${n} song${n === 1 ? "" : "s"}` : "＋ Add"; }
    }
    addPicked() {
      const lib = this.lib;
      const items = this.libPicked.map(p => lib.byPath.get(p)).filter(Boolean);
      if (!items.length) return;
      const gk = this.groupKey, sel = lib.ov.querySelector(".gse-lib-group-sel");
      const group = gk ? (sel ? Number(sel.value) : this.cfg.groupField.options[0].value) : null;
      const added = items.map(({ s, g }) => ({ id: uid(), ...this.cfg.blank(group), ...this.libFields(s, g), src: s.path }));
      this.list.push(...added);
      // lyrics for these songs jump the queue, made in the order they were ticked
      const need = items.filter(({ s }) => !s.lyrics).map(({ s }) => s.path);
      if (this.cfg.makeLyrics && need.length) global.GSMedia.makeLyrics(need.reverse(), { front: true });
      this.libPicked = [];
      this.selId = added[0].id;
      const where = gk ? " to " + ((this.cfg.groupField.options.find(o => o.value === group) || {}).label || "the setlist") : "";
      this.closeLibrary();
      this.flushSave();
      this.renderList(); this.renderForm();
      const said = `Added ${added.length} song${added.length === 1 ? "" : "s"}${where}.`;
      this.note(said);
      // each new song starts on a line of its chorus (the lyrics were queued above)
      if (this.autoOn()) this.applyChorus(added).then(r => this.chorusNote(r, said + " "));
    }
    previewLib(path) {
      const lib = this.lib;
      if (!lib.audio) {
        lib.audio = new Audio();
        lib.audio.addEventListener("ended", () => { lib.playing = null; this.renderLibButtons(); });
      }
      if (lib.playing === path) { lib.audio.pause(); lib.playing = null; }
      else {
        if (this.player) this.player.pause();
        lib.audio.src = M.encodePath(path);
        lib.audio.play().catch(() => {});
        lib.playing = path;
      }
      this.renderLibButtons();
    }
    renderLibButtons() {
      if (!this.lib) return;
      this.lib.ov.querySelectorAll(".gse-lib-play").forEach(btn => { btn.textContent = btn.dataset.path === this.lib.playing ? "⏸" : "▶"; });
    }
    /* title / artist / year from the song's tags (the server reads them) */
    libFields(s, g) {
      const f = { title: s.title, artist: s.artist || "" };
      if (s.year && "year" in this.cfg.blank(null)) f.year = s.year;
      return f;
    }
    /* "🎵 Library" next to a song's audio: swap in a different file for that song */
    pickLib(s, g) {
      const e = this.sel;
      if (e) {
        const tags = this.libFields(s, g);
        e.src = s.path;
        delete e.srcName;
        for (const k in tags) if (!e[k]) e[k] = tags[k];
        if (this.cfg.makeLyrics && !s.lyrics) global.GSMedia.makeLyrics([s.path], { front: true });
      }
      this.closeLibrary();
      this.flushSave();
      this.renderList(); this.renderForm();
      if (e && this.autoOn() && !this.isPrepared(e)) this.applyChorus([e]).then(r => { if (r.ok.length || r.wait.length) this.chorusNote(r); });
    }
    closeLibrary() {
      if (!this.lib) return;
      if (this.lib.audio) { this.lib.audio.pause(); this.lib.audio.removeAttribute("src"); }
      this.lib.ov.remove();
      this.lib = null;
    }

    async upload() {
      const e = this.sel;
      const file = await M.pickFile(this.cfg.accept || "audio/*,video/*");
      if (!file || this.sel !== e) return;
      this.msg("Saving “" + file.name + "” in this browser…");
      try {
        const saved = await M.saveFile(file);
        e.src = saved.src;
        e.srcName = saved.name;
        if (!e.title) e.title = saved.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
        this.persist();
        this.renderForm();
        this.refreshItem(e);
      } catch (err) {
        this.msg(err.message || "Couldn't store the file.", "err");
      }
    }
    deleteSong() {
      const e = this.sel;
      if (!e || !confirm(`Delete “${e.title || "Untitled song"}” from the setlist?`)) return;
      const idx = this.list.indexOf(e);
      this.list.splice(idx, 1);
      if ((e.src || "").startsWith("idb:") && !this.list.some(x => x.src === e.src)) M.deleteFile(e.src.slice(4)).catch(() => {});
      const next = this.list[idx] || this.list[idx - 1];
      this.selId = next ? next.id : null;
      this.flushSave();
      this.renderList(); this.renderForm();
    }
    exportList() {
      if (this.saveTimer) this.flushSave();
      const data = { game: this.cfg.gameId, version: 1, exported: new Date().toISOString(), songs: this.list };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = this.cfg.seedUrl || "setlist.json";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      const uploads = this.list.filter(e => (e.src || "").startsWith("idb:")).length;
      this.note(`Exported ${this.list.length} song${this.list.length === 1 ? "" : "s"} to “${a.download}”. Put that file in the GameShows folder to load it on another computer.` +
        (uploads ? ` ${uploads} song${uploads === 1 ? " uses an uploaded file" : "s use uploaded files"}, which stay in this browser. To move those, copy the audio into the audio/ folder and type its path instead.` : ""));
    }
    async importList() {
      const f = await M.pickFile(".json,application/json");
      if (!f) return;
      try {
        const j = JSON.parse(await f.text());
        const arr = Array.isArray(j) ? j : j && j.songs;
        if (!Array.isArray(arr)) throw new Error("bad");
        if (j.game && j.game !== this.cfg.gameId) { this.note("That file is a setlist for a different game.", "err"); return; }
        let added = 0, updated = 0;
        arr.forEach(s => {
          if (!s || typeof s !== "object") return;
          const id = s.id || uid();
          const clean = { ...this.cfg.blank(this.groupKey ? s[this.groupKey] : null), ...s, id };
          const i = this.list.findIndex(x => x.id === id);
          if (i >= 0) { this.list[i] = clean; updated++; } else { this.list.push(clean); added++; }
        });
        if (!this.sel && this.list.length) this.selId = this.list[0].id;
        this.flushSave();
        this.renderList(); this.renderForm();
        this.note(`Imported: ${added} added, ${updated} updated.`);
      } catch (err) {
        this.note("That file isn't a valid setlist.", "err");
      }
    }
  }

  global.GSSetlist = {
    create: cfg => new SetlistEditor(cfg),
    words: s => String(s || "").trim().split(/\s+/).filter(Boolean),
  };
})(window);
