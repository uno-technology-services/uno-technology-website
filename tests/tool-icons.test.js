#!/usr/bin/env node
'use strict';
/* The Phone Picker tool card used the code-brackets icon (TOOLI mapped the phone emoji to the software glyph).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/tool-icons.test.js */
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
  await p.goto('http://127.0.0.1:' + st.port + '/index.html', { waitUntil: 'load' });
  await p.waitForTimeout(3000);
  const r = await p.evaluate(() => {
    const cards = [...document.querySelectorAll('a.u3-svc')].map((a) => ({ t: a.querySelector('h3').textContent, pose: (a.querySelector('img.u3-pose') || {}).src || '' }));
    const tool = [...document.querySelectorAll('a.u3-tool')].find((a) => /اختيار الموبايل|Phone Picker/.test(a.textContent));
    const d = (a) => a ? [...a.querySelectorAll('.u3-ico path')].map((x) => x.getAttribute('d')).join('|') : '';
    const pc = [...document.querySelectorAll('a.u3-tool')].find((a) => /Laptop|لاب/.test(a.textContent));
    return { cards, toolD: d(tool), toolFound: !!tool, swD: d(pc) };
  });
  ok('phone picker tool card found', r.toolFound);
  ok('phone picker icon is the handset, not the code brackets', r.toolFound && /^M5 4h4l2 5/.test(r.toolD) && !/M8 8l-4 4/.test(r.toolD), r.toolD);
  await browser.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
