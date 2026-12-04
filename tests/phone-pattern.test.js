#!/usr/bin/env node
'use strict';
/* The phone field on the contact form (site3.js) uses a pattern. The same pattern string is in the legacy
   app.js / assets/app.js request form, which no static page renders, so those are checked by source text only. It must accept the ways people really write a number, including a leading "(" as in (010) 1234-5678,
   with western or Arabic digits, and keep rejecting letters and too-short input. The pattern must compile
   under the u and v regex flags (browsers use v for the pattern attribute).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/phone-pattern.test.js */
const path = require('path');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const ACCEPT = ['01012345678', '+20 10 1234 5678', '(010) 1234-5678', '010-1234-5678', '010 1234 5678', '٠١٠١٢٣٤٥٦٧٨', '(٠١٠) ١٢٣٤-٥٦٧٨', '+20(10)12345678'];
const REJECT = ['abc', '12', '0101abc5678', '(((', 'call me'];
const fs = require('fs');
for (const f of ['app.js', 'assets/app.js', 'assets/site3.js']) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  ok(f + ': phone pattern allows a leading (', src.includes('pattern="[0-9+\\\\(٠-٩][0-9 +\\\\-\\\\(\\\\)٠-٩]{6,19}"'));
  ok(f + ': old pattern is gone', !src.includes('pattern="[0-9+٠-٩]['));
}
(async () => {
  const browser = await chromium.launch();
  const stat = await serve.start(ROOT, {});
  try {
    for (const [page, sel] of [['contact.html', 'input[name=phone]']]) {
      for (const w of [390, 1280]) {
        const label = page + '@' + w;
        const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, locale: 'ar-EG' });
        const p = await ctx.newPage();
        await p.goto('http://127.0.0.1:' + stat.port + '/' + page, { waitUntil: 'load' });
        await p.waitForSelector(sel, { timeout: 8000 }).catch(() => {});
        const has = await p.evaluate((s) => !!document.querySelector(s), sel);
        ok(label + ': phone input is in the page', has);
        if (!has) { await ctx.close(); continue; }
        const info = await p.evaluate((s) => { const i = document.querySelector(s); const pat = i.getAttribute('pattern'); const o = { type: i.type, pat }; for (const fl of ['u', 'v']) { try { new RegExp('^(?:' + pat + ')$', fl); o[fl] = 'ok'; } catch (e) { o[fl] = 'ERR ' + e.message; } } return o; }, sel);
        ok(label + ': type=tel', info.type === 'tel', info);
        ok(label + ': pattern compiles with u flag', info.u === 'ok', info);
        ok(label + ': pattern compiles with v flag', info.v === 'ok', info);
        const res = await p.evaluate(([s, a, r]) => { const i = document.querySelector(s); const t = (v) => { i.value = v; return i.validity.patternMismatch; }; return { a: a.map((v) => [v, t(v)]), r: r.map((v) => [v, t(v)]) }; }, [sel, ACCEPT, REJECT]);
        for (const [v, mm] of res.a) ok(label + ': accepts ' + v, mm === false);
        for (const [v, mm] of res.r) ok(label + ': rejects ' + v, mm === true);
        await ctx.close();
      }
    }
  } finally { await browser.close(); }
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
