#!/usr/bin/env node
'use strict';
/* The chat tab buttons (#ch-tabs button) must be at least 44px tall, and 44px wide, at 390 and 360, so a thumb
   hits them. Checks every tab on the home and contact pages, and that the row does not overflow sideways.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/chat-tabs-target.test.js */
const path = require('path');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
(async () => {
  const browser = await chromium.launch();
  const stat = await serve.start(ROOT, {});
  try {
    for (const page of ['index.html', 'contact.html']) {
      for (const w of [390, 360]) {
        const label = page + '@' + w;
        const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, isMobile: true, hasTouch: true, locale: 'ar-EG' });
        const p = await ctx.newPage();
        const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
        await p.goto('http://127.0.0.1:' + stat.port + '/' + page, { waitUntil: 'load' });
        await p.waitForTimeout(3000);
        await p.evaluate(() => window.UNO_openChat && window.UNO_openChat());
        await p.waitForTimeout(1200);
        const r = await p.evaluate(() => { const t = document.getElementById('ch-tabs'); if (!t) return null; return { n: t.querySelectorAll('button').length, boxes: [...t.querySelectorAll('button')].map((b) => { const q = b.getBoundingClientRect(); return [b.dataset.m || b.textContent.trim().slice(0, 8), Math.round(q.width * 10) / 10, Math.round(q.height * 10) / 10]; }), overflow: t.scrollWidth > t.clientWidth + 1 }; });
        ok(label + ': chat tabs are in the page', !!r && r.n >= 2, r);
        if (!r) { await ctx.close(); continue; }
        for (const [name, bw, bh] of r.boxes) { ok(label + ': tab ' + name + ' is at least 44px tall (' + bh + ')', bh >= 44, [name, bw, bh]); ok(label + ': tab ' + name + ' is at least 44px wide (' + bw + ')', bw >= 44, [name, bw, bh]); }
        ok(label + ': tab row does not overflow sideways', r.overflow === false, r);
        ok(label + ': no page errors', errs.length === 0, errs);
        if (page === 'index.html') await p.screenshot({ path: process.env.SHOT_DIR ? path.join(process.env.SHOT_DIR, 'chat-tabs-' + (process.env.SHOT_TAG || 'x') + '-' + w + '.png') : '/tmp/chat-tabs-' + w + '.png' });
        await ctx.close();
      }
    }
  } finally { await browser.close(); }
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
