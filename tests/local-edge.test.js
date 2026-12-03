#!/usr/bin/env node
'use strict';
/* Local backend edge cases: restart persistence, concurrent duplicate idem, oversell guard.
   Run: node tests/local-edge.test.js  (spawns local/server.js on a temp port/db) */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const PORT = 18791, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'edge-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
let srv;
function start() {
  srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
  return new Promise((r) => setTimeout(r, 1200));
}
function stop() { try { srv.kill(); } catch (e) {} return new Promise((r) => setTimeout(r, 400)); }
async function login() {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'cashier@uno.local', password: 'Cashier123!' }) });
  return (await r.json()).access_token;
}
async function rpc(tok, name, p) {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p }) });
  return { s: r.status, d: await r.json() };
}
async function get(tok, q) { const r = await fetch(URL_ + '/rest/v1/' + q, { headers: { Authorization: 'Bearer ' + tok } }); return r.json(); }
(async () => {
  await start();
  try {
    const tok = await login();
    ok('shift open', (await rpc(tok, 'pos_shift_open', { cash: 500, idem: 'e-shift' })).s === 200);

    // 1) concurrent duplicate idem: the same sale submitted twice in parallel must book once
    const args = { idem: 'e-dup-1', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 1, unit_price: 10 }],
      payments: [{ method: 'cash', amount: 10 }] };
    const both = await Promise.all([rpc(tok, 'pos_sale', args), rpc(tok, 'pos_sale', args)]);
    ok('double-tap: both calls answer 200', both.every((x) => x.s === 200), both.map((x) => x.s));
    ok('double-tap: same invoice number', both[0].d.number === both[1].d.number, both.map((x) => x.d.number));
    const docs1 = await get(tok, 'core_sales_docs?select=number&idem_key=eq.e-dup-1');
    ok('double-tap: exactly one invoice booked', docs1.length === 1, docs1);

    // 2) oversell guard: qty beyond stock is refused, stock unchanged
    const stockBefore = (await get(tok, 'core_stock_levels?product_id=eq.p-oil&warehouse_id=eq.wh-1'))[0].qty;
    const over = await rpc(tok, 'pos_sale', { idem: 'e-over-1', items: [{ product_id: 'p-oil', warehouse_id: 'wh-1', description: 'زيت', qty: stockBefore + 1, unit_price: 65 }],
      payments: [{ method: 'cash', amount: 65 * (stockBefore + 1) }] });
    ok('oversell refused', over.s === 400 && /غير كافية/.test(over.d.message || ''), over.d);
    const stockAfter = (await get(tok, 'core_stock_levels?product_id=eq.p-oil&warehouse_id=eq.wh-1'))[0].qty;
    ok('stock unchanged after refused sale', stockAfter === stockBefore, { stockBefore, stockAfter });

    // 3) restart mid-shift: data survives, numbering continues, expected drawer keeps accumulating
    const before = (await rpc(tok, 'pos_shift_expected', {})).d;
    await stop(); await start();
    const tok2 = await login();
    const after = (await rpc(tok2, 'pos_shift_expected', {})).d;
    ok('shift survives restart (same shift, same expected)', after.shift_id === before.shift_id && after.expected === before.expected, { before, after });
    const sale2 = await rpc(tok2, 'pos_sale', { idem: 'e-post-restart', items: [{ product_id: 'p-soda', warehouse_id: 'wh-1', description: 'صودا', qty: 1, unit_price: 25 }],
      payments: [{ method: 'cash', amount: 25 }] });
    ok('sale after restart gets the next invoice number', sale2.s === 200 && sale2.d.number === 'INV-00002', sale2.d);
    const exp2 = (await rpc(tok2, 'pos_shift_expected', {})).d;
    ok('expected drawer continues after restart', exp2.expected === before.expected + 25, exp2);

    // 4) a shop that imported its history: invoice numbers already in use, counter still at zero
    await stop();
    {
      const { DatabaseSync } = require('node:sqlite');
      const d = new DatabaseSync(DB);
      try {
        d.exec('begin immediate');
        d.prepare("update seq set value=0 where name='core_inv_seq'").run();
        const ins = d.prepare(`insert into core_sales_docs(id,kind,status,doc_date,vat_mode,discount,idem_key,company_id,number,subtotal,tax,total,paid_total)
          values(?,'invoice','paid',date('now'),'inherit',0,?,'local-company',?,100,14,114,114)`);
        for (let i = 9001; i <= 9003; i++) ins.run('import-' + i, 'import-' + i, 'INV-' + String(i).padStart(5, '0'));
        d.exec('commit');
      } finally { d.close(); }
    }
    await start();
    const tok3 = await login();
    const imported = await rpc(tok3, 'pos_sale', { idem: 'e-imported', items: [{ product_id: 'p-soda', warehouse_id: 'wh-1', description: 'صودا', qty: 1, unit_price: 25 }],
      payments: [{ method: 'cash', amount: 25 }] });
    ok('a shop that imported its invoices keeps selling: the number continues past what the file holds',
      imported.s === 200 && imported.d.number === 'INV-09004', imported.d);
    const invNums = (await get(tok3, 'core_sales_docs?select=number&order=number')).map((r) => r.number);
    ok('no two invoices share a number after the import', new Set(invNums).size === invNums.length, invNums);

    // 5) stale/forged token is refused, not served
    const bad = await fetch(URL_ + '/rest/v1/rpc/pos_shift_expected', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer x.y.z' }, body: '{}' });
    ok('forged token refused 401', bad.status === 401, bad.status);
  } finally {
    await stop();
    for (const x of ['', '-shm', '-wal']) try { fs.unlinkSync(DB + x); } catch (e) {}
  }
  console.log('\n== local edge: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
