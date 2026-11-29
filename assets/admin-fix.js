/* admin-fix.js: additive. Keeps the header title filled and adds the full logo to the sidebar footer. No data access. */
(function () {
  'use strict';
  function $(s) { return document.querySelector(s); }
  function fixTitle() {
    var t = $('#ttl'); if (!t || t.textContent.trim()) return;
    var on = $('#sb .ni.on, #sb .on'), h = $('#main h2, #main h1, #main legend');
    var s = (on && ((on.firstChild && on.firstChild.nodeType === 3 && on.firstChild.textContent.trim()) || on.textContent) || (h && h.textContent) || '').replace(/\s+/g, ' ').trim();
    if (s) t.textContent = s;
  }
  function logo() {
    var f = $('#sb .sbf'); if (!f || f.querySelector('.u-sbl')) return;
    var d = document.createElement('div'); d.className = 'u-sbl';
    var i = document.createElement('img'); i.src = 'assets/logo-uno-technology.png'; i.alt = ''; i.width = 83; i.height = 34;
    d.appendChild(i); f.appendChild(d);
  }
  function run() { fixTitle(); logo(); }
  function init() {
    run();
    var n = 0, t = setInterval(function () { run(); if (++n > 40) clearInterval(t); }, 500);
    try { new MutationObserver(function () { fixTitle(); }).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
/* v3: Uno icon in the phone header (additive) */
(function(){function m(){var t=document.querySelector("header.top");if(!t||t.querySelector(".afx-mark"))return;var i=document.createElement("img");i.className="afx-mark";i.alt="";i.src="assets/logo-circle.png";var h=t.querySelector("#hb");t.insertBefore(i,h?h.nextSibling:t.firstChild)}
new MutationObserver(m).observe(document.documentElement,{childList:true,subtree:true});m()})();
