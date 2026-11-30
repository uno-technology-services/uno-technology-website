#!/usr/bin/env node
'use strict';
/* Accounting, purchasing and treasury RPCs against the local backend (ports of 0105/0106/0112-0123). */
const { spawn } = require('child_process');
const path = require('path'), os = require('os');
const PORT = 18795, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'acc-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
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
  await new Promise((r) => setTimeout(r, 1400));
  try {
    const adm = await login('admin@uno.local', 'Admin123!');
    const cash = await login('cashier@uno.local', 'Cashier123!');
    const mgr = await login('manager@uno.local', 'Manager123!');

    ok('cashier denied accounting.view', (await rpc(cash, 'erp_trial_balance')).s === 400);

    const chart = await rpc(adm, 'erp_chart_list');
    ok('chart: 145 accounts seeded', chart.s === 200 && chart.d.rows.length === 145, chart.d && chart.d.rows.length);
    const cashAcct = chart.d.rows.find((a) => a.code === '110101');
    ok('chart: main cash box is postable', cashAcct && cashAcct.postable === true, cashAcct);

    const fy = await rpc(adm, 'erp_fiscal_years_list');
    ok('fiscal year 2026 with 12 periods', fy.s === 200 && fy.d.rows.length === 1 && fy.d.rows[0].periods.length === 12, fy.d && fy.d.rows);

    const tb0 = await rpc(adm, 'erp_trial_balance');
    ok('trial balance starts with the opening stock entry and balances', tb0.s === 200 && tb0.d.balanced === true && tb0.d.entries === 1 && tb0.d.ties_inventory === true, tb0.d);
    ok('posting is on for the local build', tb0.d.posting_enabled === true, tb0.d);

    /* treasury funded by a receipt voucher */
    const v1 = await rpc(adm, 'erp_voucher_create', { type: 'receipt', treasury_id: 'tre-main', amount: 1000, party: 'رأس مال افتتاحي', client_ref: 'v1' });
    ok('receipt voucher RV-00001 into main treasury', v1.s === 200 && v1.d.voucher === 'RV-00001' && v1.d.balance === 1000, v1.d);
    const v1b = await rpc(adm, 'erp_voucher_create', { type: 'receipt', treasury_id: 'tre-main', amount: 1000, party: 'رأس مال افتتاحي', client_ref: 'v1' });
    ok('voucher replays on the same client_ref', v1b.s === 200 && v1b.d.replay === true && v1b.d.voucher === 'RV-00001', v1b.d);
    const vbad = await rpc(adm, 'erp_voucher_create', { type: 'payment', treasury_id: 'tre-main', amount: 5000, party: 'مورد' });
    ok('payment voucher refuses an overdraft', vbad.s === 400, vbad.d);

    /* purchase cycle */
    const created = await rpc(adm, 'erp_purchase_create', { client_ref: 'p1', payload: { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', post: true,
      lines: [{ product_id: 'p-rice', qty: 10, unit_cost: 30 }] } });
    ok('purchase created and posted for receipt', created.s === 200 && created.d.no === 'PUR-00001', created.d);
    const pid = created.d.invoice;
    const got1 = await rpc(adm, 'erp_purchase_get', { id: pid });
    ok('purchase awaits receipt with 10 kg at 30', got1.s === 200 && got1.d.invoice.status === 'awaiting_receipt' && got1.d.invoice.lines[0].qty === 10, got1.d && got1.d.invoice);
    const lineId = got1.d.invoice.lines[0].id;
    const rec = await rpc(adm, 'erp_purchase_receive', { id: pid, client_ref: 'p1r', lines: [{ line_id: lineId, received_qty: 10 }] });
    ok('purchase received', rec.s === 200 && rec.d.status === 'received' && rec.d.received_now === 10, rec.d);
    const afterRec = await rpc(adm, 'erp_stock_balances');
    ok('receipt added 10 kg of rice to stock', afterRec.d.rows.find((r) => r.product_id === 'p-rice').qty === 110, afterRec.d.rows.find((r) => r.product_id === 'p-rice'));
    const over = await rpc(adm, 'erp_purchase_receive', { id: pid, client_ref: 'p1r2', lines: [{ line_id: lineId, received_qty: 1 }] });
    ok('receipt refuses a state that is not awaiting', over.s === 400, over.d);
    const appr = await rpc(adm, 'erp_purchase_approve', { id: pid });
    ok('purchase approved', appr.s === 200 && appr.d.status === 'approved', appr.d);
    const pay = await rpc(adm, 'erp_purchase_pay', { id: pid, amount: 100, treasury_id: 'tre-main', client_ref: 'p1pay' });
    ok('supplier payment from the treasury', pay.s === 200 && pay.d.status === 'partially_paid' && pay.d.paid === 100, pay.d);
    const tre1 = await rpc(adm, 'erp_treasury_list');
    const main1 = tre1.d.rows.find((t) => t.id === 'tre-main');
    ok('treasury balance reflects the payment (900)', main1.balance === 900, main1);
    ok('treasury rows reconcile with their last movement', main1.reconciles === true, main1);
    const supGet = await rpc(adm, 'erp_supplier_get', { id: 'sup-demo1' });
    ok('supplier balance is the unpaid remainder', supGet.s === 200 && supGet.d.balance > 0 && supGet.d.ledger.length >= 2, supGet.d && { bal: supGet.d.balance, n: supGet.d.ledger.length });

    const tb1 = await rpc(adm, 'erp_trial_balance');
    ok('trial balance stays balanced after purchasing', tb1.d.balanced === true, tb1.d);
    ok('cash GL ties the main treasury', tb1.d.ties_treasuries === true, tb1.d);

    /* transfer between treasuries */
    const tr = await rpc(adm, 'erp_treasury_transfer', { from_id: 'tre-main', to_id: 'tre-bank', amount: 200, client_ref: 't1' });
    ok('transfer TR-00001 posted', tr.s === 200 && tr.d.no && tr.d.no.startsWith('TR-'), tr.d);
    const tre2 = await rpc(adm, 'erp_treasury_list');
    ok('transfer moved 200 to the bank', tre2.d.rows.find((t) => t.id === 'tre-main').balance === 700
      && tre2.d.rows.find((t) => t.id === 'tre-bank').balance === 200, tre2.d.rows);
    const badTr = await rpc(adm, 'erp_treasury_transfer', { from_id: 'tre-main', to_id: 'tre-main', amount: 10 });
    ok('transfer to the same treasury is refused', badTr.s === 400, badTr.d);

    /* expense */
    const ex = await rpc(adm, 'erp_expense_create', { category: 'utilities', description: 'كهرباء', amount: 50 });
    ok('expense created', ex.s === 200 && ex.d.ok === true, ex.d);
    const exl = await rpc(adm, 'erp_expense_list', { range: 'all' });
    ok('expense list totals 50', exl.s === 200 && exl.d.total_net === 50, exl.d);

    /* POS sale posts its own entry + receipt + COGS */
    await rpc(cash, 'pos_shift_open', { cash: 100, idem: 'acc-shift' });
    const sale = await rpc(cash, 'pos_sale', { idem: 'acc-sale-1', items: [{ product_id: 'p-rice', warehouse_id: 'wh-1', description: 'أرز', qty: 2, unit_price: 38 }], payments: [{ method: 'cash', amount: 76 }] });
    ok('sale posted', sale.s === 200 && sale.d.number === 'INV-00001', sale.d);
    const jl = await rpc(adm, 'erp_journal_list', { range: 'all' });
    const saleEnt = jl.d.rows.find((r) => r.doc === 'INV-00001' && r.lines.some((l) => l.acct === '400101'));
    ok('sale entry exists in the journal', !!saleEnt, jl.d.rows.map((r) => r.doc));
    ok('sale entry: Dr 76 customers, Cr 66.67 sales, Cr 9.33 VAT', saleEnt && saleEnt.lines.some((l) => l.acct === '110301' && l.dr === 76)
      && saleEnt.lines.some((l) => l.acct === '400101' && l.cr === 66.67) && saleEnt.lines.some((l) => l.acct === '210202' && l.cr === 9.33), saleEnt && saleEnt.lines);
    ok('sale entry carries COGS at the weighted average (57.27)', saleEnt && saleEnt.lines.some((l) => l.acct === '500101' && l.dr === 57.27)
      && saleEnt.lines.some((l) => l.acct === '110401' && l.cr === 57.27), saleEnt && saleEnt.lines);
    ok('payment posts its own receipt entry', jl.d.rows.filter((r) => r.source === 'sales').length >= 2, jl.d.rows.filter((r) => r.source === 'sales').length);

    const pnl = await rpc(adm, 'erp_pnl', { range: 'all' });
    ok('P&L: sales 66.67, cogs 57.27, gross 9.4', pnl.s === 200 && pnl.d.sales === 66.67 && pnl.d.cogs === 57.27 && pnl.d.gross === 9.4, pnl.d);
    ok('P&L: expenses include the 50 utilities', pnl.d.total_expenses >= 50, pnl.d.expenses);
    const vat = await rpc(adm, 'erp_vat_report', { range: 'all' });
    ok('VAT: output 9.33, input 0, net 9.33', vat.s === 200 && vat.d.output === 9.33 && vat.d.net === 9.33, vat.d);

    const tb2 = await rpc(adm, 'erp_trial_balance');
    ok('trial balance still balanced after the sale', tb2.d.balanced === true && tb2.d.entries >= 6, tb2.d);
    ok('stock value ties the inventory GL after the sale', tb2.d.ties_inventory === true, { gl_stock: tb2.d.stock_value, ties: tb2.d.ties_inventory });

    /* return posts its own entry */
    const saleDoc = (await rpc(adm, 'erp_journal_list', { source: 'sales' })).d.rows.find((r) => r.doc === 'INV-00001');
    ok('sales journal group present', !!saleDoc, null);
    await rpc(mgr, 'pos_shift_open', { cash: 100, idem: 'acc-shift-mgr' });
    const linesRes = await (await fetch(URL_ + '/rest/v1/core_sales_lines?doc_id=eq.' + sale.d.id, { headers: { Authorization: 'Bearer ' + cash } })).json();
    const ret = await rpc(mgr, 'pos_return', { idem: 'acc-ret-1', doc_id: sale.d.id, reason: 'defect', refund_method: 'cash',
      lines: [{ line_id: linesRes[0].id, qty: 1, restock: 'stock' }] });
    ok('return accepted', ret.s === 200, ret.d);
    const jl2 = await rpc(adm, 'erp_journal_list', { range: 'all', source: 'sales' });
    ok('return posts a sales-return entry', jl2.d.rows.some((r) => String(r.doc || '').startsWith('RET-')), jl2.d.rows.map((r) => r.doc));
    const tb3 = await rpc(adm, 'erp_trial_balance');
    ok('trial balance balanced after the return', tb3.d.balanced === true, tb3.d);

    /* drawer cash move and shift close post their own entries */
    const mv = await rpc(cash, 'pos_cash_move', { type: 'pay_out', amount: 20, reason: 'مصروف بسيط', idem: 'acc-cm-1' });
    ok('drawer pay-out accepted', mv.s === 200 && mv.d.voucher, mv.d);
    const jl3 = await rpc(adm, 'erp_journal_list', { range: 'all', source: 'treasury' });
    ok('drawer move posts a treasury-group entry', jl3.d.rows.some((r) => r.lines.some((l) => l.acct === '110902' && l.dr === 20)
      && r.lines.some((l) => l.acct === '110101' && l.cr === 20)), jl3.d.rows.map((r) => r.no));
    const exp2 = await rpc(cash, 'pos_shift_expected');
    const expCash = exp2.d.expected != null ? exp2.d.expected : exp2.d.expected_cash;
    const cl = await rpc(cash, 'pos_shift_close', { counted: Number(expCash) - 5, note: 'فرق بسيط' });
    ok('shift closes with a 5 shortage', cl.s === 200 && cl.d.diff === -5, cl.d);
    const jl4 = await rpc(adm, 'erp_journal_list', { range: 'all', source: 'treasury' });
    ok('shift shortage posts Dr cash shortage / Cr cash', jl4.d.rows.some((r) => r.lines.some((l) => l.acct === '500704' && l.dr === 5)
      && r.lines.some((l) => l.acct === '110101' && l.cr === 5)), jl4.d.rows.map((r) => r.no));
    const tb4 = await rpc(adm, 'erp_trial_balance');
    ok('trial balance balanced after drawer moves', tb4.d.balanced === true, tb4.d);

    /* manual journal entry: draft then approve */
    const man = await rpc(adm, 'rpc_journal_manual_create', { memo_ar: 'قيد افتتاحي', entry_date: new Date().toISOString().slice(0, 10),
      lines: [{ account_code: '110101', debit: 10 }, { account_code: '3001', credit: 10 }] });
    ok('manual entry lands as a draft', man.s === 200 && man.d.status === 'draft', man.d);
    const manUnbal = await rpc(adm, 'rpc_journal_manual_create', { memo_ar: 'غير متوازن', lines: [{ account_code: '110101', debit: 10 }, { account_code: '3001', credit: 5 }] });
    ok('unbalanced manual entry refused', manUnbal.s === 400, manUnbal.d);
  } catch (e) {
    fail++; console.log('FAIL exception', e && e.message);
  }
  console.log('\n== erp accounting: ' + pass + ' passed, ' + fail + ' failed ==');
  srv.kill();
  process.exit(fail ? 1 : 0);
})();
