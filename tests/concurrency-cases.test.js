#!/usr/bin/env node
'use strict';
/* Double clicks, duplicate requests and concurrency: the same button pressed twice, six tills posting
   the same sale, several payments racing for the same invoice, and the last unit of stock sold twice.
   Also: the backend restarted mid-shift, and every RPC fed junk instead of a payload.
   Rule under test: nothing books twice, nothing goes negative, nothing half-written, and every refusal
   is an Arabic message rather than a 500.
   Run: node tests/concurrency-cases.test.js  (spawns local/server.js on a temp port and db) */
const { spawn } = require('child_process');
const path = require('path'), os = require('os');
const PORT = 18813, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'conc-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
let srv = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ready() {
  for (let i = 0; i < 120; i++) {
    try { await fetch(URL_ + '/rest/v1/', { headers: { Authorization: 'Bearer x.y.z' } }); return true; } catch (e) { await sleep(80); }
  }
  return false;
}
async function start() {
  srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
  if (!(await ready())) throw new Error('server did not start');
}
function hardKill() { try { process.kill(srv.pid, 'SIGKILL'); } catch (e) {} srv = null; return sleep(300); }
async function stop() { if (!srv) return; try { srv.kill(); } catch (e) {} srv = null; await sleep(300); }
async function login(email, pw) {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: pw }) });
  const j = await r.json();
  if (!j.access_token) throw new Error('login failed ' + email + ' ' + JSON.stringify(j).slice(0, 120));
  return j.access_token;
}
async function rpc(t, name, p) {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) });
  let d = null; try { d = await r.json(); } catch (e) { d = { raw: 'unparsed' }; }
  return { s: r.status, d };
}
const ARABIC = /[\u0600-\u06FF]/;

