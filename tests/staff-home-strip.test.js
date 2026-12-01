#!/usr/bin/env node
'use strict';
/* The staff home strip (sales today, invoices, drawer cash) and the manager overview need rpt_overview and
   rpt_pos_cash. They were missing locally, so the strip stayed hidden while onboarding promised it.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/staff-home-strip.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright'); const serve = require('./serve');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shs-')), PORT = 19101, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 'shop.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' }); await sleep(2400);
  const login = async (e, p) => (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json());
  const rpc = async (t, n, p) => { const r = await fetch(API + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) }); let d = null; try { d = await r.json(); } catch (e) {} return { s: r.status, d }; };
  try {
    const adm = await login('admin@uno.local', 'Admin123!'), cash = await login('cashier@uno.local', 'Cashier123!');
    await rpc(cash.access_token, 'pos_shift_open', { cash: 300, idem: 'shs-sh' });
    await rpc(cash.access_token, 'pos_sale', { idem: 'shs-1', items: [{ product_id: 'p-rice', warehouse_id: 'wh-1', description: 'أرز', qty: 2, unit_price: 38 }], payments: [{ method: 'cash', amount: 100 }] });
    const d = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
    const o = await rpc(adm.access_token, 'rpt_overview', { from: d, to: d });
    ok('rpt_overview answers with today\'s sales', o.s === 200 && o.d.invoices === 1 && o.d.sales_total === 76 && o.d.net_sales === 76, o.d);
    ok('rpt_overview carries the fields both pages read', o.d && ['avg_ticket', 'returns_total', 'returns_count', 'collected_total', 'cash_collected', 'open_shifts', 'series'].every((k) => k in o.d) && o.d.open_shifts === 1, o.d);
    const pc = await rpc(adm.access_token, 'rpt_pos_cash', { from: d, to: d });
    const open = pc.d && pc.d.shifts && pc.d.shifts.filter((s) => !s.closed_at);
    ok('rpt_pos_cash lists the open shift with its expected cash (300 opening + 76 net cash, change excluded)', pc.s === 200 && open.length === 1 && open[0].expected === 376 && open[0].cash_sales === 76, pc.d);
    const cashRole = await rpc(cash.access_token, 'rpt_overview', { from: d, to: d });
    ok('a cashier without report rights is refused, not shown the numbers', cashRole.s !== 200, cashRole);
    // the page: the strip must show on the staff home for the admin
    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); const b = await chromium.launch();
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG', isMobile: true, hasTouch: true });
    await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_sa_onb', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3500, email: adm.user.email, uid: adm.user.id, signed_at: Date.now() });
    const pg = await ctx.newPage(); await pg.goto('http://127.0.0.1:' + stat.port + '/app.html', { waitUntil: 'load' }); await pg.waitForTimeout(3500);
    const st = await pg.evaluate(() => { const e = document.getElementById('hstrip'); return e ? { hidden: e.hidden, text: e.innerText.replace(/\s+/g, ' ') } : null; });
    ok('the home strip is visible and shows sales 76 and 1 invoice', st && !st.hidden && /76/.test(st.text) && /1/.test(st.text), st);
    ok('the strip shows the open drawer cash', st && /376/.test(st.text), st);
    await pg.screenshot({ path: '/downloads/ui-shots/staff-home-strip-mobile.png' });
    await b.close();
  } finally { srv.kill(); }
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
