#!/usr/bin/env node
'use strict';
/* The till, held, returns, shift and end-of-day screens still load and read their own data for a cashier (scoped drawer) and for a
   manager: no page error, no rejected data request, and the held screen shows the signed-in operator's own cart and not the other's.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/till-roles-ui.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright'); const serve = require('./serve');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 600)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-')), PORT = 19123, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  let b, stat;
  try {
    await sleep(1500);
    const login = async (e, p) => (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json());
    const S = { cashier: await login('cashier@uno.local', 'Cashier123!'), manager: await login('manager@uno.local', 'Manager123!') };
    const rpc = async (r, n, p) => (await fetch(API + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S[r].access_token, apikey: 'k' }, body: JSON.stringify({ p }) })).json();
    for (const r of ['cashier', 'manager']) {
      await rpc(r, 'pos_shift_open', { cash: 100, idem: 'u-' + r });
      await rpc(r, 'pos_sale', { idem: 'us-' + r, items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 1, unit_price: 10 }], payments: [{ method: 'cash', amount: 10 }] });
      await rpc(r, 'pos_hold_save', { payload: { lines: [{ product_id: 'p-water', qty: 1 }] }, name: 'hold-' + r, total: 10, idem: 'uh-' + r });
    }
    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    stat = await serve.start(ROOT, { '/assets/config.js': cfg }); b = await chromium.launch();
    for (const r of ['cashier', 'manager']) {
      const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG' });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); } catch (e) {} }, { access_token: S[r].access_token, refresh_token: S[r].refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
      for (const pg of ['pos.html', 'pos2-held.html', 'pos2-eod.html', 'pos2-returns.html', 'pos2-shift.html', 'pos2-pay.html']) {
        const p = await ctx.newPage(); const errs = [], bad = [];
        p.on('pageerror', (e) => errs.push(String(e.message).slice(0, 100)));
        p.on('response', (x) => { if (x.url().startsWith(API) && x.status() >= 400 && !/\/auth\//.test(x.url())) bad.push(x.status() + ' ' + x.url().replace(API, '').slice(0, 80)); });
        await p.goto('http://127.0.0.1:' + stat.port + '/' + pg, { waitUntil: 'load' }); await p.waitForTimeout(1800);
        const txt = await p.evaluate(() => document.body.innerText);
        ok(r + ' ' + pg + ': no page error and no rejected data request', !errs.length && !bad.length, { errs, bad });
        ok(r + ' ' + pg + ': renders', txt.length > 40);
        if (pg === 'pos2-held.html') {
          ok(r + ' held screen shows own cart', txt.includes('hold-' + r), txt.slice(0, 200));
          if (r === 'cashier') ok('cashier held screen does not show the manager cart', !txt.includes('hold-manager'));
        }
        await p.close();
      }
      await ctx.close();
    }
  } finally { try { await b.close(); } catch (e) {} srv.kill(); }
  console.log('== till roles ui: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
