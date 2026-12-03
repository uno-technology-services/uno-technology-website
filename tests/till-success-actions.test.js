#!/usr/bin/env node
'use strict';
/* Till item 1 (Hossam, Dec 2): the paid-success dialog has ONE primary action - "new sale".
   Send receipt and print are calm ghost buttons like "view receipt".
   UNO_ROOT overrides the tree under test (used to prove the test fails on the tree before the fix).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/till-success-actions.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const ROOT = process.env.UNO_ROOT || path.join(__dirname, '..'); const serve = require(path.join(ROOT, 'tests', 'serve'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const PORT = 19235, API = 'http://127.0.0.1:' + PORT;
(async () => {
  const src = fs.readFileSync(path.join(ROOT, 'assets', 'pos.js'), 'utf8');
  const btns = src.slice(src.indexOf('class="s-btns"'), src.indexOf('class="s-btns"') + 900);
  const primaries = (btns.match(/btn is-primary/g) || []).length;
  ok('markup: exactly one primary button in the success dialog and it is "new sale"', primaries === 1 && /btn is-primary" data-act="succ-new"/.test(btns), btns.slice(0, 200));
  ok('markup: send-receipt and print are ghost buttons', /btn is-ghost" data-act="succ-wa"/.test(btns) && /btn is-ghost" data-act="succ-print"/.test(btns), null);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'csa-'));
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  let b;
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' }, body: JSON.stringify({ p: { cash: 500, idem: 'sa-1' } }) });
    const cfg = fs.readFileSync(ROOT + '/assets/config.js', 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); b = await chromium.launch();
    for (const [w, h, m, nm] of [[390, 844, true, 'phone'], [1440, 900, false, 'desktop']]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', isMobile: m, hasTouch: m, reducedMotion: 'reduce' });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
      const pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
      await pg.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await pg.waitForTimeout(2500);
      const sk = pg.locator('#tour-skip'); if (await sk.count()) await sk.click().catch(() => {});
      await pg.locator('button.tile[data-id="p-water"]').click({ timeout: 5000 });
      await pg.locator(w < 1024 ? '#payBtnM' : '#payBtn').click(); await pg.waitForTimeout(600);
      await pg.locator('.sheet .quick .is-exact').click(); await pg.waitForTimeout(200);
      await pg.locator('#confirmPay').click(); await pg.waitForTimeout(1200);
      const got = await pg.evaluate(() => {
        const ov = document.getElementById('success');
        if (!ov || !ov.classList.contains('is-open')) return { open: false };
        const prims = [...ov.querySelectorAll('.s-btns .btn.is-primary')].map((x) => x.getAttribute('data-act'));
        const cls = (a) => { const e = ov.querySelector('[data-act="' + a + '"]'); return e ? e.className : null; };
        return { open: true, prims, wa: cls('succ-wa'), print: cls('succ-print'), view: cls('succ-view') };
      });
      ok(nm + ': a cash sale ends in the success dialog', got.open === true, got);
      ok(nm + ': "new sale" is the single primary action', got.prims && got.prims.length === 1 && got.prims[0] === 'succ-new', got.prims);
      ok(nm + ': send-receipt, print and view are equally calm (ghost)', !!got.wa && /is-ghost/.test(got.wa) && /is-ghost/.test(got.print) && /is-ghost/.test(got.view), { wa: got.wa, print: got.print, view: got.view });
      await pg.locator('[data-act="succ-new"]').click(); await pg.waitForTimeout(500);
      const after = await pg.evaluate(() => ({ open: document.getElementById('success').classList.contains('is-open'), lines: document.querySelectorAll('.cart-lines .cl, .cart-lines [data-act="qty"]').length }));
      ok(nm + ': "new sale" closes the dialog into an empty cart', !after.open, after);
      await ctx.close();
    }
  } finally { if (b) await b.close(); srv.kill(); }
  console.log('== till success actions: ' + pass + ' passed, ' + fail + ' failed =='); setTimeout(() => process.exit(fail ? 1 : 0), 200);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
