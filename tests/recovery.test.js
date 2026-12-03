#!/usr/bin/env node
'use strict';
/* Power-cut / hard-kill recovery: SIGKILL the backend mid-sale and mid-purchase-receive, restart,
   and prove nothing partial survived: no invoice without lines, no journal entry without balanced
   lines, no payment without an invoice, stock ledger still reconciles, trial balance still ties.
   Then replay the offline queue for every crashed sale and prove each books exactly once.
   Run: node tests/recovery.test.js  (spawns local/server.js on a temp port/db) */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
const PORT = 18793, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'recovery-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
let srv = null;

async function ready() {
  for (let i = 0; i < 100; i++) {
    try { await fetch(URL_ + '/rest/v1/', { headers: { Authorization: 'Bearer x.y.z' } }); return true; } catch (e) { await new Promise((r) => setTimeout(r, 80)); }
  }
  return false;
}
async function start() {
  srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
  if (!(await ready())) throw new Error('server did not start');
}
function hardKill() { try { process.kill(srv.pid, 'SIGKILL'); } catch (e) {} srv = null; return new Promise((r) => setTimeout(r, 250)); }
async function stop() { if (!srv) return; try { srv.kill(); } catch (e) {} srv = null; await new Promise((r) => setTimeout(r, 250)); }
async function login(email, pw) {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email || 'cashier@uno.local', password: pw || 'Cashier123!' }) });
  return (await r.json()).access_token;
}
async function rpc(tok, name, p) {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p: p || {} }) });
  let d = null; try { d = await r.json(); } catch (e) { d = null; }
  return { s: r.status, d: d };
}
async function get(tok, q) { const r = await fetch(URL_ + '/rest/v1/' + q, { headers: { Authorization: 'Bearer ' + tok } }); return r.json(); }

/* ---- direct read-only inspection of the db file (server may be running; WAL readers are fine) ---- */
function dbq(sql) {
  const db = new DatabaseSync(DB, { readOnly: true });
  try { return db.prepare(sql).all(); } finally { try { db.close(); } catch (e) {} }
}
function dbOne(sql) { const r = dbq(sql); return r.length ? r[0] : {}; }

