#!/usr/bin/env node
'use strict';
/* .u3-lead names two things: the intro paragraph under a section heading (p.u3-lead) and the team card grid
   (div#u3-lead). The grid rule was written for the bare class, so every intro paragraph became a 260px
   grid centred in the column while its heading sat flush (How we work, Smart Tools, Blog, store banner).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/u3-lead-wrapper.test.js */
const path = require('path');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
(async () => {
  const browser = await chromium.launch();
  const st = await serve.start(ROOT, {});
  for (const w of [390, 1280]) for (const lang of ['ar-EG', 'en-US']) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, locale: lang, isMobile: w < 500 });
    const p = await ctx.newPage();
    await p.goto('http://127.0.0.1:' + st.port + '/index.html', { waitUntil: 'load' });
    await p.waitForTimeout(2500);
    const rows = await p.evaluate(() => [...document.querySelectorAll('p.u3-lead')].map((e) => {
      const par = e.parentElement, r = e.getBoundingClientRect(), pr = par.getBoundingClientRect();
      return { t: e.textContent.slice(0, 20), disp: getComputedStyle(e).display, dl: Math.round(r.left - pr.left), dw: Math.round(r.width - pr.width) };
    }));
    ok(w + ' ' + lang + ': found intro paragraphs (>=4)', rows.length >= 4, rows.length);
    ok(w + ' ' + lang + ': none is a grid', rows.every((r) => r.disp !== 'grid'), rows);
    ok(w + ' ' + lang + ': each fills its text column (same left and width as its wrapper)', rows.every((r) => r.dl === 0 && r.dw === 0), rows);
    await ctx.close();
  }
  /* the team grid must keep working */
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar-EG' });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:' + st.port + '/index.html', { waitUntil: 'load' });
  const g = await p.evaluate(() => { const d = document.createElement('div'); d.className = 'u3-lead'; d.id = 'probe'; document.body.appendChild(d); const c = getComputedStyle(d); return { disp: c.display, cols: c.gridTemplateColumns !== 'none' }; });
  ok('div.u3-lead (team grid) is still a grid', g.disp === 'grid', g);
  await browser.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
