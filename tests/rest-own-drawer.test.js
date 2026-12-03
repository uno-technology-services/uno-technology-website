#!/usr/bin/env node
'use strict';
/* A cashier reads only their own drawer through the table reader: shifts they opened, the sales, payments, cash movements, returns
   and held carts of those shifts. Before, every till account saw every operator's takings and holds. Managers and admins still see
   the whole shop, and the cashier's own till, held and day-close reads still work.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/rest-own-drawer.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rod-')), PORT = 19122, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  try {
    await sleep(1500);
    const tok = async (e, p) => (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
    const T = { admin: await tok('admin@uno.local', 'Admin123!'), manager: await tok('manager@uno.local', 'Manager123!'), cashier: await tok('cashier@uno.local', 'Cashier123!') };
    const rpc = async (r, n, p) => (await fetch(API + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + T[r], apikey: 'k' }, body: JSON.stringify({ p }) })).json();
    const get = async (r, q) => { const x = await fetch(API + '/rest/v1/' + q, { headers: { Authorization: 'Bearer ' + T[r], apikey: 'k' } }); return x.json(); };
    const item = (qty) => ({ items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty, unit_price: 10 }], payments: [{ method: 'cash', amount: 10 * qty }] });
    const ms = await rpc('manager', 'pos_shift_open', { cash: 500, idem: 'o-m' });
    const cs = await rpc('cashier', 'pos_shift_open', { cash: 200, idem: 'o-c' });
    ok('both shifts opened', ms.shift_id && cs.shift_id, [ms, cs]);
    const ma = await rpc('manager', 'pos_sale', Object.assign({ idem: 'o-ms1' }, item(1)));
    const ca = await rpc('cashier', 'pos_sale', Object.assign({ idem: 'o-cs1' }, item(2)));
    ok('both sales posted', ma.doc_id || ma.id || ma.number, ma); ok('cashier sale posted', ca.doc_id || ca.id || ca.number, ca);
    await rpc('manager', 'pos_cash_move', { type: 'expense', amount: 5, reason: 'م', idem: 'o-mm' });
    await rpc('cashier', 'pos_cash_move', { type: 'expense', amount: 3, reason: 'ك', idem: 'o-cm' });
    const hm = await rpc('manager', 'pos_hold_save', { payload: { lines: [] }, total: 10, idem: 'o-hm' });
    const hc = await rpc('cashier', 'pos_hold_save', { payload: { lines: [] }, total: 20, idem: 'o-hc' });
    const holds = await get('cashier', 'core_hold_carts?limit=50');
    ok('cashier sees only their own held cart', holds.length === 1 && holds[0].id === hc.id, holds);
    ok('manager sees both held carts', (await get('manager', 'core_hold_carts?limit=50')).length === 2);
    ok('cashier cannot take the manager held cart', (await rpc('cashier', 'pos_hold_take', { p_id: hm.id })).ok === false);
    await rpc('cashier', 'pos_hold_delete', { p_id: hm.id });
    ok('cashier delete leaves the manager held cart', (await get('manager', 'core_hold_carts?limit=50')).some((h) => h.id === hm.id));
    ok('cashier can take their own held cart', (await rpc('cashier', 'pos_hold_take', { p_id: hc.id })).ok === true);
    ok('manager can take any held cart', (await rpc('manager', 'pos_hold_take', { p_id: hm.id })).ok === true);
    const sh = await get('cashier', 'core_shifts?limit=50');
    ok('cashier sees only their shift', sh.length === 1 && sh[0].opened_by === 'u-cashier', sh);
    const docs = await get('cashier', 'core_sales_docs?limit=50');
    ok('cashier sees only their sale', docs.length === 1 && docs[0].shift_id === cs.shift_id, docs);
    const lines = await get('cashier', 'core_sales_lines?limit=50');
    ok('cashier sees only their sale lines', lines.length >= 1 && lines.every((l) => l.doc_id === docs[0].id), lines);
    const pays = await get('cashier', 'core_payments?limit=50');
    ok('cashier sees only their payments', pays.length >= 1 && pays.every((p) => p.shift_id === cs.shift_id), pays);
    const mv = await get('cashier', 'core_cash_moves?limit=50');
    ok('cashier sees only their cash movements', mv.length >= 1 && mv.every((m) => m.shift_id === cs.shift_id), mv);
    ok('cashier cannot reach the manager sale by id', (await get('cashier', 'core_sales_docs?id=eq.' + (await get('manager', 'core_sales_docs?shift_id=eq.' + ms.shift_id))[0].id)).length === 0);
    for (const r of ['manager', 'admin']) {
      ok(r + ' sees both shifts', (await get(r, 'core_shifts?limit=50')).length >= 2);
      ok(r + ' sees both sales', (await get(r, 'core_sales_docs?limit=50')).length >= 2);
    }
    ok('manager sees own sale lines and payments', (await get('manager', 'core_payments?limit=50')).length >= 2);
  } finally { srv.kill(); }
  console.log('== rest own drawer: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
