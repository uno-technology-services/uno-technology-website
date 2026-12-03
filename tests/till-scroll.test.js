#!/usr/bin/env node
'use strict';
/* Till item 4c (Hossam, Dec 2 via Main): small-screen scroll - every panel scrolls, the pay button
   stays reachable, and nothing is hidden under another bar at 390 and 768.
   - the grid scrolls to its last tile and that tile clears the mobile bar
   - the cart sheet scrolls its lines and its own dock (with the pay button) is the bottom of the sheet
   - the sheet's pay button is tappable: the mobile bar must not cover it while the sheet is open
   - desktop keeps working: the dock pay button stays put with a long cart
   UNO_ROOT overrides the tree under test (used to prove the test fails on the tree before the fix).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/till-scroll.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const ROOT = process.env.UNO_ROOT || path.join(__dirname, '..'); const serve = require(path.join(ROOT, 'tests', 'serve'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const PORT = 19231, API = 'http://127.0.0.1:' + PORT;
const closeSheets = async (pg) => {
  for (let i = 0; i < 3; i++) {
    const open = await pg.evaluate(() => !!document.querySelector('.sheet.is-open'));
    if (!open) return;
    await pg.evaluate(() => { const s = document.getElementById('scrim'); if (s) s.click(); });
    await pg.waitForTimeout(450);
  }
};
const IDS = ['p-milk', 'p-cheese', 'p-rice', 'p-biscuit', 'p-juice', 'p-croissant', 'p-water', 'p-soda', 'p-yogurt', 'p-bread', 'p-chips', 'p-sugar', 'p-oil', 'p-soap'];
(async () => {
  const css = fs.readFileSync(path.join(ROOT, 'assets', 'pos-till.css'), 'utf8');
  ok('the mobile bar steps aside while the cart sheet is open (rule exists)',
    /body:has\(\.cart\.is-open\) \.mbar\s*\{\s*display:\s*none/.test(css.replace(/\s+/g, ' ')), null);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scrl-'));
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  let b;
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' }, body: JSON.stringify({ p: { cash: 500, idem: 'scrl-1' } }) });
    const cfg = fs.readFileSync(ROOT + '/assets/config.js', 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); b = await chromium.launch();
    for (const [w, h, m, nm] of [[390, 844, true, 'phone'], [768, 1024, true, 'tablet']]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', isMobile: m, hasTouch: m, reducedMotion: 'reduce' });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
      const pg = await ctx.newPage(); pg.setDefaultTimeout(9000);
      await pg.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await pg.waitForTimeout(2500);
      const sk = pg.locator('#tour-skip'); if (await sk.count()) await sk.click().catch(() => {});
      await pg.waitForSelector('.tile[data-id="p-milk"]', { timeout: 9000 }).catch(() => {});
      /* fill the cart past what any sheet can show at once */
      await pg.evaluate((ids) => { ids.forEach((id) => { const t = document.querySelector('.tile[data-id="' + id + '"]'); if (t) t.click(); }); }, IDS);
      await pg.waitForTimeout(600);
      await closeSheets(pg); /* weighted tiles open the weight sheet: accept and close it like a cashier would */

      /* the grid panel scrolls and its last tile clears the mobile bar */
      const grid = await pg.evaluate(() => {
        const gs = document.querySelector('.grid-scroll'), bar = document.getElementById('mBar');
        if (!gs || !bar) return null;
        gs.scrollTop = gs.scrollHeight;
        const tiles = gs.querySelectorAll('.tile'); const last = tiles[tiles.length - 1];
        const lr = last.getBoundingClientRect(), br = bar.getBoundingClientRect();
        return { canScroll: gs.scrollHeight > gs.clientHeight + 40, scrolled: gs.scrollTop > 0, lastBottom: lr.bottom, barTop: br.top, vh: innerHeight };
      });
      ok(nm + ': the grid scrolls and the last tile is fully visible above the mobile bar',
        !!(grid && grid.canScroll && grid.scrolled && grid.lastBottom <= grid.barTop + 1), grid);

      /* the bar's cart button itself must be a real tap target, then open the sheet */
      const mbTap = await pg.evaluate(() => {
        const mb = document.querySelector('#mBar .mb-info'); if (!mb) return null;
        const r = mb.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!(hit && (hit === mb || mb.contains(hit)));
      });
      ok(nm + ': the bar cart button is a real tap target', !!mbTap, mbTap);
      await pg.evaluate(() => { const mb = document.querySelector('#mBar .mb-info'); if (mb) mb.click(); });
      await pg.waitForSelector('#cart.is-open', { timeout: 4000 }).catch(() => {});
      await pg.waitForTimeout(600);
      const sheet = await pg.evaluate(() => {
        const cart = document.getElementById('cart'), lines = document.getElementById('cartLines');
        const pay = document.getElementById('payBtn'), bar = document.getElementById('mBar');
        if (!cart || !pay) return null;
        const cr = cart.getBoundingClientRect(), pr = pay.getBoundingClientRect(), br = bar.getBoundingClientRect();
        const barVisible = getComputedStyle(bar).display !== 'none';
        /* what a tap on the pay button's center would actually hit */
        const hit = document.elementFromPoint(pr.left + pr.width / 2, pr.top + pr.height / 2);
        const hitPay = !!(hit && (hit === pay || pay.contains(hit)));
        let scroll = null;
        if (lines) {
          lines.scrollTop = lines.scrollHeight;
          const ls = lines.querySelectorAll('.line'); const lastLine = ls[ls.length - 1];
          const ll = lastLine ? lastLine.getBoundingClientRect() : null;
          scroll = { canScroll: lines.scrollHeight > lines.clientHeight + 40, scrolled: lines.scrollTop > 0,
            lastLineBottom: ll ? ll.bottom : null, dockTop: pr.top };
        }
        return { sheetOpen: cr.bottom <= innerHeight + 1 && cr.height > 100, barVisible,
          payInView: pr.top >= 0 && pr.bottom <= innerHeight + 1, hitPay, scroll };
      });
      ok(nm + ': the open sheet is not covered by the mobile bar', !!(sheet && sheet.sheetOpen && !sheet.barVisible), sheet && { sheetOpen: sheet.sheetOpen, barVisible: sheet.barVisible });
      ok(nm + ': the sheet pay button is on screen and a tap lands on it', !!(sheet && sheet.payInView && sheet.hitPay), sheet && { payInView: sheet.payInView, hitPay: sheet.hitPay });
      ok(nm + ': the cart lines scroll and the last line stops above the dock',
        !!(sheet && sheet.scroll && sheet.scroll.canScroll && sheet.scroll.scrolled && sheet.scroll.lastLineBottom <= sheet.scroll.dockTop + 1), sheet && sheet.scroll);
      await ctx.close();
    }

    /* desktop guard: long cart, dock pay stays visible, lines scroll */
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG', reducedMotion: 'reduce' });
    await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
    const pg = await ctx.newPage(); pg.setDefaultTimeout(9000);
    await pg.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await pg.waitForTimeout(2500);
    const sk = pg.locator('#tour-skip'); if (await sk.count()) await sk.click().catch(() => {});
    await pg.waitForSelector('.tile[data-id="p-milk"]', { timeout: 9000 }).catch(() => {});
    await pg.evaluate((ids) => { ids.forEach((id) => { const t = document.querySelector('.tile[data-id="' + id + '"]'); if (t) t.click(); }); }, IDS);
    await pg.waitForTimeout(600);
    await closeSheets(pg);
    const desk = await pg.evaluate(() => {
      const lines = document.getElementById('cartLines'), pay = document.getElementById('payBtn');
      if (!lines || !pay) return null;
      lines.scrollTop = lines.scrollHeight;
      const pr = pay.getBoundingClientRect();
      const hit = document.elementFromPoint(pr.left + pr.width / 2, pr.top + pr.height / 2);
      return { canScroll: lines.scrollHeight > lines.clientHeight + 40, scrolled: lines.scrollTop > 0,
        payInView: pr.top >= 0 && pr.bottom <= innerHeight + 1, hitPay: !!(hit && (hit === pay || pay.contains(hit))) };
    });
    ok('desktop: the cart lines scroll and the dock pay button stays put and tappable',
      !!(desk && desk.canScroll && desk.scrolled && desk.payInView && desk.hitPay), desk);
    await ctx.close();
  } finally { if (b) await b.close(); srv.kill(); }
  console.log('== till scroll: ' + pass + ' passed, ' + fail + ' failed =='); setTimeout(() => process.exit(fail ? 1 : 0), 200);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
