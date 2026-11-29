/* pos-theme v1: keep the sign-in theme (uno-theme) through sign-in. Runs before pos.js reads its own prefs.
   Only writes the theme field of the till prefs; the till's own toggle still works and is mirrored back to uno-theme. */
(function () {
  var PK = "uno.pos.prefs.v1", UK = "uno-theme";
  function rd(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function wr(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function sync(t) {
    if (t !== "dark" && t !== "light") return;
    var raw = rd(PK), o = null;
    try { o = raw ? JSON.parse(raw) : null; } catch (e) { o = null; }
    if (!o) { wr(PK, JSON.stringify({ theme: t, orbit: 1 })); return; }
    if (o.theme !== t) { o.theme = t; wr(PK, JSON.stringify(o)); }
  }
  sync(rd(UK));
  document.addEventListener("uno-theme", function (e) { var t = e && e.detail && e.detail.theme; sync(t); });
  document.addEventListener("click", function (e) {
    var b = e.target && e.target.closest && e.target.closest("[data-act=theme]");
    if (!b) return;
    setTimeout(function () { var t = document.documentElement.getAttribute("data-theme"); if (t === "dark" || t === "light") wr(UK, t); }, 50);
  }, true);
})();
