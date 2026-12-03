#!/usr/bin/env node
'use strict';
/* Till item 2 (Hossam, Dec 2): sheet contents are always within reach on a phone.
   - pay sheet at 390x844: the quick-cash row is fully visible WITHOUT scrolling (the QA cutoff)
   - pay/discount/customer sheets at 390x844 and 390x420 (keyboard up): every section scrolls
     fully into view inside the sheet body, and the foot buttons are visible without scrolling
   UNO_ROOT overrides the tree under test (used to prove the test fails on the tree before the fix).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/till-sheet-reach.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const ROOT = process.env.UNO_ROOT || path.join(__dirname, '..'); const serve = require(path.join(ROOT, 'tests', 'serve'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const PORT = 19237, API = 'http://127.0.0.1:' + PORT;
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'csr-'));
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  let b;
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' }, body: JSON.stringify({ p: { cash: 500, idem: 'sr-1' } }) });
    const cfg = fs.readFileSync(ROOT + '/assets/config.js', 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); b = await chromium.launch();
    for (const [w, h, nm] of [[390, 844, 'phone'], [390, 420, 'phone-keyboard']]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
      const pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
      await pg.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await pg.waitForTimeout(2500);
      const sk = pg.locator('#tour-skip'); if (await sk.count()) await sk.click().catch(() => {});
      await pg.locator('button.tile[data-id="p-water"]').click({ timeout: 5000 }); await pg.waitForTimeout(300);

      /* helper, run in the page: can every matching element scroll fully into the sheet body's viewport? */
      const reach = (sel) => pg.evaluate(async (s) => {
        const body = document.querySelector('.sheet .sheet-body'); if (!body) return { err: 'no body' };
        const els = [...document.querySelectorAll(s)].filter((e) => e.offsetParent !== null || e.getClientRects().length);
        if (!els.length) return { err: 'missing ' + s };
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const bad = [];
        for (const e of els.slice(0, 6)) {
          e.scrollIntoView({ block: 'start' }); await sleep(60);
          let r = e.getBoundingClientRect(), br = body.getBoundingClientRect();
          if (r.top < br.top - 1) bad.push(['top', Math.round(r.top), Math.round(br.top)]);
          e.scrollIntoView({ block: 'end' }); await sleep(60);
          r = e.getBoundingClientRect(); br = body.getBoundingClientRect();
          if (r.bottom > br.bottom + 1) bad.push(['bottom', Math.round(r.bottom), Math.round(br.bottom)]);
        }
        body.scrollTop = 0;
        return { bad, n: els.length };
      }, sel);
      const footVisible = () => pg.evaluate(() => {
        const f = document.querySelector('.sheet .sheet-foot'); if (!f) return { err: 'no foot' };
        const r = f.getBoundingClientRect();
        const btns = [...f.querySelectorAll('button')].map((x) => { const q = x.getBoundingClientRect(); return q.bottom <= window.innerHeight + 1 && q.top >= 0; });
        return { footTop: Math.round(r.top), vh: window.innerHeight, btns };
      });

      /* --- pay sheet --- */
      await pg.evaluate(() => openSheet('pay')); await pg.waitForTimeout(500);
      const quick = await pg.evaluate(() => {
        const q = document.querySelector('.sheet .quick'); if (!q) return null;
        const r = q.getBoundingClientRect(), f = document.querySelector('.sheet .sheet-foot').getBoundingClientRect(), bd = document.querySelector('.sheet .sheet-body').getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), footTop: Math.round(f.top), bodyTop: Math.round(bd.top), bodyBottom: Math.round(bd.bottom) };
      });
      if (h >= 800) {
        ok(nm + ': the quick-cash row is fully visible without scrolling', !!quick && quick.top >= quick.bodyTop && quick.bottom <= quick.footTop, quick);
      }
      const rp = await reach('.sheet .pay-grid .quick, .sheet .pay-grid .numpad, .sheet .pay-grid .methods, .sheet .pay-grid .paid-box, .sheet .pay-grid .row');
      ok(nm + ': every pay-sheet section scrolls fully into view', !rp.err && rp.bad.length === 0, rp);
      const fp = await footVisible();
      ok(nm + ': pay-sheet foot buttons are on screen', !fp.err && fp.btns.length > 0 && fp.btns.every(Boolean), fp);
      await pg.evaluate(() => closeSheet()); await pg.waitForTimeout(300);

      /* --- discount sheet --- */
      await pg.evaluate(() => openDiscount()); await pg.waitForTimeout(400);
      const rd = await reach('.sheet #discValue, .sheet [data-act="disc-target"], .sheet [data-act="disc-kind"]');
      ok(nm + ': every discount-sheet control scrolls fully into view', !rd.err && rd.bad.length === 0, rd);
      const fd = await footVisible();
      ok(nm + ': discount-sheet foot buttons are on screen', !fd.err && fd.btns.length > 0 && fd.btns.every(Boolean), fd);
      await pg.evaluate(() => closeSheet()); await pg.waitForTimeout(300);

      /* --- customer sheet --- */
      await pg.evaluate(() => openSheet('customer')); await pg.waitForTimeout(400);
      const rc = await reach('.sheet #custSearch, .sheet [data-act="cust-pick"]');
      ok(nm + ': every customer-sheet row scrolls fully into view', !rc.err && rc.bad.length === 0, rc);
      const fc = await footVisible();
      ok(nm + ': customer-sheet foot buttons are on screen', !fc.err && fc.btns.length > 0 && fc.btns.every(Boolean), fc);
      await pg.evaluate(() => closeSheet()); await pg.waitForTimeout(200);
      await ctx.close();
    }
  } finally { if (b) await b.close(); srv.kill(); }
  console.log('== till sheet reach: ' + pass + ' passed, ' + fail + ' failed =='); setTimeout(() => process.exit(fail ? 1 : 0), 200);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
