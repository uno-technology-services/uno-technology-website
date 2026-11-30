#!/usr/bin/env node
'use strict';
/* ERP inventory RPCs against the local backend (port of 0104). Spawns local/server.js on a temp db. */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const PORT = 18793, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'erp-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
const login = async (email, pw) => {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  return (await r.json()).access_token;
};
const rpc = async (tok, name, p) => {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p: p || {} }) });
  return { s: r.status, d: await r.json() };
};
(async () => {
  await new Promise((r) => setTimeout(r, 1300));
  try {
    const mgr = await login('manager@uno.local', 'Manager123!');
    const cash = await login('cashier@uno.local', 'Cashier123!');

    ok('cashier has no inventory view (perm denied)', (await rpc(cash, 'erp_stock_balances')).s === 400);

    const meta = await rpc(mgr, 'erp_meta');
    ok('erp_meta: warehouse + 16 products', meta.s === 200 && meta.d.warehouses.length === 1 && meta.d.products.length === 16, meta.d && meta.d.products && meta.d.products.length);
    ok('erp_meta: demo cost exposed to a manager', meta.d.products.find((p) => p.id === 'p-rice').cost === 28.5, meta.d.products.find((p) => p.id === 'p-rice'));

    const bal = await rpc(mgr, 'erp_stock_balances');
    ok('balances: 16 rows, rice 100', bal.s === 200 && bal.d.rows.length === 16 && bal.d.rows.find((r) => r.product_id === 'p-rice').qty === 100, bal.d && bal.d.totals);
    ok('balances: retail total is priced', bal.d.totals.retail_value > 0, bal.d.totals);

    const low = await rpc(mgr, 'erp_stock_balances', { low_only: true });
    ok('low filter: nothing is low yet', low.s === 200 && low.d.rows.length === 0, low.d.rows);

    // a sale through POS must move the ledger
    await rpc(cash, 'pos_shift_open', { cash: 100, idem: 'erp-shift' });
    const sale = await rpc(cash, 'pos_sale', { idem: 'erp-sale-1', items: [{ product_id: 'p-rice', warehouse_id: 'wh-1', description: 'أرز', qty: 4, unit_price: 38 }], payments: [{ method: 'cash', amount: 152 }] });
    ok('sale posted', sale.s === 200 && sale.d.number === 'INV-00001', sale.d);
    const after = await rpc(mgr, 'erp_stock_balances');
    const rice = after.d.rows.find((r) => r.product_id === 'p-rice');
    ok('sale reduced the ledger balance (100 -> 96)', rice.qty === 96, rice);

    const led = await rpc(mgr, 'erp_stock_ledger', { product_id: 'p-rice' });
    ok('ledger: opening + sale, newest first', led.s === 200 && led.d.count === 2 && led.d.rows[0].qty === -4 && led.d.rows[0].balance_after === 96, led.d && led.d.rows);
    ok('ledger: sale carries its invoice number', led.d.rows[0].doc === 'INV-00001', led.d.rows[0]);

    const rec = await rpc(mgr, 'erp_stock_reconcile');
    ok('reconcile: ledger matches the cache', rec.s === 200 && rec.d.ok === true && rec.d.checked >= 16, rec.d);

    const adj = await rpc(mgr, 'erp_stock_move', { product_id: 'p-rice', warehouse_id: 'wh-1', qty: -6, source_type: 'adjust', reason_code: 'damage', note: 'تالف', client_ref: 'adj-1' });
    ok('adjust -6 with cost trail', adj.s === 200 && adj.d.balance.qty === 90, adj.d);
    const replay = await rpc(mgr, 'erp_stock_move', { product_id: 'p-rice', warehouse_id: 'wh-1', qty: -6, client_ref: 'adj-1' });
    ok('adjust idempotent by client_ref', replay.s === 200 && replay.d.replay === true, replay.d);
    const neg = await rpc(mgr, 'erp_stock_move', { product_id: 'p-water', warehouse_id: 'wh-1', qty: -5000, source_type: 'adjust' });
    ok('negative stock refused with available qty', neg.s === 400 && /NEGATIVE_STOCK/.test(neg.d.message || '') && /100/.test(neg.d.message || ''), neg.d);

    const cnt = await rpc(mgr, 'erp_stock_count', { warehouse_id: 'wh-1', client_ref: 'cnt-1',
      lines: [{ product_id: 'p-water', counted_qty: 97 }, { product_id: 'p-rice', counted_qty: 90 }, { product_id: 'p-soda', counted_qty: null }] });
    ok('count posts only the differences (1 posted, 2 skipped)', cnt.s === 200 && cnt.d.posted === 1 && cnt.d.skipped === 2, cnt.d);
    const bal2 = await rpc(mgr, 'erp_stock_balances', { warehouse_id: 'wh-1', q: 'مياه' });
    ok('count adjusted water to 97', bal2.d.rows[0].qty === 97, bal2.d.rows);

    const card = await rpc(mgr, 'erp_item_card', { product_id: 'p-rice' });
    ok('item card: product + balances + movements', card.s === 200 && card.d.product.id === 'p-rice' && card.d.total_qty === 90 && card.d.movements.length >= 3, card.d && card.d.total_qty);
    ok('item card: weighted average cost present', card.d.avg_cost > 0 && card.d.total_value > 0, { avg: card.d.avg_cost, val: card.d.total_value });

    const set = await rpc(mgr, 'erp_item_settings_set', { product_id: 'p-rice', sku: 'RICE-1', min: 20, cost: 30, vat: 14, unit: 'كجم' });
    ok('item settings saved', set.s === 200, set.d);
    const low2 = await rpc(mgr, 'erp_stock_balances', { low_only: true });
    ok('low filter now catches rice (90 > min 20? no) and water (97 > 10? no)', low2.d.rows.length === 0, low2.d.rows.map((r) => r.product_id));
    const set2 = await rpc(mgr, 'erp_item_settings_set', { product_id: 'p-rice', min: 200 });
    const low3 = await rpc(mgr, 'erp_stock_balances', { low_only: true });
    ok('raising min_qty flags the item as low', low3.d.rows.some((r) => r.product_id === 'p-rice'), low3.d.rows.map((r) => r.product_id));

    const sum = await rpc(mgr, 'erp_stock_summary', {});
    ok('summary: movements counted, series present', sum.s === 200 && sum.d.movement_count >= 4 && Array.isArray(sum.d.series), sum.d && sum.d.movement_count);
  } finally {
    srv.kill();
    for (const x of ['', '-shm', '-wal']) try { fs.unlinkSync(DB + x); } catch (e) {}
  }
  console.log('\n== erp inventory: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
