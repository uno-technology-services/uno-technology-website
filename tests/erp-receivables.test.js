#!/usr/bin/env node
'use strict';
/* Receivables (0129) and item sale mode (0134) against the local backend. */
const { spawn } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs');
const PORT = 18806, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'rcv-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
const login = async (e, p) => (await (await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
const rpc = async (t, n, p) => { const r = await fetch(URL_ + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) }); return { s: r.status, d: await r.json() }; };
(async () => {
  await new Promise((r) => setTimeout(r, 1400));
  try {
    const adm = await login('admin@uno.local', 'Admin123!');
    const mgr = await login('manager@uno.local', 'Manager123!');
    const cash = await login('cashier@uno.local', 'Cashier123!');

    ok('cashier denied receivables', (await rpc(cash, 'erp_customer_list')).s === 400);

    await rpc(mgr, 'pos_shift_open', { cash: 0, idem: 'rcv-shift' });
    const sale = await rpc(mgr, 'pos_sale', { idem: 'rcv-sale', customer_id: 'c-ahmed',
      items: [{ product_id: 'p-rice', warehouse_id: 'wh-1', description: 'أرز', qty: 2, unit_price: 38 }], payments: [{ method: 'credit', amount: 76 }] });
    ok('credit sale on a customer', sale.s === 200 && sale.d.due === 76, sale.d);

    const list = await rpc(adm, 'erp_customer_list');
    const row = list.d.rows.find((r) => r.id === 'c-ahmed');
    ok('customer list shows the balance', list.s === 200 && row.balance === 76, row);
    ok('statement ties the stored partner balance', row.ties === true && list.d.totals.ties_gl === true, list.d.totals);

    const get = await rpc(adm, 'erp_customer_get', { id: 'c-ahmed' });
    ok('statement has the invoice line', get.s === 200 && get.d.statement.length === 1 && get.d.statement[0].kind === 'invoice', get.d.statement);
    ok('aging puts the balance in the current bucket', get.d.aging.cur === 76, get.d.aging);

    const v = await rpc(adm, 'erp_voucher_create', { type: 'receipt', treasury_id: 'tre-main', amount: 500, party: 'عهدة', client_ref: 'rcv-v1' });
    ok('treasury funded', v.s === 200, v.d);
    const col = await rpc(adm, 'erp_customer_receipt', { customer_id: 'c-ahmed', treasury_id: 'tre-main', amount: 40, client_ref: 'rcv-c1' });
    ok('collection posts a voucher and reduces the balance', col.s === 200 && col.d.customer_balance === 36 && col.d.voucher, col.d);
    const colReplay = await rpc(adm, 'erp_customer_receipt', { customer_id: 'c-ahmed', treasury_id: 'tre-main', amount: 40, client_ref: 'rcv-c1' });
    ok('collection replays on the same client_ref', colReplay.s === 200 && colReplay.d.replay === true, colReplay.d);
    const over = await rpc(adm, 'erp_customer_receipt', { customer_id: 'c-ahmed', treasury_id: 'tre-main', amount: 500 });
    ok('over-collection refused in Arabic', over.s === 400 && /OVER_BALANCE/.test(over.d.message || ''), over.d);
    const noTre = await rpc(adm, 'erp_customer_receipt', { customer_id: 'c-ahmed', treasury_id: 'nope', amount: 1 });
    ok('unknown treasury refused', noTre.s === 400, noTre.d);

    const partner = await (await fetch(URL_ + '/rest/v1/core_partners?id=eq.c-ahmed', { headers: { Authorization: 'Bearer ' + adm } })).json();
    ok('partner balance column follows the collection', Math.abs(partner[0].balance - 36) < 0.01, partner[0].balance);
    const tre = await rpc(adm, 'erp_treasury_list');
    ok('treasury shows 540 after funding and collection', tre.d.rows.find((t) => t.id === 'tre-main').balance === 540, tre.d.rows);

    const jl = await rpc(adm, 'erp_journal_list', { range: 'all' });
    const cust = jl.d.rows.filter((r) => r.lines.some((l) => l.acct === '110301' && l.cr === 40));
    ok('collection posted Dr cash / Cr customers', cust.length === 1 && cust[0].lines.some((l) => l.acct === '110101' && l.dr === 40), jl.d.rows.map((r) => r.no));
    const tb = await rpc(adm, 'erp_trial_balance');
    ok('books balance after the collection', tb.d.balanced === true, tb.d);

    const mode = await rpc(adm, 'erp_item_sale_mode', { product_id: 'p-cheese' });
    ok('weighted item reports weight / kg / 0.25 step', mode.s === 200 && mode.d.sold_by === 'weight' && mode.d.unit === 'kg' && mode.d.step === 0.25, mode.d);
    ok('an item with moves is locked', mode.d.locked === true, mode.d);
    const unit = await rpc(adm, 'erp_item_sale_mode', { product_id: 'p-water' });
    ok('unit item reports unit / step 1', unit.d.sold_by === 'unit' && unit.d.step === 1, unit.d);
  } catch (e) {
    fail++; console.log('FAIL exception', e && e.message);
  }
  console.log('\n== erp receivables: ' + pass + ' passed, ' + fail + ' failed ==');
  srv.kill();
  try { fs.unlinkSync(DB); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
