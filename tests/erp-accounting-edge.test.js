#!/usr/bin/env node
'use strict';
/* Edge cases and recovery for the accounting paths: closed periods, overpay, over-receive,
   replay, dedupe, non-postable accounts, and rollback after a refusal. */
const { spawn } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs');
const PORT = 18798, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'accedge-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
const login = async (email, pw) => (await (await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) })).json()).access_token;
const rpc = async (tok, name, p) => { const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p: p || {} }) }); return { s: r.status, d: await r.json() }; };
(async () => {
  await new Promise((r) => setTimeout(r, 1400));
  try {
    const adm = await login('admin@uno.local', 'Admin123!');
    const cash = await login('cashier@uno.local', 'Cashier123!');
    /* the shop's day is the Cairo calendar day, not UTC */
    const today = new Date().toLocaleDateString('en-CA', { timeZone: process.env.UNO_TZ || 'Africa/Cairo' });

    /* replay: the same purchase client_ref returns the same invoice, no second row */
    const p1 = await rpc(adm, 'erp_purchase_create', { client_ref: 'edge-p1', payload: { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', post: true, lines: [{ product_id: 'p-rice', qty: 5, unit_cost: 30 }] } });
    const p1b = await rpc(adm, 'erp_purchase_create', { client_ref: 'edge-p1', payload: { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', post: true, lines: [{ product_id: 'p-rice', qty: 5, unit_cost: 30 }] } });
    ok('purchase replay returns the same invoice', p1.s === 200 && p1b.d.replay === true && p1b.d.invoice === p1.d.invoice, p1b.d);
    const list1 = await rpc(adm, 'erp_purchase_list', {});
    ok('replay did not create a second purchase', list1.d.counts.all === 1, list1.d.counts);

    /* over-receive is refused and leaves no stock movement behind */
    const g = await rpc(adm, 'erp_purchase_get', { id: p1.d.invoice });
    const line = g.d.invoice.lines[0].id;
    const balBefore = (await rpc(adm, 'erp_stock_balances')).d.rows.find((r) => r.product_id === 'p-rice').qty;
    const over = await rpc(adm, 'erp_purchase_receive', { id: p1.d.invoice, client_ref: 'edge-r1', lines: [{ line_id: line, received_qty: 9 }] });
    ok('over-receive refused', over.s === 400 && /OVER_RECEIVE/.test(over.d.message || ''), over.d);
    const balAfter = (await rpc(adm, 'erp_stock_balances')).d.rows.find((r) => r.product_id === 'p-rice').qty;
    ok('refused receipt rolled back: stock unchanged', balBefore === balAfter, { balBefore, balAfter });
    const rec = await rpc(adm, 'erp_purchase_receive', { id: p1.d.invoice, client_ref: 'edge-r1', lines: [{ line_id: line, received_qty: 5 }] });
    ok('a clean receipt still works after the refusal', rec.s === 200 && rec.d.received_now === 5, rec.d);
    const recReplay = await rpc(adm, 'erp_purchase_receive', { id: p1.d.invoice, client_ref: 'edge-r1', lines: [{ line_id: line, received_qty: 5 }] });
    ok('receipt replay reports received_now 0', recReplay.s === 200 && recReplay.d.replay === true && recReplay.d.received_now === 0, recReplay.d);

    /* payment needs approval first, then refuses an overpay */
    const payEarly = await rpc(adm, 'erp_purchase_pay', { id: p1.d.invoice, amount: 10, treasury_id: 'tre-main' });
    ok('payment before approval refused', payEarly.s === 400, payEarly.d);
    await rpc(adm, 'erp_purchase_approve', { id: p1.d.invoice });
    await rpc(adm, 'erp_voucher_create', { type: 'receipt', treasury_id: 'tre-main', amount: 100, party: 'عهدة', client_ref: 'edge-v1' });
    const overpay = await rpc(adm, 'erp_purchase_pay', { id: p1.d.invoice, amount: 9999, treasury_id: 'tre-main' });
    ok('overpay refused', overpay.s === 400 && /OVERPAY/.test(overpay.d.message || ''), overpay.d);
    const poorTre = await rpc(adm, 'erp_treasury_create', { name: 'خزنة فاضية', kind: 'cash', opening: 0 });
    const noCash = await rpc(adm, 'erp_purchase_pay', { id: p1.d.invoice, amount: 10, treasury_id: poorTre.d.id });
    ok('payment refused when the treasury is short', noCash.s === 400 && /رصيد الخزنة/.test(noCash.d.message || ''), noCash.d);
    const pay = await rpc(adm, 'erp_purchase_pay', { id: p1.d.invoice, amount: 10, treasury_id: 'tre-main', client_ref: 'edge-pay1' });
    ok('a valid payment goes through', pay.s === 200 && pay.d.paid === 10, pay.d);
    const payReplay = await rpc(adm, 'erp_purchase_pay', { id: p1.d.invoice, amount: 10, treasury_id: 'tre-main', client_ref: 'edge-pay1' });
    ok('payment replay does not double-book', payReplay.s === 200 && payReplay.d.replay === true, payReplay.d);
    const jl = await rpc(adm, 'erp_journal_list', { range: 'all' });
    ok('one supplier-payment entry only', jl.d.rows.filter((r) => r.source === 'purchase' && r.lines.some((l) => l.acct === '210101' && l.dr === 10)).length === 1,
      jl.d.rows.map((r) => r.no));

    /* a sale posted twice (same idem) yields one document and one entry */
    await rpc(cash, 'pos_shift_open', { cash: 100, idem: 'edge-shift' });
    const s1 = await rpc(cash, 'pos_sale', { idem: 'edge-sale', items: [{ product_id: 'p-rice', warehouse_id: 'wh-1', description: 'أرز', qty: 1, unit_price: 38 }], payments: [{ method: 'cash', amount: 38 }] });
    const s2 = await rpc(cash, 'pos_sale', { idem: 'edge-sale', items: [{ product_id: 'p-rice', warehouse_id: 'wh-1', description: 'أرز', qty: 1, unit_price: 38 }], payments: [{ method: 'cash', amount: 38 }] });
    ok('sale replay returns the same invoice', s2.s === 200 && s2.d.replay === true && s2.d.number === s1.d.number, s2.d);
    const jl2 = await rpc(adm, 'erp_journal_list', { range: 'all' });
    ok('one sale entry for the replayed sale', jl2.d.rows.filter((r) => r.lines.some((l) => l.acct === '400101')).length === 1, jl2.d.rows.map((r) => r.no));

    /* manual entry guards */
    const parentAcc = await rpc(adm, 'rpc_journal_manual_create', { memo_ar: 'على حساب رئيسي', lines: [{ account_code: '1101', debit: 5 }, { account_code: '3001', credit: 5 }] });
    ok('posting on a parent account refused', parentAcc.s === 400 && /حساب رئيسي/.test(parentAcc.d.message || ''), parentAcc.d);
    const noMemo = await rpc(adm, 'rpc_journal_manual_create', { lines: [{ account_code: '110101', debit: 5 }, { account_code: '3001', credit: 5 }] });
    ok('manual entry without a memo refused', noMemo.s === 400, noMemo.d);
    const zero = await rpc(adm, 'rpc_journal_manual_create', { memo_ar: 'صفر', lines: [{ account_code: '110101', debit: 0 }, { account_code: '3001', credit: 0 }] });
    ok('zero-value entry refused', zero.s === 400, zero.d);
    const draft = await rpc(adm, 'rpc_journal_manual_create', { memo_ar: 'مسودة', lines: [{ account_code: '110101', debit: 7 }, { account_code: '3001', credit: 7 }] });
    const discard = await rpc(adm, 'rpc_journal_discard', { id: draft.d.id });
    ok('a draft can be discarded', discard.s === 200, discard.d);
    const after = await rpc(adm, 'erp_journal_list', { range: 'all', source: 'manual' });
    ok('the discarded draft is gone', after.d.count === 0, after.d);

    /* closed period refuses posting, and the sale transaction rolls back */
    const dbm = require('node:sqlite').DatabaseSync;
    const dbf = new dbm(DB);
    const period = dbf.prepare('select * from periods where ? between start_date and end_date').get(today);
    dbf.prepare("update periods set status='closed' where id=?").run(period.id);
    dbf.close();
    const closed = await rpc(adm, 'rpc_journal_manual_create', { memo_ar: 'في فترة مقفلة', lines: [{ account_code: '110101', debit: 5 }, { account_code: '3001', credit: 5 }] });
    ok('posting into a closed period refused', closed.s === 400 && /مغلقة/.test(closed.d.message || ''), closed.d);
    const saleClosed = await rpc(cash, 'pos_sale', { idem: 'edge-sale-closed', items: [{ product_id: 'p-rice', warehouse_id: 'wh-1', description: 'أرز', qty: 1, unit_price: 38 }], payments: [{ method: 'cash', amount: 38 }] });
    ok('a sale in a closed period is refused', saleClosed.s === 400 && /مغلقة/.test(saleClosed.d.message || ''), saleClosed.d);
    const docsAfter = await rpc(adm, 'erp_journal_list', { range: 'all' });
    ok('no half-written entry after the refusal', docsAfter.d.rows.filter((r) => r.memo_ar === 'في فترة مقفلة').length === 0, null);
    const reopen = new dbm(DB); reopen.prepare("update periods set status='open' where id=?").run(period.id); reopen.close();
    const ok2 = await rpc(adm, 'rpc_journal_manual_create', { memo_ar: 'بعد إعادة الفتح', lines: [{ account_code: '110101', debit: 5 }, { account_code: '3001', credit: 5 }] });
    ok('posting works again once the period is open', ok2.s === 200, ok2.d);

    const tb = await rpc(adm, 'erp_trial_balance');
    ok('books still balance after every edge case', tb.d.balanced === true, tb.d);
  } catch (e) {
    fail++; console.log('FAIL exception', e && e.message);
  }
  console.log('\n== erp accounting edge: ' + pass + ' passed, ' + fail + ' failed ==');
  srv.kill();
  try { fs.unlinkSync(DB); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
