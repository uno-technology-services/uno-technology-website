/* uno2-a11y: small additive enhancer for POS, ERP, staff and auth prototypes. No data, no network, no eval.
   1) skip link first in the page, 2) a main landmark where the page has none, 3) a one-language document title. */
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
  function run() { skip(); main(); title(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(run, 0); }); else setTimeout(run, 0);
  window.addEventListener('load', function () { run(); try { new MutationObserver(function () { var a = document.querySelector('a.uno-skip'); if (a) a.textContent = lang() === 'en' ? 'Skip to content' : 'انتقل إلى المحتوى'; title(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] }); } catch (e) {} });
})();
