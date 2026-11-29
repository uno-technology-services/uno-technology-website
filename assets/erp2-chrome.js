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

    /* phones and tablets hide the rail, so the header carries the mark there */
    var top = root.querySelector('.topbar');
    var narrow = window.matchMedia && window.matchMedia('(max-width:1023px)').matches;
    var existing = top && top.querySelector('.u2-mark-top');
    if (top && narrow && !existing) {
      var ti = top.querySelector('.topbar-title');
      if (ti) top.insertBefore(makeImg(22, 'u2-mark-top'), ti);
    } else if (existing && !narrow) {
      existing.remove();
    }

    /* the header belongs to the brand on small screens: the user tile moves
       down into the drawer, which is where the menu already lives */
    var who = root.querySelector('.topbar .who');
    var side = root.querySelector('.side');
    if (side) {
      var sideWho = side.querySelector('.u2-who-side');
      if (narrow && who) {
        var initial = (who.querySelector('.avatar') || {}).textContent || '';
        var nm2 = (who.querySelector('.who-t') || {}).textContent || '';
        var role = (who.querySelector('.who-s') || {}).textContent || '';
        if (!sideWho) {
          sideWho = document.createElement('div');
          sideWho.className = 'u2-who-side';
          sideWho.innerHTML = '<span class="u2-av"></span><span class="u2-who-txt">' +
            '<span class="u2-who-t"></span><span class="u2-who-s"></span></span>';
          var foot = side.querySelector('.side-foot');
          side.insertBefore(sideWho, foot || null);
        }
        sideWho.querySelector('.u2-av').textContent = initial.trim();
        sideWho.querySelector('.u2-who-t').textContent = nm2.trim();
        sideWho.querySelector('.u2-who-s').textContent = role.trim();
      } else if (!narrow && sideWho) {
        sideWho.remove();
      }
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
    window.addEventListener('resize', schedule);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
