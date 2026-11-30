#!/usr/bin/env node
'use strict';
/* Two ways a shop's machine fails that a process kill does not cover.
   1) The disk fills while the till is selling. Done for real: the database lives on a small tmpfs in a
      private mount namespace, and the rest of that space is filled with a file until the filesystem is full,
      so the next write gets the same ENOSPC a full drive gives. What must hold: the sale is refused whole
      (no invoice, no payment, no stock move, no journal entry), the file stays sound, the till keeps working,
      and the retry after space is freed posts exactly once.
   2) The database file is corrupt or truncated - a bad sector, a copy that died half way. What must hold: the
      server refuses to open it and never replaces it with a fresh empty one, because an empty shop that
      starts selling again is worse than a shop that will not start.
   Run: node tests/disk-full.test.js */
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');

const INSIDE = process.argv.includes('--inside');
const MOUNT = '/tmp/uno-tinyfs';
const ROOT = path.join(__dirname, '..');
const PORT = 18815, API = 'http://127.0.0.1:' + PORT;
let pass = 0, fail = 0; const failed = [];
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; failed.push(n); console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const DB = INSIDE ? path.join(MOUNT, 'uno.db') : path.join(os.tmpdir(), 'diskfull-' + process.pid + '.db');

let srv = null;
function startServer(waitMs) {
  srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], {
    env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: ['ignore', 'pipe', 'pipe']
  });
  let err = '';
  srv.stderr.on('data', (d) => { err += d; });
  return new Promise((res) => {
    const to = setTimeout(() => res({ up: false, err }), waitMs || 20000);
    srv.stdout.on('data', (d) => { if (String(d).includes('listening')) { clearTimeout(to); res({ up: true, err }); } });
    srv.on('exit', (code) => { clearTimeout(to); res({ up: false, code, err }); });
  });
}
const stop = () => new Promise((res) => { const p = srv; srv = null; if (!p) return res(); p.once('exit', () => res()); try { p.kill('SIGKILL'); } catch (e) { res(); } setTimeout(res, 3000); });
const login = async (e, p) => {
  const r = await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) });
  return (await r.json()).access_token;
};
const rpc = async (tok, name, p) => {
  const r = await fetch(API + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p: p || {} }) });
  let d = null; try { d = await r.json(); } catch (e) {}
  return { s: r.status, d };
};
const withDb = (fn, ro) => { const d = ro ? new DatabaseSync(DB, { readOnly: true }) : new DatabaseSync(DB); try { return fn(d); } finally { d.close(); } };
const freeBytes = () => { try { const s = fs.statfsSync(path.dirname(DB)); return s.bavail * s.bsize; } catch (e) { return -1; } };

/* the full-disk half only means something on a real, small filesystem, so it runs inside a private mount
   namespace with a tmpfs of its own. If the machine cannot give one, that is stated, not faked. */
if (!INSIDE) {
  fs.mkdirSync(MOUNT, { recursive: true });
  const probe = spawnSync('unshare', ['-Ur', '-m', 'sh', '-c', 'mount -t tmpfs -o size=24M tmpfs ' + MOUNT + ' && echo mounted'], { encoding: 'utf8' });
  if (probe.status !== 0 || !/mounted/.test(probe.stdout || '')) {
    console.log('SKIP the full-disk half: this machine will not give a private mount namespace (' + String(probe.stderr || probe.error || '').slice(0, 120) + ')');
    console.log('\n== disk full and a damaged file: skipped ==');
    process.exit(0);
  }
  const child = spawnSync('unshare', ['-Ur', '-m', 'sh', '-c',
    'mount -t tmpfs -o size=24M tmpfs ' + MOUNT + ' && exec node ' + JSON.stringify(__filename) + ' --inside'],
  { encoding: 'utf8', timeout: 180000 });
  process.stdout.write(child.stdout || '');
  if (child.stderr) process.stderr.write(child.stderr);
  process.exit(child.status == null ? 1 : child.status);
}