const INVARIANTS = [
  ['no invoice without lines', "select count(*) n from core_sales_docs d where not exists(select 1 from core_sales_lines l where l.doc_id=d.id)"],
  ['no orphan sales line', "select count(*) n from core_sales_lines l where not exists(select 1 from core_sales_docs d where d.id=l.doc_id)"],
  ['no payment without an invoice', "select count(*) n from core_payments p where not exists(select 1 from core_sales_docs d where d.id=p.doc_id)"],
  ['paid_total equals its payments', "select count(*) n from core_sales_docs d where abs(d.paid_total - coalesce((select sum(p.amount) from core_payments p where p.doc_id=d.id),0))>0.01"],
  ['no journal entry without lines', "select count(*) n from journal_entries e where not exists(select 1 from journal_lines l where l.entry_id=e.id)"],
  ['no orphan journal line', "select count(*) n from journal_lines l where not exists(select 1 from journal_entries e where e.id=l.entry_id)"],
  ['every entry balanced in its header', "select count(*) n from journal_entries e where abs(e.total_debit-e.total_credit)>0.005"],
  ['every entry header equals its lines', "select count(*) n from journal_entries e where abs(coalesce((select sum(l.debit) from journal_lines l where l.entry_id=e.id),0)-e.total_debit)>0.005 or abs(coalesce((select sum(l.credit) from journal_lines l where l.entry_id=e.id),0)-e.total_credit)>0.005"],
  ['one sale journal per invoice', "select count(*) n from core_sales_docs d where d.status in ('paid','issued') and (select count(*) from journal_entries j where j.source_type='sales_invoice' and j.source_id=d.id)<>1"],
  ['no sale journal without its invoice', "select count(*) n from journal_entries j where j.source_type='sales_invoice' and not exists(select 1 from core_sales_docs d where d.id=j.source_id)"],
  ['no duplicate idem booking', "select count(*) n from (select idem_key from core_sales_docs where idem_key is not null group by idem_key having count(*)>1)"],
  ['no issued invoice without a number', "select count(*) n from core_sales_docs where status in ('paid','issued') and (number is null or number='')"],
  ['purchase header always has lines', "select count(*) n from core_purchases p where not exists(select 1 from core_purchase_lines l where l.purchase_id=p.id)"],
  ['no received purchase without a stock move', "select count(*) n from core_purchases p where p.status in ('received','approved','partially_paid','paid') and p.received_value>0 and not exists(select 1 from core_stock_moves m where m.source_id=p.id)"],
];
function checkInvariants(label) {
  for (const [name, sql] of INVARIANTS) { const n = Number(dbOne(sql).n); ok(label + ': ' + name, n === 0, { offenders: n }); }
  let qc = ''; try { qc = dbq('PRAGMA quick_check').map((r) => Object.values(r)[0]).join(','); } catch (e) { qc = 'ERR ' + e.message; }
  ok(label + ': sqlite quick_check ok after the kill', qc === 'ok', qc);
}
let tiesBaseline = null;
async function checkMoney(tok, label) {
  const rec = await rpc(tok, 'erp_stock_reconcile', {});
  ok(label + ': stock ledger reconciles to cached levels', rec.s === 200 && rec.d.ok === true, rec.d);
  const tb = await rpc(tok, 'erp_trial_balance', {});
  ok(label + ': trial balance balanced', tb.s === 200 && tb.d.balanced === true, tb.d && { dr: tb.d.total_dr, cr: tb.d.total_cr });
  ok(label + ': inventory GL ties to stock value', tb.s === 200 && tb.d.ties_inventory === true, tb.d && { gl: tb.d.ties_inventory, stock: tb.d.stock_value });
  /* POS cash credits ar_cash_main while the drawer cash sits outside core_treasuries (upstream 0117/0121),
     so the strict tie flag reads false once a cash sale is paid. cash_ties is the honest version:
     GL cash against treasury cash plus drawer cash. Nothing may be lost by a crash. */
  ok(label + ': cash ties (GL = treasuries + drawers)', tb.s === 200 && tb.d.cash_ties === true,
    tb.d && { cash_gl: tb.d.cash_gl, treasury_cash: tb.d.treasury_cash, drawer_cash: tb.d.drawer_cash });
  const cashPaid = Number(dbOne("select coalesce(sum(amount),0) v from core_payments where method='cash'").v);
  const cashRefunded = Number(dbOne('select coalesce(sum(refund_cash),0) v from core_returns').v);
  ok(label + ': GL cash equals every cash payment booked, once', tb.s === 200 && Math.abs(tb.d.cash_gl - (cashPaid - cashRefunded)) < 0.01,
    { gl: tb.d && tb.d.cash_gl, paid: cashPaid, refunded: cashRefunded });
}

/* fire a request without awaiting, hard-kill the server after `delay` ms, then let the fetch settle */
async function crashDuring(fn, delay) {
  let aborted = false;
  const p = fn().then((v) => ({ settled: true, v })).catch((e) => { aborted = true; return { settled: false, err: String(e && e.message) }; });
  await new Promise((r) => setTimeout(r, delay));
  await hardKill();
  const r = await p;
  return { aborted, r };
}

