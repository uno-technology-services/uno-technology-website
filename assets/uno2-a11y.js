/* uno2-a11y: small additive enhancer for POS, ERP, staff and auth prototypes. No data, no network, no eval.
   1) skip link first in the page, 2) a main landmark where the page has none, 3) a one-language document title,
   4) the erp2 sidebar nav is taller than a 900px desktop window, so the active item can sit below the fold;
      keep it inside the nav's own visible scroll area after every render. */
(function () {
  'use strict';
  var lang = function () { return document.documentElement.lang === 'en' ? 'en' : 'ar'; };
  function skip() {
    if (document.querySelector('a.uno-skip')) return;
    var a = document.createElement('a'); a.className = 'uno-skip'; a.href = '#main';
    a.textContent = lang() === 'en' ? 'Skip to content' : 'انتقل إلى المحتوى';
    document.body.insertBefore(a, document.body.firstChild);
  }
  function main() {
    var m = document.querySelector('main, [role=main]');
    if (!m) {
      var t = document.querySelector('.u-main');
      if (t) { t.setAttribute('role', 'main'); m = t; }
      else {
        var sa = document.querySelector('.sa');
        if (sa) {
          var w = document.createElement('main'); w.style.display = 'contents'; var h = sa.querySelector('header.sa-top'), n = sa.querySelector('nav.sa-nav');
          var cur = h ? h.nextSibling : sa.firstChild, nodes = [];
          while (cur && cur !== n) { nodes.push(cur); cur = cur.nextSibling; }
          sa.insertBefore(w, n || null); nodes.forEach(function (x) { w.appendChild(x); }); m = w;
        }
      }
    }
    if (m && !m.id) m.id = 'main';
    if (m && m.id === 'main') m.setAttribute('tabindex', '-1');
    var a = document.querySelector('a.uno-skip'); if (a && m && m.id) a.setAttribute('href', '#' + m.id);
  }
  function title() {
    var t = document.title || '', parts = t.split(/\s[·|—-]\s/);
    if (parts.length > 1) { var ar = /[\u0600-\u06FF]/; var pick = parts.filter(function (p) { return lang() === 'ar' ? ar.test(p) : !ar.test(p); })[0]; if (pick && pick !== t) document.title = pick; }
  }
  function navOn() {
    var nav = document.querySelector('.u-nav'), on = nav && nav.querySelector('a.is-on');
    if (!on || !on.scrollIntoView) return;
    /* only the desktop sidebar, which is a vertical scroller: the mobile nav is a horizontal snap carousel
       whose clipped edge items are by design, and auto-scrolling it pushes a link past the right screen edge */
    try { if (getComputedStyle(nav).flexDirection !== 'column') return; } catch (e) { return; }
    try { on.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { on.scrollIntoView(); }
  }
  /* a field whose only name is its placeholder, or a glyph-only button, is invisible to a screen
     reader: copy the placeholder into aria-label, and name the known icon buttons by their ids */
  function names() {
    document.querySelectorAll('input,select,textarea').forEach(function (el) {
      if (el.type === 'hidden' || el.type === 'file') return;
      if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) return;
      if (el.id && document.querySelector('label[for="' + el.id + '"]')) return;
      if (el.closest('label')) return;
      var ph = el.getAttribute('placeholder');
      if (ph) el.setAttribute('aria-label', ph);
    });
    var map = { partQty: ['الكمية', 'Quantity'], partAdd: ['إضافة القطعة', 'Add part'] };
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.setAttribute('aria-label', lang() === 'en' ? map[id][1] : map[id][0]);
    });
  }
  function run() { skip(); main(); title(); navOn(); names(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(run, 0); }); else setTimeout(run, 0);
  window.addEventListener('load', function () { run(); try { new MutationObserver(function () { var a = document.querySelector('a.uno-skip'); if (a) a.textContent = lang() === 'en' ? 'Skip to content' : 'انتقل إلى المحتوى'; title(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] }); } catch (e) {} });
  /* The erp2 pages rebuild the whole shell on every render (language, theme, row pick), which resets the nav's
     scroll position; without this the active item falls back below the fold on shorter desktop windows. */
  var navQ = false;
  try {
    new MutationObserver(function () {
      if (navQ || !document.querySelector('.u-nav a.is-on')) return;
      navQ = true; setTimeout(function () { navQ = false; navOn(); }, 50);
    }).observe(document.body, { childList: true, subtree: true });
    /* late i18n passes set placeholders after load; pick them up as labels when they land */
    new MutationObserver(function () { names(); }).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['placeholder'] });
  } catch (e) {}
})();
