#!/usr/bin/env node
'use strict';
/* The same shop as bench-large-data, but asking about the screens and operations that suite does not time:
   a customer statement, the supplier and purchase summaries, treasury moves, expenses, the VAT report, the
   item card, stock balances, the staff app's job and attendance lists - and the operations a shop actually
   performs on a big day: closing a shift with 5,000 sales in it, posting a stock count of 2,000 lines,
   selling an invoice of 60 lines, receiving a purchase of 300 lines.
   Run: node tests/bench-large-ops.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
const PORT = 18809, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'benchops-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const times = [];
let srv;
const start = () => { srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' }); return new Promise((r) => setTimeout(r, 1600)); };
const stop = () => { try { srv.kill(); } catch (e) {} return new Promise((r) => setTimeout(r, 300)); };
const shopDay = (off) => new Date(Date.now() - (off || 0) * 86400000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
async function login(email, pw) {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  return (await r.json()).access_token;
}
async function rpc(tok, name, p) {
  const t0 = Date.now();
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p: p || {} }) });
  let d = null; try { d = await r.json(); } catch (e) {}
  return { s: r.status, d, ms: Date.now() - t0 };
}
function timed(name, limit, r) {
  times.push([name, r.ms, limit]);
  ok(name + ' answers under ' + limit + 'ms (took ' + r.ms + 'ms)', r.s === 200 && r.ms <= limit, { status: r.s, ms: r.ms, reply: r.d });
}

/* months of trading plus the day-to-day tables the other bench never filled */
function seed() {
  const d = new DatabaseSync(DB);
  try {
    d.exec('begin immediate');
    const uid = {};
    for (const u of d.prepare('select id,email from users').all()) uid[u.email] = u.id;
    const prod = d.prepare('insert or ignore into products(id,name_ar,price,active) values(?,?,?,1)');
    const lvl = d.prepare('insert or replace into core_stock_levels(product_id,warehouse_id,qty) values(?,?,?)');
    for (let i = 0; i < 2000; i++) { prod.run('op-' + i, 'صنف عمليات ' + i, 10 + (i % 90)); lvl.run('op-' + i, 'wh-1', 500); }
    const cus = d.prepare("insert or ignore into core_partners(id,kind,name,phone,credit_limit,balance,active) values(?,'customer',?,?,100000,0,1)");
    for (let i = 0; i < 3000; i++) cus.run('cus-' + i, 'عميل ' + i, '0100000' + String(i).padStart(4, '0'));
    const sup = d.prepare("insert or ignore into core_partners(id,kind,name,credit_limit,balance,active) values(?,'supplier',?,0,0,1)");
    for (let i = 0; i < 500; i++) sup.run('supx-' + i, 'مورد ' + i);

    /* 5,000 of the invoices belong to one open shift, so closing it is a real closing */
    d.prepare(`insert or ignore into core_shifts(id,opened_by,opening_cash,status,idem_key,company_id)
      values('opshift',?,500,'open','opshift','local-company')`).run(uid['cashier@uno.local']);
    const doc = d.prepare(`insert into core_sales_docs(id,kind,partner_id,status,doc_date,vat_mode,discount,idem_key,shift_id,company_id,number,subtotal,tax,total,paid_total)
      values(?,'invoice',?,'paid',?,'inherit',0,?,?,'local-company',?,?,?,?,?)`);
    const line = d.prepare('insert into core_sales_lines(id,doc_id,product_id,warehouse_id,description,qty,unit_price,vat_mode,sort) values(?,?,?,?,?,?,?,?,?)');
    const pay = d.prepare("insert into core_payments(id,doc_id,amount,method,paid_at,shift_id) values(?,?,?,'cash',?,?)");
    const move = d.prepare(`insert into core_stock_moves(id,company_id,product_id,warehouse_id,kind,qty,seq,unit_cost,source_type,balance_after,avg_after,move_date)
      values(?,'local-company',?,'wh-1','sale',?,?,?, 'sale',?,?,?)`);
    let seq = 500000;
    for (let i = 0; i < 40000; i++) {
      const day = shopDay(i % 180), id = 'od-' + i, p1 = 'op-' + (i % 2000), p2 = 'op-' + ((i + 7) % 2000);
      const inShift = i < 5000 ? 'opshift' : null;
      /* every tenth invoice belongs to one customer, so his statement is the heavy one */
      const who = i % 10 === 0 ? 'cus-0' : 'cus-' + (i % 3000);
      doc.run(id, who, day, 'oidem-' + i, inShift, 'OLD-INV-' + String(i + 1).padStart(5, '0'), 100, 14, 114, 114);
      line.run('ol-' + i + '-1', id, p1, 'wh-1', 'صنف ' + p1, 2, 50, 'inherit', 1);
      line.run('ol-' + i + '-2', id, p2, 'wh-1', 'صنف ' + p2, 2, 0, 'inherit', 2);
      pay.run('opay-' + i, id, 114, day, inShift);
      move.run('om-' + i + '-1', p1, -2, ++seq, 40, 0, 40, day);
      move.run('om-' + i + '-2', p2, -2, ++seq, 30, 0, 30, day);
    }

    const pur = d.prepare(`insert into core_purchases(id,number,supplier_id,warehouse_id,bill_date,status,total,vat,received_value,created_by)
      values(?,?,?,?,'?','approved',?,?,?,?)`.replace("'?'", '?'));
    const pline = d.prepare('insert into core_purchase_lines(id,purchase_id,product_id,description,qty,cost,received_qty) values(?,?,?,?,?,?,?)');
    for (let i = 0; i < 3000; i++) {
      const id = 'opur-' + i, day = shopDay(i % 180);
      pur.run(id, 'PUR-' + i, 'sup-demo1', 'wh-1', day, 200, 28, 200, uid['admin@uno.local']);
      pline.run('opurl-' + i + '-1', id, 'op-' + (i % 2000), 'صنف', 2, 100, 2);
      pline.run('opurl-' + i + '-2', id, 'op-' + ((i + 3) % 2000), 'صنف', 1, 0, 1);
    }

    const exp = d.prepare("insert into core_expenses(id,category,description,amount,spent_at,method) values(?,'other',?,?,?,'cash')");
    for (let i = 0; i < 5000; i++) exp.run('oexp-' + i, 'مصروف ' + i, 50 + (i % 400), shopDay(i % 180));

    const tm = d.prepare(`insert into core_treasury_moves(id,seq,treasury_id,kind,amount,party,doc,no,note,move_date,balance_after,created_by)
      values(?,?,'tre-main','receipt',?,?,?,?,?,?,?,?)`);
    let bal = 100000;
    for (let i = 0; i < 20000; i++) { bal += 10; tm.run('otm-' + i, i + 1, 10, 'عميل', 'INV-' + i, 'RV-' + i, 'تحصيل', shopDay(i % 180), bal, uid['admin@uno.local']); }

    const job = d.prepare(`insert into staff_jobs(id,job_no,title,details,status,priority,assigned_to,created_by,is_demo)
      values(?,?,?,?,?,?,?,?,1)`);
    for (let i = 0; i < 3000; i++) job.run('ojob-' + i, 'J-' + i, 'شغل ' + i, 'تفاصيل', i % 3 ? 'closed' : 'assigned', 'normal', uid['tech@uno.local'], uid['admin@uno.local']);
    /* the levels this seed wrote by hand must agree with the movements it wrote, or the reconcile check
       below would fail on the seed rather than on the app */
    d.exec(`insert or replace into core_stock_levels(product_id,warehouse_id,qty)
      select product_id,warehouse_id,sum(qty) from core_stock_moves group by 1,2`);
    const att = d.prepare('insert or ignore into staff_attendance(id,user_id,day,check_in,check_out) values(?,?,?,?,?)');
    for (let i = 0; i < 400; i++) att.run('oatt-' + i, uid['tech@uno.local'], shopDay(i), '09:0' + (i % 10), '17:0' + (i % 10));
    d.exec('commit');
  } finally { d.close(); }
}

