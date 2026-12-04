#!/usr/bin/env node
'use strict';
/* What Hossam saw on the live store from his phone (Dec 4 2026): a categories sheet whose "تتبع طلبك" was the
   browser's default blue underlined link, five identical cube icons, a sheet that was half empty white, a
   "جديد" badge in a blue that exists nowhere in the brand, grey cube image slots, and a hero button whose
   label sat at 2.99:1 on its own fill.
   This pins each of those as a rule, on every store page, at 390 and 360 in Arabic:
     - no anchor may fall back to the browser's blue underlined link
     - every piece of text on a solid fill must clear 4.5:1 (3:1 for large bold)
     - each category carries its own icon; a product with no photo shows its category's art, never one grey cube
     - the categories sheet is as tall as its content and the track row is a styled row across the top
     - the "new" badge is on brand, and the filter row reads as scrollable instead of clipped
   The store adapter is stubbed (assets/store-adapter.js is served from memory) so the test needs no backend and
   always sees a shop with products that have no photos.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/store-visual-defects.test.js */
const path = require('path');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 700)); } };

const STUB = `(function () {
  var cats = [
    { id: 'networking', name_ar: 'شبكات', name_en: 'Networking', children: [] },
    { id: 'cameras', name_ar: 'كاميرات مراقبة', name_en: 'CCTV Cameras', children: [] },
    { id: 'pos', name_ar: 'نقاط البيع', name_en: 'Point of Sale', children: [] },
    { id: 'accessories', name_ar: 'إكسسوارات كمبيوتر', name_en: 'Computer Accessories', children: [] },
    { id: 'printing', name_ar: 'مستلزمات طباعة', name_en: 'Printing Supplies', children: [] }
  ];
  function p(id, cat, name, price, extra) {
    var o = { id: id, name_ar: name, name_en: name, price: price, stock: 12, category: cat, images: [], specs: [], variants: [] };
    for (var k in extra) o[k] = extra[k];
    return o;
  }
  var items = [
    p('a', 'networking', 'راوتر TP-Link', 850, { created_at: new Date().toISOString() }),
    p('b', 'cameras', 'كاميرا Hikvision', 1200, { old_price: 1500 }),
    p('c', 'pos', 'ماكينة كاشير', 4500, {}),
    p('d', 'accessories', 'كيبورد ميكانيكي', 700, {}),
    p('e', 'printing', 'ورق A4', 120, {}),
    p('f', 'networking', 'سويتش 8 منافذ', 600, {})
  ];
  var cart = [];
  window.UNO_STORE = {
    version: 2, live: true,
    settings: function () { return Promise.resolve({ currency_ar: 'ج.م', currency_en: 'EGP', governorates: [{ id: 'qena', name_ar: 'قنا', name_en: 'Qena', available: true, price: 50, days_min: 1, days_max: 3 }], payment_methods: [{ id: 'cod', name_ar: 'الدفع عند الاستلام', name_en: 'Cash on delivery' }], demo: false }); },
    categories: function () { return Promise.resolve(cats); },
    getProducts: function (q) {
      q = q || {}; var l = items.filter(function (x) { return !q.category || x.category === q.category; });
      if (q.filters && q.filters.onSale) l = l.filter(function (x) { return x.old_price; });
      return Promise.resolve({ items: l, total: l.length });
    },
    getProduct: function (id) { return Promise.resolve(items.filter(function (x) { return x.id === id; })[0] || null); },
    cart: { get: function () { return cart; }, set: function (v) { cart = v; }, clear: function () { cart = []; } },
    shipping: function () { return Promise.resolve({ options: [{ id: 'std', name_ar: 'عادي', name_en: 'Standard', price: 50, eta_ar: '2-3 أيام', eta_en: '2-3 days' }] }); },
    coupon: function () { return Promise.resolve({ valid: false, discount: 0, message_ar: '', message_en: '' }); },
    placeOrder: function () { return Promise.resolve({ ok: false, error: 'test' }); },
    track: function () { return Promise.resolve({ status: 'new' }); }
  };
})();`;

