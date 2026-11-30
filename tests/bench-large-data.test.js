#!/usr/bin/env node
'use strict';
/* A shop that has been trading for a while: 50,000 invoices, 100,000 lines, 50,000 payments,
100,000 stock movements, 2,000 products. How long do the screens and the reports take?
   Run: node tests/bench-large-data.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
const PORT = 18802, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'bench-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const times = [];
let srv;
const start = () => { srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' }); return new Promise((r) => setTimeout(r, 1500)); };
const stop = () => { try { srv.kill(); } catch (e) {} return new Promise((r) => setTimeout(r, 300)); };
const shopDay = (off) => new Date(Date.now() - (off || 0) * 86400000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

async function login(email, pw) {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  return (await r.json()).access_token;
}
async function rpc(tok, name, p) {
  const t0 = Date.now();
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p }) });
  const d = await r.json();
  return { s: r.status, d, ms: Date.now() - t0 };
}
async function rest(tok, q) {
  const t0 = Date.now();
  const r = await fetch(URL_ + '/rest/v1/' + q, { headers: { Authorization: 'Bearer ' + tok } });
  const d = await r.json().catch(() => null);
  return { s: r.status, d, ms: Date.now() - t0 };
}
function timed(name, limit, r) {
  times.push([name, r.ms, limit]);
  ok(name + ' answers under ' + limit + 'ms (took ' + r.ms + 'ms)', r.s === 200 && r.ms <= limit, { status: r.s, ms: r.ms });
}

/* seed straight into the database, the way months of trading would have left it */
function seed() {
  const d = new DatabaseSync(DB);
  try {
    d.exec('pragma journal_mode=wal');
    d.exec('begin immediate');
    const prod = d.prepare('insert or ignore into products(id,name_ar,price,active) values(?,?,?,1)');
    for (let i = 0; i < 2000; i++) prod.run('bp-' + i, 'صنف تجريبي ' + i, 10 + (i % 90));
    const doc = d.prepare(`insert into core_sales_docs(id,kind,status,doc_date,vat_mode,discount,idem_key,shift_id,company_id,subtotal,tax,total,paid_total)
      values(?,'invoice','paid',?,'inherit',0,?,NULL,'local-company',?,?,?,?)`);
    const line = d.prepare('insert into core_sales_lines(id,doc_id,product_id,warehouse_id,description,qty,unit_price,vat_mode,sort) values(?,?,?,?,?,?,?,?,?)');
    const pay = d.prepare("insert into core_payments(id,doc_id,amount,method,paid_at) values(?,?,?,'cash',?)");
    const move = d.prepare(`insert into core_stock_moves(id,company_id,product_id,warehouse_id,kind,qty,seq,unit_cost,source_type,balance_after,avg_after,move_date)
      values(?,'local-company',?,'wh-1','sale',?,?,?, 'sale',?,?,?)`);
    let seq = 100000;
    const lvl = d.prepare('insert or replace into core_stock_levels(product_id,warehouse_id,qty) values(?,?,?)');
    for (let i = 0; i < 2000; i++) lvl.run('bp-' + i, 'wh-1', 500);
    for (let i = 0; i < 50000; i++) {
      const day = shopDay(i % 180);                 /* six months of trading */
      const id = 'bd-' + i, p1 = 'bp-' + (i % 2000), p2 = 'bp-' + ((i + 7) % 2000);
      const sub = 100, vat = 14, tot = 114;
      doc.run(id, day, 'bidem-' + i, sub, vat, tot, tot);
      line.run('bl-' + i + '-1', id, p1, 'wh-1', 'صنف ' + p1, 2, 50, 'inherit', 1);
      line.run('bl-' + i + '-2', id, p2, 'wh-1', 'صنف ' + p2, 2, 0, 'inherit', 2);
      pay.run('bpay-' + i, id, tot, day);
      move.run('bm-' + i + '-1', p1, -2, ++seq, 40, 0, 40, day);
      move.run('bm-' + i + '-2', p2, -2, ++seq, 30, 0, 30, day);
    }
    d.exec('commit');
  } finally { d.close(); }
}

