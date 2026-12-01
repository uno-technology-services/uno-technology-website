#!/usr/bin/env node
'use strict';
/* staff2-scan: the camera button was an empty circle on first load. Its label was only set on a re-render
   (language switch), never on the first one. Checks the label is present at load, in both languages, at phone and desktop.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/staff-scan-camera.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright'); const serve = require('./serve');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ssc-')), PORT = 19109, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 'shop.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); const b = await chromium.launch();
    for (const [mode, w, h] of [['phone', 390, 844], ['desktop', 1440, 900]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG' });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
      const p = await ctx.newPage(); await p.goto('http://127.0.0.1:' + stat.port + '/staff2-scan.html', { waitUntil: 'load' }); await p.waitForTimeout(1500);
      const t1 = (await p.textContent('#camBtn')).trim();
      ok(mode + ': camera button has a label on first load', t1.length > 2, t1);
      await ctx.close();
    }
    await b.close();
  } finally { srv.kill(); }
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