/* in-page scan: contrast, default links, image slots, category icons */
const SCAN = `(() => {
  const lum = (c) => { const m = String(c).match(/[\\d.]+/g); if (!m || m.length < 3) return null; const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(+m[0]) + 0.7152 * f(+m[1]) + 0.0722 * f(+m[2]); };
  const cr = (a, b) => { const A = lum(a), B = lum(b); if (A == null || B == null) return null; return +(((Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05))).toFixed(2); };
  const bgOf = (el) => { let e = el; while (e && e !== document.documentElement) { const cs = getComputedStyle(e); const bi = cs.backgroundImage; if (bi && bi !== 'none' && /gradient/.test(bi)) return 'gradient'; const b = cs.backgroundColor; if (/^color\\(/.test(b)) return 'alpha'; const m = String(b).match(/[\\d.]+/g); if (m && (m.length < 4 || +m[3] > 0.6) && !/rgba\\(0, 0, 0, 0\\)/.test(b)) return b; e = e.parentElement; } return getComputedStyle(document.body).backgroundColor; };
  const out = { low: [], links: [], slots: [], arts: [] };
  document.querySelectorAll('a').forEach((a) => {
    const cs = getComputedStyle(a); const r = a.getBoundingClientRect(); if (!r.width || !r.height) return;
    if (/rgb\\(0, 0, 238\\)|rgb\\(85, 26, 139\\)/.test(cs.color) || cs.textDecorationLine.includes('underline')) out.links.push({ t: (a.textContent || '').trim().slice(0, 22), href: a.getAttribute('href'), c: cs.color, td: cs.textDecorationLine, cls: String(a.className).slice(0, 22) });
  });
  document.querySelectorAll('a,button,h1,h2,h3,p,span,b,small,label,li,div').forEach((e) => {
    if (!e.offsetParent) return;
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1); if (!own) return;
    const cs = getComputedStyle(e); const fs = parseFloat(cs.fontSize); const bg = bgOf(e);
    if (bg === 'gradient' || bg === 'alpha') return;
    const c = cr(cs.color, bg); if (c == null) return;
    const big = fs >= 24 || (fs >= 18.66 && +cs.fontWeight >= 700);
    if (c < (big ? 3 : 4.5)) out.low.push({ t: (e.textContent || '').trim().slice(0, 24), fs: fs, cr: c, color: cs.color, bg: bg, tag: e.tagName + '.' + String(e.className).slice(0, 22) });
  });
  document.querySelectorAll('.s2 .card .im').forEach((d) => {
    const i = d.querySelector('img'); const svg = d.querySelector('svg');
    out.slots.push({ src: i ? (i.getAttribute('src') || '') : (svg ? 'SVG' : 'EMPTY'), art: d.getAttribute('data-art') || '' });
    if (i && /pimg-/.test(i.getAttribute('src') || '')) out.arts.push(i.getAttribute('src'));
  });
  return out;
})()`;

const PAGES = [['home', 'store2-home.html'], ['listing', 'store2-listing.html'], ['product', 'store2-product.html?id=b'], ['cart', 'store2-cart.html'], ['checkout', 'store2-checkout.html']];
const WIDTHS = [390, 360];

