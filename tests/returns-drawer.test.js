#!/usr/bin/env node
'use strict';
/* Returns and voids through the drawer: the money goes back from the operator's own drawer, the stock
   comes back once, the books stay balanced, and a repeat of the same request does nothing twice.
   Run: node tests/returns-drawer.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
const PORT = 18800, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'ret-' + process.pid + '.db');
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
const run = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).run(...a); } finally { d.close(); } };

(async () => {
  await start();
  try {
    const mt = await login('manager@uno.local', 'Manager123!');
    const ct = await login('cashier@uno.local', 'Cashier123!');
    const at = await login('admin@uno.local', 'Admin123!');
    ok('manager, cashier and admin sign in', !!mt && !!ct && !!at);
    const price = (await get(mt, 'products?select=price&id=eq.p-water')).d[0].price;
    const stock0 = q1("select qty from core_stock_levels where product_id='p-water' and warehouse_id='wh-1'").qty;
    const shift = await rpc(mt, 'pos_shift_open', { cash: 500, idem: 'ret-shift' });
    ok('manager opens a drawer with 500', shift.s === 200, shift);
    const expected = async () => (await rpc(mt, 'pos_shift_expected', {})).d.expected;

    const sell = async (idem, qty) => rpc(mt, 'pos_sale', { idem, items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty, unit_price: price }], payments: [{ method: 'cash', amount: r2(price * qty) }] });
    const sale = await sell('ret-s1', 2);
    ok('a cash sale of two goes through', sale.s === 200, sale);
    const total = sale.d.total;
    ok('drawer holds the sale', (await expected()) === r2(500 + total), await expected());
    const line = (await get(mt, 'core_sales_lines?select=id,qty&doc_id=eq.' + sale.d.id)).d[0];

    /* ---- a cashier cannot reach returns at all ---- */
    const cashierReturn = await rpc(ct, 'pos_return', { idem: 'ret-c1', doc_id: sale.d.id, reason: 'defect', refund_method: 'original', lines: [{ line_id: line.id, qty: 1 }] });
    ok('a cashier is refused at the return function', cashierReturn.s === 400 && /صلاحية/.test(cashierReturn.d.message || ''), cashierReturn);

    /* ---- partial return, cash back from the same drawer ---- */
    const part = await rpc(mt, 'pos_return', { idem: 'ret-r1', doc_id: sale.d.id, reason: 'defect', refund_method: 'original', lines: [{ line_id: line.id, qty: 1 }] });
    ok('a partial return goes through', part.s === 200, part);
    ok('the refund came out of the drawer in cash', part.d.refund_cash === price && part.d.method === 'cash', part.d);
    ok('the drawer is short exactly the refund', (await expected()) === r2(500 + total - price), await expected());
    ok('the stock came back once', q1("select qty from core_stock_levels where product_id='p-water' and warehouse_id='wh-1'").qty === stock0 - 1, q1("select qty from core_stock_levels where product_id='p-water' and warehouse_id='wh-1'").qty);
    const partAgain = await rpc(mt, 'pos_return', { idem: 'ret-r1', doc_id: sale.d.id, reason: 'defect', refund_method: 'original', lines: [{ line_id: line.id, qty: 1 }] });
    ok('the same return twice is one return', partAgain.d.replay === true && partAgain.d.number === part.d.number, partAgain.d);
    ok('the drawer did not move twice', (await expected()) === r2(500 + total - price), await expected());
    ok('the stock did not come back twice', q1("select qty from core_stock_levels where product_id='p-water' and warehouse_id='wh-1'").qty === stock0 - 1);
    ok('one return row and one return line', q1("select count(*) c from core_returns where idem_key='ret-r1'").c === 1 && q1("select count(*) c from core_return_lines where return_id=?", part.d.id).c === 1);

    /* ---- the rest of the invoice: the admin (core) closes it out, from their own drawer ---- */
    const aShift = await rpc(at, 'pos_shift_open', { cash: 200, idem: 'ret-ashift' });
    ok('the admin opens their own drawer for the rest of the return', aShift.s === 200, aShift);
    const rest = await rpc(at, 'pos_return', { idem: 'ret-r2', doc_id: sale.d.id, reason: 'change_mind', refund_method: 'original', lines: [{ line_id: line.id, qty: 1 }] });
    ok('the remaining line can be returned', rest.s === 200, rest);
    ok('the manager drawer is short only the part they refunded themselves', (await expected()) === r2(500 + total - price), await expected());
    ok('stock is fully back', q1("select qty from core_stock_levels where product_id='p-water' and warehouse_id='wh-1'").qty === stock0, q1("select qty from core_stock_levels where product_id='p-water' and warehouse_id='wh-1'").qty);
    ok('the invoice shows it is fully returned', Math.abs(q1('select returned_total from core_sales_docs where id=?', sale.d.id).returned_total - total) < 0.01);
    const beyond = await rpc(mt, 'pos_return', { idem: 'ret-r3', doc_id: sale.d.id, reason: 'defect', refund_method: 'original', lines: [{ line_id: line.id, qty: 1 }] });
    ok('returning more than was sold is refused', beyond.s === 400, beyond);

    /* ---- an invoice older than the window needs the manager approval token ---- */
    const old = await sell('ret-s2', 1);
    run("update core_sales_docs set created_at=datetime('now','-40 day') where id=?", old.d.id);
    const oldLine = (await get(mt, 'core_sales_lines?select=id&doc_id=eq.' + old.d.id)).d[0];
    const noToken = await rpc(mt, 'pos_return', { idem: 'ret-o1', doc_id: old.d.id, reason: 'defect', refund_method: 'original', lines: [{ line_id: oldLine.id, qty: 1 }] });
    ok('an invoice past the return window is refused without an approval', noToken.s === 400 && /WINDOW|مدة/.test(noToken.d.message || ''), noToken);
    const pin = await rpc(mt, 'verify_manager_pin', { p_pin: '1234' });
    const withToken = await rpc(mt, 'pos_return', { idem: 'ret-o1', doc_id: old.d.id, reason: 'defect', refund_method: 'original', lines: [{ line_id: oldLine.id, qty: 1 }], manager_token: pin.d.token });
    ok('the same return goes through with the approval', withToken.s === 200, withToken);

    /* ---- voiding a paid cash invoice ---- */
    const aExpected = async () => (await rpc(at, 'pos_shift_expected', {})).d.expected;
    const aBeforeSale = await aExpected();
    ok('the refund the admin made came out of their own drawer', aBeforeSale === r2(200 - price), aBeforeSale);
    const v = await rpc(at, 'pos_sale', { idem: 'ret-s3', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 1, unit_price: price }], payments: [{ method: 'cash', amount: price }] });
    ok('the admin sells one on their own drawer', v.s === 200, v);
    ok('the sale landed on that drawer', (await aExpected()) === r2(aBeforeSale + v.d.total), { before: aBeforeSale, now: await aExpected() });
    const voided = await rpc(at, 'pos_void', { doc_id: v.d.id, reason: 'خطأ في الفاتورة', refund_mode: 'cash', idem: 'ret-v1' });
    ok('a paid cash invoice can be voided', voided.s === 200, voided);
    ok('the money went back to the drawer it came from', (await aExpected()) === aBeforeSale, { before: aBeforeSale, now: await aExpected() });
    ok('the invoice is marked cancelled', q1('select status from core_sales_docs where id=?', v.d.id).status === 'cancelled');
    const voidAgain = await rpc(at, 'pos_void', { doc_id: v.d.id, reason: 'مرة تانية', refund_mode: 'cash', idem: 'ret-v2' });
    ok('voiding the same invoice twice is refused', voidAgain.s === 400, voidAgain);
    ok('stock came back for the void', q1("select qty from core_stock_levels where product_id='p-water' and warehouse_id='wh-1'").qty === stock0);
    const withReturns = await rpc(at, 'pos_void', { doc_id: sale.d.id, reason: 'محاولة', refund_mode: 'cash', idem: 'ret-v3' });
    ok('an invoice that already has returns cannot be voided, only returned', withReturns.s === 400 && /HAS_RETURNS|مرتجع/.test(withReturns.d.message || ''), withReturns);

    /* ---- the drawer, the books and the stock ledger all agree ---- */
    const recalc = r2(q1('select opening_cash from core_shifts where closed_at is null and opened_by=?', q1("select id from users where email='manager@uno.local'").id).opening_cash
      + (q1("select coalesce(sum(amount),0) v from core_payments where method='cash' and shift_id=(select id from core_shifts where opened_by=? and closed_at is null)", q1("select id from users where email='manager@uno.local'").id).v)
      - (q1("select coalesce(sum(refund_cash),0) v from core_returns where shift_id=(select id from core_shifts where opened_by=? and closed_at is null)", q1("select id from users where email='manager@uno.local'").id).v));
    ok('the drawer matches its own movements to the piaster', (await expected()) === recalc, { expected: await expected(), recalc });
    const tb = (await rpc(mt, 'erp_trial_balance', {})).d;
    ok('the books are balanced after returns and a void', tb.balanced === true, { balanced: tb.balanced, total_dr: tb.total_dr, total_cr: tb.total_cr });
    const lopsided = q("select e.id from journal_entries e join journal_lines l on l.entry_id=e.id where e.status='posted' group by e.id having abs(sum(l.debit)-sum(l.credit))>0.005");
    ok('no posted entry is lopsided', lopsided.length === 0, lopsided.slice(0, 3));
    const retGl = q1("select coalesce(sum(l.debit-l.credit),0) v from journal_lines l join accounts a on a.id=l.account_id where a.code='400201'").v;
    ok('returns left a trace in the books', Math.abs(retGl) > 0, retGl);
    ok('the stock ledger still matches the inventory account',
      Math.abs(q1("select coalesce(sum(l.debit-l.credit),0) v from journal_lines l join accounts a on a.id=l.account_id where a.code='110401'").v
        - q1('select coalesce(sum(qty*unit_cost),0) v from core_stock_moves').v) < 0.05,
      { gl: q1("select coalesce(sum(l.debit-l.credit),0) v from journal_lines l join accounts a on a.id=l.account_id where a.code='110401'").v, ledger: q1('select coalesce(sum(qty*unit_cost),0) v from core_stock_moves').v });
  } catch (e) { fail++; console.log('FAIL suite threw', e && e.message); }
  await stop();
  for (const x of ['', '.secret']) try { fs.unlinkSync(DB + x); } catch (e) {}
  console.log('\n== returns and voids through the drawer: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
