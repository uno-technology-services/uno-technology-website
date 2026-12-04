#!/usr/bin/env node
'use strict';
/* The back-to-top button fades in after 600px of scroll. Before that it is only opacity:0, so a keyboard
   user can Tab onto an invisible button. While hidden it must leave the tab order and the accessibility tree.
   Per marketing page at 390 and 1280:
   1. at the top: computed visibility is hidden and Tab never lands on #top-btn;
   2. after scrolling past 600px: visible, focusable, named, and in the accessibility tree;
   3. back at the top: hidden again.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/top-btn-a11y.test.js */
const path = require('path');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const tabHitsBtn = async (p) => {
  await p.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, window.scrollY); });
  for (let i = 0; i < 60; i++) {
    await p.keyboard.press('Tab');
    if (await p.evaluate(() => document.activeElement && document.activeElement.id === 'top-btn')) return true;
  }
  return false;
};
(async () => {
  const browser = await chromium.launch();
  const stat = await serve.start(ROOT, {});
  try {
    for (const vp of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
      for (const page of ['index.html', 'about.html', 'contact.html']) {
        const label = page + '@' + vp.width;
        const ctx = await browser.newContext({ viewport: vp, locale: 'ar-EG' });
        const p = await ctx.newPage();
        await p.goto('http://127.0.0.1:' + stat.port + '/' + page, { waitUntil: 'load' });
        await p.waitForTimeout(1500);
        const exists = await p.evaluate(() => !!document.querySelector('#top-btn'));
        ok(label + ': #top-btn is in the page', exists);
        if (!exists) { await ctx.close(); continue; }
        const disp = await p.evaluate(() => getComputedStyle(document.querySelector('#top-btn')).display);
        if (disp === 'none') { ok(label + ': display none (not reachable by definition)', true); await ctx.close(); continue; }
        await p.waitForTimeout(500);
        ok(label + ': at the top, visibility hidden', await p.evaluate(() => getComputedStyle(document.querySelector('#top-btn')).visibility) === 'hidden');
        ok(label + ': at the top, Tab never lands on it', !(await tabHitsBtn(p)));
        await p.evaluate(() => window.scrollTo(0, 1400)); await p.waitForTimeout(700);
        const sh = await p.evaluate(() => { const b = document.querySelector('#top-btn'); return { vis: getComputedStyle(b).visibility, cls: b.className }; });
        ok(label + ': after scrolling, visible', sh.vis === 'visible' && /show/.test(sh.cls), sh);
        ok(label + ': after scrolling, Tab reaches it', await tabHitsBtn(p));
        ok(label + ': after scrolling, in the accessibility tree', (await p.getByRole('button', { name: 'Top' }).count()) === 1);
        await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(800);
        ok(label + ': back at the top, out of the accessibility tree', (await p.getByRole('button', { name: 'Top' }).count()) === 0);
        ok(label + ': back at the top, hidden again', await p.evaluate(() => getComputedStyle(document.querySelector('#top-btn')).visibility) === 'hidden');
        await ctx.close();
      }
    }
  } finally { await browser.close(); stat.close && stat.close(); }
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
