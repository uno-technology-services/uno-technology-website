#!/usr/bin/env node
'use strict';
/* pos2-eod "Before closing" checklist. Root causes: (1) the count box is pre-filled with the expected cash, so the
   "drawer counted" row read "done" with a green state before anyone counted; (2) the "!" glyph was static, so a done row
   still showed a warning mark; (3) amount rows reused the count rows' data-i keys, so two rows read the same label.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/eod-checklist.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright'); const serve = require('./serve');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eod-')), PORT = 19107, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 'shop.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); const b = await chromium.launch();
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG' });
    await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
    const read = (p) => p.evaluate(() => {
      const rows = [...document.querySelectorAll('.eod-chk-row')].map((r) => ({ warn: r.classList.contains('is-warn'), ic: r.querySelector('.eod-chk-ic').textContent.trim(), v: r.querySelector('b').textContent.trim() }));
      const labels = [...document.querySelectorAll('.sh-card')].filter((c) => c.querySelector('#openHeldV')).map((c) => [...c.querySelectorAll('.sh-kv span')].map((s) => s.textContent.trim()))[0] || [];
      return { rows, labels };
    });
    let p = await ctx.newPage(); await p.goto('http://127.0.0.1:' + stat.port + '/pos2-eod.html', { waitUntil: 'load' }); await p.waitForTimeout(1800);
    let r = await read(p);
    ok('no open shift: nothing reads as counted or explained', r.rows.slice(2).every((x) => x.warn && x.ic === '!'), r.rows);
    ok('"still open" rows each have their own label', new Set(r.labels).size === r.labels.length && r.labels.length === 5, r.labels);
    await p.close();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' }, body: JSON.stringify({ p: { cash: 500, idem: 'eod-chk-1' } }) });
    p = await ctx.newPage(); await p.goto('http://127.0.0.1:' + stat.port + '/pos2-eod.html', { waitUntil: 'load' }); await p.waitForTimeout(2200);
    r = await read(p);
    ok('open shift, count box only pre-filled: drawer is NOT counted', r.rows[2].warn && r.rows[2].ic === '!', r.rows[2]);
    await p.click('[data-tab=count]'); await p.waitForTimeout(300); const pre = await p.inputValue('#counted'); ok('pre-fill is the expected cash (500.00)', /^500/.test(pre.replace(/,/g, '')), pre); await p.fill('#counted', '500.00'); await p.waitForTimeout(300); r = await read(p);
    ok('after the cashier enters the count: counted, glyph is a check', !r.rows[2].warn && r.rows[2].ic === '\u2713', r.rows[2]);
    ok('count equals expected: variance row done with a check', !r.rows[3].warn && r.rows[3].ic === '\u2713', r.rows[3]);
    await p.fill('#counted', '480.00'); await p.waitForTimeout(300); r = await read(p);
    ok('count short and no note: variance row warns with "!"', r.rows[3].warn && r.rows[3].ic === '!', r.rows[3]);
    await b.close();
  } finally { srv.kill(); }
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
