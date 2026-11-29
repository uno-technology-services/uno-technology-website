/* uno2-prefs.js: single preference store for every Uno app (till, ERP/CRM, staff, auth).
   Canonical keys: uno-lang (ar|en), uno-theme (light|dark), uno-branch (id), uno-density (comfortable|compact).
   Migrates once from the old stores and keeps mirroring to them so existing apps keep working
   until each app reads UnoPrefs directly:
     uno-erp-v1:prefs  {lang,theme,density,branchId}
     uno_sprefs        {lang,theme,sound}
     uno.pos.prefs.v1  {lang,theme,orbit,density}
   Load this file FIRST, before the app script. No network. */
(function (G) {
  'use strict';
  if (G.UnoPrefs) return;
  var K = { lang: 'uno-lang', theme: 'uno-theme', branch: 'uno-branch', density: 'uno-density' };
  var OLD = { erp: 'uno-erp-v1:prefs', staff: 'uno_sprefs', pos: 'uno.pos.prefs.v1' };
  var SA = { lang: 'uno_sa_lang', theme: 'uno_sa_theme' }; /* staff app (app.html) legacy keys, migrated read-only */
  var OK = { lang: ['ar', 'en'], theme: ['light', 'dark'], density: ['comfortable', 'compact'] };
  var ls; try { ls = G.localStorage; ls.getItem('x'); } catch (e) { ls = null; }
  var mem = {};
  function rd(k) { try { return ls ? ls.getItem(k) : (mem[k] || null); } catch (e) { return null; } }
  function wr(k, v) { try { if (ls) ls.setItem(k, v); else mem[k] = v; } catch (e) {} }
  function js(k) { try { return JSON.parse(rd(k) || 'null') || null; } catch (e) { return null; } }
  function valid(n, v) { return v != null && v !== '' && (!OK[n] || OK[n].indexOf(v) >= 0); }

  function migrate() {
    if (rd('uno-prefs-migrated') === '1') return;
    var erp = js(OLD.erp) || {}, st = js(OLD.staff) || {}, pos = js(OLD.pos) || {};
    /* priority: canonical already set > erp > staff > pos; staff theme "auto" is ignored */
    ['lang', 'theme', 'density'].forEach(function (n) {
      if (valid(n, rd(K[n]))) return;
      var c = [erp[n], st[n], pos[n], SA[n] ? rd(SA[n]) : null].filter(function (v) { return valid(n, v); })[0];
      if (c) wr(K[n], c);
    });
    if (!rd(K.branch) && erp.branchId) wr(K.branch, String(erp.branchId));
    wr('uno-prefs-migrated', '1');
  }

  function mirror(n, v) {
    function patch(key, map) { var o = js(key); if (!o) return; if (map(o)) wr(key, JSON.stringify(o)); }
    if (n === 'lang' || n === 'theme' || n === 'density') {
      patch(OLD.erp, function (o) { o[n] = v; return 1; });
      patch(OLD.pos, function (o) { o[n] = v; return 1; });
      if (n !== 'density') patch(OLD.staff, function (o) { o[n] = v; return 1; });
    }
    if (n === 'branch') patch(OLD.erp, function (o) { o.branchId = v; return 1; });
  }

  function apply() {
    var d = G.document && G.document.documentElement; if (!d) return;
    var l = P.get('lang'), t = P.get('theme');
    d.setAttribute('lang', l); d.setAttribute('dir', l === 'ar' ? 'rtl' : 'ltr');
    if (t) d.setAttribute('data-theme', t);
    else d.removeAttribute('data-theme');
  }

  var subs = [];
  var P = {
    keys: K,
    get: function (n) {
      var v = rd(K[n]);
      if (n === 'lang') return valid(n, v) ? v : 'ar';
      if (n === 'theme') {
        if (valid(n, v)) return v;
        return 'light'; /* light is the product default; no OS guess */
      }
      if (n === 'density') return valid(n, v) ? v : 'comfortable';
      return v || '';
    },
    set: function (n, v) {
      if (!K[n] || (OK[n] && OK[n].indexOf(v) < 0)) return false;
      wr(K[n], String(v)); mirror(n, v); apply();
      try { G.document.dispatchEvent(new G.CustomEvent('uno-' + n, { detail: v })); G.document.dispatchEvent(new G.CustomEvent('uno-prefs', { detail: { name: n, value: v } })); } catch (e) {}
      subs.forEach(function (f) { try { f(n, v); } catch (e) {} });
      return true;
    },
    toggle: function (n) { return P.set(n, n === 'lang' ? (P.get('lang') === 'ar' ? 'en' : 'ar') : (P.get('theme') === 'dark' ? 'light' : 'dark')); },
    on: function (f) { subs.push(f); },
    t: function (ar, en) { return P.get('lang') === 'ar' ? ar : en; },
    apply: apply
  };
  migrate();
  if (G.addEventListener) G.addEventListener('storage', function (e) {
    for (var n in K) if (e.key === K[n]) { apply(); subs.forEach(function (f) { try { f(n, P.get(n)); } catch (x) {} }); }
  });
  G.UnoPrefs = P;
  apply();
})(window);
