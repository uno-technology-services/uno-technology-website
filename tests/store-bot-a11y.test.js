#!/usr/bin/env node
'use strict';
/* The tip robot steps aside (class is-away) when no free screen spot exists. While away it must leave the
   keyboard tab order and the accessibility tree, not just fade. Checks, per storefront page at 390:
   1. forcing is-away: computed visibility is hidden and Tab never lands on the robot;
   2. clearing is-away: visible again, focusable, exposed to the accessibility tree with its name;
   3. the real look() loop: if the robot goes away on its own while scrolling, it is hidden then too.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/store-bot-a11y.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
const DB = path.join(os.tmpdir(), 'sbota-' + process.pid + '.db'), PORT = 18947, API = 'http://127.0.0.1:' + PORT;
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
    for (const [url, label] of [['store2-home.html?demo=1', 'home'], ['store2-listing.html?demo=1', 'listing'], ['store2-cart.html?demo=1', 'cart']]) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG', isMobile: true, hasTouch: true });
      await ctx.addInitScript((c) => { try { sessionStorage.setItem('uno_cart_demo', JSON.stringify(c)); } catch (e) {} }, cart);
      const p = await ctx.newPage();
      await p.goto('http://127.0.0.1:' + stat.port + '/' + url, { waitUntil: 'load' });
      await p.waitForTimeout(2500);
      const has = await p.evaluate(() => !!document.querySelector('.s2 .bot'));
      ok(label + ': robot is in the page', has);
      if (!has) { await ctx.close(); continue; }
      /* a stable observer: record whether the robot was ever away yet reachable */
      await p.evaluate(() => {
        window.__bad = [];
        const b = document.querySelector('.s2 .bot');
        let last = Date.now();
        const chk = () => { if (Date.now() - last >= 340 && b.classList.contains('is-away') && getComputedStyle(b).visibility !== 'hidden') window.__bad.push(Date.now()); };
        new MutationObserver(() => { last = Date.now(); setTimeout(chk, 360); }).observe(b, { attributes: true, attributeFilter: ['class'] });
      });
      /* natural scroll loop, the page's own look() running */
      for (let y = 0; y <= 4000; y += 350) { await p.evaluate((yy) => window.scrollTo(0, yy), y); await p.waitForTimeout(120); }
      await p.waitForTimeout(500);
      ok(label + ': real scrolling never leaves an away robot reachable', (await p.evaluate(() => window.__bad.length)) === 0);
      /* from here on freeze the page's own look() so the forced states stay put */
      await p.evaluate(() => { const b = document.querySelector('.s2 .bot'); b.classList.toggle = function () { return b.classList.contains('is-away'); }; });
      const tabsToBot = async () => {
        await p.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
        let hit = false;
        for (let i = 0; i < 80 && !hit; i++) { await p.keyboard.press('Tab'); hit = await p.evaluate(() => !!(document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('bot'))); }
        return hit;
      };
      /* 1. away */
      await p.evaluate(() => { const b = document.querySelector('.s2 .bot'); b.classList.add('is-away'); });
      await p.waitForTimeout(400);
      const away = await p.evaluate(() => { const b = document.querySelector('.s2 .bot'); const cs = getComputedStyle(b); return { cls: b.classList.contains('is-away'), vis: cs.visibility, op: cs.opacity }; });
      ok(label + ': is-away robot is visibility:hidden', away.cls && away.vis === 'hidden', away);
      ok(label + ': Tab never lands on the away robot', !(await tabsToBot()));
      const tree = await p.locator('body').ariaSnapshot();
      const named = tree.includes('نصيحة');
      ok(label + ': away robot is not announced in the accessibility tree', !named);
      /* 2. back */
      await p.evaluate(() => { document.querySelector('.s2 .bot').classList.remove('is-away'); });
      await p.waitForTimeout(400);
      const back = await p.evaluate(() => getComputedStyle(document.querySelector('.s2 .bot')).visibility);
      ok(label + ': robot is visible again after is-away clears', back === 'visible', back);
      ok(label + ': Tab reaches the robot when it is back', await tabsToBot());
      const tree2 = await p.locator('body').ariaSnapshot();
      ok(label + ': robot is announced as نصيحة when back', tree2.includes('نصيحة'));
      await ctx.close();
    }
  } finally { await browser.close(); srv.kill(); }
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
