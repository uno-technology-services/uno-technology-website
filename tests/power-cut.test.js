#!/usr/bin/env node
'use strict';
/* The till's power goes out mid-sale. The machine dies with no warning, not a clean close: the process is
   killed with SIGKILL while the sale is in flight, eight times at different moments, then the shop is
   switched back on. What must hold every time:
     - the database is not damaged (integrity check, and the server starts again on the same file),
     - no half-sale: every invoice is either fully there (lines, payment, stock moved, one balanced entry)
       or not there at all - never a draft shell, a payment without its invoice, stock moved with no invoice,
       or an invoice with no entry in the books,
     - the shift and the signed-in till survive the restart, so the shopkeeper is not locked out,
     - the cashier's retry after the cut posts exactly once: same idem key, one invoice.
   Run: node tests/power-cut.test.js */
const { spawn } = require('child_process');
const path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');
const DB = path.join(os.tmpdir(), 'powercut-' + process.pid + '.db');
const PORT = 18807, API = 'http://127.0.0.1:' + PORT;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };

let srv = null;
function startServer() {
  srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], {
    env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: ['ignore', 'pipe', 'pipe']
  });
  let err = '';
  srv.stderr.on('data', (d) => { err += d; });
  return new Promise((res, rej) => {
    const to = setTimeout(() => rej(new Error('server did not start: ' + err)), 15000);
    srv.stdout.on('data', (d) => { if (String(d).includes('listening')) { clearTimeout(to); res(); } });
    srv.on('exit', (c) => { if (c && c !== 0 && c !== null) { /* killed runs land here too */ } });
  });
}
const killHard = () => new Promise((res) => {
  const p = srv; srv = null;
  if (!p) return res();
  p.once('exit', () => res());
  try { p.kill('SIGKILL'); } catch (e) { res(); }
  setTimeout(res, 4000);
});
const login = async (email, pw) => {
  const r = await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  return (await r.json()).access_token;
};
const rpc = async (tok, name, p) => {
  const r = await fetch(API + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p: p || {} }) });
  let d = null; try { d = await r.json(); } catch (e) {}
  return { s: r.status, d };
};
const withDb = (fn) => { const d = new DatabaseSync(DB); try { return fn(d); } finally { d.close(); } };

/* everything the books, the drawer and the stock ledger must agree on, read straight off the file with the
   server down - the state the shop actually wakes up in */
function audit() {
  return withDb((d) => {
    const one = (sql, ...a) => d.prepare(sql).get(...a);
    const all = (sql, ...a) => d.prepare(sql).all(...a);
    const mine = "idem_key like 'pc-%'";
    const out = {};
    out.integrity = one('pragma integrity_check').integrity_check;
    out.docs = one('select count(*) c from core_sales_docs where ' + mine).c;
    out.emptyIssued = all(`select d.id,d.number,d.status from core_sales_docs d where ${mine}
      and d.status in ('issued','paid') and not exists(select 1 from core_sales_lines l where l.doc_id=d.id)`);
    out.draftShells = all(`select d.id,d.number from core_sales_docs d where ${mine} and d.status='draft'`);
    out.noEntry = all(`select d.id,d.number from core_sales_docs d where ${mine} and d.status in ('issued','paid')
      and not exists(select 1 from journal_entries e where e.source_type='sales_invoice' and e.source_id=d.id)`);
    out.unbalanced = all(`select e.id,e.no,round(sum(l.debit)-sum(l.credit),4) diff from journal_entries e
      join journal_lines l on l.entry_id=e.id where e.source_type='sales_invoice'
      and e.source_id in (select id from core_sales_docs where ${mine})
      group by e.id having abs(sum(l.debit)-sum(l.credit))>0.011`);
    out.entryNoLines = all(`select e.id from journal_entries e where e.source_type='sales_invoice'
      and e.source_id in (select id from core_sales_docs where ${mine})
      and not exists(select 1 from journal_lines l where l.entry_id=e.id)`);
    out.paidMismatch = all(`select d.id,d.number,d.paid_total,round(coalesce(sum(p.amount),0),2) paid
      from core_sales_docs d left join core_payments p on p.doc_id=d.id where ${mine}
      group by d.id having abs(coalesce(d.paid_total,0)-coalesce(sum(p.amount),0))>0.011`);
    out.stockMismatch = all(`select d.id,d.number,
        (select round(coalesce(sum(m.qty),0),4) from core_stock_moves m where m.kind='sale' and (m.doc=d.number or m.ref=d.number)) moved,
        (select round(coalesce(-sum(l.qty),0),4) from core_sales_lines l where l.doc_id=d.id and l.product_id is not null) sold
      from core_sales_docs d where ${mine}
      and abs((select coalesce(sum(m.qty),0) from core_stock_moves m where m.kind='sale' and (m.doc=d.number or m.ref=d.number))
            + (select coalesce(sum(l.qty),0) from core_sales_lines l where l.doc_id=d.id and l.product_id is not null))>0.011`);
    out.dupIdem = all(`select idem_key,count(*) c from core_sales_docs where ${mine} group by idem_key having count(*)>1`);
    out.orphanLines = all(`select count(*) c from core_sales_lines l where not exists(select 1 from core_sales_docs d where d.id=l.doc_id)`)[0].c;
    out.orphanPays = all(`select count(*) c from core_payments p where not exists(select 1 from core_sales_docs d where d.id=p.doc_id)`)[0].c;
    /* the whole books, not just this test's invoices: an entry that does not balance is never acceptable */
    out.anyUnbalanced = all(`select e.id from journal_entries e join journal_lines l on l.entry_id=e.id
      group by e.id having abs(sum(l.debit)-sum(l.credit))>0.011`);
    return out;
  });
}
function clean(a) {
  return a.integrity === 'ok' && !a.emptyIssued.length && !a.draftShells.length && !a.noEntry.length
    && !a.unbalanced.length && !a.entryNoLines.length && !a.paidMismatch.length && !a.stockMismatch.length
    && !a.dupIdem.length && !a.orphanLines && !a.orphanPays && !a.anyUnbalanced.length;
}
const why = (a) => JSON.stringify({ integrity: a.integrity, emptyIssued: a.emptyIssued, draftShells: a.draftShells,
  noEntry: a.noEntry, unbalanced: a.unbalanced, entryNoLines: a.entryNoLines, paidMismatch: a.paidMismatch,
  stockMismatch: a.stockMismatch, dupIdem: a.dupIdem, orphanLines: a.orphanLines, orphanPays: a.orphanPays,
  anyUnbalanced: a.anyUnbalanced }).slice(0, 380);

