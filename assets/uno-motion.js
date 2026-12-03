/* Uno motion runtime v1 - the only JS the motion layer ships.
   No dependencies. Every helper checks reduced motion and the user's off switch first.
   API: UnoMotion.reveal(), .toast({text,tone,action,label,timeout}), .dialog(el,open), .count(el,to),
        .hold(el,onConfirm,{ms}), .flash(el), .reduced(), .pref('auto'|'off'), .refresh() */
(function () {
  'use strict';
  var root = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : {matches: false};

  function reduced() { return root.getAttribute('data-um-motion') === 'off' || mq.matches; }

  /* preference: stored per device, defaults to the system setting */
  try {
    var saved = localStorage.getItem('uno-motion');
    if (saved === 'off') root.setAttribute('data-um-motion', 'off');
  } catch (e) {}

  function pref(v) {
    if (v === 'off') { root.setAttribute('data-um-motion', 'off'); try { localStorage.setItem('uno-motion', 'off'); } catch (e) {} }
    else { root.removeAttribute('data-um-motion'); try { localStorage.removeItem('uno-motion'); } catch (e) {} }
  }

  /* ---------- reveal: one time per element, only when JS marked it ---------- */
  var io = null;
  function reveal(scope) {
    var els = (scope || document).querySelectorAll('.um-reveal');
    if (!('IntersectionObserver' in window) || reduced()) {
      for (var i = 0; i < els.length; i++) { els[i].setAttribute('data-um-ready', ''); els[i].classList.add('is-in'); }
      return;
    }
    if (!io) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    }
    var vh = window.innerHeight || document.documentElement.clientHeight;
    for (var j = 0; j < els.length; j++) {
      var el = els[j];
      if (el.getAttribute('data-um-ready') !== null) continue;
      el.setAttribute('data-um-ready', '');
      el.style.setProperty('--um-i', String(Math.min(j, 8)));
      /* already on screen at mount: reveal on the next frame, do not wait for the observer */
      var r = el.getBoundingClientRect();
      if (r.top < vh && r.bottom > 0) { el.classList.add('is-in'); continue; }
      io.observe(el);
    }
  }

  /* ---------- toasts: one stack per screen edge, three plain toasts max, action toasts never auto-retire ----------
     placement is 'bottom' unless a screen asks for 'top'. The till stacks from the top on the cart
     side, where the thumb and the checkout button live, so the stack has to be able to sit there. */
  var stacks = {};
  function ensureStack(place, mount) {
    /* a screen with its own container (and its own breakpoints) hands it in and keeps its rules */
    if (mount && mount.nodeType === 1) return mount;
    var key = place === 'top' ? 'top' : 'bottom';
    var host = stacks[key];
    if (host && document.body.contains(host)) return host;
    host = document.createElement('div');
    host.className = 'um-toasts';
    host.setAttribute('data-um-place', key);
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
    stacks[key] = host;
    return host;
  }
  function toast(o) {
    o = o || {};
    var host = ensureStack(o.placement, o.mount);
    /* at most three on screen at once. A fourth retires the oldest toast that carries no action,
       so an undo the cashier may still need is never pulled away - and a stack of nothing but
       action toasts is left alone rather than thinned. */
    function live() {
      return Array.prototype.filter.call(host.children, function (n) { return !n._gone; });
    }
    var shown = live();
    for (var i = 0; i < shown.length && live().length >= 3; i++) {
      if (!shown[i].hasAttribute('data-action')) drop(shown[i]);
    }
    var t = document.createElement('div');
    t.className = 'um-toast';
    if (o.tone) t.setAttribute('data-tone', o.tone);
    if (o.icon) {
      /* a tone glyph drawn by the runtime: screens that already show a check or an alert on a
         toast keep it, without any screen handing markup to the layer */
      var glyph = { ok: 'M3 8.5l3.2 3.2L13 5', bad: 'M8 4v5.5M8 12.2v.1', warn: 'M8 4v5.5M8 12.2v.1' };
      var ico = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      ico.setAttribute('viewBox', '0 0 16 16');
      ico.setAttribute('width', '16'); ico.setAttribute('height', '16');
      ico.setAttribute('aria-hidden', 'true');
      var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', glyph[o.tone] || glyph.warn);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.7');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      ico.appendChild(path);
      t.appendChild(ico);
    }
    var span = document.createElement('span');
    span.textContent = o.text || '';
    t.appendChild(span);
    if (o.action) {
      t.setAttribute('data-action', '1');
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = o.label || 'تراجع';
      b.addEventListener('click', function () { drop(t); if (o.action) o.action(); });
      t.appendChild(b);
    }
    host.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('is-in'); });
    if (!o.action) {
      var life = typeof o.timeout === 'number' ? o.timeout : 4000;
      t._timer = setTimeout(function () { drop(t); }, life);
    }
    return t;
  }
  function drop(t) {
    if (!t || t._gone) return;
    t._gone = true;
    clearTimeout(t._timer);
    t.classList.remove('is-in');
    t.classList.add('is-out');
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, reduced() ? 20 : 200);
  }

  /* ---------- dialog / sheet / drawer: focus in, focus trap, focus back ---------- */
  var openStack = [];
  function focusables(el) {
    return Array.prototype.filter.call(
      el.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'),
      function (n) { return n.offsetWidth || n.offsetHeight || n.getClientRects().length; });
  }
  function dialog(el, open, opts) {
    if (!el) return;
    opts = opts || {};
    var scrim = el._umScrim;
    if (open) {
      if (el.classList.contains('is-in')) return;
      el._umReturn = document.activeElement;
      if (opts.scrim !== false) {
        scrim = document.createElement('div');
        scrim.className = 'um-scrim';
        document.body.appendChild(scrim);
        el._umScrim = scrim;
        requestAnimationFrame(function () { scrim.classList.add('is-in'); });
        scrim.addEventListener('click', function () { if (opts.dismiss !== false) dialog(el, false); });
      }
      el.hidden = false;
      el.setAttribute('role', el.getAttribute('role') || 'dialog');
      el.setAttribute('aria-modal', 'true');
      requestAnimationFrame(function () { el.classList.add('is-in'); });
      var f = focusables(el);
      (f[0] || el).focus({ preventScroll: true });
      openStack.push(el);
      el._umKey = function (ev) {
        if (ev.key === 'Escape' && opts.dismiss !== false) { dialog(el, false); return; }
        if (ev.key !== 'Tab') return;
        var list = focusables(el);
        if (!list.length) return;
        var first = list[0], last = list[list.length - 1];
        if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
        else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
      };
      document.addEventListener('keydown', el._umKey);
    } else {
      el.classList.remove('is-in');
      if (el._umKey) document.removeEventListener('keydown', el._umKey);
      var s = el._umScrim;
      if (s) {
        s.classList.remove('is-in');
        setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, reduced() ? 20 : 300);
        el._umScrim = null;
      }
      setTimeout(function () { el.hidden = true; }, reduced() ? 0 : 300);
      var back = el._umReturn;
      if (back && back.focus) back.focus({ preventScroll: true });
      openStack = openStack.filter(function (x) { return x !== el; });
    }
  }

  /* ---------- count-up: final value is in the DOM, aria untouched ---------- */
  var fmt = new Intl.NumberFormat('en-US');
  function count(el, to, opts) {
    if (!el) return;
    opts = opts || {};
    var from = parseFloat(String(el.getAttribute('data-um-from') || el.textContent).replace(/[^0-9.-]/g, '')) || 0;
    var end = typeof to === 'number' ? to : parseFloat(String(to).replace(/[^0-9.-]/g, '')) || 0;
    var suffix = opts.suffix || '';
    var dur = reduced() ? 0 : (opts.ms || 500);
    if (!dur) { el.textContent = fmt.format(end) + suffix; return; }
    var t0 = 0;
    function step(ts) {
      if (!t0) t0 = ts;
      var p = Math.min(1, (ts - t0) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt.format(Math.round(from + (end - from) * eased)) + suffix;
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  /* ---------- hold to confirm ---------- */
  function hold(el, onConfirm, opts) {
    if (!el || el._umHold) return;
    el._umHold = true;
    opts = opts || {};
    var ms = opts.ms || 900;
    var fill = el.querySelector('.um-hold-fill');
    var status = el.querySelector('.um-hold-status');
    var raf = null, t0 = 0, done = false;
    function paint(p) { el.style.setProperty('--um-hold', String(p)); if (fill) fill.style.width = (p * 100) + '%'; }
    function start() {
      if (done) return;
      el.setAttribute('data-um-holding', 'true');
      if (status) status.textContent = opts.hint || 'استمر بالضغط…';
      t0 = 0;
      function step(ts) {
        if (!t0) t0 = ts;
        var p = Math.min(1, (ts - t0) / ms);
        paint(p);
        if (p >= 1) { done = true; stop(true); if (onConfirm) onConfirm(); return; }
        raf = requestAnimationFrame(step);
      }
      raf = requestAnimationFrame(step);
    }
    function stop(complete) {
      if (raf) cancelAnimationFrame(raf);
      raf = null;
      el.removeAttribute('data-um-holding');
      if (!complete) { paint(0); if (status) status.textContent = opts.idle || ''; }
      else if (status) status.textContent = opts.done || 'تم';
    }
    el.addEventListener('pointerdown', function (e) { if (e.button === 0 || e.pointerType !== 'mouse') start(); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (t) { el.addEventListener(t, function () { if (!done) stop(false); }); });
    el.addEventListener('keydown', function (e) { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start(); } });
    el.addEventListener('keyup', function (e) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!done) stop(false); } });
    el.addEventListener('click', function (e) { if (!done) e.preventDefault(); });
  }

  function flash(el) {
    if (!el) return;
    el.classList.remove('um-flash');
    void el.offsetWidth;
    el.classList.add('um-flash');
  }

  /* ---------- legacy adapter: the admin dashboard count-up this file replaces ----------
     admin.html loaded a 21-line assets/uno-motion.js that counted up .kpi b and .hr b inside #main.
     That behaviour lives here now, unchanged in effect: same selectors, same 650ms ease-out, same
     guarantee that the final text is exactly the original text (prefix, suffix, commas, decimals). */
  var kpiSeen = {};
  function kpiParse(t) {
    var m = t.match(/^(\D*?)(\d[\d,]*)(\.\d+)?(\D*)$/);
    if (!m) return null;
    var dec = m[3] ? m[3].length - 1 : 0;
    var n = parseFloat(m[2].replace(/,/g, '') + (m[3] || ''));
    if (!isFinite(n) || n <= 0) return null;
    return { pre: m[1], n: n, dec: dec, suf: m[4], comma: m[2].indexOf(',') > -1 };
  }
  function kpiFmt(p, v) {
    var s = v.toFixed(p.dec);
    if (p.comma) { var a = s.split('.'); a[0] = a[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); s = a.join('.'); }
    return p.pre + s + p.suf;
  }
  function kpiRun(el) {
    if (el.__umCnt) return;
    var key = (el.parentNode && el.parentNode.className || '') + '|' +
      (el.previousElementSibling ? el.previousElementSibling.textContent : '') + '|' + el.textContent;
    if (kpiSeen[key]) return;
    kpiSeen[key] = 1;
    var node = null;
    for (var i = 0; i < el.childNodes.length; i++) {
      if (el.childNodes[i].nodeType === 3 && el.childNodes[i].nodeValue.trim()) { node = el.childNodes[i]; break; }
    }
    if (!node) return;
    var orig = node.nodeValue, p = kpiParse(orig.trim());
    if (!p) return;
    var lead = orig.match(/^\s*/)[0], trail = orig.match(/\s*$/)[0];
    el.__umCnt = 'running';
    if (reduced()) { el.__umCnt = el.textContent; return; }
    var t0 = null, dur = 650;
    function step(ts) {
      if (t0 === null) t0 = ts;
      var k = Math.min(1, (ts - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      node.nodeValue = k < 1 ? lead + kpiFmt(p, p.n * e) + trail : orig;
      if (k < 1) requestAnimationFrame(step); else { el.__umCnt = el.textContent; }
    }
    requestAnimationFrame(step);
  }
  function kpiScan(root) {
    if (!root || !root.querySelectorAll) return;
    var els = root.querySelectorAll('.kpi b,.hr b');
    for (var i = 0; i < els.length; i++) kpiRun(els[i]);
  }
  var kpiQueued = false;
  function kpiWatch() {
    if (!window.MutationObserver) return;
    new MutationObserver(function () {
      if (kpiQueued) return;
      kpiQueued = true;
      requestAnimationFrame(function () { kpiQueued = false; kpiScan(document.getElementById('main')); });
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  function refresh() {
    reveal();
    kpiScan(document.getElementById('main'));
    kpiWatch();
    document.querySelectorAll('[data-um-count]').forEach(function (el) { count(el, el.getAttribute('data-um-count')); });
    document.querySelectorAll('[data-um-dialog-open]').forEach(function (b) {
      b.addEventListener('click', function () { var t = document.querySelector(b.getAttribute('data-um-dialog-open')); if (t) dialog(t, true); });
    });
    document.querySelectorAll('[data-um-dialog-close]').forEach(function (b) {
      b.addEventListener('click', function () { var t = b.closest('.um-dialog,.um-sheet,.um-drawer'); if (t) dialog(t, false); });
    });
  }

  if (mq.addEventListener) mq.addEventListener('change', function () { if (reduced()) document.querySelectorAll('.um-reveal').forEach(function (e) { e.classList.add('is-in'); }); });

  window.UnoMotion = { reveal: reveal, toast: toast, dialog: dialog, count: count, hold: hold, flash: flash, reduced: reduced, pref: pref, refresh: refresh };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh);
  else refresh();
})();
