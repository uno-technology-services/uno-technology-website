#!/usr/bin/env node
'use strict';
/* Till item 4a-2 (QA on 94fd07d, relayed by Main): the catalog read must survive a products table
   that has no image column. Production Supabase answers such a select with 400 (PostgREST 42703),
   and before this fix that one rejection killed the whole catalog load.
   - pos-live.js retries the products read without the image column, but only on a 400
   - with every image-select read intercepted and failed with a PostgREST-shaped 400, the till still
     loads its full catalogue, paints tiles, and every tile keeps the designed fallback (no photo)
   UNO_ROOT overrides the tree under test (used to prove the test fails on the tree before the fix).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/till-catalog-fallback.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const ROOT = process.env.UNO_ROOT || path.join(__dirname, '..'); const serve = require(path.join(ROOT, 'tests', 'serve'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const PORT = 19213, API = 'http://127.0.0.1:' + PORT;
(async () => {
  const live = fs.readFileSync(path.join(ROOT, 'assets', 'pos-live.js'), 'utf8');
  const imgSel = /products\?select=[^'"]*is_demo,image&active/;
  const plainSel = /products\?select=[^'"]*is_demo&active/;
  ok('catalog read retries without the image column only for the missing-column 400 (42703 or message naming products.image)',
    imgSel.test(live) && plainSel.test(live) && /status === 400/.test(live) && /42703/.test(live) && /products\\.image\//.test(live), null);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cfbk-'));
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  let b;
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' }, body: JSON.stringify({ p: { cash: 500, idem: 'cfbk-1' } }) });
    const cfg = fs.readFileSync(ROOT + '/assets/config.js', 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); b = await chromium.launch();
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG', reducedMotion: 'reduce' });
    await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
    const pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
    const seen = { withImage: 0, withoutImage: 0 };
    await pg.route('**/rest/v1/products*', (route) => {
      const url = route.request().url();
      if (/select=[^&]*image/.test(decodeURIComponent(url))) {
        seen.withImage++;
        /* exactly what PostgREST says when the column is missing */
        route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: '42703', details: null, hint: null, message: 'column products.image does not exist' }) });
      } else { seen.withoutImage++; route.continue(); }
    });
    await pg.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await pg.waitForTimeout(2500);
    const sk = pg.locator('#tour-skip'); if (await sk.count()) await sk.click().catch(() => {});
    await pg.waitForSelector('.tile[data-id="p-milk"]', { timeout: 9000 }).catch(() => {});
    const st = await pg.evaluate(() => {
      const tiles = Array.from(document.querySelectorAll('.tile'));
      return { tileCount: tiles.length, withPhoto: tiles.filter((t) => { const m = t.querySelector('.mono'); return m && m.classList.contains('has-img'); }).length,
        products: (typeof state !== 'undefined' && state.products) ? state.products.length : -1 };
    });
    ok('the 400 on the image select was answered, then retried without it', seen.withImage >= 1 && seen.withoutImage >= 1, seen);
    ok('the catalog still loads and paints tiles', st.tileCount >= 6 && st.products >= 6, st);
    ok('every tile keeps the designed fallback (no photo class anywhere)', st.tileCount > 0 && st.withPhoto === 0, st);
    await ctx.close();

    /* a 400 that is NOT the missing column must fail loud: no silent retry, no tiles */
    const ctx2 = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG', reducedMotion: 'reduce' });
    await ctx2.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
    const pg2 = await ctx2.newPage(); pg2.setDefaultTimeout(8000);
    const seen2 = { withImage: 0, withoutImage: 0 };
    await pg2.route('**/rest/v1/products*', (route) => {
      const url = route.request().url();
      if (/select=[^&]*image/.test(decodeURIComponent(url))) {
        seen2.withImage++;
        route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: '42601', details: null, hint: null, message: 'syntax error at or near active' }) });
      } else { seen2.withoutImage++; route.continue(); }
    });
    await pg2.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await pg2.waitForTimeout(4000);
    const st2 = await pg2.evaluate(() => ({ tiles: document.querySelectorAll('.tile').length,
      products: (typeof state !== 'undefined' && state.products) ? state.products.length : -1 }));
    ok('an unrelated 400 fails loud: no retry, no catalog', st2.tiles === 0 && st2.products === 0 && seen2.withoutImage === 0, { st2, seen2 });
    await ctx2.close();
  } finally { if (b) await b.close(); srv.kill(); }
  console.log('== till catalog fallback: ' + pass + ' passed, ' + fail + ' failed =='); setTimeout(() => process.exit(fail ? 1 : 0), 200);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
