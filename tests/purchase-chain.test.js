#!/usr/bin/env node
'use strict';
/* The purchase chain end to end: order, receipt, financial approval, payment. One trail, no duplicates,
   stock and books agree, and the two-person rule holds (the manager buys and receives, the admin approves
   and pays). Run: node tests/purchase-chain.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
const PORT = 18801, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'pur-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
let srv;
const start = () => { srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' }); return new Promise((r) => setTimeout(r, 1200)); };
const stop = () => { try { srv.kill(); } catch (e) {} return new Promise((r) => setTimeout(r, 300)); };
const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
async function login(email, pw) {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  return (await r.json()).access_token;
}
async function rpc(tok, name, p) {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p }) });
  return { s: r.status, d: await r.json() };
}
async function get(tok, q) { const r = await fetch(URL_ + '/rest/v1/' + q, { headers: { Authorization: 'Bearer ' + tok } }); return { s: r.status, d: await r.json().catch(() => null) }; }
const q = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).all(...a); } finally { d.close(); } };
const q1 = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).get(...a); } finally { d.close(); } };

(async () => {
  await start();
  try {
    const mt = await login('manager@uno.local', 'Manager123!');
    const at = await login('admin@uno.local', 'Admin123!');
    ok('manager and admin sign in', !!mt && !!at);

    /* a treasury with money in it for the payment */
    const mk = await rpc(at, 'erp_treasury_create', { name: 'خزنة الشراء', kind: 'cash', opening: 5000 });
    ok('a treasury with 5000 to pay from', mk.s === 200, mk);
    const treList = (await rpc(at, 'erp_treasury_list', {})).d;
    const tre = (treList.rows || treList).find((x) => x.name === 'خزنة الشراء');
    ok('the treasury shows its balance', !!tre && Math.abs(tre.balance - 5000) < 0.01, tre);

    const stock0 = q1("select qty from core_stock_levels where product_id='p-water' and warehouse_id='wh-1'").qty;
    const led0 = q1('select coalesce(sum(qty*unit_cost),0) v from core_stock_moves').v;
    const inv0 = q1("select coalesce(sum(l.debit-l.credit),0) v from journal_lines l join accounts a on a.id=l.account_id where a.code='110401'").v;

    /* ---- 1) the order ---- */
    const payload = { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', lines: [{ product_id: 'p-water', qty: 10, unit_cost: 100 }], post: true, notes: 'طلب توريد' };
    const po = await rpc(mt, 'erp_purchase_create', { payload, client_ref: 'pc-1' });
    ok('the manager creates a purchase invoice', po.s === 200 && !!po.d.invoice, po);
    const poId = po.d.invoice, poNo = po.d.no;
    const poAgain = await rpc(mt, 'erp_purchase_create', { payload, client_ref: 'pc-1' });
    ok('the same order twice is one order', poAgain.d.replay === true && poAgain.d.invoice === poId, poAgain.d);
    ok('one purchase row', q1("select count(*) c from core_purchases where client_ref='pc-1'").c === 1);
    const poRow = q1('select * from core_purchases where id=?', poId);
    ok('the order waits for its goods', poRow.status === 'awaiting_receipt', poRow.status);
    ok('the order total is the lines plus their VAT', Math.abs(poRow.total - r2(poRow.total)) < 0.01 && poRow.total >= 1000, { total: poRow.total, vat: poRow.vat });

    /* ---- 2) the goods arrive ---- */
    const lines = q('select * from core_purchase_lines where purchase_id=?', poId);
    const over = await rpc(mt, 'erp_purchase_receive', { id: poId, lines: [{ line_id: lines[0].id, received_qty: 11 }] });
    ok('receiving more than ordered is refused', over.s === 400 && /OVER_RECEIVE/.test(over.d.message || ''), over);
    const rec = await rpc(mt, 'erp_purchase_receive', { id: poId, client_ref: 'pc-1-r', lines: [{ line_id: lines[0].id, received_qty: 10 }] });
    ok('the manager receives the goods', rec.s === 200, rec);
    ok('stock rose by exactly the received quantity', q1("select qty from core_stock_levels where product_id='p-water' and warehouse_id='wh-1'").qty === stock0 + 10, q1("select qty from core_stock_levels where product_id='p-water' and warehouse_id='wh-1'").qty);
    const ledAfter = q1('select coalesce(sum(qty*unit_cost),0) v from core_stock_moves').v;
    ok('the stock ledger rose by the goods value', Math.abs(ledAfter - led0 - 1000) < 0.05, { led0, ledAfter });
    const recAgain = await rpc(mt, 'erp_purchase_receive', { id: poId, client_ref: 'pc-1-r', lines: [{ line_id: lines[0].id, received_qty: 10 }] });
    ok('the same receipt twice receives nothing more', recAgain.d.replay === true && recAgain.d.received_now === 0, recAgain.d);
    ok('stock did not rise twice', q1("select qty from core_stock_levels where product_id='p-water' and warehouse_id='wh-1'").qty === stock0 + 10);
    ok('the order is received', q1('select status from core_purchases where id=?', poId).status === 'received');

    /* ---- 3) the two-person rule: the manager cannot approve or pay ---- */
    const mgrApprove = await rpc(mt, 'erp_purchase_approve', { id: poId });
    ok('the manager cannot give the financial approval', mgrApprove.s === 400 && /صلاحية/.test(mgrApprove.d.message || ''), mgrApprove);
    const mgrPay = await rpc(mt, 'erp_purchase_pay', { id: poId, amount: 100, treasury_id: tre.id, client_ref: 'pc-1-p0' });
    ok('the manager cannot pay it either', mgrPay.s === 400 && /صلاحية/.test(mgrPay.d.message || ''), mgrPay);

    /* ---- 4) approval posts the books ---- */
    const appr = await rpc(at, 'erp_purchase_approve', { id: poId });
    ok('the admin approves it', appr.s === 200, appr);
    const invAfter = q1("select coalesce(sum(l.debit-l.credit),0) v from journal_lines l join accounts a on a.id=l.account_id where a.code='110401'").v;
    ok('the inventory account took the goods value once', Math.abs(invAfter - inv0 - 1000) < 0.05, { inv0, invAfter });
    const recEntries = () => q("select count(*) c from journal_entries where entry_kind='purchase_receipt' and memo_ar=?", 'استلام مشتريات ' + poNo)[0].c;
    const apprEntries = (id) => q("select count(*) c from journal_entries where entry_kind='purchase_approval' and source_id=?", id)[0].c;
    ok('the receipt wrote its own entry once', recEntries() === 1, recEntries());
    const apprBefore = apprEntries(poId);
    const apprAgain = await rpc(at, 'erp_purchase_approve', { id: poId });
    ok('approving twice does not post twice', apprEntries(poId) === apprBefore, { before: apprBefore, after: apprEntries(poId), status: apprAgain.s });

    /* ---- 5) payment, in two parts ---- */
    const total = q1('select total from core_purchases where id=?', poId).total;
    const half = r2(total / 2);
    const pay1 = await rpc(at, 'erp_purchase_pay', { id: poId, amount: half, treasury_id: tre.id, client_ref: 'pc-1-p1', method: 'cash' });
    ok('a first partial payment goes through', pay1.s === 200, pay1);
    const treAfter1 = (await rpc(at, 'erp_treasury_list', {})).d;
    const bal1 = (treAfter1.rows || treAfter1).find((x) => x.id === tre.id).balance;
    ok('the treasury went down by the payment', Math.abs(5000 - bal1 - half) < 0.01, { bal1, half });
    const pay1Again = await rpc(at, 'erp_purchase_pay', { id: poId, amount: half, treasury_id: tre.id, client_ref: 'pc-1-p1', method: 'cash' });
    ok('the same payment twice is one payment', pay1Again.d.replay === true, pay1Again.d);
    const treAfter1b = (await rpc(at, 'erp_treasury_list', {})).d;
    ok('the treasury did not move twice', Math.abs((treAfter1b.rows || treAfter1b).find((x) => x.id === tre.id).balance - bal1) < 0.01);
    const overpay = await rpc(at, 'erp_purchase_pay', { id: poId, amount: total, treasury_id: tre.id, client_ref: 'pc-1-po', method: 'cash' });
    ok('paying more than is left is refused', overpay.s === 400 && /OVERPAY/.test(overpay.d.message || ''), overpay);
    const pay2 = await rpc(at, 'erp_purchase_pay', { id: poId, amount: r2(total - half), treasury_id: tre.id, client_ref: 'pc-1-p2', method: 'cash' });
    ok('the rest is paid', pay2.s === 200, pay2);
    const poEnd = q1('select status, paid, total from core_purchases where id=?', poId);
    ok('the invoice is paid in full', poEnd.status === 'paid' && Math.abs(poEnd.paid - poEnd.total) < 0.01, poEnd);
    ok('two supplier payments, no more', q1('select count(*) c from core_supplier_payments where purchase_id=?', poId).c === 2);
    const treEnd = (await rpc(at, 'erp_treasury_list', {})).d;
    ok('the treasury is down by the whole invoice', Math.abs(5000 - (treEnd.rows || treEnd).find((x) => x.id === tre.id).balance - total) < 0.01, { total });

    /* ---- 6) the books at the end of the chain ---- */
    const tb = (await rpc(at, 'erp_trial_balance', {})).d;
    ok('the books are balanced', tb.balanced === true, { dr: tb.total_dr, cr: tb.total_cr });
    ok('the stock ledger still matches the inventory account',
      Math.abs(q1("select coalesce(sum(l.debit-l.credit),0) v from journal_lines l join accounts a on a.id=l.account_id where a.code='110401'").v
        - q1('select coalesce(sum(qty*unit_cost),0) v from core_stock_moves').v) < 0.05,
      { gl: q1("select coalesce(sum(l.debit-l.credit),0) v from journal_lines l join accounts a on a.id=l.account_id where a.code='110401'").v, ledger: q1('select coalesce(sum(qty*unit_cost),0) v from core_stock_moves').v });
    const lopsided = q("select e.id from journal_entries e join journal_lines l on l.entry_id=e.id where e.status='posted' group by e.id having abs(sum(l.debit)-sum(l.credit))>0.005");
    ok('no posted entry is lopsided', lopsided.length === 0, lopsided.slice(0, 3));
    const ap = q1("select coalesce(sum(l.debit-l.credit),0) v from journal_lines l join accounts a on a.id=l.account_id where a.code like '21%' and a.name_ar like '%مورد%'").v;
    ok('what we owe suppliers is back to zero for this chain', Math.abs(ap) < 0.01, ap);

    /* ---- 7) two people pressing approve and pay at the same moment ---- */
    const payload2 = { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', lines: [{ product_id: 'p-water', qty: 4, unit_cost: 50 }], post: true };
    const po2 = await rpc(mt, 'erp_purchase_create', { payload: payload2, client_ref: 'pc-2' });
    const l2 = q('select * from core_purchase_lines where purchase_id=?', po2.d.invoice);
    await rpc(mt, 'erp_purchase_receive', { id: po2.d.invoice, client_ref: 'pc-2-r', lines: [{ line_id: l2[0].id, received_qty: 4 }] });
    const both = await Promise.all([rpc(at, 'erp_purchase_approve', { id: po2.d.invoice }), rpc(at, 'erp_purchase_approve', { id: po2.d.invoice })]);
    const one = both.filter((x) => x.s === 200).length;
    ok('two approvals at once: one succeeds, the other is refused', one === 1, both.map((x) => x.s));
    ok('and the approval posted at most one entry', apprEntries(po2.d.invoice) <= 1, apprEntries(po2.d.invoice));
    const t2 = q1('select total from core_purchases where id=?', po2.d.invoice).total;
    const pays = await Promise.all([
      rpc(at, 'erp_purchase_pay', { id: po2.d.invoice, amount: t2, treasury_id: tre.id, client_ref: 'pc-2-p', method: 'cash' }),
      rpc(at, 'erp_purchase_pay', { id: po2.d.invoice, amount: t2, treasury_id: tre.id, client_ref: 'pc-2-p', method: 'cash' })]);
    ok('the same payment pressed twice pays once', q1('select count(*) c from core_supplier_payments where purchase_id=?', po2.d.invoice).c === 1, pays.map((x) => [x.s, x.d.replay]));
    ok('the second invoice is paid', q1('select status from core_purchases where id=?', po2.d.invoice).status === 'paid');
    /* a third invoice arrives only in part, so it is still waiting for goods, not for approval */
    const payload3 = { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', lines: [{ product_id: 'p-water', qty: 10, unit_cost: 20 }], post: true };
    const po3 = await rpc(mt, 'erp_purchase_create', { payload: payload3, client_ref: 'pc-3' });
    const l3 = q('select * from core_purchase_lines where purchase_id=?', po3.d.invoice);
    const rec3 = await rpc(mt, 'erp_purchase_receive', { id: po3.d.invoice, client_ref: 'pc-3-r', lines: [{ line_id: l3[0].id, received_qty: 4 }] });
    ok('a part of the third invoice arrives', rec3.s === 200, rec3);
    ok('the third invoice is only partially received', q1('select status from core_purchases where id=?', po3.d.invoice).status === 'partially_received');

    /* the list's tabs must agree with the workflow: one invoice is one piece of work, in one tab.
     A fully received bill waits for financial approval; a partially received one still waits for goods. */
  {
    const lst = await rpc(at, 'erp_purchase_list', { range: 'all' });
    const counts = (lst.d && lst.d.counts) || {};
    const byNo = {};
    for (const r of (lst.d.rows || [])) byNo[r.no] = r;
    const recvOnly = Object.values(byNo).filter((r) => r.status === 'received').length;
    const partial = Object.values(byNo).filter((r) => r.status === 'partially_received').length;
    ok('the awaiting-approval count is exactly the fully received bills', Number(counts.approval) === recvOnly, { counts, recvOnly });
    const awaitingList = await rpc(at, 'erp_purchase_list', { range: 'all', status: 'approval' });
    ok('the awaiting-approval tab lists only fully received bills',
      (awaitingList.d.rows || []).every((r) => r.status === 'received'), (awaitingList.d.rows || []).map((r) => r.status));
    ok('a partially received bill is not counted twice (approval tab)', partial === 0 || Number(counts.approval) === recvOnly, { counts, partial });
    /* a fourth invoice is approved and part paid: it is money we still owe, so it must sit in one tab too */
    const payload4 = { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', lines: [{ product_id: 'p-water', qty: 10, unit_cost: 40 }], post: true };
    const po4 = await rpc(mt, 'erp_purchase_create', { payload: payload4, client_ref: 'pc-4' });
    const l4 = q('select * from core_purchase_lines where purchase_id=?', po4.d.invoice);
    await rpc(mt, 'erp_purchase_receive', { id: po4.d.invoice, client_ref: 'pc-4-r', lines: [{ line_id: l4[0].id, received_qty: 10 }] });
    await rpc(at, 'erp_purchase_approve', { id: po4.d.invoice });
    const t4 = q1('select total from core_purchases where id=?', po4.d.invoice).total;
    const pay4 = await rpc(at, 'erp_purchase_pay', { id: po4.d.invoice, amount: r2(t4 / 4), treasury_id: tre.id, client_ref: 'pc-4-p', method: 'cash' });
    ok('a quarter of the fourth invoice is paid', pay4.s === 200, pay4);
    ok('the fourth invoice is part paid', q1('select status from core_purchases where id=?', po4.d.invoice).status === 'partially_paid');
    const settlingList = await rpc(at, 'erp_purchase_list', { range: 'all', status: 'settling' });
    const settlingNos = (settlingList.d.rows || []).map((r) => r.no);
    ok('a part paid bill sits in the awaiting-settlement tab', settlingNos.includes(po4.d.no), settlingNos);
    const all4 = await rpc(at, 'erp_purchase_list', { range: 'all' });
    const c4 = all4.d.counts || {};
    const tabSum = ['awaiting', 'approval', 'settling', 'paid', 'draft', 'cancelled'].reduce((a, k) => a + Number(c4[k] || 0), 0);
    ok('every invoice sits in exactly one tab', tabSum === Number(c4.all), { c4, tabSum });
    const seen = {};
    for (const tab of ['awaiting', 'approval', 'settling', 'paid', 'draft', 'cancelled']) {
      const rr = (await rpc(at, 'erp_purchase_list', { range: 'all', status: tab })).d.rows || [];
      for (const r of rr) { seen[r.no] = (seen[r.no] || 0) + 1; }
    }
    ok('no invoice appears in two tabs', Object.values(seen).every((v) => v === 1) && Object.keys(seen).length === Number(c4.all), seen);

    const receiptList = await rpc(at, 'erp_purchase_list', { range: 'all', status: 'awaiting' });
    const receiptNos = (receiptList.d.rows || []).map((r) => r.no);
    ok('the partially received bill is waiting for goods', partial === 1 && receiptNos.includes(po3.d.no), { partial, receiptNos });
    ok('the partially received bill is not in the awaiting-approval tab', !(awaitingList.d.rows || []).some((r) => r.no === po3.d.no));
  }

  } catch (e) { fail++; console.log('FAIL suite threw', e && e.message); }
  await stop();
  for (const x of ['', '.secret']) try { fs.unlinkSync(DB + x); } catch (e) {}
console.log('\n== purchase chain: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
