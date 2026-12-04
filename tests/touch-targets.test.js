#!/usr/bin/env node
'use strict';
/* Touch targets on the marketing pages: every listed control must be at least 44px tall and 44px wide at 390
   and 360 (mobile emulation). Items are checked one by one so a regression names the control.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/touch-targets.test.js [item-name] */
const path = require('path');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
const ITEMS = [
  { name: 'header-buttons', sel: '#theme, #lang' },
  { name: 'footer-links', sel: '.u3-ft a, .u3-ft-bar button' },
  { name: 'u3-link', sel: 'a.u3-link' },
  { name: 'breadcrumb', sel: '.u3-crumb a' },
  { name: 'logo', sel: '.u3-hdr a.u3-logo' },
];
const PAGES = ['index.html', 'services.html', 'about.html', 'contact.html'];
const only = process.argv[2];
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
(async () => {
  const browser = await chromium.launch();
  const stat = await serve.start(ROOT, {});
  try {
    for (const w of [390, 360]) {
      for (const pg of PAGES) {
        const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, isMobile: true, hasTouch: true, locale: 'ar-EG' });
        const p = await ctx.newPage();
        await p.goto('http://127.0.0.1:' + stat.port + '/' + pg, { waitUntil: 'load' });
        await p.waitForTimeout(2500);
        for (const it of ITEMS) {
          if (only && only !== it.name) continue;
          const r = await p.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => { const cs = getComputedStyle(e); const q = e.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && q.width > 0 && !(e.tagName === 'A' && cs.display === 'inline'); }).map((e) => { const q = e.getBoundingClientRect(); return [(e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0]) + ' ' + (e.textContent || '').trim().slice(0, 12), Math.round(q.width * 10) / 10, Math.round(q.height * 10) / 10]; }), it.sel);
          const label = pg + '@' + w + ' ' + it.name;
          if (['header-buttons', 'footer-links', 'logo'].includes(it.name)) ok(label + ': has controls', r.length > 0, r);
          const bad = r.filter(([, bw, bh]) => bw < 43.5 || bh < 43.5);
          ok(label + ': all >= 44x44 (' + r.length + ' checked)', bad.length === 0, bad.slice(0, 4));
        }
        await ctx.close();
      }
    }
    if (only) { /* header must still fit on one row without sideways overflow */ }
    for (const w of [390, 360]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, isMobile: true, hasTouch: true, locale: 'ar-EG' });
      const p = await ctx.newPage();
      await p.goto('http://127.0.0.1:' + stat.port + '/index.html', { waitUntil: 'load' });
      await p.waitForTimeout(2000);
      const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
      ok('index.html@' + w + ': page does not scroll sideways', o.sw <= o.cw + 1, o);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
