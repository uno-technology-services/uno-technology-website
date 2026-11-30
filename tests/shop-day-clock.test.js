#!/usr/bin/env node
'use strict';
/* Cairo midnight: a sale at 23:30 Cairo belongs to today, a sale at 00:30 belongs to tomorrow, and every row it
   writes - the sale, its payment, its journal entry and its stock movement - has to carry the same day. The
   stock movement used to be dated from the UTC date, so the last hours of a Cairo evening landed on yesterday.
   The clock is pinned with UNO_FAKE_NOW so this is provable at any hour the suite happens to run.
   Run: node tests/shop-day-clock.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };

const CASES = [
  /* the instant, the Cairo wall clock it means, the day every row must carry */
  ['2026-12-01T21:30:00Z', '23:30 Cairo on 1 December', '2026-12-01'],
  ['2026-12-01T22:30:00Z', '00:30 Cairo on 2 December', '2026-12-02'],
  ['2026-12-01T00:30:00Z', '02:30 Cairo on 1 December', '2026-12-01']
];

(async () => {
  for (const [instant, human, expected] of CASES) {
    const PORT = 18931 + CASES.findIndex((c) => c[0] === instant);
    const API = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'clk-' + PORT + '-' + process.pid + '.db');
    const srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB, UNO_FAKE_NOW: instant }), stdio: 'ignore' });
    await new Promise((r) => setTimeout(r, 1500));
    const q1 = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).get(...a); } finally { d.close(); } };
    try {
      const tok = (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'cashier@uno.local', password: 'Cashier123!' }) })).json()).access_token;
      const rpc = async (name, p) => { const r = await fetch(API + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p }) }); let d = null; try { d = await r.json(); } catch (e) {} return { s: r.status, d }; };
      await rpc('pos_shift_open', { cash: 100, idem: 'clk-open-' + PORT });
      const sale = await rpc('pos_sale', { idem: 'clk-s-' + PORT, items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 2, unit_price: 10 }], payments: [{ method: 'cash', amount: 20 }] });
      ok(human + ': the sale goes through', sale.s === 200, sale.d);
      const doc = q1('select doc_date from core_sales_docs where id=?', sale.d.id);
      const mv = q1("select move_date from core_stock_moves where source_id=? and kind='sale'", sale.d.id);
      const je = q1("select entry_date from journal_entries where source_id=? and status='posted' order by entry_date limit 1", sale.d.id);
      const pay = q1('select paid_at from core_payments where doc_id=? limit 1', sale.d.id);
      ok(human + ': the sale is dated the shop day', doc && doc.doc_date === expected, { got: doc && doc.doc_date, want: expected });
      ok(human + ': its stock movement carries the same day', mv && mv.move_date === expected, { got: mv && mv.move_date, want: expected });
      ok(human + ': its journal entry carries the same day', je && je.entry_date === expected, { got: je && je.entry_date, want: expected });
      if (pay) ok(human + ': its payment carries the same day', pay.paid_at === expected, { got: pay.paid_at, want: expected });
      /* the cashier cannot read the stock ledger; the manager can */
      const mgrTok = (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'manager@uno.local', password: 'Manager123!' }) })).json()).access_token;
      const rpcM = async (name, p) => { const r = await fetch(API + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + mgrTok }, body: JSON.stringify({ p }) }); let d = null; try { d = await r.json(); } catch (e) {} return { s: r.status, d }; };
      const ledger = await rpcM('erp_stock_ledger', {});
      const dayRows = (ledger.d.rows || []).filter((r) => r.date === expected);
      ok(human + ': the day\'s ledger shows the sale it just took', dayRows.length > 0 && dayRows.some((r) => Number(r.qty) < 0),
        { count: (ledger.d.rows || []).length, dayRows: dayRows.slice(0, 3) });
    } catch (e) { fail++; console.log('FAIL ' + human + ' threw', e && e.message); }
    try { srv.kill(); } catch (e) {}
    await new Promise((r) => setTimeout(r, 300));
    for (const x of ['', '-journal', '-wal', '-shm', '.secret']) try { fs.unlinkSync(DB + x); } catch (e) {}
  }
  console.log('\n== shop day clock: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