(async () => {
  const stat = await serve.start(ROOT, { '/assets/store-adapter.js': STUB });
  const browser = await chromium.launch();
  try {
    for (const w of WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 844 }, locale: 'ar-EG', deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await ctx.addInitScript(() => { try { localStorage.setItem('uno-lang', 'ar'); localStorage.setItem('uno-theme', 'light'); localStorage.removeItem('uno_cart2'); } catch (e) {} });
      for (const [name, u] of PAGES) {
        const p = await ctx.newPage();
        const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 100)));
        await p.goto('http://127.0.0.1:' + stat.port + '/' + u, { waitUntil: 'load' });
        await p.waitForTimeout(1200);
        await p.evaluate(async () => { try { await document.fonts.ready; } catch (e) {} document.getAnimations().forEach((a) => { try { a.finish(); } catch (x) {} }); });
        const r = await p.evaluate(SCAN);
        ok(w + ' ' + name + ': no page errors', errs.length === 0, errs);
        ok(w + ' ' + name + ': no default blue / underlined link', r.links.length === 0, r.links);
        ok(w + ' ' + name + ': all text clears contrast', r.low.length === 0, r.low);
        if (r.slots.length) {
          const grey = r.slots.filter((s) => s.src === 'SVG' || s.src === 'EMPTY');
          ok(w + ' ' + name + ': every image slot carries a photo or its category art', grey.length === 0, r.slots);
        }
        if (name === 'home') {
          const arts = [...new Set(r.arts)];
          ok(w + ' home: categories show different art, not one repeated plate', arts.length >= 3, arts);
        }
        await p.close();
      }
      /* the categories sheet: styled track row, content height, one icon per category */
      const p = await ctx.newPage();
      await p.goto('http://127.0.0.1:' + stat.port + '/store2-home.html', { waitUntil: 'load' });
      await p.waitForTimeout(1200);
      await p.click('button[data-v="mega"]');
      await p.waitForTimeout(400);
      const m = await p.evaluate(() => {
        const d = document.querySelector('.mega'); const r = d.getBoundingClientRect();
        const tr = d.querySelector('.mg > a.mt'); const tcs = tr ? getComputedStyle(tr) : null; const trr = tr ? tr.getBoundingClientRect() : null;
        const icons = [...d.querySelectorAll('.mc .mt svg')].map((s) => s.innerHTML);
        const cats = d.querySelectorAll('.mc').length;
        return { h: Math.round(r.height), vh: window.innerHeight, w: Math.round(r.width), panel: Math.round(d.getBoundingClientRect().width), track: tcs ? { color: tcs.color, td: tcs.textDecorationLine, w: Math.round(trr.width) } : null, icons: cats, distinct: [...new Set(icons)].length, cells: [...d.querySelectorAll('.mg > *')].map((e) => Math.round(e.getBoundingClientRect().width)) };
      });
      ok(w + ' sheet: track link is a styled row, not a browser link', m.track && !/rgb\(0, 0, 238\)/.test(m.track.color) && m.track.td === 'none' && m.track.w > m.panel * 0.8, m.track);
      ok(w + ' sheet: as tall as its content, not a half-empty drawer', m.h < m.vh * 0.8, m);
      ok(w + ' sheet: one icon per category', m.distinct === m.icons && m.icons >= 5, m);
      ok(w + ' sheet: no stranded cell in the category grid', Math.min(...m.cells) > m.panel * 0.3, m.cells);
      const badge = await p.evaluate(() => { const b = document.querySelector('.bg.new'); if (!b) return null; const cs = getComputedStyle(b); return { bg: cs.backgroundColor, c: cs.color }; });
      if (badge) ok(w + ' badge: "new" is on brand, not blue', badge.bg !== 'rgb(26, 71, 194)', badge);
      await p.close();
      await ctx.close();
    }
    /* static: the splash no longer paints a bitmap behind the robot, and the store has its anchor reset */
    const fs = require('fs');
    const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    ok('splash: no stretched placeholder behind the mascot', !/\.u3-splash-botwrap\{[^}]*background:url\(data:image/.test(idx));
    const css = fs.readFileSync(path.join(ROOT, 'assets', 'store2.css'), 'utf8');
    ok('store: an anchor reset exists so no link falls back to browser defaults', /\.s2 a\{color:inherit;text-decoration:none\}/.test(css));
    ok('store: filter row fades its cut edge', /\.s2 \.chips\{[^}]*-?mask-image:linear-gradient/.test(css.replace(/\[dir=(rtl|ltr)\] /g, '')));
  } finally { await browser.close(); await stat.close(); }
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.stack ? e.stack.slice(0, 800) : e); process.exit(1); });
