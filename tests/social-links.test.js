#!/usr/bin/env node
'use strict';
/* The company LinkedIn page linkedin.com/company/unotechnologyservices does not exist (LinkedIn returns its own
   page-not-found). The footer must not link to it, whichever source the social list comes from (assets/content.js
   or the Supabase site_content row, which wins at runtime). The four live profiles must stay.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/social-links.test.js */
const path = require('path');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
(async () => {
  const browser = await chromium.launch();
  const st = await serve.start(ROOT, {});
  for (const pg of ['index.html', 'contact.html']) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar-EG' });
    const p = await ctx.newPage();
    await p.goto('http://127.0.0.1:' + st.port + '/' + pg, { waitUntil: 'load' });
    await p.waitForTimeout(3000);
    const hrefs = await p.evaluate(() => [...document.querySelectorAll('.u3-soc a')].map((a) => a.href).filter((h, i, a) => a.indexOf(h) === i));
    ok(pg + ': 4 distinct social links render', hrefs.length === 4, hrefs);
    ok(pg + ': no LinkedIn company link', !hrefs.some((h) => /linkedin\.com/i.test(h)), hrefs);
    ok(pg + ': facebook, instagram, tiktok, youtube kept', ['facebook', 'instagram', 'tiktok', 'youtube'].every((k) => hrefs.some((h) => h.includes(k))), hrefs);
    await ctx.close();
  }
  await browser.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
