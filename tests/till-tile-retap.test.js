#!/usr/bin/env node
'use strict';
/* Till item 5-4 (Hossam, Dec 2): re-tapping a tile that is already in the cart must not add another
   unit - the inline stepper is the only tap path for quantity. A first tap adds one, a body re-tap
   changes nothing, the stepper +/- still works. Barcode adds do not go through the tile handler.
   UNO_ROOT overrides the tree under test (used to prove the test fails on the tree before the fix).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/till-tile-retap.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const ROOT = process.env.UNO_ROOT || path.join(__dirname, '..'); const serve = require(path.join(ROOT, 'tests', 'serve'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const PORT = 19234, API = 'http://127.0.0.1:' + PORT;
(async () => {
  const src = fs.readFileSync(path.join(ROOT, 'assets', 'pos.js'), 'utf8');
  ok('the add handler skips tiles already in the cart', /case 'add':[\s\S]{0,700}inCart[\s\S]{0,200}if \(!inCart\) addProduct/.test(src), null);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'retap-'));
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  let b;
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' }, body: JSON.stringify({ p: { cash: 500, idem: 'retap-1' } }) });
    const cfg = fs.readFileSync(ROOT + '/assets/config.js', 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); b = await chromium.launch();
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG', reducedMotion: 'reduce' });
    await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
    const pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
    await pg.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await pg.waitForTimeout(2500);
    const sk = pg.locator('#tour-skip'); if (await sk.count()) await sk.click().catch(() => {});
    await pg.waitForSelector('.tile[data-id="p-water"]', { timeout: 9000 }).catch(() => {});
    const qtyOf = () => pg.evaluate(() => {
      const l = (typeof state !== 'undefined' && state.cart) ? state.cart.lines.filter((x) => x.productId === 'p-water') : [];
      return { qty: l.reduce((s, x) => s + x.qty, 0), lines: l.length,
        stepper: !!document.querySelector('.tile[data-id="p-water"] .t-step') };
    });
    await pg.evaluate(() => { document.querySelector('.tile[data-id="p-water"]').click(); });
    await pg.waitForTimeout(400);
    const one = await qtyOf();
    ok('first tap adds one unit and shows the stepper', one.qty === 1 && one.lines === 1 && one.stepper, one);
    await pg.evaluate(() => { document.querySelector('.tile[data-id="p-water"]').click(); });
    await pg.waitForTimeout(300);
    await pg.evaluate(() => { document.querySelector('.tile[data-id="p-water"]').click(); });
    await pg.waitForTimeout(400);
    const two = await qtyOf();
    ok('re-tapping the tile body adds nothing (stepper stays)', two.qty === 1 && two.lines === 1 && two.stepper, two);
    await pg.evaluate(() => { const s2 = document.querySelector('.tile[data-id="p-water"] .t-step .t-sb[data-act="tile-inc"]'); if (s2) s2.click(); });
    await pg.waitForTimeout(400);
    const three = await qtyOf();
    ok('the stepper plus still raises the quantity', three.qty === 2 && three.lines === 1, three);
    await pg.evaluate(() => { const s3 = document.querySelector('.tile[data-id="p-water"] .t-step .t-sb[data-act="tile-dec"]'); if (s3) s3.click(); });
    await pg.waitForTimeout(400);
    const four = await qtyOf();
    ok('the stepper minus still lowers the quantity', four.qty === 1 && four.lines === 1, four);
    await ctx.close();
  } finally { if (b) await b.close(); srv.kill(); }
  console.log('== till tile retap: ' + pass + ' passed, ' + fail + ' failed =='); setTimeout(() => process.exit(fail ? 1 : 0), 200);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
