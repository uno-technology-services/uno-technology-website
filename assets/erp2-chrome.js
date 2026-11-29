/* ==========================================================================
   UNO ERP — erp2-chrome.js
   Brand marks in the shell. The kernel draws its rail tile and sidebar head as
   text, so this swaps in the official Uno mark (assets/logo-circle.png, the
   real file, untouched) without editing the kernel. It re-applies after every
   shell re-render, which is what theme and language switches do.
   ========================================================================== */
(function () {
  'use strict';
  var U = window.UnoERP;
  if (!U || !U.__kernel) return;

  var MARK = 'assets/logo-circle.png';
  var pending = false;

  function makeImg(size, cls) {
    var img = document.createElement('img');
    img.src = MARK;
    img.alt = '';
    img.className = cls;
    img.width = size; img.height = size;
    img.decoding = 'async';
    return img;
  }

  function patch() {
    pending = false;
    var root = document.querySelector('.uerp');
    if (!root) return;

    var tile = root.querySelector('.rail .logo');
    if (tile && !tile.querySelector('img')) {
      tile.textContent = '';
      tile.appendChild(makeImg(30, 'u2-mark-rail'));
      tile.removeAttribute('aria-hidden');
      tile.setAttribute('role', 'img');
      tile.setAttribute('aria-label', 'Uno');
      tile.classList.add('is-marked');
    }

    var head = root.querySelector('.side-head');
    if (head && !head.querySelector('.u2-side-mark')) {
      var box = document.createElement('span');
      box.className = 'u2-side-mark';
      box.appendChild(makeImg(26, 'u2-mark-side'));
      head.insertBefore(box, head.firstChild);
    }
    /* the kernel prints the same company name twice (name + subtitle); make the
       subtitle the other language so the head reads as a bilingual lockup */
    if (head) {
      var nm = head.querySelector('.brand-name'), sub = head.querySelector('.brand-sub');
      if (nm && sub && sub.textContent.trim() === nm.textContent.trim()) {
        var other = U.state.lang === 'ar' ? 'Uno Technology Services' : 'أونو للخدمات التكنولوجية';
        if (sub.textContent.trim() !== other) {
          sub.textContent = other;
          sub.setAttribute('lang', U.state.lang === 'ar' ? 'en' : 'ar');
        }
      }
    }
  }

  function schedule() {
    if (pending) return;
    pending = true;
    (window.requestAnimationFrame || window.setTimeout)(patch, 0);
  }

  function start() {
    patch();
    var host = document.getElementById('erp-host') || document.body;
    try {
      new MutationObserver(schedule).observe(host, { childList: true, subtree: true });
    } catch (e) { console.warn('[UnoERP chrome]', e); }
    window.addEventListener('hashchange', schedule);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
