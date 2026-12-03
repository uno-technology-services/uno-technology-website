#!/usr/bin/env node
'use strict';
/* The trial balance's inventory tie, on dates that are not today.
   The check compares the inventory account in the books with the stock ledger. It used to read the stock side
   as of today no matter which date was asked for, so any date before the last stock movement reported a
   mismatch that never existed. This suite pins both directions: a dated change that the books also hold stays
   green at every date, and a deliberate mismatch - stock that never reached the books - stays red until it is
   corrected. Run: node tests/trial-tie.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
const PORT = 18891, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'tie-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
let srv;
const start = () => { srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' }); return new Promise((r) => setTimeout(r, 1400)); };
const stop = () => { try { srv.kill(); } catch (e) {} return new Promise((r) => setTimeout(r, 300)); };
const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const q = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).all(...a); } finally { d.close(); } };
const q1 = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).get(...a); } finally { d.close(); } };
const run = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).run(...a); } finally { d.close(); } };
const cairo = (offsetDays) => {
  const t = new Date(Date.now() + (offsetDays || 0) * 86400000);
  return t.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
};
async function login(email, pw) {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  return (await r.json()).access_token;
}
async function rpc(tok, name, p) {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p }) });
  return { s: r.status, d: await r.json() };
}
/* a posted journal entry: one line debits, the other credits. Used only to write the books by hand, the way an
   accountant's manual entry would, so the test can make the two sides agree or disagree on purpose. */
let jeSeq = 0;
function postEntry(date, debitAccount, creditAccount, amount, memo) {
  const id = 'je-tie-' + (++jeSeq) + '-' + Date.now(), no = 'TIE-' + jeSeq + '-' + Date.now();
  run("insert into journal_entries(id,no,entry_date,entry_kind,memo_ar,status,total_debit,total_credit,posted_at) values(?,?,?,?,?,'posted',?,?,datetime('now'))",
    id, no, date, 'manual', memo || 'قيد اختبار', r2(amount), r2(amount));
  run('insert into journal_lines(id,entry_id,line_no,account_id,debit,credit,description_ar) values(?,?,?,?,?,?,?)', id + '-1', id, 1, debitAccount, r2(amount), 0, memo || 'قيد اختبار');
  run('insert into journal_lines(id,entry_id,line_no,account_id,debit,credit,description_ar) values(?,?,?,?,?,?,?)', id + '-2', id, 2, creditAccount, 0, r2(amount), memo || 'قيد اختبار');
  return id;
}
function stockMove(date, qty, unitCost, ref) {
  const id = 'sm-tie-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
  run("insert into core_stock_moves(id,product_id,warehouse_id,kind,qty,unit_cost,move_date,ref,note) values(?,?,?,?,?,?,?,?,?)",
    id, 'p-water', 'wh-1', 'adjust', qty, unitCost, date, ref || 'TIE', 'اختبار');
  return id;
}
const glOf = (asOf) => r2(q1(`select coalesce(sum(l.debit-l.credit),0) v from journal_lines l
  join journal_entries e on e.id=l.entry_id and e.status='posted'
  join account_roles r on r.account_id=l.account_id
  where r.role_key='ar_inventory_goods' and e.entry_date<=?`, asOf).v);
const stockOf = (asOf) => r2(q1('select coalesce(sum(qty*unit_cost),0) v from core_stock_moves where move_date<=?', asOf).v);