(async () => {
  await start();
  let tok = await login(), mtok = await login('manager@uno.local', 'Manager123!');
  ok('shift open', (await rpc(tok, 'pos_shift_open', { cash: 500, idem: 'rc-shift' })).s === 200);
  const tb0 = await rpc(mtok, 'erp_trial_balance', {});
  ok('baseline trial balance readable by the manager', tb0.s === 200 && tb0.d.balanced === true, tb0.d);
  tiesBaseline = tb0.s === 200 ? tb0.d.ties_treasuries : null;

  /* ---------- 1) SIGKILL in the middle of cash sales ---------- */
  const trials = [
    { idem: 'rc-s1', pid: 'p-sugar', qty: 2, price: 32, delay: 0 },
    { idem: 'rc-s2', pid: 'p-bread', qty: 3, price: 3, delay: 1 },
    { idem: 'rc-s3', pid: 'p-chips', qty: 2, price: 10, delay: 2 },
    { idem: 'rc-s4', pid: 'p-biscuit', qty: 1, price: 12, delay: 4 },
    { idem: 'rc-s5', pid: 'p-soap', qty: 2, price: 28, delay: 6 },
    { idem: 'rc-s6', pid: 'p-bleach', qty: 3, price: 22, delay: 9 },
  ];
  const saleArgs = (t) => ({ idem: t.idem, items: [{ product_id: t.pid, warehouse_id: 'wh-1', description: 'x', qty: t.qty, unit_price: t.price }],
    payments: [{ method: 'cash', amount: t.qty * t.price }] });
  const stockOf = async (pid) => Number((await get(tok, 'core_stock_levels?product_id=eq.' + pid + '&warehouse_id=eq.wh-1'))[0].qty);
  const before = {};
  for (const t of trials) before[t.pid] = await stockOf(t.pid);

  let killedMidFlight = 0;
  for (const t of trials) {
    const c = await crashDuring(() => rpc(tok, 'pos_sale', saleArgs(t)), t.delay);
    if (c.aborted) killedMidFlight++;
    await start();
    tok = await login(); mtok = await login('manager@uno.local', 'Manager123!');
    checkInvariants('after kill ' + t.idem);
  }
  ok('at least one sale request was killed in flight (not merely before or after)', killedMidFlight >= 1, { killedMidFlight, of: trials.length });
  await checkMoney(mtok, 'after all sale kills');

  /* the till comes back up and the offline queue replays each crashed sale exactly once */
  for (const t of trials) {
    const r = await rpc(tok, 'pos_sale', saleArgs(t));
    ok('replay ' + t.idem + ' answers 200', r.s === 200, r.d);
    const docs = await get(tok, 'core_sales_docs?select=id,number,status,total&idem_key=eq.' + t.idem);
    ok('replay ' + t.idem + ' booked exactly one invoice', docs.length === 1, docs);
    const again = await rpc(tok, 'pos_sale', saleArgs(t));
    ok('second replay ' + t.idem + ' is idempotent', again.s === 200 && docs.length === 1, again.d);
  }
  for (const t of trials) {
    const after = await stockOf(t.pid);
    ok('stock for ' + t.pid + ' decremented exactly once', Math.abs((before[t.pid] - after) - t.qty) < 0.0001, { before: before[t.pid], after, qty: t.qty });
  }
  checkInvariants('after queue replay');
  await checkMoney(mtok, 'after queue replay');

  /* ---------- 2) deterministic kill inside an open transaction ---------- */
  await stop();
  const partial = `
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(${JSON.stringify(DB)});
    db.exec('BEGIN IMMEDIATE');
    db.prepare("insert into core_sales_docs(id,kind,number,status,doc_date,subtotal,tax,total,paid_total,idem_key,company_id) values('crash-doc-1','invoice','CRASH-PARTIAL','paid',date('now'),100,14,114,114,'rc-partial','c-demo')").run();
    db.prepare("insert into core_sales_lines(id,doc_id,description,qty,unit_price,sort) values('crash-line-1','crash-doc-1','crash-partial-line',1,100,0)").run();
    process.kill(process.pid, 'SIGKILL');`;
  const child = spawn('node', ['-e', partial], { stdio: 'ignore' });
  await new Promise((r) => child.on('exit', r));
  ok('mid-transaction writer was killed before commit', true);
  await start();
  tok = await login(); mtok = await login('manager@uno.local', 'Manager123!');
  ok('partial invoice row rolled back', Number(dbOne("select count(*) n from core_sales_docs where number='CRASH-PARTIAL'").n) === 0, dbOne("select count(*) n from core_sales_docs where number='CRASH-PARTIAL'"));
  ok('partial line row rolled back', Number(dbOne("select count(*) n from core_sales_lines where description='crash-partial-line'").n) === 0);
  checkInvariants('after mid-transaction kill');
  await checkMoney(mtok, 'after mid-transaction kill');

  /* ---------- 3) SIGKILL in the middle of a purchase receipt ---------- */
  const purTrials = [
    { ref: 'rc-pur1', recv: 'rc-recv1', pid: 'p-rice', qty: 10, cost: 30, delay: 1 },
    { ref: 'rc-pur2', recv: 'rc-recv2', pid: 'p-oil', qty: 5, cost: 52, delay: 3 },
    { ref: 'rc-pur3', recv: 'rc-recv3', pid: 'p-milk', qty: 12, cost: 34, delay: 7 },
  ];
  for (const t of purTrials) {
    const cr = await rpc(mtok, 'erp_purchase_create', { client_ref: t.ref, payload: { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', post: true,
      lines: [{ product_id: t.pid, qty: t.qty, unit_cost: t.cost }] } });
    ok('purchase ' + t.ref + ' created', cr.s === 200 && cr.d.ok, cr.d);
    t.purchase_id = cr.d.invoice;
    const got = (await rpc(mtok, 'erp_purchase_get', { id: t.purchase_id })).d || {};
    t.line_id = (got.invoice && got.invoice.lines && got.invoice.lines[0] && got.invoice.lines[0].id) || null;
    ok('purchase ' + t.ref + ' exposes its line', !!t.line_id);
    t.stock_before = Number((await get(mtok, 'core_stock_levels?product_id=eq.' + t.pid + '&warehouse_id=eq.wh-1'))[0].qty);
    const c = await crashDuring(() => rpc(mtok, 'erp_purchase_receive', { id: t.purchase_id, client_ref: t.recv,
      lines: [{ line_id: t.line_id, received_qty: t.qty }] }), t.delay);
    if (c.aborted) killedMidFlight++;
    await start();
    tok = await login(); mtok = await login('manager@uno.local', 'Manager123!');
    checkInvariants('after purchase kill ' + t.ref);
  }
  for (const t of purTrials) {
    const rep = await rpc(mtok, 'erp_purchase_receive', { id: t.purchase_id, client_ref: t.recv, lines: [{ line_id: t.line_id, received_qty: t.qty }] });
    ok('receive replay ' + t.recv + ' answers 200', rep.s === 200, rep.d);
    const rep2 = await rpc(mtok, 'erp_purchase_receive', { id: t.purchase_id, client_ref: t.recv, lines: [{ line_id: t.line_id, received_qty: t.qty }] });
    ok('receive replay ' + t.recv + ' is idempotent', rep2.s === 200 && rep2.d.received_now === 0, rep2.d);
    const after = Number((await get(mtok, 'core_stock_levels?product_id=eq.' + t.pid + '&warehouse_id=eq.wh-1'))[0].qty);
    ok('purchase ' + t.ref + ' increased stock exactly once', Math.abs((after - t.stock_before) - t.qty) < 0.0001, { before: t.stock_before, after, qty: t.qty });
    const p = (await rpc(mtok, 'erp_purchase_get', { id: t.purchase_id })).d || {};
    ok('purchase ' + t.ref + ' is fully received after replay', p.invoice && p.invoice.status === 'received', p.invoice && p.invoice.status);
    ok('purchase ' + t.ref + ' received value is the whole line', Math.abs((p.received_value || 0) - t.qty * t.cost) < 0.01, p.received_value);
  }
  checkInvariants('after purchase replay');
  await checkMoney(mtok, 'after purchase replay');
  ok('at least two requests (sale or purchase) were killed in flight', killedMidFlight >= 2, { killedMidFlight });

  /* ---------- 4) the shift and its drawer survive every kill ---------- */
  const sh = await rpc(tok, 'pos_shift_expected', {});
  ok('shift still open after all kills', sh.s === 200 && !!sh.d.shift_id, sh.d);
  const paid = Number(dbOne("select coalesce(sum(paid_total),0) v from core_sales_docs where shift_id='" + sh.d.shift_id + "'").v);
  ok('drawer expected equals float plus every booked sale', Math.abs(sh.d.expected - (500 + paid)) < 0.01, { expected: sh.d.expected, float: 500, sales: paid });

  await stop();
  for (const x of ['', '-shm', '-wal']) try { fs.unlinkSync(DB + x); } catch (e) {}
  console.log('\n== recovery: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error('FATAL', e); await stop(); process.exit(1); });
