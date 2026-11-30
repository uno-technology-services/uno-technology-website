#!/usr/bin/env node
'use strict';
/* Whole-system end-to-end: purchasing -> stock -> POS sales (cash, split, credit) -> return ->
   drawer moves -> shift close -> accounting -> reports -> reconcile, in one run.
   This is the cross-module test the build order asks for, not a per-module check. */
const { spawn } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs');
const PORT = 18801, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'e2e-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 320)); } };
const srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
const login = async (e, p) => (await (await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
const rpc = async (t, n, p) => { const r = await fetch(URL_ + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) }); return { s: r.status, d: await r.json() }; };
const ms = async (fn) => { const t0 = Date.now(); const r = await fn(); return { r, t: Date.now() - t0 }; };
(async () => {
  await new Promise((r) => setTimeout(r, 1500));
  try {
    const adm = await login('admin@uno.local', 'Admin123!');
    const mgr = await login('manager@uno.local', 'Manager123!');
    const cash = await login('cashier@uno.local', 'Cashier123!');
    const t0 = Date.now();

    /* 1. opening money */
    const v = await rpc(adm, 'erp_voucher_create', { type: 'receipt', treasury_id: 'tre-main', amount: 5000, party: 'رصيد افتتاحي', client_ref: 'e2e-v1' });
    ok('1 treasury funded', v.s === 200 && v.d.balance === 5000, v.d);

    /* 2. purchase the goods that will be sold */
    const pc = await rpc(adm, 'erp_purchase_create', { client_ref: 'e2e-p1', payload: { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', post: true,
      lines: [{ product_id: 'p-rice', qty: 40, unit_cost: 30 }, { product_id: 'p-oil', qty: 20, unit_cost: 50 }, { product_id: 'p-cheese', qty: 10, unit_cost: 200 }] } });
    ok('2 purchase created', pc.s === 200 && pc.d.no === 'PUR-00001', pc.d);
    const pg = await rpc(adm, 'erp_purchase_get', { id: pc.d.invoice });
    const rec = await rpc(adm, 'erp_purchase_receive', { id: pc.d.invoice, client_ref: 'e2e-p1r', lines: pg.d.invoice.lines.map((l) => ({ line_id: l.id, received_qty: l.qty })) });
    ok('2 purchase received', rec.s === 200 && rec.d.status === 'received', rec.d);
    const ap = await rpc(adm, 'erp_purchase_approve', { id: pc.d.invoice });
    ok('2 purchase approved', ap.s === 200, ap.d);
    const pp = await rpc(adm, 'erp_purchase_pay', { id: pc.d.invoice, amount: 1000, treasury_id: 'tre-main', client_ref: 'e2e-p1p' });
    ok('2 supplier paid 1000', pp.s === 200 && pp.d.paid === 1000, pp.d);

    /* 3. POS shift and three sales of different kinds */
    await rpc(cash, 'pos_shift_open', { cash: 300, idem: 'e2e-shift' });
    await rpc(mgr, 'pos_shift_open', { cash: 100, idem: 'e2e-shift-mgr' });
    const s1 = await rpc(cash, 'pos_sale', { idem: 'e2e-s1', items: [{ product_id: 'p-rice', warehouse_id: 'wh-1', description: 'أرز', qty: 2, unit_price: 38 }], payments: [{ method: 'cash', amount: 100 }] });
    ok('3 cash sale with change', s1.s === 200 && s1.d.total === 76 && s1.d.change === 24, s1.d);
    const s2 = await rpc(cash, 'pos_sale', { idem: 'e2e-s2', items: [
      { product_id: 'p-oil', warehouse_id: 'wh-1', description: 'زيت', qty: 1, unit_price: 65 },
      { product_id: 'p-cheese', warehouse_id: 'wh-1', description: 'جبنة', qty: 0.5, unit_price: 240 }], payments: [{ method: 'cash', amount: 100 }, { method: 'card', amount: 85 }] });
    ok('3 split cash+card sale', s2.s === 200 && s2.d.total === 185, s2.d);
    const s3 = await rpc(mgr, 'pos_sale', { idem: 'e2e-s3', customer_id: 'c-ahmed', items: [{ product_id: 'p-rice', warehouse_id: 'wh-1', description: 'أرز', qty: 3, unit_price: 38 }], payments: [{ method: 'credit', amount: 114 }] });
    ok('3 credit sale on a customer', s3.s === 200 && s3.d.due === 114, s3.d);
    const partner = await (await fetch(URL_ + '/rest/v1/core_partners?id=eq.c-ahmed', { headers: { Authorization: 'Bearer ' + mgr } })).json();
    ok('3 customer balance rose by 114', Math.abs(partner[0].balance - 114) < 0.01, partner[0].balance);

    /* 4. return one rice from the cash sale */
    const lines = await (await fetch(URL_ + '/rest/v1/core_sales_lines?doc_id=eq.' + s1.d.id, { headers: { Authorization: 'Bearer ' + cash } })).json();
    const ret = await rpc(mgr, 'pos_return', { idem: 'e2e-r1', doc_id: s1.d.id, reason: 'defect', refund_method: 'cash', lines: [{ line_id: lines[0].id, qty: 1, restock: 'stock' }] });
    ok('4 return accepted and refunded in cash', ret.s === 200 && ret.d.total === 38 && ret.d.refund_cash === 38, ret.d);

    /* 5. drawer moves, then close the shift with a small shortage */
    const cm = await rpc(cash, 'pos_cash_move', { type: 'expense', amount: 15, reason: 'مناديل', idem: 'e2e-cm1' });
    ok('5 drawer expense 15', cm.s === 200, cm.d);
    const exp = await rpc(cash, 'pos_shift_expected');
    const expected = exp.d.expected != null ? exp.d.expected : exp.d.expected_cash;
    const cl = await rpc(cash, 'pos_shift_close', { counted: Number(expected) - 3, note: 'فرق 3 جنيه' });
    ok('5 shift closed with a 3 shortage', cl.s === 200 && cl.d.diff === -3, cl.d);
    ok('5 expected cash matches the drawer maths (refund came from the manager drawer)', Math.abs(expected - (300 + 76 + 100 - 15)) < 0.01, { expected });
    const mgrExp = await rpc(mgr, 'pos_shift_expected');
    const mgrCash = mgrExp.d.expected != null ? mgrExp.d.expected : mgrExp.d.expected_cash;
    ok('5 the manager drawer paid the 38 refund', Math.abs(mgrCash - (100 - 38)) < 0.01, { mgrCash });

    /* 6. stock truth */
    const bal = await rpc(adm, 'erp_stock_balances');
    const by = Object.fromEntries(bal.d.rows.map((r) => [r.product_id, r.qty]));
    ok('6 rice = 100 + 40 - 2 - 3 + 1', by['p-rice'] === 136, by['p-rice']);
    ok('6 oil = 100 + 20 - 1', by['p-oil'] === 119, by['p-oil']);
    ok('6 cheese = 25 + 10 - 0.5', by['p-cheese'] === 34.5, by['p-cheese']);
    const rec2 = await rpc(adm, 'erp_stock_reconcile');
    ok('6 ledger and cached levels agree', rec2.d.ok === true && rec2.d.mismatches.length === 0, rec2.d);

    /* 7. accounting truth */
    const tb = await rpc(adm, 'erp_trial_balance');
    ok('7 trial balance balanced', tb.d.balanced === true, tb.d);
    ok('7 inventory GL ties the stock ledger', tb.d.ties_inventory === true, { stock: tb.d.stock_value, ties: tb.d.ties_inventory });
    const jl = await rpc(adm, 'erp_journal_list', { range: 'all' });
    const groups = {};
    for (const r of jl.d.rows) groups[r.source] = (groups[r.source] || 0) + 1;
    ok('7 journal has sale, receipt, return, purchase, treasury, expense entries', groups.sales >= 4 && groups.purchase >= 2 && groups.treasury >= 2, groups);
    const pnl = await rpc(adm, 'erp_pnl', { range: 'all' });
    ok('7 P&L sales = net of VAT for 76 + 185 + 114 - 38', Math.abs(pnl.d.sales - 295.61) < 0.05, pnl.d);
    ok('7 P&L has a real cost of sales', pnl.d.cogs > 0 && pnl.d.gross < pnl.d.sales, pnl.d);
    const vat = await rpc(adm, 'erp_vat_report', { range: 'all' });
    ok('7 VAT output = input + net', Math.abs(vat.d.output - (vat.d.input + vat.d.net)) < 0.02, vat.d);
    const sup = await rpc(adm, 'erp_supplier_get', { id: 'sup-demo1' });
    ok('7 supplier owes the unpaid remainder', sup.d.balance > 0, sup.d.balance);

    /* 8. the ERP screens' own data calls all answer */
    for (const name of ['erp_meta', 'erp_stock_summary', 'erp_stock_ledger', 'erp_purchase_list', 'erp_purchase_summary', 'erp_supplier_list', 'erp_treasury_list', 'erp_treasury_moves', 'erp_expense_list', 'erp_chart_list', 'erp_fiscal_years_list', 'erp_item_card']) {
      const r = await rpc(adm, name, name === 'erp_item_card' ? { product_id: 'p-rice' } : {});
      ok('8 ' + name + ' answers', r.s === 200, r.d && r.d.message);
    }

    /* 9. performance sanity with a heavier book (a fresh shift for the cashier) */
    await rpc(cash, 'pos_shift_open', { cash: 200, idem: 'e2e-shift2' });
    for (let i = 0; i < 60; i++) {
      await rpc(cash, 'pos_sale', { idem: 'e2e-bulk-' + i, items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 1, unit_price: 10 }], payments: [{ method: 'cash', amount: 10 }] });
    }
    const pnlT = await ms(() => rpc(adm, 'erp_pnl', { range: 'all' }));
    const tbT = await ms(() => rpc(adm, 'erp_trial_balance'));
    const balT = await ms(() => rpc(adm, 'erp_stock_balances'));
    const listT = await ms(() => rpc(adm, 'erp_stock_ledger', { page_size: 100 }));
    ok('9 P&L under 400ms with 63 sales', pnlT.t < 400, pnlT.t);
    ok('9 trial balance under 400ms', tbT.t < 400, tbT.t);
    ok('9 balances under 400ms', balT.t < 400, balT.t);
    ok('9 ledger page under 400ms', listT.t < 400, listT.t);
    console.log('   timings ms:', { pnl: pnlT.t, trial: tbT.t, balances: balT.t, ledger: listT.t, total: Date.now() - t0 });

    /* 10. nothing broke the books after the bulk run */
    const tb2 = await rpc(adm, 'erp_trial_balance');
    ok('10 books still balanced after 60 more sales', tb2.d.balanced === true, tb2.d);
    const docCount = (await (await fetch(URL_ + '/rest/v1/core_sales_docs?select=id', { headers: { Authorization: 'Bearer ' + adm } })).json()).length;
    ok('10 every sale produced exactly one document', docCount === 63, docCount);
  } catch (e) {
    fail++; console.log('FAIL exception', e && e.message);
  }
  console.log('\n== e2e full cycle: ' + pass + ' passed, ' + fail + ' failed ==');
  srv.kill();
  try { fs.unlinkSync(DB); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
