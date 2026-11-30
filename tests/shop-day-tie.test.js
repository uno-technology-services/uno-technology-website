#!/usr/bin/env node
'use strict';
/* A real shop day, then the trial balance's checks: an open drawer, cash sales, a drawer expense, a shift
   closed short, and a purchase received and approved. The point is that the tie checks are green for the right
   reason on a trading day, go red on a deliberate drawer shortage and on stock the books never saw, and go
   green again once each is corrected.
   Run: node tests/shop-day-tie.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
const PORT = 18893, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'day-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
let srv;
const start = () => { srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' }); return new Promise((r) => setTimeout(r, 1400)); };
const stop = () => { try { srv.kill(); } catch (e) {} return new Promise((r) => setTimeout(r, 300)); };
const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const q = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).all(...a); } finally { d.close(); } };
const q1 = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).get(...a); } finally { d.close(); } };
const run = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).run(...a); } finally { d.close(); } };
async function login(email, pw) {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  return (await r.json()).access_token;
}
async function rpc(tok, name, p) {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p }) });
  return { s: r.status, d: await r.json() };
}
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

(async () => {
  await start();
  try {
    const cash = await login('cashier@uno.local', 'Cashier123!');
    const mgr = await login('manager@uno.local', 'Manager123!');
    const adm = await login('admin@uno.local', 'Admin123!');
    ok('the three logins work', !!cash && !!mgr && !!adm);

    /* 1. a trading day: drawer opens with 300, two cash sales, a 15 expense from the drawer */
    const open = await rpc(cash, 'pos_shift_open', { cash: 300, idem: 'day-open' });
    ok('1 the drawer opens with 300', open.s === 200, open.d);
    const s1 = await rpc(cash, 'pos_sale', { idem: 'day-s1', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 4, unit_price: 10 }], payments: [{ method: 'cash', amount: 40 }] });
    const s2 = await rpc(cash, 'pos_sale', { idem: 'day-s2', items: [{ product_id: 'p-rice', warehouse_id: 'wh-1', description: 'أرز', qty: 1, unit_price: 38 }], payments: [{ method: 'cash', amount: 38 }] });
    ok('1 two cash sales go through', s1.s === 200 && s2.s === 200, [s1.d, s2.d]);
    const exp = await rpc(cash, 'pos_cash_move', { type: 'expense', amount: 15, reason: 'مناديل', idem: 'day-cm1' });
    ok('1 a 15 expense comes out of the drawer', exp.s === 200, exp.d);
    const before = (await rpc(adm, 'erp_trial_balance', { as_of: today() })).d;
    ok('1 the books balance on a trading day', before.balanced === true, { dr: before.total_dr, cr: before.total_cr });

    /* 2. the drawer is closed short on purpose */
    const ex = await rpc(cash, 'pos_shift_expected');
    const expected = ex.d.expected != null ? ex.d.expected : ex.d.expected_cash;
    ok('2 the expected cash is the drawer maths', Math.abs(expected - (300 + 40 + 38 - 15)) < 0.01, { expected });
    const cl = await rpc(cash, 'pos_shift_close', { counted: Number(expected) - 3, note: 'عجز 3 جنيه' });
    ok('2 the shift closes 3 short', cl.s === 200 && Math.abs(cl.d.diff + 3) < 0.01, cl.d);

    /* 3. the shortage is a documented loss, so the books and the drawer still agree - that is the point of
       writing it off. What breaks the cash tie is cash that leaves the books without the drawer moving. */
    const afterClose = (await rpc(adm, 'erp_trial_balance', { as_of: today() })).d;
    ok('3 a written-off shortage keeps the cash tie green', afterClose.cash_ties === true,
      { cash_ties: afterClose.cash_ties, cash_gl: afterClose.cash_gl, treasury: afterClose.treasury_cash, drawers: afterClose.drawer_cash });
    ok('3 the drawer is 3 lighter than the day earned, and the books say the same',
      Math.abs(afterClose.drawer_cash - (40 + 38 - 15 - 3)) < 0.01, { drawers: afterClose.drawer_cash });
    ok('3 the books still balance with a shortage', afterClose.balanced === true, { dr: afterClose.total_dr, cr: afterClose.total_cr });

    /* 4. a deliberate mismatch: cash taken out of the books with nothing behind it */
    const cashRole = q1("select account_id a from account_roles where role_key='ar_cash_main'");
    const cashAcct = cashRole && cashRole.a;
    const other = q1('select id from accounts where id<>? order by code limit 1', cashAcct).id;
    ok('4 the cash account has a role', !!cashAcct);
    run("insert into journal_entries(id,no,entry_date,entry_kind,memo_ar,status,total_debit,total_credit,posted_at) values(?,?,?,?,?,'posted',?,?,datetime('now'))", 'je-gone', 'GONE-1', today(), 'manual', 'نقد اختفى بلا مستند', 3, 3);
    run('insert into journal_lines(id,entry_id,line_no,account_id,debit,credit,description_ar) values(?,?,?,?,?,?,?)', 'je-gone-1', 'je-gone', 1, other, 3, 0, 'نقد');
    run('insert into journal_lines(id,entry_id,line_no,account_id,debit,credit,description_ar) values(?,?,?,?,?,?,?)', 'je-gone-2', 'je-gone', 2, cashAcct, 0, 3, 'نقد');
    const gone = (await rpc(adm, 'erp_trial_balance', { as_of: today() })).d;
    ok('4 cash leaving the books without the drawer turns the cash tie red', gone.cash_ties === false,
      { cash_ties: gone.cash_ties, cash_gl: gone.cash_gl, treasury: gone.treasury_cash, drawers: gone.drawer_cash });
    ok('4 the red is exactly the 3', Math.abs(r2(gone.cash_gl - r2(gone.treasury_cash + gone.drawer_cash)) + 3) < 0.05,
      { cash_gl: gone.cash_gl, treasury: gone.treasury_cash, drawers: gone.drawer_cash });
    run("insert into journal_entries(id,no,entry_date,entry_kind,memo_ar,status,total_debit,total_credit,posted_at) values(?,?,?,?,?,'posted',?,?,datetime('now'))", 'je-back', 'BACK-1', today(), 'manual', 'إرجاع النقد', 3, 3);
    run('insert into journal_lines(id,entry_id,line_no,account_id,debit,credit,description_ar) values(?,?,?,?,?,?,?)', 'je-back-1', 'je-back', 1, cashAcct, 3, 0, 'نقد');
    run('insert into journal_lines(id,entry_id,line_no,account_id,debit,credit,description_ar) values(?,?,?,?,?,?,?)', 'je-back-2', 'je-back', 2, other, 0, 3, 'نقد');
    ok('4 putting the cash back turns it green again', (await rpc(adm, 'erp_trial_balance', { as_of: today() })).d.cash_ties === true);

    /* 5. a purchase on the same day keeps the inventory tie green */
    const po = await rpc(mgr, 'erp_purchase_create', { client_ref: 'day-po', payload: { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', post: true, lines: [{ product_id: 'p-water', qty: 10, unit_cost: 10 }] } });
    const g = await rpc(mgr, 'erp_purchase_get', { id: po.d.invoice });
    await rpc(mgr, 'erp_purchase_receive', { id: po.d.invoice, client_ref: 'day-po-r', lines: (((g.d || {}).invoice || {}).lines || []).map((l) => ({ line_id: l.id, received_qty: l.qty })) });
    await rpc(adm, 'erp_purchase_approve', { id: po.d.invoice });
    const withBuy = (await rpc(adm, 'erp_trial_balance', { as_of: today() })).d;
    ok('5 a purchase received and approved keeps the inventory tie green', withBuy.ties_inventory === true, { ties: withBuy.ties_inventory, stock: withBuy.stock_value });

    /* 6. goods that never reached the books turn it red, and posting them clears it */
    const invAcct = q1("select account_id a from account_roles where role_key='ar_inventory_goods'").a;
    const gap = () => r2(q1(`select coalesce(sum(l.debit-l.credit),0) v from journal_lines l join journal_entries e on e.id=l.entry_id and e.status='posted'
      join account_roles r on r.account_id=l.account_id where r.role_key='ar_inventory_goods' and e.entry_date<=?`, today()).v
      - q1('select coalesce(sum(qty*unit_cost),0) v from core_stock_moves where move_date<=?', today()).v);
    const drift = gap();
    if (Math.abs(drift) >= 0.05) {
      run("insert into journal_entries(id,no,entry_date,entry_kind,memo_ar,status,total_debit,total_credit,posted_at) values(?,?,?,?,?,'posted',?,?,datetime('now'))", 'je-base', 'BASE-1', today(), 'manual', 'تسوية', Math.abs(drift), Math.abs(drift));
      const drAcct = drift < 0 ? invAcct : other, crAcct = drift < 0 ? other : invAcct;
      run('insert into journal_lines(id,entry_id,line_no,account_id,debit,credit,description_ar) values(?,?,?,?,?,?,?)', 'je-base-1', 'je-base', 1, drAcct, Math.abs(drift), 0, 'تسوية');
      run('insert into journal_lines(id,entry_id,line_no,account_id,debit,credit,description_ar) values(?,?,?,?,?,?,?)', 'je-base-2', 'je-base', 2, crAcct, 0, Math.abs(drift), 'تسوية');
    }
    ok('6 the inventory tie is green before the mismatch', (await rpc(adm, 'erp_trial_balance', { as_of: today() })).d.ties_inventory === true);
    run("insert into core_stock_moves(id,product_id,warehouse_id,kind,qty,unit_cost,move_date,ref,note) values(?,?,?,?,?,?,?,?,?)", 'sm-day-lost', 'p-water', 'wh-1', 'adjust', 5, 10, today(), 'DAY-LOST', 'اختبار');
    const bad = (await rpc(adm, 'erp_trial_balance', { as_of: today() })).d;
    ok('6 stock the books never saw turns the inventory tie red', bad.ties_inventory === false, { ties: bad.ties_inventory, stock: bad.stock_value });
    run("insert into journal_entries(id,no,entry_date,entry_kind,memo_ar,status,total_debit,total_credit,posted_at) values(?,?,?,?,?,'posted',?,?,datetime('now'))", 'je-fix', 'FIX-1', today(), 'manual', 'إثبات مخزون', 50, 50);
    run('insert into journal_lines(id,entry_id,line_no,account_id,debit,credit,description_ar) values(?,?,?,?,?,?,?)', 'je-fix-1', 'je-fix', 1, invAcct, 50, 0, 'مخزون');
    run('insert into journal_lines(id,entry_id,line_no,account_id,debit,credit,description_ar) values(?,?,?,?,?,?,?)', 'je-fix-2', 'je-fix', 2, other, 0, 50, 'مخزون');
    ok('6 posting the missing goods turns it green again', (await rpc(adm, 'erp_trial_balance', { as_of: today() })).d.ties_inventory === true);

    /* 6b. the stock screen and the trial balance must quote the same stock value to the piaster */
    const summary = (await rpc(adm, 'erp_stock_summary', {})).d;
    const tbNow = (await rpc(adm, 'erp_trial_balance', { as_of: today() })).d;
    ok('6b the stock screen and the trial balance agree on the stock value to the cent',
      Math.abs(Number(summary.stock_value) - Number(tbNow.stock_value)) < 0.005,
      { summary: summary.stock_value, trial: tbNow.stock_value });
    const moveSum = r2(q1('select coalesce(sum(qty*unit_cost),0) v from core_stock_moves where move_date<=?', today()).v);
    ok('6b and both are the value the movements actually posted', Math.abs(Number(tbNow.stock_value) - moveSum) < 0.005, { moveSum, trial: tbNow.stock_value });

    /* 7. nothing lopsided at the end of a day like that */
    const lopsided = q("select e.id from journal_entries e join journal_lines l on l.entry_id=e.id where e.status='posted' group by e.id having abs(sum(l.debit)-sum(l.credit))>0.005");
    ok('7 no posted entry is lopsided', lopsided.length === 0, lopsided.slice(0, 3));
    const end = (await rpc(adm, 'erp_trial_balance', { as_of: today() })).d;
    ok('7 the books balance at the end of the day', end.balanced === true, { dr: end.total_dr, cr: end.total_cr });
  } catch (e) { fail++; console.log('FAIL suite threw', e && e.message); }
  await stop();
  for (const x of ['', '-journal', '-wal', '-shm', '.secret']) try { fs.unlinkSync(DB + x); } catch (e) {}
  console.log('\n== shop day tie: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