(async () => {
  await start();
  try {
    const cash = await login('cashier@uno.local', 'Cashier123!');
    const mgr = await login('manager@uno.local', 'Manager123!');
    const adm = await login('admin@uno.local', 'Admin123!');
    const stockOf = async () => {
      const r = await rpc(adm, 'erp_stock_balances', { warehouse_id: 'wh-1' });
      const row = (r.d.rows || []).find((x) => x.product_id === 'p-water');
      return row ? Number(row.qty) : 0;
    };
    const priceOf = async () => {
      const r = await fetch(URL_ + '/rest/v1/products?id=eq.p-water&select=price', { headers: { Authorization: 'Bearer ' + adm } });
      const j = await r.json();
      return Number((j[0] || {}).price || 0);
    };

    /* ---- A. the same "open shift" tap, six times at once ---- */
    const idem = 'shift-' + process.pid;
    const opens = await Promise.all(Array.from({ length: 6 }, () => rpc(cash, 'pos_shift_open', { cash: 300, idem })));
    const shiftIds = new Set(opens.map((o) => (o.d.shift_id || '')));
    ok('six identical open-shift taps make one shift', shiftIds.size === 1 && [...shiftIds][0], opens.map((o) => o.d.shift_id || o.d.message));
    ok('the replayed opens say replay', opens.filter((o) => o.d.replay).length === 5, opens.map((o) => !!o.d.replay));
    const shiftId = [...shiftIds][0];
    ok('a second shift is refused while one is open', (await rpc(cash, 'pos_shift_open', { cash: 10, idem: 'other-' + process.pid })).s === 400);

    /* ---- B. stock for the sale cases ---- */
    ok('stock seeded for the test', (await rpc(adm, 'erp_stock_move', { product_id: 'p-water', warehouse_id: 'wh-1', qty: 40, source_type: 'opening' })).s === 200);
    const before = await stockOf();
    const PRICE = await priceOf();
    ok('the item has a price to sell at', PRICE > 0, PRICE);

    /* ---- C. one sale tapped six times: same idem key ---- */
    const saleIdem = 'sale-' + process.pid;
    const saleP = { idem: saleIdem, items: [{ product_id: 'p-water', warehouse_id: 'wh-1', qty: 2, unit_price: PRICE }], payments: [{ method: 'cash', amount: 1000 }] };
    const same = await Promise.all(Array.from({ length: 6 }, () => rpc(cash, 'pos_sale', saleP)));
    const nums = new Set(same.map((s) => s.d.number || ''));
    ok('six taps of one sale book one invoice', nums.size === 1 && [...nums][0], same.map((s) => s.d.number || s.d.message));
    ok('the replayed taps return replay', same.filter((s) => s.d.replay).length === 5, same.map((s) => !!s.d.replay));
    const afterOne = await stockOf();
    const saleTotal = Number((same.find((s) => s.d.total) || {}).d.total || 0);
    ok('stock moved once for the six taps', Math.abs((before - afterOne) - 2) < 0.001, { before, afterOne });
    const exp1 = (await rpc(cash, 'pos_shift_expected', {})).d;
    ok('cash taken once', Math.abs(exp1.cash_sales - saleTotal) < 0.02, { cash: exp1.cash_sales, saleTotal });

    /* ---- D. six different sales racing for three units ---- */
    const cur = await stockOf();
    ok('stock trimmed to three units', (await rpc(adm, 'erp_stock_move', { product_id: 'p-water', warehouse_id: 'wh-1', qty: -(cur - 3) })).s === 200, cur);
    const race = await Promise.all(Array.from({ length: 6 }, (_, i) => rpc(cash, 'pos_sale', {
      idem: 'race-' + process.pid + '-' + i, items: [{ product_id: 'p-water', warehouse_id: 'wh-1', qty: 1, unit_price: PRICE }], payments: [{ method: 'cash', amount: 1000 }] })));
    const won = race.filter((r) => r.s === 200 && r.d.number);
    const lost = race.filter((r) => r.s !== 200);
    const left = await stockOf();
    ok('only as many sales as there was stock', won.length === 3, { won: won.length, lost: lost.length, left });
    ok('stock never went negative', left >= -0.001, left);
    ok('every loser got an Arabic refusal', lost.every((l) => ARABIC.test(l.d.message || '')), lost.map((l) => l.d.message));

    /* ---- E. one cash expense tapped five times ---- */
    const moveIdem = 'mv-' + process.pid;
    const moves = await Promise.all(Array.from({ length: 5 }, () => rpc(cash, 'pos_cash_move', { type: 'expense', amount: 20, reason: 'بوفيه', idem: moveIdem })));
    const vouchers = new Set(moves.map((m) => m.d.voucher || ''));
    ok('five taps of one drawer expense make one voucher', vouchers.size === 1 && [...vouchers][0], moves.map((m) => m.d.voucher || m.d.message));
    const exp2 = (await rpc(cash, 'pos_shift_expected', {})).d;
    ok('the drawer was hit once', Math.abs(exp2.pay_out - 20) < 0.01, exp2.pay_out);

    /* ---- F. several payments racing for the same supplier invoice ---- */
    const pur = await rpc(adm, 'erp_purchase_create', { payload: { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', date: new Date().toISOString().slice(0, 10), post: true, lines: [{ product_id: 'p-water', qty: 2, unit_cost: 100 }] } });
    const purId = pur.d.invoice;
    const lineId = (await rpc(adm, 'erp_purchase_get', { id: purId })).d.invoice.lines[0].id;
    await rpc(adm, 'erp_purchase_receive', { id: purId, lines: [{ line_id: lineId, received_qty: 2 }] });
    await rpc(adm, 'erp_purchase_approve', { id: purId });
    await rpc(adm, 'erp_voucher_create', { type: 'receipt', treasury_id: 'tre-main', amount: 5000, party: 'رأس مال' });
    const payRef = 'pay-' + process.pid;
    const pays = await Promise.all(Array.from({ length: 4 }, () => rpc(adm, 'erp_purchase_pay', { id: purId, amount: 100, treasury_id: 'tre-main', client_ref: payRef })));
    const got = (await rpc(adm, 'erp_purchase_get', { id: purId })).d;
    ok('four taps of one supplier payment book one', got.payments.filter((p) => Math.abs(p.amount - 100) < 0.01).length === 1, got.payments);
    ok('the invoice paid total moved once', Math.abs(got.paid - 100) < 0.01, got.paid);
    const distinct = await Promise.all([1, 2, 3].map((i) => rpc(adm, 'erp_purchase_pay', { id: purId, amount: 400, treasury_id: 'tre-main', client_ref: payRef + '-' + i })));
    const after = (await rpc(adm, 'erp_purchase_get', { id: purId })).d;
    ok('racing payments never overpay the invoice', after.paid <= after.total + 0.01, { paid: after.paid, total: after.total });
    ok('the treasury balance stays non negative', after.treasuries.every((t) => t.balance >= -0.01), after.treasuries.map((t) => [t.id, t.balance]));
    ok('at least one of the racing payments was refused as overpay', distinct.some((d) => d.s === 400), distinct.map((d) => d.d.message));

    /* ---- G. junk instead of a payload ---- */
    const junk = [
      ['pos_sale', cash, {}],
      ['pos_sale', cash, { items: null }],
      ['pos_sale', cash, { items: Array.from({ length: 61 }, () => ({ product_id: 'p-water', qty: 1, unit_price: 5 })) }],
      ['pos_sale', cash, { items: [{ product_id: 'p-water', warehouse_id: 'wh-1', qty: 0, unit_price: 5 }] }],
      ['pos_sale', cash, { items: [{ product_id: 'p-water', warehouse_id: 'wh-1', qty: 'abc', unit_price: 5 }] }],
      ['pos_sale', cash, { items: [{ product_id: 'p-water', warehouse_id: 'wh-1', qty: 1, unit_price: -5 }] }],
      ['pos_sale', cash, { items: [{ product_id: 'p-water', qty: 1, unit_price: 5 }], discount: -50 }],
      ['pos_sale', cash, { items: [{ product_id: 'p-water', qty: 1, unit_price: 5 }], payments: [{ method: 'bitcoin', amount: 5 }] }],
      ['pos_shift_close', cash, { counted: 'abc' }],
      ['pos_shift_close', cash, { counted: -1 }],
      ['pos_cash_move', cash, { type: 'teleport', amount: 10, reason: 'x' }],
      ['pos_cash_move', cash, { type: 'expense', amount: '1e999', reason: 'x' }],
      ['pos_cash_move', cash, { type: 'expense', amount: 10 }],
      ['pos_shift_open', cash, { cash: -5 }],
      ['erp_purchase_create', adm, { payload: null }],
      ['erp_purchase_create', adm, { payload: { supplier_id: 'nope', warehouse_id: 'wh-1', lines: [{ qty: 1, unit_cost: 1 }] } }],
      ['erp_purchase_create', adm, { payload: { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', lines: [] } }],
      ['erp_purchase_get', adm, { id: 'x'.repeat(900) }],
      ['erp_purchase_pay', adm, { id: purId, amount: -5, treasury_id: 'tre-main' }],
      ['erp_stock_move', adm, { product_id: 'p-water', warehouse_id: 'wh-1', qty: 0 }],
      ['erp_stock_move', adm, { product_id: 'p-water', warehouse_id: 'nowhere', qty: 1 }],
      ['erp_voucher_create', adm, { type: 'receipt', treasury_id: 'tre-main', amount: 'null' }],
      ['erp_trial_balance', adm, { as_of: '2026-02-30' }],
      ['erp_stock_move', adm, { product_id: 'p-water', warehouse_id: 'wh-1', qty: 1, date: '31/12/2026' }],
      ['erp_stock_ledger', adm, { from: 'last week', to: '2026-11-01' }],
      ['erp_voucher_create', adm, { type: 'receipt', treasury_id: 'tre-main', amount: 10, party: 'x', date: 'not-a-date' }],
      ['erp_purchase_create', adm, { payload: { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', date: '2026-13-01', lines: [{ product_id: 'p-water', qty: 1, unit_cost: 5 }] } }],
    ];
    const junkOut = [];
    for (const [n, t, p] of junk) junkOut.push([n, JSON.stringify(p).slice(0, 40), await rpc(t, n, p)]);
    const fiveHundreds = junkOut.filter(([, , r]) => r.s >= 500);
    ok('no junk input reaches a 500', fiveHundreds.length === 0, fiveHundreds.map(([n, p, r]) => [n, p, r.s, r.d && r.d.message]));
    const refused = junkOut.filter(([, , r]) => r.s === 400);
    ok('junk inputs are refused with 400', refused.length === junk.length, junkOut.map(([n, , r]) => [n, r.s]));
    const accepted = junkOut.filter(([, , r]) => r.s !== 400);
    if (accepted.length) console.log('NOTE junk accepted:', JSON.stringify(accepted.map(([n, p, r]) => [n, p, r.s, JSON.stringify(r.d).slice(0, 120)])));
    ok('a bad date is named in the refusal', junkOut.filter(([n]) => /trial_balance|stock_move|voucher|purchase_create/.test(n) && junkOut).some(([, , r]) => /DATE:/.test((r.d && r.d.message) || '')), junkOut.map(([n, , r]) => [n, r.d && r.d.message]));
    ok('every refusal carries an Arabic message', refused.every(([, , r]) => ARABIC.test((r.d && r.d.message) || '')), refused.map(([n, , r]) => [n, r.d && r.d.message]).filter(([, m]) => !ARABIC.test(m || '')));
    ok('an unknown rpc is not a crash', (await rpc(adm, 'erp_no_such_thing', {})).s === 404);

    /* ---- G2. the hold button tapped five times, and a hold that outlives a restart ---- */
    const holdIdem = 'hold-' + process.pid;
    const holds = await Promise.all(Array.from({ length: 5 }, () => rpc(cash, 'pos_hold_save', { idem: holdIdem, name: 'عميل مستعجل', payload: { v: 1, lines: [{ product_id: 'p-water', warehouse_id: 'wh-1', qty: 1, unit_price: PRICE }] }, total: PRICE })));
    const holdIds = new Set(holds.map((h) => (h.d && h.d.id) || ''));
    ok('five taps of hold make one held cart', holdIds.size === 1 && [...holdIds][0], holds.map((h) => h.d));
    ok('the replayed holds say replay', holds.filter((h) => h.d && h.d.replay).length === 4, holds.map((h) => !!(h.d && h.d.replay)));
    const heldId = [...holdIds][0];
    await hardKill();
    await start();
    const cash3 = await login('cashier@uno.local', 'Cashier123!');
    const taken = await rpc(cash3, 'pos_hold_take', { p_id: heldId });
    ok('a held cart survives a hard kill', taken.d && taken.d.ok === true && !!taken.d.payload, taken.d);
    const takenAgain = await rpc(cash3, 'pos_hold_take', { p_id: heldId });
    ok('a recalled cart cannot be recalled twice', takenAgain.d && takenAgain.d.ok === false, takenAgain.d);
    const saleFromHold = await rpc(cash3, 'pos_sale', { idem: 'hold-sale-' + process.pid, items: (taken.d.payload.lines || []).map((l) => ({ product_id: l.product_id, warehouse_id: l.warehouse_id, qty: l.qty, unit_price: l.unit_price })), payments: [{ method: 'cash', amount: 1000 }] });
    ok('the recalled cart still sells', saleFromHold.s === 200 && !!saleFromHold.d.number, saleFromHold.d);

    /* ---- H. the backend killed mid-shift ---- */
    const beforeKill = (await rpc(cash, 'pos_shift_expected', {})).d;
    const salesBefore = beforeKill.sales_count;
    await hardKill();
    await start();
    const cash2 = await login('cashier@uno.local', 'Cashier123!');
    const afterRestart = (await rpc(cash2, 'pos_shift_expected', {})).d;
    ok('the shift survives a hard kill', afterRestart.shift_id === beforeKill.shift_id, { a: beforeKill.shift_id, b: afterRestart.shift_id });
    ok('the expected drawer is unchanged by the restart', Math.abs(afterRestart.expected - beforeKill.expected) < 0.01, { a: beforeKill.expected, b: afterRestart.expected });
    ok('no sale was lost or duplicated', afterRestart.sales_count === salesBefore, { a: salesBefore, b: afterRestart.sales_count });
    const afterKillSale = await rpc(cash2, 'pos_sale', { idem: 'afterkill-' + process.pid, items: [{ product_id: 'p-water', warehouse_id: 'wh-1', qty: 1, unit_price: PRICE }], payments: [{ method: 'cash', amount: 1000 }] });
    ok('selling still works after the restart', afterKillSale.s === 200 && afterKillSale.d.number, afterKillSale.d);
    const closeTry = await rpc(cash2, 'pos_shift_close', { counted: (await rpc(cash2, 'pos_shift_expected', {})).d.expected });
    ok('the shift closes with the drawer it computed', closeTry.s === 200 && Math.abs(closeTry.d.diff) < 0.01, closeTry.d);
    ok('a closed shift refuses another sale', (await rpc(cash2, 'pos_sale', { idem: 'post-close-' + process.pid, items: [{ product_id: 'p-water', qty: 1, unit_price: PRICE }], payments: [{ method: 'cash', amount: 1000 }] })).s === 400);

    /* ---- I. the books still tie after all of it ---- */
    const tb = (await rpc(adm, 'erp_trial_balance', {})).d;
    const diff = tb.rows ? tb.rows.reduce((s, r) => s + Number(r.debit || 0) - Number(r.credit || 0), 0) : (tb.debit - tb.credit);
    ok('trial balance ties after the race', Math.abs(diff) < 0.01, { diff, shape: Object.keys(tb) });
    const recon = (await rpc(adm, 'erp_stock_reconcile', {})).d;
    ok('stock reconciles after the race', !recon.rows || recon.rows.every((r) => Math.abs(Number(r.diff || 0)) < 0.001), recon.rows && recon.rows.slice(0, 3));
  } catch (e) {
    fail++; console.log('FAIL suite threw', e && e.message);
  } finally {
    await stop();
  }
  console.log('== concurrency cases: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
