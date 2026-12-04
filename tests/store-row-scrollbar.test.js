#!/usr/bin/env node
'use strict';
/* The horizontal product rows (.s2 .hs) are swipe rows. At desktop width they showed a grey native scrollbar
   (scrollbar-width:thin). The bar is hidden; scrolling must still work by trackpad and by keyboard focus.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/store-row-scrollbar.test.js */
const path = require('path');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
(async () => {
  const browser = await chromium.launch();
  const st = await serve.start(ROOT, {});
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar-EG' });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:' + st.port + '/store2-home.html', { waitUntil: 'load' });
  await p.waitForTimeout(2500);
  await p.evaluate(() => {
    const s = document.createElement('div'); s.className = 's2'; s.id = 'probe';
    s.innerHTML = '<div class="hs" id="hsrow">' + Array.from({ length: 12 }, (_, i) => '<div class="card"><a href="#p' + i + '" id="c' + i + '">item ' + i + '</a></div>').join('') + '</div>';
    document.body.prepend(s);
  });
  const r = await p.evaluate(() => { const e = document.getElementById('hsrow'); const c = getComputedStyle(e); return { sw: c.scrollbarWidth, wk: getComputedStyle(e, '::-webkit-scrollbar').display, ox: c.overflowX, can: e.scrollWidth > e.clientWidth, barH: e.offsetHeight - e.clientHeight }; });
  ok('scrollbar-width is none', r.sw === 'none', r);
  ok('::-webkit-scrollbar is display:none', r.wk === 'none', r);
  ok('the row still overflows and scrolls (overflow-x auto)', r.ox === 'auto' && r.can, r);
  ok('no scrollbar height is taken up', r.barH === 0, r);
  await p.mouse.move(400, 100);
  const box = await p.evaluate(() => { const b = document.getElementById('hsrow').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  await p.mouse.move(box.x, box.y);
  const before = await p.evaluate(() => Math.abs(document.getElementById('hsrow').scrollLeft));
  /* the page is RTL: the row starts at its right edge and scrolls toward negative scrollLeft, so wheel left to go on */
  await p.mouse.wheel(-300, 0);
  await p.waitForTimeout(500);
  const after = await p.evaluate(() => Math.abs(document.getElementById('hsrow').scrollLeft));
  ok('trackpad (horizontal wheel) still scrolls the row', after > before, { before, after });
  await p.evaluate(() => { document.getElementById('hsrow').scrollLeft = 0; });
  await p.focus('#c11');
  await p.waitForTimeout(400);
  const f = await p.evaluate(() => { const e = document.getElementById('hsrow'), c = document.getElementById('c11').getBoundingClientRect(), b = e.getBoundingClientRect(); return { sl: Math.abs(e.scrollLeft), inView: c.left >= b.left - 1 && c.right <= b.right + 1 }; });
  ok('keyboard focus on the last card scrolls it into view', f.sl > 0 && f.inView, f);
  await browser.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
