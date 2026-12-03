#!/usr/bin/env node
'use strict';
/* ERP screen 7: the details panel answers a selection without moving.
   - the panel settles in 160ms on every selection
   - the panel itself keeps the same box, so arrow-key browsing never shifts the layout
   - reduced motion: no beat at all
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/erp-drawer-beat.test.js */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const PAGES = ['erp2-products.html', 'erp2-contacts.html', 'erp2-quotes.html', 'erp2-suppliers.html', 'erp2-expenses.html', 'erp2-contracts.html'];
(async () => {
  const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8');
  const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
  const b = await chromium.launch();
  try {
    for (const page of PAGES) {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
      const p = await ctx.newPage(); p.setDefaultTimeout(8000);
      await p.goto('http://127.0.0.1:' + stat.port + '/' + page + '?demo=1', { waitUntil: 'load' });
      await p.waitForSelector('.u-drawer', { timeout: 8000 });
      await p.waitForTimeout(320);   /* read the box once the beat has settled, not mid-animation */
      const nm = page.replace('erp2-', '').replace('.html', '');
      const beat = await p.evaluate(() => {
        const d = document.querySelector('.u-drawer'), cs = getComputedStyle(d), r = d.getBoundingClientRect();
        return { name: cs.animationName, dur: cs.animationDuration, top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width) };
      });
      ok(nm + ': the panel beats when it renders', beat.name !== 'none' && /0\.16s/.test(beat.dur), beat);
      await p.locator('.u-tbl-cases tbody tr').nth(2).click();
      await p.waitForTimeout(300);
      const after = await p.evaluate(() => {
        const d = document.querySelector('.u-drawer'), cs = getComputedStyle(d), r = d.getBoundingClientRect();
        return { name: cs.animationName, op: parseFloat(cs.opacity), top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width) };
      });
      ok(nm + ': a new selection beats again and ends fully visible', after.name !== 'none' && after.op > 0.95, after);
      ok(nm + ': the panel keeps its box between selections',
        after.top === beat.top && after.left === beat.left && after.w === beat.w, { before: beat, after });
      await ctx.close();
    }
    const ctx2 = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG', reducedMotion: 'reduce' });
    const p2 = await ctx2.newPage(); p2.setDefaultTimeout(8000);
    await p2.goto('http://127.0.0.1:' + stat.port + '/erp2-products.html?demo=1', { waitUntil: 'load' });
    await p2.waitForSelector('.u-drawer', { timeout: 8000 });
    ok('reduced motion: the panel does not beat', await p2.evaluate(() => getComputedStyle(document.querySelector('.u-drawer')).animationName === 'none'));
    await ctx2.close();
  } finally { await b.close(); }
  console.log('== erp drawer beat: ' + pass + ' passed, ' + fail + ' failed ==');
  setTimeout(() => process.exit(fail ? 1 : 0), 200);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
