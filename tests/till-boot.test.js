#!/usr/bin/env node
'use strict';
/* Till boot smoke: the page reaches the grid with a catalogue, every tile carries its stock bar, and
   nothing threw on the way. This exists because a catalogue read inserted mid-batch shifted the
   positions the till reads by index, and the only symptom was a login screen. Run:
   node tests/till-boot.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const R = path.join(__dirname, '..');
const serve = require(path.join(R, 'tests', 'serve'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };

(async () => {
  const PORT = 19700 + Math.floor(Math.random() * 80), API = 'http://127.0.0.1:' + PORT;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'boot-'));
  const srv = spawn('node', [path.join(R, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  let b;
  try {
    await sleep(2500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' }, body: JSON.stringify({ p: { cash: 500, idem: 'boot-1' } }) });
    const cfg = fs.readFileSync(path.join(R, 'assets/config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(R, { '/assets/config.js': cfg });
    b = await chromium.launch();
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
    await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' });
    await p.waitForTimeout(2600);
    const skip = p.locator('#tour-skip'); if (await skip.count()) await skip.click().catch(() => {});
    await p.waitForTimeout(400);
    const seen = await p.evaluate(() => ({
      tiles: document.querySelectorAll('.tile').length,
      bars: document.querySelectorAll('.tile .ssb').length,
      states: Array.from(document.querySelectorAll('.tile .ssb')).map((e) => e.getAttribute('data-state')),
      widths: Array.from(document.querySelectorAll('.tile .ssb')).map((e) => Math.round(e.getBoundingClientRect().width)),
      lib: typeof window.UnoStock,
      login: !!document.querySelector('input[type=password]')
    }));
    ok('the till reaches the grid instead of the login screen', seen.login === false && seen.tiles > 0, seen);
    ok('the stock component is loaded', seen.lib === 'object', seen.lib);
    ok('every tile carries a bar', seen.bars === seen.tiles, seen);
    ok('every bar has width to fill', seen.widths.every((w) => w > 20), seen.widths.slice(0, 5));
    ok('each bar carries a known state', seen.states.every((s) => ['ok', 'watch', 'low', 'crit', 'out', 'none'].indexOf(s) >= 0), seen.states.slice(0, 5));
    ok('nothing threw on the way', errors.length === 0, errors.slice(0, 2));
  } catch (e) {
    fail++; console.log('FAIL boot harness', e.message);
  } finally { if (b) await b.close(); try { srv.kill(); } catch (e) {} }
  console.log('== till boot: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
