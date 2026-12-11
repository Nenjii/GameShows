/* Keeps every Game Shows page on http://localhost:8765, the address the
   launcher opens. Load it first in <head>.

   - Opened by double-clicking the HTML file (file://)? If the launcher is
     running, jump to the same page on localhost.
   - Opened at the old address http://127.0.0.1:8765? Move to localhost.
   Browsers keep saved data separately per address, so saved setlists and
   settings (localStorage keys starting with "gs.") are carried along. */
(function () {
  "use strict";
  var PORT = 8765, PREFIX = "gs.", MOVE = "#gs-move=";
  var loc = window.location;

  function savedData() {
    var data = {}, n = 0;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(PREFIX) === 0) { data[k] = localStorage.getItem(k); n++; }
      }
    } catch (e) {}
    return n ? MOVE + encodeURIComponent(JSON.stringify(data)) : "";
  }
  function goTo(base, page) { loc.replace(base + page + loc.search + (savedData() || loc.hash)); }

  if (loc.protocol === "file:") {
    var page = loc.pathname.split("/").pop() || "index.html";
    var base = "http://localhost:" + PORT + "/";
    var probe = document.createElement("script");          // a script tag can reach the server from file://
    probe.src = base + "api/ping.js?" + Date.now();
    probe.onload = function () { goTo(base, page); };
    probe.onerror = function () { probe.remove(); };          // not running: the page shows how to start it
    document.head.appendChild(probe);
    return;
  }

  if (loc.hostname === "127.0.0.1" || loc.hostname === "[::1]") {
    goTo(loc.protocol + "//localhost:" + loc.port, loc.pathname);
    return;
  }

  if (loc.hash.indexOf(MOVE) === 0) {                         // arrived with data from the old address
    try {
      var moved = JSON.parse(decodeURIComponent(loc.hash.slice(MOVE.length)));
      Object.keys(moved).forEach(function (k) {
        if (k.indexOf(PREFIX) === 0 && localStorage.getItem(k) === null) localStorage.setItem(k, moved[k]);
      });
    } catch (e) {}
    history.replaceState(null, "", loc.pathname + loc.search);
  }
})();
