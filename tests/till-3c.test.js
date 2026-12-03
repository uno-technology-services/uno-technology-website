#!/usr/bin/env node
'use strict';
/* Till 3c cleanup: the phase 3b block carries at most 4 !important declarations (each justified by an older !important rule in pos-fix.css / uno-type2.css), the enabled pay button stays brand orange on touch screens after a tap (no sticky lighter hover), and the disabled pay button stays neutral in every viewport. UNO_ROOT overrides the tree under test
   at 390 (phone) and 1440 (desktop). Switch inputs inside labelled rows are excluded (the label row is the target).
   UNO_ROOT overrides the tree under test (used to prove the test fails on the tree before the fix).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/till-targets.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const ROOT = process.env.UNO_ROOT || path.join(__dirname, '..'); const serve = require(path.join(ROOT, 'tests', 'serve'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const PORT = 19209, API = 'http://127.0.0.1:' + PORT;
(async () => {
  const css = fs.readFileSync(path.join(ROOT, 'assets', 'pos-till.css'), 'utf8'); const raw = css.slice(css.indexOf('phase 3b (UI/UX)')); const blk = raw.replace(/\/\*[\s\S]*?\*\//g, '');
  const n = (blk.match(/!important/g) || []).length;
  ok('phase 3b+ block has at most 4 !important declarations (found ' + n + ')', n > 0 && n <= 4, n);
  ok('each !important rule is preceded by a comment explaining the older rule it overrides', raw.split('\n').every((l, i, a) => !/!important/.test(l) || /^\s*\/\*/.test(l) || /\*\//.test(a[i - 1] || '')), null);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'c3-'));
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  let b;
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' }, body: JSON.stringify({ p: { cash: 500, idem: 'c3-1' } }) });
    const cfg = fs.readFileSync(ROOT + '/assets/config.js', 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); b = await chromium.launch();
    for (const [w, h, m, nm] of [[390, 844, true, 'phone'], [768, 1024, true, 'tablet'], [1024, 768, true, 'tablet-landscape'], [1440, 900, false, 'desktop']]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', isMobile: m, hasTouch: m, reducedMotion: 'reduce' });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
      const p = await ctx.newPage(); p.setDefaultTimeout(8000);
      await p.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await p.waitForTimeout(2500);
      const sk = p.locator('#tour-skip'); if (await sk.count()) await sk.click().catch(() => {});
      const pay = w < 1024 ? '#payBtnM' : '#payBtn';
      const bg = (s) => p.evaluate((s) => getComputedStyle(document.querySelector(s)).backgroundColor, s);
      ok(nm + ': disabled pay button is neutral', (await bg(pay)) !== 'rgb(246, 90, 0)', await bg(pay));
      await p.locator('button.tile:not(.is-oos)').nth(0).click(); await p.waitForTimeout(400);
      ok(nm + ': enabled pay button is brand orange', (await bg(pay)) === 'rgb(246, 90, 0)', await bg(pay));
      if (m) { await p.hover(pay); await p.waitForTimeout(250); ok(nm + ': enabled pay button stays brand orange while hover is stuck after a tap', (await bg(pay)) === 'rgb(246, 90, 0)', await bg(pay)); }
      await ctx.close();
    }
  } finally { if (b) await b.close(); srv.kill(); }
  console.log('== till 3c: ' + pass + ' passed, ' + fail + ' failed =='); setTimeout(() => process.exit(fail ? 1 : 0), 200);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
