#!/usr/bin/env node
'use strict';
/* Every hand-made money or stock movement leaves exactly one trail, balanced, and a repeat of the
   same request does not write a second one. Run: node tests/manual-trails.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
const PORT = 18798, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'trails-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
let srv;
const start = () => { srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' }); return new Promise((r) => setTimeout(r, 1200)); };
const stop = () => { try { srv.kill(); } catch (e) {} return new Promise((r) => setTimeout(r, 300)); };
async function login(email, pw) {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  return (await r.json()).access_token;
}
async function rpc(tok, name, p) {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p }) });
  return { s: r.status, d: await r.json() };
}
const q = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).all(...a); } finally { d.close(); } };
const q1 = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).get(...a); } finally { d.close(); } };

(async () => {
  await start();
  try {
    const tok = await login('admin@uno.local', 'Admin123!');
    ok('admin signs in', !!tok);
    const tb = async () => (await rpc(tok, 'erp_trial_balance', {})).d;
    const shift = await rpc(tok, 'pos_shift_open', { cash: 500, idem: 'mt-shift' });
    ok('shift opened with 500 in the drawer', shift.s === 200, shift);
    const expected = async () => (await rpc(tok, 'pos_shift_expected', {})).d.expected;
    /* the demo seed carries stock and cash of its own, so every check below is measured as a change */
    const qty0 = q1("select qty from core_stock_levels where product_id='p-water' and warehouse_id='wh-1'").qty;
    const t0 = await tb();
    const invGl = (x) => { const r = (x.rows || []).find((y) => y.code === '110401'); return r ? r.dr - r.cr : 0; };
    const ledgerVal = () => q1("select coalesce(sum(qty*unit_cost),0) v from core_stock_moves").v;
    const lv0 = ledgerVal();

    /* ---- 1) cash into the drawer by hand ---- */
    const payIn = await rpc(tok, 'pos_cash_move', { type: 'pay_in', amount: 200, reason: 'إيداع نقدي', idem: 'mt-in-1' });
    ok('cash in accepted', payIn.s === 200, payIn);
    ok('drawer expected follows the cash in', (await expected()) === 700, await expected());
    ok('exactly one drawer movement', q1("select count(*) c from core_cash_moves where idem_key='mt-in-1'").c === 1);
    const inAgain = await rpc(tok, 'pos_cash_move', { type: 'pay_in', amount: 200, reason: 'إيداع نقدي', idem: 'mt-in-1' });
    ok('the same cash in twice is one movement', inAgain.d.replay === true && (await expected()) === 700, inAgain.d);

    /* ---- 2) cash out of the drawer by hand ---- */
    const payOut = await rpc(tok, 'pos_cash_move', { type: 'pay_out', amount: 50, reason: 'مصروف بسيط', idem: 'mt-out-1' });
    ok('cash out accepted', payOut.s === 200, payOut);
    ok('drawer expected follows the cash out', (await expected()) === 650, await expected());

    /* ---- 3) opening stock entered by hand ---- */
    const open1 = await rpc(tok, 'erp_stock_move', { product_id: 'p-water', warehouse_id: 'wh-1', qty: 10, unit_cost: 100, source_type: 'opening', client_ref: 'mt-open-1', note: 'رصيد افتتاحي' });
    ok('opening stock accepted', open1.s === 200, open1);
    const openAgain = await rpc(tok, 'erp_stock_move', { product_id: 'p-water', warehouse_id: 'wh-1', qty: 10, unit_cost: 100, source_type: 'opening', client_ref: 'mt-open-1', note: 'رصيد افتتاحي' });
    ok('the same opening twice is one movement', openAgain.d.replay === true, openAgain.d);
    ok('one opening movement on the ledger', q1("select count(*) c from core_stock_moves where client_ref='mt-open-1'").c === 1);
    ok('stock shows the opening quantity once', q1("select qty from core_stock_levels where product_id='p-water' and warehouse_id='wh-1'").qty === qty0 + 10, { qty0, now: q1("select qty from core_stock_levels where product_id='p-water' and warehouse_id='wh-1'").qty });

    /* ---- 4) an adjustment downward ---- */
    const adj = await rpc(tok, 'erp_stock_move', { product_id: 'p-water', warehouse_id: 'wh-1', qty: -2, unit_cost: 100, source_type: 'adjust', client_ref: 'mt-adj-1', reason_code: 'damage', note: 'تالف' });
    ok('adjustment accepted', adj.s === 200, adj);
    ok('stock after the adjustment', q1("select qty from core_stock_levels where product_id='p-water' and warehouse_id='wh-1'").qty === qty0 + 8, q1("select qty from core_stock_levels where product_id='p-water' and warehouse_id='wh-1'").qty);
    let t = await tb();
    ok('books balanced after opening and adjustment', t.balanced === true, t);
    ok('the inventory account moved by the same 800 the stock did', Math.abs((invGl(t) - invGl(t0)) - (ledgerVal() - lv0)) < 0.05,
      { gl_delta: invGl(t) - invGl(t0), ledger_delta: ledgerVal() - lv0 });

    /* ---- 5) a treasury expense by hand ---- */
    const mk = await rpc(tok, 'erp_treasury_create', { name: 'خزنة الاختبار', kind: 'cash', opening: 1000 });
    ok('a treasury can be opened with a starting balance', mk.s === 200, mk);
    const TID = (await rpc(tok, 'erp_treasury_list', {})).d;
    const list = TID.rows || TID;
    const mine = list.find((r) => r.name === 'خزنة الاختبار');
    ok('the new treasury shows its opening balance', !!mine && Math.abs(mine.balance - 1000) < 0.01, mine);
    const before = (await rpc(tok, 'erp_treasury_list', {})).d;
    const treBefore = (before.rows || before).find((r) => r.id === mine.id).balance;
    const exp = await rpc(tok, 'erp_expense_create', { amount: 100, description: 'كهرباء', treasury_id: mine.id, client_ref: 'mt-exp-1', category: 'utilities' });
    ok('treasury expense accepted', exp.s === 200, exp);
    const expAgain = await rpc(tok, 'erp_expense_create', { amount: 100, description: 'كهرباء', treasury_id: mine.id, client_ref: 'mt-exp-1', category: 'utilities' });
    ok('the same expense twice is one expense', expAgain.d.replay === true, expAgain.d);
    const after = (await rpc(tok, 'erp_treasury_list', {})).d;
    const treAfter = (after.rows || after).find((r) => r.id === mine.id).balance;
    ok('the treasury went down exactly once', Math.abs(treBefore - treAfter - 100) < 0.01, { treBefore, treAfter });
    ok('one treasury movement for the expense', q1("select count(*) c from core_treasury_moves where client_ref='mt-exp-1-e'").c === 1);

    /* ---- 6) a transfer between treasuries ---- */
    const tr = await rpc(tok, 'erp_treasury_transfer', { from_id: mine.id, to_id: 'tre-bank', amount: 50, client_ref: 'mt-tr-1', note: 'إيداع بنكي' });
    ok('transfer accepted', tr.s === 200, tr);
    const trAgain = await rpc(tok, 'erp_treasury_transfer', { from_id: mine.id, to_id: 'tre-bank', amount: 50, client_ref: 'mt-tr-1', note: 'إيداع بنكي' });
    ok('the same transfer twice is one transfer', trAgain.d.replay === true, trAgain.d);
    ok('the transfer wrote its two legs once', q1("select count(*) c from core_treasury_moves where client_ref in ('mt-tr-1-o','mt-tr-1-i')").c === 2);

    /* ---- 7) the whole thing still balances, and no entry is lopsided ---- */
    t = await tb();
    ok('books balanced at the end', t.balanced === true, t);
    ok('the inventory account still matches the stock at the end', Math.abs((invGl(t) - invGl(t0)) - (ledgerVal() - lv0)) < 0.05,
      { gl_delta: invGl(t) - invGl(t0), ledger_delta: ledgerVal() - lv0 });
    const lopsided = q("select e.id, round(sum(l.debit),2) dr, round(sum(l.credit),2) cr from journal_entries e join journal_lines l on l.entry_id=e.id where e.status='posted' group by e.id having abs(sum(l.debit)-sum(l.credit))>0.005");
    ok('no posted entry is lopsided', lopsided.length === 0, lopsided.slice(0, 3));
    const orphan = q("select count(*) c from journal_lines where entry_id not in (select id from journal_entries)").length >= 0 ? q1("select count(*) c from journal_lines where entry_id not in (select id from journal_entries)").c : -1;
    ok('no journal line without an entry', orphan === 0, orphan);
    const cashMoves = q1("select count(*) c from core_cash_moves").c;
    ok('the drawer holds exactly the two movements made by hand', cashMoves === 2, cashMoves);
  } catch (e) { fail++; console.log('FAIL suite threw', e && e.message); }
  await stop();
  try { fs.unlinkSync(DB); } catch (e) {}
  console.log('\n== manual trails: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
