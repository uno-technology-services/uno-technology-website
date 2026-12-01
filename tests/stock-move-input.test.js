#!/usr/bin/env node
'use strict';
/* Manual stock movements refuse nonsense instead of storing it or crashing: text or infinite quantities (500 / a ledger error before),
   absurd sizes (1e15 was accepted), quantities that round to zero, negative or non-numeric unit cost. A normal movement still posts.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/stock-move-input.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-')), PORT = 19125, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  try {
    await sleep(1500);
    const t = (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json()).access_token;
    const call = async (n, p) => { const x = await fetch(API + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t, apikey: 'k' }, body: JSON.stringify({ p }) }); return { s: x.status, j: await x.json() }; };
    const mv = (o) => call('erp_stock_move', Object.assign({ product_id: 'p-water', warehouse_id: 'wh-1', qty: 1 }, o));
    const before = JSON.stringify((await call('erp_stock_balances', {})).j);
    for (const [n, o] of [['text quantity', { qty: 'abc' }], ['infinite quantity', { qty: '1e999' }], ['huge quantity', { qty: 1e15 }], ['huge negative', { qty: -1e15 }], ['rounds to zero', { qty: 0.00001 }], ['negative cost', { unit_cost: -5 }], ['text cost', { unit_cost: 'x' }]]) {
      const r = await mv(o); ok(n + ' is refused with a business error', r.s === 400 && /^(QTY|COST):/.test(r.j.message || ''), r);
    }
    ok('no refused movement changed the balances', JSON.stringify((await call('erp_stock_balances', {})).j) === before);
    for (const [n, l] of [['huge quantity', { qty: 1e15 }], ['huge cost', { unit_cost: 1e15 }], ['infinite quantity', { qty: '1e999' }]]) {
      const r = await call('erp_purchase_create', { payload: { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', lines: [Object.assign({ product_id: 'p-water', qty: 1, unit_cost: 10 }, l)], post: false } });
      ok('purchase with ' + n + ' is refused with a business error', r.s === 400 && /^QTY:/.test(r.j.message || ''), r);
    }
    const good = await mv({ qty: 2, unit_cost: 6 }); ok('a normal movement still posts', good.s === 200 && good.j.ok, good);
  } finally { srv.kill(); }
  console.log('== stock move input: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