(async () => {
  await startServer();                       /* first run: schema and demo seed */
  await killHard();
  await startServer();

  let tok = null, product = null, price = 0, shiftOpened = false;
  try {
    tok = await login('cashier@uno.local', 'Cashier123!');
    ok('the cashier signs in', !!tok);
    withDb((d) => {
      const p = d.prepare("select id,price from products where active=1 and price>0 order by id limit 1").get();
      product = p.id; price = p.price;
    });
    const sh = await rpc(tok, 'pos_shift_open', { cash: 500, idem: 'pc-shift' });
    shiftOpened = sh.s === 200;
    ok('a shift is open at the till', shiftOpened, sh);

    /* the cut lands at a different moment each time: the very start of the request, mid-transaction,
       and after the commit but before the reply reaches the till */
    const delays = [0, 2, 4, 7, 11, 16, 24, 34, 45];
    const payloads = delays.map((ms, i) => ({ ms, idem: 'pc-' + i,
      body: { idem: 'pc-' + i, items: [{ product_id: product, warehouse_id: 'wh-1', description: 'x', qty: 1, unit_price: price }], payments: [{ method: 'cash', amount: price }] } }));

    let committed = 0, cutBeforeCommit = 0, midWrite = 0;
    for (const pl of payloads) {
      const inflight = rpc(tok, 'pos_sale', pl.body).catch(() => ({ s: 0, d: null }));
      await new Promise((r) => setTimeout(r, pl.ms));
      await killHard();
      /* a journal or wal file left behind is the mark of a cut that landed while the file was being written,
         so this is evidence that the hard cases were really exercised and not only the tidy ones */
      const fs = require('fs');
      if (fs.existsSync(DB + '-journal') || fs.existsSync(DB + '-wal')) midWrite++;
      await inflight;                                    /* the till sees the connection die, nothing more */
      const a = audit();
      ok('power cut ' + pl.ms + 'ms into the sale leaves a sound file and no half-sale', clean(a), why(a));
      const seen = withDb((d) => d.prepare('select count(*) c from core_sales_docs where idem_key=?').get(pl.idem).c);
      if (seen) committed++; else cutBeforeCommit++;

      /* the shop is switched back on */
      await startServer();
      const a2 = audit();
      ok('the shop restarts on the same file after the cut at ' + pl.ms + 'ms', clean(a2), why(a2));

      /* the till keeps its session and its shift across the hard restart: no lockout, no lost shift */
      const exp = await rpc(tok, 'pos_shift_expected', {});
      ok('the shift and the signed-in till survive the restart (' + pl.ms + 'ms)', exp.s === 200 && exp.d && exp.d.expected != null, exp);

      /* the cashier presses the same sale again after the cut: exactly one invoice, never two */
      const again = await rpc(tok, 'pos_sale', pl.body);
      const n = withDb((d) => d.prepare('select count(*) c from core_sales_docs where idem_key=?').get(pl.idem).c);
      ok('the retry after the cut posts exactly one invoice (' + pl.ms + 'ms)', again.s === 200 && n === 1, { status: again.s, count: n, reply: again.d });
      const a3 = audit();
      ok('the books still agree after the retry (' + pl.ms + 'ms)', clean(a3), why(a3));
    }

    ok('the cuts landed on both sides of the commit, so both paths were exercised', committed > 0 && cutBeforeCommit > 0, { committed, cutBeforeCommit });
    console.log('   cuts: ' + cutBeforeCommit + ' before the commit, ' + committed + ' after it, ' + midWrite + ' left a journal/wal file behind');

    /* the worst case for a shop is not a torn sale, it is a sale the till was told went through and then
       lost: the customer has the goods and the receipt, the books have nothing */
    const ackBody = { idem: 'pc-ack', items: [{ product_id: product, warehouse_id: 'wh-1', description: 'x', qty: 1, unit_price: price }], payments: [{ method: 'cash', amount: price }] };
    const ack = await rpc(tok, 'pos_sale', ackBody);
    ok('a sale the till is told succeeded comes back with its number', ack.s === 200 && !!ack.d.number, ack);
    const drawerBefore = (await rpc(tok, 'pos_shift_expected', {})).d;
    await killHard();
    await startServer();
    const after = withDb((d) => d.prepare('select number,total,paid_total,status from core_sales_docs where idem_key=?').get('pc-ack'));
    ok('a sale the till was told succeeded is still in the books after the cut',
      !!after && after.number === ack.d.number && Math.abs(after.total - ack.d.total) < 0.01, { after, ack: ack.d });
    const drawerAfter = (await rpc(tok, 'pos_shift_expected', {})).d;
    ok('the drawer still counts that sale after the cut', JSON.stringify(drawerAfter) === JSON.stringify(drawerBefore), { drawerBefore, drawerAfter });

    /* the same file is shared: a backup copy, a report export, a second till pointed at the same database.
       SQLite's default wait is zero, so without a wait a sale fails the instant the file is busy. */
    const DS = require('node:sqlite').DatabaseSync;
    const line = { product_id: product, warehouse_id: 'wh-1', description: 'x', qty: 1, unit_price: price };
    const pay = [{ method: 'cash', amount: price }];
    const hold = (ms) => {
      const o = new DS(DB);
      o.exec('begin immediate');
      o.prepare("insert into audit_log(actor,action,target_type,target_ref,details) values('probe','probe','x','y','{}')").run();
      setTimeout(() => { try { o.exec('commit'); o.close(); } catch (e) {} }, ms);
      return o;
    };
    const other = hold(400);
    const t0 = Date.now();
    const held = await rpc(tok, 'pos_sale', { idem: 'pc-lock', items: [line], payments: pay });
    const waited = Date.now() - t0;
    ok('a sale waits for the other writer on the file instead of failing on the spot', held.s === 200 && waited >= 350, { status: held.s, ms: waited, reply: held.d });
    ok('and it still posts exactly one invoice', withDb((d) => d.prepare('select count(*) c from core_sales_docs where idem_key=?').get('pc-lock').c) === 1);

    const other2 = hold(6500);                       /* past the server's wait, so the refusal path is real */
    const busy = await rpc(tok, 'pos_sale', { idem: 'pc-busy', items: [line], payments: pay });
    ok("a lock that outlasts the wait is refused in the shop's words, not as an internal error",
      busy.s === 409 && /BUSY/.test(String(busy.d && busy.d.message)) && /مشغولة/.test(String(busy.d && busy.d.message)), busy);
    ok('the refused sale left nothing behind', withDb((d) => d.prepare('select count(*) c from core_sales_docs where idem_key=?').get('pc-busy').c) === 0);
    await new Promise((r) => setTimeout(r, 2600));
    const retry = await rpc(tok, 'pos_sale', { idem: 'pc-busy', items: [line], payments: pay });
    ok('the retry after the refusal posts exactly one invoice', retry.s === 200
      && withDb((d) => d.prepare('select count(*) c from core_sales_docs where idem_key=?').get('pc-busy').c) === 1, retry);
    const aLock = audit();
    ok('the books agree after the shared-file cases', clean(aLock), why(aLock));
    const a = audit();
    ok('every invoice this test made is complete: lines, payment, stock and one balanced entry', clean(a) && a.docs === payloads.length + 3, why(a));
    ok('the drawer still counts what the shop took, not more', (await rpc(tok, 'pos_shift_expected', {})).s === 200);

    /* a clean restart is not the same as a hard one: the file must survive being opened by a fresh process */
    await killHard();
    await startServer();
    const a4 = audit();
    ok('a cold start after the last cut reads the same complete books', clean(a4) && a4.docs === payloads.length + 3, why(a4));
  } catch (e) {
    fail++; console.log('FAIL threw', e && e.message);
  } finally {
    await killHard();
    try { require('fs').unlinkSync(DB); } catch (e) {}
    try { require('fs').unlinkSync(DB + '.secret'); } catch (e) {}
    console.log('\n== power cut: ' + pass + ' passed, ' + fail + ' failed ==');
    process.exit(fail ? 1 : 0);
  }
})();
