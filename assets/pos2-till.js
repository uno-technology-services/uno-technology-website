/* ==========================================================================
   UNO POS — pos2-till.js  (v1)
   Presentation helpers for pos2-till.css. Read-only with respect to data:
   it never calls an RPC, never writes a table and never mutates the cart.
   - paints a per-tile pastel thumb (deterministic, no product images needed)
   - adds a compact shift KPI strip above the grid (hidden when no shift)
   - pointer spotlight on tiles, honouring reduced-motion
   Loaded after pos.js. Safe to remove: the app runs unchanged without it.
   ========================================================================== */
(function () {
  'use strict';

  var THUMBS = ['--p2-thumb-1', '--p2-thumb-2', '--p2-thumb-3', '--p2-thumb-4', '--p2-thumb-5'];
  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  /* pos.js declares state/money/cur/shiftSales at the top level of a classic
     script, so the same names resolve here. typeof guards keep this safe if
     any of them ever disappears. */
  function posState() {
    /* no local named `state` here, so this resolves to pos.js's binding */
    try { return (typeof state !== 'undefined' && state && state.shift !== undefined) ? state : null; }
    catch (e) { return null; }
  }
  function fn(name) {
    try {
      if (name === 'money' && typeof money === 'function') return money;
      if (name === 'cur' && typeof cur === 'function') return cur;
      if (name === 'shiftSales' && typeof shiftSales === 'function') return shiftSales;
    } catch (e) {}
    return null;
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------------------------------------------------- tile thumbnails */
  function paintTiles() {
    var grid = document.getElementById('grid');
    if (!grid) return;
    var tiles = grid.querySelectorAll('.tile');
    for (var i = 0; i < tiles.length; i++) {
      var t = tiles[i];
      var id = t.getAttribute('data-id') || '';
      /* real product image, when the catalog carries one, fills the tile. Runs on every tick,
         independent of the paint-once guard below: the catalog can land after the first paint, and a
         retry costs nothing until the photo is on the tile. Swap only after the photo really loads:
         a photo the device has not cached (offline, first view) keeps the painted fallback -
         pastel thumb + category icon - instead of a blank tile. The IIFE pins each tile's own mono
         and url: the loop's vars are function-scoped and shared, so without it every async load
         would land on the last tile in the grid. */
      try {
        var prod = (posState() && posState().products || []).filter(function (x) { return x.id === id; })[0];
        var img = prod && (prod.image || prod.img || prod.photo || prod.photo_url || prod.thumb);
        var mono = t.querySelector('.mono');
        if (img && mono && !mono.classList.contains('has-img') && t.dataset.p2img !== String(img)) {
          t.dataset.p2img = String(img);
          (function (monoEl, tileEl, url) {
            var pre = new Image();
            pre.onload = function () { monoEl.classList.add('has-img'); monoEl.style.backgroundImage = 'url("' + url + '")'; monoEl.textContent = ''; };
            pre.onerror = function () { delete tileEl.dataset.p2img; };
            pre.src = url;
          })(mono, t, String(img).replace(/"/g, ''));
        }
      } catch (e) {}
      if (t.dataset.p2painted === '1') continue;
      var key = 0;
      for (var k = 0; k < id.length; k++) key = (key * 31 + id.charCodeAt(k)) % 997;
      t.style.setProperty('--p2-thumb', 'var(' + THUMBS[key % THUMBS.length] + ')');
      t.dataset.p2painted = '1';
      if (!reduce) {
        t.addEventListener('pointermove', function (ev) {
          var r = this.getBoundingClientRect();
          this.style.setProperty('--mx', ((ev.clientX - r.left) / r.width * 100) + '%');
          this.style.setProperty('--my', ((ev.clientY - r.top) / r.height * 100) + '%');
        });
      }
    }
  }

  /* --------------------------------------------------------- KPI strip */
  var NF = null;
  try { NF = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); } catch (e) {}
  function fmt(n) {
    var v = Number(n || 0) / 100;
    if (NF) return NF.format(v);
    return (Math.round(v * 100) / 100).toFixed(2);
  }
  function cur() {
    var c = fn('cur');
    try { if (c) return c(); } catch (e) {}
    return (document.documentElement.lang === 'en') ? 'EGP' : 'ج.م';
  }
  function sales() {
    var f = fn('shiftSales');
    try { if (f) return f(); } catch (e) {}
    return null;
  }

  function spark(series) {
    if (!series || series.length < 2) return '';
    var w = 74, h = 26, max = Math.max.apply(null, series.concat([1]));
    var pts = series.map(function (v0, i) {
      var v = Number(v0) || 0;
      var x = (i / (series.length - 1)) * w;
      var y = h - Math.max(2, (v / max) * (h - 3));
      return x.toFixed(1) + ',' + y.toFixed(1);
    });
    var area = '0,' + h + ' ' + pts.join(' ') + ' ' + w + ',' + h;
    return '<svg class="k2-spark" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true">' +
      '<path class="fill" d="M' + area.replace(/ /g, ' L') + ' Z"/>' +
      '<path d="M' + pts.join(' L') + '"/></svg>';
  }

  function kpiHost() {
    var stage = document.querySelector('.stage');
    if (!stage) return null;
    var host = stage.querySelector('.pos2-kpis');
    if (!host) {
      host = document.createElement('div');
      host.className = 'pos2-kpis';
      host.setAttribute('aria-label', 'Shift summary');
      var head = stage.querySelector('.grid-head');
      if (head && head.nextSibling) stage.insertBefore(host, head.nextSibling);
      else stage.appendChild(host);
    }
    return host;
  }

  function renderKpis() {
    var host = kpiHost();
    if (!host) return;
    var s = posState();
    var sum = sales();
    if (!s || !s.shift || !sum) { host.hidden = true; return; }
    host.hidden = false;

    var avg = sum.count ? Math.round(sum.gross / sum.count) : 0;
    var discPct = sum.gross ? (sum.discount / sum.gross) * 100 : 0;

    var sid = s.shift.id;
    var inv = (s.invoices || []).filter(function (i) { return i.shift_id === sid && i.status !== 'voided'; });
    var series = inv.slice(-10).map(function (i) { return i.total; });

    var ar = (s.lang || 'ar') !== 'en';
    var cards = [
      { l: ar ? 'مبيعات الوردية' : 'Shift sales', v: fmt(sum.net), u: cur(),
        d: ar ? '+' + sum.count + ' فاتورة' : '+' + sum.count + (sum.count === 1 ? ' invoice' : ' invoices'), flat: false, spark: series },
      { l: ar ? 'الفواتير' : 'Invoices', v: String(sum.count), u: '',
        d: sum.refunds ? (ar ? 'مرتجع ' + fmt(sum.refunds) : 'Returns ' + fmt(sum.refunds)) : (ar ? 'لا مرتجعات' : 'No returns'), flat: !sum.refunds },
      { l: ar ? 'متوسط الفاتورة' : 'Average ticket', v: fmt(avg), u: cur(), d: ar ? 'لكل فاتورة' : 'per invoice', flat: true },
      { l: ar ? 'الخصم' : 'Discount', v: discPct.toFixed(2) + '%', u: '', d: fmt(sum.discount) + ' ' + cur(), flat: true }
    ];

    host.innerHTML = cards.map(function (c) {
      return '<div class="k2"><span class="k2-l">' + esc(c.l) + '</span>' +
        '<span class="k2-v">' + esc(c.v) + (c.u ? '<i>' + esc(c.u) + '</i>' : '') + '</span>' +
        '<span class="k2-d' + (c.flat ? ' is-flat' : '') + '">' + esc(c.d) + '</span>' +
        (c.spark ? spark(c.spark) : '') + '</div>';
    }).join('');
  }

  /* ------------------------------------------- money grouping (display) */
  /* groups thousands in any money-looking number (4+ digits + 2 decimals),
     so text like "22546.00 ج.م" formats too. */
  function fmtText(txt) {
    return String(txt || '').replace(/(\d{4,})\.(\d{2})\b/g, function (_, i, d) {
      return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + d;
    });
  }
  function paintMoney() {
    var nodes = document.querySelectorAll('.t-price, .l-total, .cart-totals .v, .btn-pay .amt, .mbar .mb-t, ' +
      '.due-amount, .paid-box .val, .change-box .val, .quick button, .tender, .split-row .s-v, .denom .d-v, .kv-row .v');
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var cur = n.textContent;
      if (cur === n.getAttribute('data-p2applied')) continue;
      var out = fmtText(cur);
      if (out === cur) continue;
      n.setAttribute('data-p2applied', out);
      n.textContent = out;
    }
  }

  /* --------------------------------------------------------- language sync
     pos.js owns LANG and re-renders on its own toggle. The sign-in shell and
     the auth pages use the shared UnoAuth contract (uno-lang), so mirror it
     into the till and repaint the parts this file formats. */
  function repaint() {
    var nodes = document.querySelectorAll('[data-p2applied]');
    for (var i = 0; i < nodes.length; i++) nodes[i].removeAttribute('data-p2applied');
    tick();
  }
  function applyLang(l) {
    if (!l) return;
    var tries = 0;
    (function go() {
      try {
        if (typeof window.setLang === 'function') { window.setLang(l); repaint(); return; }
      } catch (e) {}
      if (tries++ < 20) setTimeout(go, 120);
    })();
  }
  document.addEventListener('uno-lang', function (e) {
    if (e && e.detail && e.detail.lang) applyLang(e.detail.lang);
  });
  if (window.MutationObserver) {
    new MutationObserver(function () { repaint(); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['lang', 'dir'] });
  }

  /* ------------------------------------------------------------ assistant
     Static till tips, not a chat: no canned answers, nothing that looks like
     a live answer. The Uno robot is the front face of the panel. */
  var TIPS = {
    ar: {
      aria: 'نصائح أونو', title: 'نصائح أونو', sub: 'اختصارات تسرّع الكاشير',
      tips: [
        'امسح الباركود مباشرة في أي وقت — الكاشير بيضيف الصنف لوحده.',
        'اضغط على الصنف مرة واحدة للإضافة، ومرتين لتعديل الكمية.',
        'لو العميل دفع زيادة، الدرج بيحسب الباقي تلقائيًا قبل الحفظ.',
        'اقفل الوردية من نفس الشاشة عشان تقرير الدرج يطلع مطابق.'
      ],
      close: 'تم'
    },
    en: {
      aria: 'Uno tips', title: 'Uno tips', sub: 'Shortcuts that speed up the till',
      tips: [
        'Scan a barcode at any time — the item is added to the cart.',
        'Tap an item once to add it, twice to change the quantity.',
        'If the customer pays over, change is calculated before you save.',
        'Close the shift from this screen so the drawer report matches.'
      ],
      close: 'Got it'
    }
  };
  function t() { return TIPS[document.documentElement.lang === 'en' ? 'en' : 'ar']; }
  function buildAssistant() {
    if (document.querySelector('.p2-bot')) return;
    var wrap = document.createElement('div');
    wrap.className = 'p2-bot';
    wrap.innerHTML =
      '<div class="p2-bot-panel" role="dialog" aria-modal="false" hidden>' +
        '<div class="p2-bot-head"><div class="p2-bot-art" aria-hidden="true"></div>' +
          '<div><b class="p2-bot-title"></b><span class="p2-bot-sub"></span></div>' +
          '<button type="button" class="p2-bot-x" aria-label="close">&times;</button></div>' +
        '<ul class="p2-bot-tips"></ul>' +
        '<button type="button" class="p2-bot-ok"></button>' +
      '</div>' +
      '<button type="button" class="p2-bot-fab" aria-label="tips"><span class="p2-bot-fab-art" aria-hidden="true"></span></button>';
    document.body.appendChild(wrap);
    var panel = wrap.querySelector('.p2-bot-panel'), fab = wrap.querySelector('.p2-bot-fab');
    /* phones: dock the assistant inside the till bar so it never covers a tap target */
    (function place() {
      var bar = document.getElementById('mBar');
      var small = window.matchMedia('(max-width: 1023px)').matches;
      if (small && bar && wrap.parentNode !== bar) { bar.appendChild(wrap); wrap.classList.add('is-docked'); }
      else if (!small && wrap.parentNode !== document.body) { document.body.appendChild(wrap); wrap.classList.remove('is-docked'); }
    })();
    var lastSmall = window.matchMedia('(max-width: 1023px)').matches;
    window.addEventListener('resize', function () {
      var small = window.matchMedia('(max-width: 1023px)').matches;
      if (small === lastSmall) return;
      lastSmall = small;
      var bar = document.getElementById('mBar');
      if (small && bar) { bar.appendChild(wrap); wrap.classList.add('is-docked'); }
      else { document.body.appendChild(wrap); wrap.classList.remove('is-docked'); }
    });
    if (window.UnoAuth) {
      window.UnoAuth.bot(wrap.querySelector('.p2-bot-art'), 'idle');
      window.UnoAuth.bot(wrap.querySelector('.p2-bot-fab-art'), 'happy');
    }
    function paint() {
      var d = t();
      wrap.querySelector('.p2-bot-title').textContent = d.title;
      wrap.querySelector('.p2-bot-sub').textContent = d.sub;
      wrap.querySelector('.p2-bot-tips').innerHTML = d.tips.map(function (x) {
        return '<li>' + esc(x) + '</li>';
      }).join('');
      wrap.querySelector('.p2-bot-ok').textContent = d.close;
      fab.setAttribute('aria-label', d.aria);
    }
    paint();
    document.addEventListener('uno-lang', paint);
    function toggle(open) {
      panel.hidden = open === undefined ? !panel.hidden : !open;
      wrap.classList.toggle('is-open', !panel.hidden);
    }
    fab.addEventListener('click', function () { toggle(); });
    wrap.querySelector('.p2-bot-x').addEventListener('click', function () { toggle(false); });
    wrap.querySelector('.p2-bot-ok').addEventListener('click', function () { toggle(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) toggle(false); });
  }

  /* ------------------------------------------------------------- wiring */
  function tick() {
    paintTiles();
    paintMoney();
    renderKpis();
  }

  function start() {
    tick();
    try { buildAssistant(); } catch (e) {}
    var stage = document.querySelector('.stage');
    if (stage && window.MutationObserver) {
      var pending = false;
      new MutationObserver(function () {
        if (pending) return;
        pending = true;
        requestAnimationFrame(function () { pending = false; tick(); });
      }).observe(stage, { childList: true, subtree: true });
    }
    var cart = document.getElementById('cartTotals');
    if (cart && window.MutationObserver) {
      new MutationObserver(function () { renderKpis(); }).observe(cart, { childList: true, subtree: true, characterData: true });
    }
    setInterval(renderKpis, 5000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(start, 400); });
  else setTimeout(start, 400);
})();
