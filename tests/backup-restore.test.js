#!/usr/bin/env node
'use strict';
/* Backup and restore, proved rather than described.
   1) A backup taken with `cp` while the till is selling can be torn. The server's backup uses VACUUM INTO,
      which writes a complete consistent database while the shop keeps trading. This suite hammers the till
      with sales while a backup runs, then verifies the backup is whole and is a true point in time.
   2) Restore: a backup is put in place of a fresh install's database and the shop must come up with every
      invoice, a balanced trial balance, a stock ledger that reconciles, and numbering that continues instead
      of colliding.
   3) A damaged or half-written backup is refused by the verify step, not silently trusted.
   Run: node tests/backup-restore.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.tmpdir(), 'backup-' + process.pid);
const DB = path.join(DIR, 'uno.db');
const RESTORED = path.join(DIR, 'restored.db');
const PORT = 18829, API = 'http://127.0.0.1:' + PORT;
const PORT2 = 18831, API2 = 'http://127.0.0.1:' + PORT2;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };

function startServer(port, api, dbPath) {
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], {
    env: Object.assign({}, process.env, { UNO_PORT: port, UNO_DB: dbPath }), stdio: ['ignore', 'pipe', 'pipe']
  });
  let err = ''; srv.stderr.on('data', (d) => { err += d; });
  return new Promise((res) => {
    const to = setTimeout(() => res({ srv, up: false, err }), 20000);
    srv.stdout.on('data', (d) => { if (String(d).includes('listening')) { clearTimeout(to); res({ srv, up: true, err }); } });
    srv.on('exit', () => { clearTimeout(to); res({ srv, up: false, err }); });
  });
}
const stop = (srv) => new Promise((res) => { if (!srv) return res(); srv.once('exit', () => res()); try { srv.kill('SIGKILL'); } catch (e) { res(); } setTimeout(res, 3000); });
const login = async (api, e, p) => (await (await fetch(api + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
const rpc = async (api, tok, name, p) => {
  const r = await fetch(api + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p: p || {} }) });
  let d = null; try { d = await r.json(); } catch (e) {}
  return { s: r.status, d };
};
const one = (file, sql, ...a) => { const d = new DatabaseSync(file, { readOnly: true }); try { return d.prepare(sql).get(...a); } finally { d.close(); } };

(async () => {
  fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
  let a = null, b = null;
  try {
    a = await startServer(PORT, API, DB);
    ok('the shop starts', a.up, String(a.err || '').slice(0, 200));
    let tok = await login(API, 'cashier@uno.local', 'Cashier123!');
    const adm = await login(API, 'admin@uno.local', 'Admin123!');
    await rpc(API, tok, 'pos_shift_open', { cash: 500, idem: 'bk-shift' });
    const prod = one(DB, "select id,price from products where active=1 and price>0 order by id limit 1");
    const sale = (idem) => ({ idem, items: [{ product_id: prod.id, warehouse_id: 'wh-1', description: 'x', qty: 1, unit_price: prod.price }], payments: [{ method: 'cash', amount: prod.price }] });

    /* some real business first */
    for (let i = 0; i < 5; i++) await rpc(API, tok, 'pos_sale', sale('bk-pre-' + i));
    await rpc(API, adm, 'erp_expense_create', { category: 'other', description: 'كهرباء', amount: 120, method: 'cash', treasury_id: 'tre-main', client_ref: 'bk-exp1' });
    const before = {
      invoices: Number(one(DB, "select count(*) c from core_sales_docs where kind='invoice'").c),
      entries: Number(one(DB, 'select count(*) c from journal_entries').c),
      moves: Number(one(DB, 'select count(*) c from core_stock_moves').c)
    };

    /* ---------- 1) a backup taken while the till is selling ---------- */
    const inFlight = [];
    for (let i = 0; i < 12; i++) inFlight.push(rpc(API, tok, 'pos_sale', sale('bk-live-' + i)));
    const backup = await rpc(API, adm, 'erp_backup', {});
    await Promise.all(inFlight);
    ok('a backup answers while the shop is selling', backup.s === 200 && backup.d && backup.d.ok === true, backup.d);
    const file = backup.d && backup.d.file;
    ok('the backup is a file on disk with a size', !!file && fs.existsSync(file) && fs.statSync(file).size > 4096, { file, size: backup.d && backup.d.size });
    ok('the backup passes its own integrity check', backup.d.integrity === 'ok', backup.d);

    /* the backup is a point in time: the sales fired alongside it are not in it, and they are in the live shop */
    const after = Number(one(DB, "select count(*) c from core_sales_docs where kind='invoice'").c);
    const inBackup = Number(one(file, "select count(*) c from core_sales_docs where kind='invoice'").c);
    ok('the backup holds a state the shop really passed through',
      inBackup >= before.invoices && inBackup <= after, { before: before.invoices, inBackup, after });
    ok('the live shop kept every sale that was in flight', after === before.invoices + 12, { after, before: before.invoices });
    /* and it stays that point in time: trading afterwards does not change the file that was written */
    for (let i = 0; i < 5; i++) await rpc(API, tok, 'pos_sale', sale('bk-post-' + i));
    const liveNow = Number(one(DB, "select count(*) c from core_sales_docs where kind='invoice'").c);
    const backupNow = Number(one(file, "select count(*) c from core_sales_docs where kind='invoice'").c);
    ok('the backup does not change as the shop keeps trading', backupNow === inBackup && liveNow === after + 5, { backupNow, inBackup, liveNow, after });
    ok('the backup is itself a sound database', one(file, 'pragma integrity_check').integrity_check === 'ok');

    /* verify reads it back and says what is in it */
    const ver = await rpc(API, adm, 'erp_backup_verify', { name: backup.d.name });
    ok('verify reads the backup and reports it whole', ver.s === 200 && ver.d.ok === true && ver.d.integrity === 'ok', ver.d);
    ok('verify reports the same invoice count the file holds', ver.d && ver.d.counts && Number(ver.d.counts.invoices) === inBackup, { ver: ver.d && ver.d.counts, inBackup });
    const list = await rpc(API, adm, 'erp_backup_list', {});
    ok('the backup appears in the list', list.s === 200 && (list.d.files || []).some((f) => f.name === backup.d.name), list.d);

    /* a path outside the backup folder is refused: a request must not aim the server at any file it likes */
    const outside = await rpc(API, adm, 'erp_backup_verify', { name: '../../../etc/passwd.db' });
    ok('a backup name outside the folder is refused', outside.s === 400, outside.d);
    const badName = await rpc(API, adm, 'erp_backup_verify', { name: 'not-a-backup.db' });
    ok('a name that is not there is refused', badName.s === 400, badName.d);

    /* a half-written backup is refused, not trusted */
    const brokenName = 'uno-broken.db';
    fs.writeFileSync(path.join(path.dirname(DB), 'backups', brokenName), Buffer.alloc(9000, 0x5a));
    const broken = await rpc(API, adm, 'erp_backup_verify', { name: brokenName });
    ok('a damaged backup is reported as not usable', broken.s === 200 && broken.d.ok === false, broken.d);

    /* ---------- 2) restore into a fresh install ---------- */
    fs.copyFileSync(file, RESTORED);
    const restoredCounts = {
      invoices: Number(one(RESTORED, "select count(*) c from core_sales_docs where kind='invoice'").c),
      payments: Number(one(RESTORED, 'select count(*) c from core_payments').c),
      entries: Number(one(RESTORED, 'select count(*) c from journal_entries').c)
    };
    ok('the restored file is whole before it is opened', one(RESTORED, 'pragma integrity_check').integrity_check === 'ok');
    ok('the restored file holds the backup, not a fresh empty shop', restoredCounts.invoices === inBackup && restoredCounts.invoices > 0, { restoredCounts, inBackup });

    b = await startServer(PORT2, API2, RESTORED);
    ok('the shop starts on the restored file', b.up, String(b.err || '').slice(0, 200));
    const adm2 = await login(API2, 'admin@uno.local', 'Admin123!');
    const tb = await rpc(API2, adm2, 'erp_trial_balance', {});
    ok('the restored shop balances', tb.s === 200 && tb.d.balanced === true, tb.d && { dr: tb.d.total_dr, cr: tb.d.total_cr });
    const rec = await rpc(API2, adm2, 'erp_stock_reconcile', {});
    ok('the restored stock ledger reconciles to its levels', rec.s === 200 && rec.d.ok === true, rec.d);
    const salesList = await rpc(API2, adm2, 'erp_sales_daily', {});
    ok('the restored shop still reports its sales', salesList.s === 200, salesList.d && Object.keys(salesList.d).slice(0, 4));

    /* and the shop keeps working on the restored file: numbering continues, nothing collides */
    const tok2 = await login(API2, 'cashier@uno.local', 'Cashier123!');
    const nextSale = await rpc(API2, tok2, 'pos_sale', sale('bk-after-restore'));
    ok('a sale after the restore posts', nextSale.s === 200 && !!nextSale.d.number, nextSale.d);
    ok('the invoice count grew by exactly one', Number(one(RESTORED, "select count(*) c from core_sales_docs where kind='invoice'").c) === restoredCounts.invoices + 1);
    ok('no two invoices share a number after the restore',
      Number(one(RESTORED, 'select count(*) c from (select number from core_sales_docs where number is not null group by number having count(*)>1)').c) === 0);
  } catch (e) {
    fail++; console.log('FAIL threw', e && e.message);
  } finally {
    await stop(a && a.srv); await stop(b && b.srv);
    try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
    console.log('\n== backup and restore: ' + pass + ' passed, ' + fail + ' failed ==');
    process.exit(fail ? 1 : 0);
  }
})();