(async () => {
  await start();
  await stop();
  seed();
  await start();
  try {
    const adm = await login('admin@uno.local', 'Admin123!');
    const cas = await login('cashier@uno.local', 'Cashier123!');
    ok('admin and cashier sign in', !!adm && !!cas);
    const one = (sql) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).get(); } finally { d.close(); } };
    ok('the shop has the history this suite needs', one("select count(*) c from core_sales_docs where idem_key like 'oidem-%'").c === 40000
      && one("select count(*) c from core_sales_docs where shift_id='opshift'").c === 5000, one("select count(*) c from core_sales_docs").c);

    /* the screens the other bench did not time */
    timed('customer list (3,000 customers)', 1500, await rpc(adm, 'erp_customer_list', {}));
    timed('customer statement for the busiest customer (4,000 invoices)', 2500, await rpc(adm, 'erp_customer_get', { id: 'cus-0' }));
    timed('supplier list', 1200, await rpc(adm, 'erp_supplier_list', {}));
    timed('purchase summary (3,000 purchases)', 1500, await rpc(adm, 'erp_purchase_summary', {}));
    timed('purchase list, all time (3,000)', 2000, await rpc(adm, 'erp_purchase_list', { range: 'all' }));
    timed('treasury moves, page 1 of 20,000', 1200, await rpc(adm, 'erp_treasury_moves', { treasury_id: 'tre-main' }));
    timed('treasury moves, deep page', 1500, await rpc(adm, 'erp_treasury_moves', { treasury_id: 'tre-main', page: 200, page_size: 50 }));
    timed('expense list (5,000)', 1500, await rpc(adm, 'erp_expense_list', { range: 'all' }));
    timed('VAT report, month', 1500, await rpc(adm, 'erp_vat_report', { range: 'month' }));
    timed('VAT report, all time', 2500, await rpc(adm, 'erp_vat_report', { range: 'all' }));
    timed('item card for a product with 40 movements', 1200, await rpc(adm, 'erp_item_card', { product_id: 'op-3' }));
    timed('stock balances, page 1', 1200, await rpc(adm, 'erp_stock_balances', { warehouse_id: 'wh-1' }));
    timed('staff: job list (3,000 jobs)', 1500, await rpc(adm, 'jobs_list', {}));
    timed('staff: attendance list over 400 days', 1500, await rpc(adm, 'hr_attendance_list', { p_from: shopDay(400), p_to: shopDay(0) }));
    timed('staff: manager overview', 1500, await rpc(adm, 'mgr_overview', {}));

    /* the operations a big day actually performs */
    const shiftExpected = await rpc(cas, 'pos_shift_expected', {});
    ok('the drawer knows what a 5,000-sale shift should hold', shiftExpected.s === 200, shiftExpected.d);
    timed('close a shift with 5,000 sales', 4000, await rpc(cas, 'pos_shift_close', { counted: Number((shiftExpected.d || {}).expected || 0) }));
    const closed = one("select status,count(*) c from core_sales_docs where shift_id='opshift'").c;
    ok('the shift closed with its 5,000 sales still attached', closed === 5000);

    const lines = [];
    for (let i = 0; i < 2000; i++) lines.push({ product_id: 'op-' + i, counted_qty: 500 });
    timed('post a stock count of 2,000 lines', 5000, await rpc(adm, 'erp_stock_count', { warehouse_id: 'wh-1', client_ref: 'obc-1', date: shopDay(0), lines }));

    const items = [];
    for (let i = 0; i < 60; i++) items.push({ product_id: 'op-' + i, warehouse_id: 'wh-1', description: 'صنف ' + i, qty: 1, unit_price: 10 + (i % 90) });
    const total60 = items.reduce((s, it) => s + it.unit_price, 0);
    const sh2 = await rpc(cas, 'pos_shift_open', { cash: 200, idem: 'ob-shift2' });
    ok('a fresh shift is open for the till operations', sh2.s === 200, sh2.d);
    timed('sell an invoice of 60 lines', 1500, await rpc(cas, 'pos_sale', { idem: 'ob-s60', items, payments: [{ method: 'cash', amount: total60 }] }));

    const bigLines = [];
    for (let i = 0; i < 300; i++) bigLines.push({ product_id: 'op-' + i, qty: 2, unit_cost: 20 });
    const pc = await rpc(adm, 'erp_purchase_create', { client_ref: 'ob-p1', payload: { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', post: true, lines: bigLines } });
    ok('a purchase of 300 lines is created', pc.s === 200 && pc.d.ok, pc.d);
    if (pc.s === 200 && pc.d.ok) {
      const got = (await rpc(adm, 'erp_purchase_get', { id: pc.d.invoice })).d || {};
      const recvLines = ((got.invoice && got.invoice.lines) || []).map((l) => ({ line_id: l.id, received_qty: l.qty }));
      timed('receive a purchase of 300 lines', 4000, await rpc(adm, 'erp_purchase_receive', { id: pc.d.invoice, client_ref: 'ob-p1r', lines: recvLines }));
    }

    /* and the books still tie after all of that */
    const tb = await rpc(adm, 'erp_trial_balance', {});
    ok('the trial balance is still balanced after the big operations', tb.s === 200 && tb.d.balanced === true, tb.d);
    const rec = await rpc(adm, 'erp_stock_reconcile', {});
    ok('the stock ledger still reconciles after the big operations', rec.s === 200 && rec.d.ok === true, rec.d);

    times.sort((a, b) => b[1] - a[1]);
    console.log('\nslowest first:');
    for (const [n, ms] of times.slice(0, 8)) console.log('  ' + n + ': ' + ms + 'ms');
  } catch (e) {
    fail++; console.log('FAIL threw', e && e.message);
  } finally {
    await stop();
    try { fs.unlinkSync(DB); } catch (e) {}
    try { fs.unlinkSync(DB + '.secret'); } catch (e) {}
    console.log('\n== large data, remaining screens and operations: ' + pass + ' passed, ' + fail + ' failed ==');
    process.exit(fail ? 1 : 0);
  }
})();
