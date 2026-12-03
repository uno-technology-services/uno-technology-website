#!/usr/bin/env node
'use strict';
/* The assistant bubble on the storefront must not sit on words a shopper is meant to read.
   It is a fixed 46px button, so it lands on whatever scrolls beneath it. On a phone it used to cover the
   payment-methods line under the cart total, the "ملخص الطلب" heading on checkout and a product card on the
   home page. The bubble stays (it is the brand face); it is parked higher, above the bottom tab bar, and the
   page reserves end padding so the last block clears it. This checks the geometry at the top and the end of
   each page rather than trusting the CSS.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/store-bubble.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
const DB = path.join(os.tmpdir(), 'sbub-' + process.pid + '.db'), PORT = 18945, API = 'http://127.0.0.1:' + PORT;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };

(async () => {
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB, UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 1800));
  const browser = await chromium.launch();
  try {
    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
    const cart = [{ id: 'demo-1', qty: 1, variant: 'v1' }, { id: 'demo-2', qty: 2 }];

    /* every visible element that owns readable text, and its rect */
    const probe = () => {
      const bot = document.querySelector('.s2 .bot');
      if (!bot) return { bot: null };
      const b = bot.getBoundingClientRect();
      const hits = [];
      document.querySelectorAll('#main *, .s2 .cartpage *, .s2 .sum *').forEach((e) => {
        if (e === bot || bot.contains(e)) return;
        if (e.closest('.bot')) return;
        const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
        if (!own && !/^(BUTTON|A|INPUT|LABEL)$/.test(e.tagName)) return;
        const r = e.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) return;
        if (r.bottom < 0 || r.top > innerHeight) return;
        const ox = Math.min(r.right, b.right) - Math.max(r.left, b.left);
        const oy = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top);
        if (ox > 1 && oy > 1) hits.push({ t: (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40), ox: Math.round(ox), oy: Math.round(oy) });
      });
      const bar = document.querySelector('.s2 .tbar');
      /* a bubble that has stepped aside covers nothing, by definition */
      const away = bot.classList.contains('is-away') || Number(getComputedStyle(bot).opacity) < 0.05;
      return { bot: { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) },
        barTop: bar ? Math.round(bar.getBoundingClientRect().top) : null, away: away,
        pad: getComputedStyle(document.querySelector('.s2')).paddingBottom, hits: away ? [] : hits.slice(0, 5) };
    };

    const seen = [];
    const check = async (url, label) => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG', deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await ctx.addInitScript((c) => { try { sessionStorage.setItem('uno_cart_demo', JSON.stringify(c)); } catch (e) {} }, cart);
      const p = await ctx.newPage();
      await p.goto('http://127.0.0.1:' + stat.port + '/' + url, { waitUntil: 'load' });
      await p.waitForTimeout(2800);
      const top = await p.evaluate(probe);
      ok(label + ' draws the bubble', !!top.bot, top);
      ok(label + ' bubble sits above the bottom tab bar', top.bot && top.barTop != null && top.bot.bottom <= top.barTop, top);
      ok(label + ' page reserves end padding for the bubble', parseFloat(top.pad) >= 180, top);
      ok(label + ' bubble covers no text at the top of the page', top.hits.length === 0, top);
      await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await p.waitForTimeout(400);
      const end = await p.evaluate(probe);
      ok(label + ' bubble covers no text at the end of the page', end.hits.length === 0, end.hits);
      /* the reserved band at the end of the page is empty by construction, so the robot must be there:
         it steps aside over words mid-page and comes back when the shopper reaches the bottom. */
      ok(label + ' bubble is back on screen at the end of the page', end.away === false, end);
      await ctx.close();
    };

    await check('store2-home.html?demo=1', 'home');
    await check('store2-cart.html?demo=1', 'cart');
    await check('store2-checkout.html?demo=1', 'checkout');
    await check('store2-listing.html?demo=1', 'listing');

  } finally {
    await browser.close(); srv.kill();
  }
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
