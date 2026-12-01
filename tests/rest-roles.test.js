#!/usr/bin/env node
'use strict';
/* The REST table reader answered every signed-in account the same: a technician (chats and own attendance only) could read all sales,
   cash movements, customer balances and phone numbers, and a cashier could read cost prices from core_item_settings, which the RPCs
   hide unless the role has report.view_cost. Now: accounts with no shop permission get the catalogue and settings tables only; cost is
   removed (and cannot be selected, sorted or filtered on) without report.view_cost or core.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/rest-roles.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-')), PORT = 19121, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  try {
    await sleep(1500);
    const tok = async (e, p) => (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
    const T = { admin: await tok('admin@uno.local', 'Admin123!'), manager: await tok('manager@uno.local', 'Manager123!'), cashier: await tok('cashier@uno.local', 'Cashier123!'), tech: await tok('tech@uno.local', 'Tech123!') };
    const get = async (r, q) => { const x = await fetch(API + '/rest/v1/' + q, { headers: { Authorization: 'Bearer ' + T[r], apikey: 'k' } }); let j = null; try { j = await x.json(); } catch (e) {} return { s: x.status, j }; };
    for (const t of ['core_partners', 'core_sales_docs', 'core_payments', 'core_cash_moves', 'core_shifts', 'core_stock_levels', 'core_item_settings', 'core_returns']) {
      ok('technician cannot read ' + t, (await get('tech', t + '?limit=2')).s === 400);
      ok('cashier can still read ' + t, (await get('cashier', t + '?limit=2')).s === 200);
    }
    for (const t of ['products', 'categories', 'receipt_footer']) ok('technician can read ' + t, (await get('tech', t + '?limit=2')).s === 200);
    const cs = await get('cashier', 'core_item_settings?limit=3');
    ok('cashier rows carry no cost', cs.j.length > 0 && cs.j.every((r) => !('cost' in r)), cs.j && cs.j[0]);
    ok('cashier cannot select cost', (await get('cashier', 'core_item_settings?select=cost')).s === 400);
    ok('cashier cannot order by cost', (await get('cashier', 'core_item_settings?order=cost.desc')).s === 400);
    ok('cashier cannot filter on cost', (await get('cashier', 'core_item_settings?cost=gt.1')).s === 400);
    for (const r of ['admin', 'manager']) { const x = await get(r, 'core_item_settings?limit=3'); ok(r + ' still sees cost', x.j.some((q) => 'cost' in q), x.j && x.j[0]); }
  } finally { srv.kill(); }
  console.log('== rest roles: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
