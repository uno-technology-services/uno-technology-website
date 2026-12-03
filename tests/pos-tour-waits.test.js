#!/usr/bin/env node
'use strict';
/* On a first visit the POS drew its tutorial bubble over the "open a shift" sheet: two overlays at once, the bubble
   pointing at a search box the dimmed till would not let the cashier touch. The tour now waits until no sheet is up.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/pos-tour-waits.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright'); const serve = require('./serve');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ptw-')), PORT = 19104, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 'shop.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' }); await sleep(2400);
  try {
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); const b = await chromium.launch();
    for (const [mode, w, h, m] of [['phone', 390, 844, true], ['desktop', 1440, 900, false]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', isMobile: m, hasTouch: m });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3500, email: adm.user.email, uid: adm.user.id, signed_at: Date.now() });
      const p = await ctx.newPage(); await p.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' });
      await p.waitForTimeout(6500);
      const st = await p.evaluate(() => ({ sheet: !!document.querySelector('#scrim.is-open'), tour: [...document.querySelectorAll('[role=dialog]')].some((e) => /\d\s*\/\s*\d/.test(e.textContent) && /تخطي|Skip/.test(e.textContent)) }));
      ok(mode + ': the open-shift sheet is up and no tour bubble is drawn over it', st.sheet && !st.tour, st);
      await p.screenshot({ path: '/downloads/ui-shots/pos-tour-waits-' + mode + '.png' });
      await p.click('.btn.is-ghost'); await p.waitForTimeout(3500);
      const st2 = await p.evaluate(() => ({ sheet: !!document.querySelector('#scrim.is-open'), tour: [...document.querySelectorAll('[role=dialog]')].some((e) => /\d\s*\/\s*\d/.test(e.textContent) && /تخطي|Skip/.test(e.textContent)) }));
      ok(mode + ': once the sheet is closed the tour starts', !st2.sheet && st2.tour, st2);
      await ctx.close();
    }
    await b.close();
  } finally { srv.kill(); }
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