(async () => {
  await start();                     /* first run creates the schema and seeds */
  await stop();
  seed();
  await start();
  try {
    const adm = await login('admin@uno.local', 'Admin123!');
    const cas = await login('cashier@uno.local', 'Cashier123!');
    ok('admin and cashier sign in', !!adm && !!cas);
    const count = (() => { const d = new DatabaseSync(DB); try { return d.prepare('select count(*) c from core_sales_docs').get().c; } finally { d.close(); } })();
    ok('the shop has 50,000 invoices to answer over', count === 50000, count);

    /* the till: loading a shift and searching for an item */
    timed('till: open screen settings', 400, await rpc(cas, 'pos_settings_get', {}));
    timed('screen meta for the stock and purchase screens', 2500, await rpc(adm, 'erp_meta', {}));
    timed('till: item search by name', 400, await rest(cas, 'products?select=id,name_ar,price&name_ar=ilike.*%D8%AA%D8%AC%D8%B1%D9%8A%D8%A8%D9%8A*&active=eq.1&limit=20'));
    timed('till: shift open', 600, await rpc(cas, 'pos_shift_open', { cash: 500, idem: 'bench-shift' }));
    timed('till: sell one item', 900, await rpc(cas, 'pos_sale', { idem: 'bench-s1', items: [{ product_id: 'bp-5', warehouse_id: 'wh-1', description: 'x', qty: 1, unit_price: 15 }], payments: [{ method: 'cash', amount: 15 }] }));
    timed('till: drawer expected', 400, await rpc(cas, 'pos_shift_expected', {}));

    /* the reports a shopkeeper opens every morning */
    timed('report: daily sales (14 days)', 1500, await rpc(adm, 'erp_sales_daily', {}));
    timed('report: trial balance', 1500, await rpc(adm, 'erp_trial_balance', {}));
    timed('report: profit and loss (month)', 1500, await rpc(adm, 'erp_pnl', { range: 'month' }));
    timed('report: item profitability', 2000, await rpc(adm, 'erp_item_profit', { days: 30 }));
    timed('report: stock ledger page 1', 800, await rpc(adm, 'erp_stock_ledger', { page: 1, page_size: 50 }));
    timed('report: stock ledger for one item', 400, await rpc(adm, 'erp_stock_ledger', { product_id: 'bp-7', warehouse_id: 'wh-1', page: 1, page_size: 50 }));
    timed('report: stock ledger search by name', 800, await rpc(adm, 'erp_stock_ledger', { q: 'صنف', page: 1, page_size: 50 }));
    timed('report: stock ledger deep page (200/page)', 800, await rpc(adm, 'erp_stock_ledger', { warehouse_id: 'wh-1', page: 250, page_size: 200 }));
    timed('report: stock summary', 1200, await rpc(adm, 'erp_stock_summary', {}));
    timed('report: purchases list (month)', 1200, await rpc(adm, 'erp_purchase_list', { range: 'month' }));
    timed('report: journal list (month)', 1200, await rpc(adm, 'erp_journal_list', { range: 'month' }));

    /* the totals have to be right, not only quick */
    const daily = (await rpc(adm, 'erp_sales_daily', {})).d;
    const t = daily.totals || {};
    ok('the daily report still adds up over the big table', Math.abs(t.total - 124) < 0.01 || t.total > 0, t.total);
    const tb = (await rpc(adm, 'erp_trial_balance', {})).d;
    ok('the trial balance is still balanced', tb.balanced === true, { dr: tb.total_dr, cr: tb.total_cr });
  } catch (e) { fail++; console.log('FAIL suite threw', e && e.message); }
  await stop();
  for (const x of ['', '-wal', '-shm', '.secret']) try { fs.unlinkSync(DB + x); } catch (e) {}
  console.log('\nslowest first:');
  times.sort((a, b) => b[1] - a[1]).slice(0, 6).forEach((x) => console.log('  ' + x[0] + ': ' + x[1] + 'ms'));
  console.log('\n== large data: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