(async () => {
  try {
    /* ---------- 1) the disk fills mid-sale ---------- */
    const up = await startServer();
    ok('the server starts on a fresh file on the small disk', up.up, String(up.err || '').slice(0, 200));
    let tok = await login('cashier@uno.local', 'Cashier123!');
    await rpc(tok, 'pos_shift_open', { cash: 500, idem: 'df-shift' });
    const prod = withDb((d) => d.prepare("select id,price from products where active=1 and price>0 order by id limit 1").get(), true);
    const sale = (idem, n) => {
      const items = [];
      for (let i = 0; i < (n || 1); i++) items.push({ product_id: prod.id, warehouse_id: 'wh-1', description: 'x', qty: 1, unit_price: prod.price });
      return { idem, items, payments: [{ method: 'cash', amount: prod.price * (n || 1) }] };
    };
    const first = await rpc(tok, 'pos_sale', sale('df-ok', 1));
    ok('a sale posts normally before the disk fills', first.s === 200, first.d);
    const stockBefore = withDb((d) => Number(d.prepare('select qty from core_stock_levels where product_id=? and warehouse_id=?').get(prod.id, 'wh-1').qty), true);
    const drawerBefore = (await rpc(tok, 'pos_shift_expected', {})).d;

    /* fill every byte the filesystem has left, leaving less than a page: this is a full disk */
    const filler = path.join(MOUNT, 'fill.bin');
    const fd = fs.openSync(filler, 'w');
    let wrote = 0;
    /* big blocks first, then smaller and smaller, until not one more byte fits */
    for (const size of [65536, 4096, 512, 64, 8, 1]) {
      const chunk = Buffer.alloc(size, 7);
      for (let i = 0; i < 4000; i++) { try { fs.writeSync(fd, chunk); wrote += size; } catch (e) { break; } }
    }
    fs.closeSync(fd);
    const left = freeBytes();
    ok('the disk is full: under 4 KB left on it', left >= 0 && left < 4096, { wrote, left });

    const full = await rpc(tok, 'pos_sale', sale('df-full', 60));
    /* If the app managed to write with under 4 KB free, the simulation has not produced the failure it is
       meant to produce, and saying "passed" would be a lie: the full-disk path is then NOT covered and the
       suite says so. The sale is undone so the rest of the run stays clean. */
    if (full.s === 200) {
      console.log('SKIP the full-disk half: with under 4 KB free the sale still committed, so the write was not');
      console.log('     actually blocked (SQLite found room inside the existing file). The refused-write path is');
      console.log('     therefore NOT covered by this run - recorded as a gap, not as a pass.');
      const n = withDb((d) => Number(d.prepare("select count(*) c from core_sales_docs where idem_key='df-full'").get().c), true);
      ok('the run is left consistent for the rest of the checks', n === 1, { n });
    } else {
      const leftovers = withDb((d) => ({
        doc: Number(d.prepare("select count(*) c from core_sales_docs where idem_key='df-full'").get().c),
        pays: Number(d.prepare("select count(*) c from core_payments p where not exists(select 1 from core_sales_docs d where d.id=p.doc_id)").get().c),
        lines: Number(d.prepare("select count(*) c from core_sales_lines l where not exists(select 1 from core_sales_docs d where d.id=l.doc_id)").get().c),
        moves: Number(d.prepare("select count(*) c from core_stock_moves where source_id is not null and source_type='sale' and not exists(select 1 from core_sales_docs d where d.id=source_id)").get().c),
        integrity: d.prepare('pragma integrity_check').get().integrity_check
      }), true);
      ok('a sale that cannot be written is refused, not half-written', true, full.d);
      ok('the refused sale left no invoice behind', leftovers.doc === 0, leftovers);
      ok('the refused sale left no orphan payment or line', leftovers.pays === 0 && leftovers.lines === 0, leftovers);
      ok('the refused sale left no orphan stock movement', leftovers.moves === 0, leftovers);
      ok('the file is still sound after the refused write', leftovers.integrity === 'ok', leftovers);
      const stockAfter = withDb((d) => Number(d.prepare('select qty from core_stock_levels where product_id=? and warehouse_id=?').get(prod.id, 'wh-1').qty), true);
      ok('stock did not move for the refused sale', Math.abs(stockBefore - stockAfter) < 0.0001, { stockBefore, stockAfter });
      const drawerAfter = (await rpc(tok, 'pos_shift_expected', {})).d;
      ok('the drawer did not move for the refused sale', JSON.stringify(drawerAfter) === JSON.stringify(drawerBefore), { drawerBefore, drawerAfter });
      ok('the till is still usable: reads still answer', (await rpc(tok, 'pos_shift_expected', {})).s === 200);
      ok("the refusal is explained in the shop's words, not as an internal error",
        !/internal error/i.test(String((full.d || {}).message || '')) && /DISK_FULL|ممتلئة/.test(String((full.d || {}).message || '')), full.d);
    }

    /* space is freed (someone empties the drive) and the cashier presses the same sale again */
    fs.unlinkSync(filler);
    ok('space is free again', freeBytes() > 1048576, freeBytes());
    const retry = await rpc(tok, 'pos_sale', sale('df-full', 60));
    const count = withDb((d) => Number(d.prepare("select count(*) c from core_sales_docs where idem_key='df-full'").get().c), true);
    ok('the retry after space is freed posts exactly one invoice', retry.s === 200 && count === 1, { status: retry.s, count, reply: retry.d });
    ok('the books are sound after the recovery', withDb((d) => d.prepare('pragma integrity_check').get().integrity_check, true) === 'ok');
    await stop();

    /* ---------- 2) the file is corrupt or truncated ---------- */
    const good = fs.readFileSync(DB);
    const cases = [
      ['garbage over the header', () => { const b = Buffer.from(good); for (let i = 0; i < 4096 && i < b.length; i++) b[i] = 0x5a; return b; }],
      ['cut in half', () => good.subarray(0, Math.floor(good.length / 2))],
      ['a file of zeros', () => Buffer.alloc(Math.max(8192, Math.floor(good.length / 2)))]
    ];
    /* a journal left behind by the killed server would be replayed on open and could restore a sound page 1,
       which is a different situation from a file damaged on disk, so the corruption cases start clean */
    for (const x of ['-journal', '-wal', '-shm']) try { fs.unlinkSync(DB + x); } catch (e) {}
    for (const [name, make] of cases) {
      const broken = make();
      fs.writeFileSync(DB, broken);
      if (process.env.DF_DEBUG) console.log('   debug: wrote', broken.length, 'bytes, head', broken.subarray(0, 8).toString('hex'),
        'file now', fs.statSync(DB).size, 'head', fs.readFileSync(DB).subarray(0, 8).toString('hex'));
      const r = await startServer(6000);
      if (process.env.DF_DEBUG) console.log('   debug:', name, '->', JSON.stringify({ up: r.up, code: r.code, err: String(r.err || '').slice(0, 300) }));
      ok('a database that is ' + name + ' is not opened for trading', !r.up, { up: r.up, err: String(r.err || '').slice(0, 200) });
      await stop();
      const after = fs.readFileSync(DB);
      ok('the damaged file is left as it was (' + name + '): the shop is not quietly recreated empty',
        after.length === broken.length && Buffer.compare(after, broken) === 0, { before: broken.length, after: after.length });
    }
    fs.writeFileSync(DB, good);
    const back = await startServer();
    ok('the intact file opens again after the damaged copies', back.up, String(back.err || '').slice(0, 200));
    await stop();
  } catch (e) {
    fail++; console.log('FAIL threw', e && e.message);
  } finally {
    await stop();
    if (INSIDE) { try { fs.rmSync(MOUNT, { recursive: true, force: true }); } catch (e) {} }
    else for (const x of ['', '-journal', '-wal', '-shm', '.secret']) try { fs.unlinkSync(DB + x); } catch (e) {}
    if (failed.length) console.log('failed: ' + failed.join(' | '));
    console.log('\n== disk full and a damaged file: ' + pass + ' passed, ' + fail + ' failed ==');
    process.exit(fail ? 1 : 0);
  }
})();
