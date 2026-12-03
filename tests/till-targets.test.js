#!/usr/bin/env node
'use strict';
/* Till touch targets: on the populated till and on the pay sheet, every visible button, role=button and link is at least 44x44
   at 390 (phone) and 1440 (desktop). Switch inputs inside labelled rows are excluded (the label row is the target).
   UNO_ROOT overrides the tree under test (used to prove the test fails on the tree before the fix).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/till-targets.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const ROOT = process.env.UNO_ROOT || path.join(__dirname, '..'); const serve = require(path.join(ROOT, 'tests', 'serve'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const PORT = 19206, API = 'http://127.0.0.1:' + PORT;
const scan = () => [...document.querySelectorAll('button, a[href], [role=button]')].filter((e) => e.offsetParent && !e.closest('[hidden]')).map((e) => { const r = e.getBoundingClientRect(); return { t: (e.getAttribute('aria-label') || e.textContent || e.className).toString().trim().replace(/\s+/g, ' ').slice(0, 20), w: Math.round(r.width), h: Math.round(r.height) }; }).filter((x) => x.w > 0 && (x.h < 44 || x.w < 44));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-'));
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  let b;
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' }, body: JSON.stringify({ p: { cash: 500, idem: 'tt-1' } }) });
    const cfg = fs.readFileSync(ROOT + '/assets/config.js', 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); b = await chromium.launch();
    for (const [w, h, m, nm] of [[390, 844, true, 'phone'], [1440, 900, false, 'desktop']]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', isMobile: m, hasTouch: m, reducedMotion: 'reduce' });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
      const p = await ctx.newPage(); p.setDefaultTimeout(8000);
      await p.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await p.waitForTimeout(2500);
      const sk = p.locator('#tour-skip'); if (await sk.count()) await sk.click().catch(() => {});
      const tiles = p.locator('button.tile:not(.is-oos)'); await tiles.nth(0).click(); await tiles.nth(1).click(); await tiles.nth(1).click(); await p.waitForTimeout(500);
      await p.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch (x) {} }));
      ok(nm + ': till buttons are at least 44x44', (await p.evaluate(scan)).length === 0, await p.evaluate(scan));
      await p.locator(m ? '#payBtnM' : '#payBtn').click(); await p.waitForTimeout(800);
      await p.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch (x) {} }));
      ok(nm + ': pay sheet buttons are at least 44x44', (await p.evaluate(scan)).length === 0, await p.evaluate(scan));
      await ctx.close();
    }
  } finally { if (b) await b.close(); srv.kill(); }
  console.log('== till targets: ' + pass + ' passed, ' + fail + ' failed =='); setTimeout(() => process.exit(fail ? 1 : 0), 200);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