(async () => {
  await start();
  try {
    const at = await login('admin@uno.local', 'Admin123!');
    ok('the admin signs in', !!at);
    const today = cairo(0), yesterday = cairo(-1), twoDaysAgo = cairo(-2);
    const invAcct = q1("select account_id a from account_roles where role_key='ar_inventory_goods'").a;
    ok('the inventory account has a role', !!invAcct);
    const other = q1("select id from accounts where id<>? order by code limit 1", invAcct).id;

    /* make the two sides agree at the start, whatever the demo seed left behind */
    const tb0 = (await rpc(at, 'erp_trial_balance', { as_of: today })).d;
    const gap0 = r2(stockOf(today) - glOf(today));
    if (Math.abs(gap0) >= 0.05) {
      if (gap0 > 0) postEntry(today, invAcct, other, gap0, 'تسوية افتتاحية للمخزون');
      else postEntry(today, other, invAcct, -gap0, 'تسوية افتتاحية للمخزون');
    }
    const base = (await rpc(at, 'erp_trial_balance', { as_of: today })).d;
    ok('with the books and the ledger agreeing, the tie is green', base.ties_inventory === true, { ties: base.ties_inventory, gap0, tb0: tb0.ties_inventory });
    ok('and the two sides are the same number', Math.abs(glOf(today) - stockOf(today)) < 0.05, { gl: glOf(today), stock: stockOf(today) });

    /* a dated stock change that the books also hold: green on every date, before and after it */
    const boughtDate = twoDaysAgo;
    const bought = 1000;
    stockMove(boughtDate, 10, 100, 'TIE-BUY');
    postEntry(boughtDate, invAcct, other, bought, 'شراء مخزون');
    const tbToday = (await rpc(at, 'erp_trial_balance', { as_of: today })).d;
    const tbBought = (await rpc(at, 'erp_trial_balance', { as_of: boughtDate })).d;
    const tbBefore = (await rpc(at, 'erp_trial_balance', { as_of: cairo(-3) })).d;
    ok('a dated purchase keeps the tie green on the day it happened', tbBought.ties_inventory === true, { ties: tbBought.ties_inventory, gl: glOf(boughtDate), stock: stockOf(boughtDate) });
    ok('it is still green today', tbToday.ties_inventory === true, { ties: tbToday.ties_inventory });
    ok('and green on a date before it, where both sides hold nothing', tbBefore.ties_inventory === true && glOf(cairo(-3)) === 0 && stockOf(cairo(-3)) === 0,
      { ties: tbBefore.ties_inventory, gl: glOf(cairo(-3)), stock: stockOf(cairo(-3)) });
    /* this is the defect that was found by hand: the stock side ignored as_of, so a date before the last
       movement compared nothing in the books against everything in the ledger */
    ok('the stock side of the tie is measured on the asked-for date, not today',
      tbBefore.stock_value === 0 && tbBought.stock_value === bought, { before: tbBefore.stock_value, bought: tbBought.stock_value });

    /* a deliberate mismatch: goods that arrived in the ledger and never reached the books */
    stockMove(today, 5, 100, 'TIE-LOST');
    const tbBad = (await rpc(at, 'erp_trial_balance', { as_of: today })).d;
    ok('stock the books never saw turns the tie red', tbBad.ties_inventory === false, { ties: tbBad.ties_inventory, gl: glOf(today), stock: stockOf(today) });
    ok('the red is the real difference', Math.abs(r2(stockOf(today) - glOf(today)) - 500) < 0.05, { gl: glOf(today), stock: stockOf(today) });
    ok('and a mismatch stays red on a later date too', (await rpc(at, 'erp_trial_balance', { as_of: cairo(1) })).d.ties_inventory === false);

    /* corrected: the missing goods are posted, and the tie goes green again */
    postEntry(today, invAcct, other, 500, 'تسوية مخزون غير مرحّل');
    const tbFixed = (await rpc(at, 'erp_trial_balance', { as_of: today })).d;
    ok('posting the missing value turns it green again', tbFixed.ties_inventory === true, { ties: tbFixed.ties_inventory, gl: glOf(today), stock: stockOf(today) });

    /* the same story on a past date: red until the past is corrected, not just today.
       The date is two days back on purpose: the demo seed carries stock dated yesterday that was never posted
       to the inventory account, so yesterday is not a clean starting point for this test. */
    stockMove(twoDaysAgo, 3, 100, 'TIE-OLD');
    ok('a past-dated mismatch is red on that date', (await rpc(at, 'erp_trial_balance', { as_of: twoDaysAgo })).d.ties_inventory === false,
      { gl: glOf(twoDaysAgo), stock: stockOf(twoDaysAgo) });
    ok('and it is red today as well, because it was never corrected', (await rpc(at, 'erp_trial_balance', { as_of: today })).d.ties_inventory === false);
    postEntry(twoDaysAgo, invAcct, other, 300, 'تسوية مخزون بأثر رجعي');
    ok('correcting the past date clears both', (await rpc(at, 'erp_trial_balance', { as_of: twoDaysAgo })).d.ties_inventory === true
      && (await rpc(at, 'erp_trial_balance', { as_of: today })).d.ties_inventory === true,
      { past: glOf(twoDaysAgo), stockPast: stockOf(twoDaysAgo), today: glOf(today), stockToday: stockOf(today) });

    /* the books still balance and no entry is lopsided after all of that */
    const tbEnd = (await rpc(at, 'erp_trial_balance', { as_of: today })).d;
    ok('the books still balance', tbEnd.balanced === true, { dr: tbEnd.total_dr, cr: tbEnd.total_cr });
    const lopsided = q("select e.id from journal_entries e join journal_lines l on l.entry_id=e.id where e.status='posted' group by e.id having abs(sum(l.debit)-sum(l.credit))>0.005");
    ok('no posted entry is lopsided', lopsided.length === 0, lopsided.slice(0, 3));
  } catch (e) { fail++; console.log('FAIL suite threw', e && e.message); }
  await stop();
  for (const x of ['', '-journal', '-wal', '-shm', '.secret']) try { fs.unlinkSync(DB + x); } catch (e) {}
  console.log('\n== trial tie: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
