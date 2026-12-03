#!/usr/bin/env node
'use strict';
/* A backup that depends on somebody remembering is not a backup, and a copy on the same disk is not a second
   copy. What this proves, on a real server process:
     1. The server takes its own backups on a cadence, without anyone calling the RPC, and the file it writes
        is whole and holds the shop's invoices.
     2. It keeps only the newest N, so an old copy cannot fill the disk the next one needs.
     3. When a mirror folder is configured, every backup is copied outside the database folder.
     4. `erp_backup_status` tells the truth about the newest copy: its age, and that a shop with no backup at
        all is stale rather than fine.
     5. Two servers on one database file do not both start: the second refuses with a reason, and starts fine
        once the first is gone. A stale lock from a killed process does not block the next start.
   Run: node tests/backup-schedule.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bsched-'));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function start(name, db, env, port) {
  const p = spawn('node', [path.join(ROOT, 'local', 'server.js')], {
    env: Object.assign({}, process.env, { UNO_PORT: String(port), UNO_DB: db }, env || {}),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  p.out = '';
  p.stdout.on('data', (d) => { p.out += d.toString(); });
  p.stderr.on('data', (d) => { p.out += d.toString(); });
  p.name = name;
  return p;
}
const stop = async (p) => { if (!p || p.exitCode != null) return; p.kill('SIGTERM'); await sleep(400); if (p.exitCode == null) p.kill('SIGKILL'); await sleep(200); };
const waitFor = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(150); } return false; };
const login = async (port, e, p) => (await (await fetch('http://127.0.0.1:' + port + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
const rpc = async (port, t, n, p) => { const r = await fetch('http://127.0.0.1:' + port + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p === undefined ? {} : p }) }); let d = null; try { d = await r.json(); } catch (e) {} return { s: r.status, d }; };

(async () => {
  let a = null, b = null;
  try {
    /* ---------- 1-4: the server backs itself up ---------- */
    const db1 = path.join(TMP, 'shop1', 'shop1.db'), mirror = path.join(TMP, 'mirror'), port1 = 18961;
    fs.mkdirSync(path.join(TMP, 'shop1'), { recursive: true });
    a = start('a', db1, { UNO_BACKUP_EVERY_MINUTES: '0.02', UNO_BACKUP_KEEP: '2', UNO_BACKUP_MIRROR: mirror }, port1);
    const up = await waitFor(() => a.out.includes('listening'), 15000);
    ok('the shop starts', up, a.out.slice(-200));
    const tok = await login(port1, 'admin@uno.local', 'Admin123!');
    ok('an admin can sign in', !!tok);

    const backupDir = path.join(TMP, 'shop1', 'backups');
    const files = () => { try { return fs.readdirSync(backupDir).filter((f) => /^uno-.*\.db$/.test(f)).sort(); } catch (e) { return []; } };

    /* nobody called erp_backup: the server must produce one by itself */
    const gotOne = await waitFor(() => files().length > 0, 12000);
    ok('a backup appears with nobody asking for one', gotOne, files());
    ok('the automatic backup is not the only copy: it is mirrored outside the database folder',
      await waitFor(() => { try { return fs.readdirSync(mirror).filter((f) => /^uno-.*\.db$/.test(f)).length > 0; } catch (e) { return false; } }, 6000),
      (() => { try { return fs.readdirSync(mirror); } catch (e) { return 'no mirror'; } })());

    const newest = () => files().slice(-1)[0];
    const whole = (() => {
      const f = path.join(backupDir, newest());
      const d = new DatabaseSync(f, { readOnly: true });
      try {
        return { integrity: d.prepare('pragma integrity_check').get().integrity_check, invoices: d.prepare("select count(*) c from core_sales_docs where kind='invoice'").get().c, users: d.prepare('select count(*) c from users').get().c };
      } finally { d.close(); }
    })();
    ok('the automatic backup is a whole database, not a torn copy', whole.integrity === 'ok', whole);
    ok('and it holds the shop, not an empty file', whole.users > 0, whole);

    /* retention: the cadence is 1.2s, keep is 2 */
    const pruned = await waitFor(() => { const n = files().length; return n > 0 && n <= 2; }, 15000);
    ok('the folder keeps only the newest N backups', pruned, files());
    ok('and the mirror is pruned with it', await waitFor(() => { try { return fs.readdirSync(mirror).filter((f) => /^uno-.*\.db$/.test(f)).length <= 2; } catch (e) { return false; } }, 8000), (() => { try { return fs.readdirSync(mirror); } catch (e) { return 'no mirror'; } })());

    const st = await rpc(port1, tok, 'erp_backup_status');
    const status = st.d || {};
    ok('status reports the newest backup and its age', status.newest && typeof status.newest.age_ms === 'number' && status.newest.age_ms < 120000, status);
    ok('a shop that is backing up is not stale', status.stale === false, { stale: status.stale, every: status.every_ms });
    ok('status reports the mirror it is using', status.mirror && status.mirror.dir === mirror && !!status.mirror.newest, status.mirror);

    /* a manual backup still works and still answers with the counts */
    const man = await rpc(port1, tok, 'erp_backup');
    ok('a manual backup still answers whole, with its counts', man.d && man.d.ok === true && man.d.counts && typeof man.d.counts.invoices === 'number', man.d);
    ok('and it says it was the manual one', man.d && man.d.reason === 'manual', man.d && man.d.reason);

    /* ---------- 5: two writers on one file ---------- */
    const db2 = path.join(TMP, 'shop2', 'shop2.db'), port2 = 18962, port3 = 18963;
    fs.mkdirSync(path.join(TMP, 'shop2'), { recursive: true });
    b = start('b', db2, { UNO_BACKUP_EVERY_MINUTES: '0' }, port2);
    ok('the first server on a fresh file starts', await waitFor(() => b.out.includes('listening'), 15000), b.out.slice(-200));

    const second = start('c', db2, { UNO_BACKUP_EVERY_MINUTES: '0' }, port3);
    let secondOut = '';
    second.stdout.on('data', (d) => { secondOut += d.toString(); });
    second.stderr.on('data', (d) => { secondOut += d.toString(); });
    const exited = await waitFor(() => second.exitCode != null, 12000);
    ok('a second server on the same file refuses to start', exited && second.exitCode === 3, { code: second.exitCode, out: secondOut.slice(0, 200) });
    ok('and it says why, in Arabic', /مفتوحة بالفعل/.test(secondOut) && /UNO_ALLOW_SECOND_WRITER/.test(secondOut), secondOut.slice(0, 200));
    await stop(second);

    /* the escape hatch is deliberate, not accidental */
    const third = start('d', db2, { UNO_BACKUP_EVERY_MINUTES: '0', UNO_ALLOW_SECOND_WRITER: '1' }, port3);
    ok('the explicit second-writer flag lets a second process run', await waitFor(() => third.out.includes('listening'), 12000), third.out.slice(-200));
    await stop(third);

    /* a killed server leaves its pid behind; the next start must not be locked out by a dead process */
    b.kill('SIGKILL'); await sleep(500);
    ok('the killed server leaves a lock file behind', fs.existsSync(db2 + '.lock'), fs.existsSync(db2 + '.lock'));
    b = start('e', db2, { UNO_BACKUP_EVERY_MINUTES: '0' }, port2);
    ok('a stale lock from a dead process does not block the next start', await waitFor(() => b.out.includes('listening'), 15000), b.out.slice(-200));
    const lockNow = (() => { try { return JSON.parse(fs.readFileSync(db2 + '.lock', 'utf8')); } catch (e) { return null; } })();
    ok('and the lock file now names the live process', !!lockNow && lockNow.pid === b.pid, { lock: lockNow, pid: b.pid });

    /* ---------- 6: a mirror that cannot be written must not cost the shop its old copies ---------- */
    const db3 = path.join(TMP, 'shop3', 'shop3.db'), badMirror = path.join(TMP, 'not-a-folder');
    fs.mkdirSync(path.join(TMP, 'shop3'), { recursive: true });
    fs.writeFileSync(badMirror, 'this is a file, not a folder');
    const c1 = start('f', db3, { UNO_BACKUP_EVERY_MINUTES: '0.02', UNO_BACKUP_KEEP: '2', UNO_BACKUP_MIRROR: badMirror }, 18964);
    ok('a shop whose mirror folder is actually a file still starts and still backs up', await waitFor(() => { try { return fs.readdirSync(path.join(TMP, 'shop3', 'backups')).filter((f) => /\.db$/.test(f)).length > 0; } catch (e) { return false; } }, 15000), c1.out.slice(-200));
    const tok3 = await login(18964, 'admin@uno.local', 'Admin123!');
    const st3 = (await rpc(18964, tok3, 'erp_backup_status')).d || {};
    ok('status says the mirror copy did not land', st3.mirror && st3.mirror.in_sync === false, st3.mirror);
    ok('and it reports why', st3.mirror && typeof st3.mirror.last_error === 'string' && st3.mirror.last_error.length > 0, st3.mirror && st3.mirror.last_error);
    const count3 = () => { try { return fs.readdirSync(path.join(TMP, 'shop3', 'backups')).filter((f) => /\.db$/.test(f)).length; } catch (e) { return 0; } };
    await waitFor(() => count3() >= 4, 15000);
    const kept = count3();
    ok('a failed mirror copy does not prune the copies that are still good', kept > 2, { kept, keep: 2 });
    await stop(c1);

    /* ---------- 7: lock ownership is not "the pid exists" ---------- */
    const db4 = path.join(TMP, 'shop4', 'shop4.db');
    fs.mkdirSync(path.join(TMP, 'shop4'), { recursive: true });
    /* a live process that has nothing to do with the shop, holding a lock with a start time that is not its own */
    const other = spawn('sleep', ['30'], { stdio: 'ignore' });
    const ticksOf = (pid) => { try { const st = fs.readFileSync('/proc/' + pid + '/stat', 'utf8'); const f = st.slice(st.lastIndexOf(')') + 2).split(' '); return f[19] || ''; } catch (e) { return ''; } };
    fs.writeFileSync(db4 + '.lock', JSON.stringify({ pid: other.pid, ticks: 'not-this-process', token: 'old' }));
    const d1 = start('g', db4, { UNO_BACKUP_EVERY_MINUTES: '0' }, 18965);
    ok('a lock left by a dead shop whose pid was reused does not lock the next start out', await waitFor(() => d1.out.includes('listening'), 15000), d1.out.slice(-200));
    await stop(d1);

    /* the same pid, but with its real start time: that process really does hold the file */
    fs.writeFileSync(db4 + '.lock', JSON.stringify({ pid: other.pid, ticks: ticksOf(other.pid), token: 'live' }));
    const d2 = start('h', db4, { UNO_BACKUP_EVERY_MINUTES: '0' }, 18966);
    let d2out = '';
    d2.stdout.on('data', (x) => { d2out += x.toString(); });
    d2.stderr.on('data', (x) => { d2out += x.toString(); });
    ok('a lock naming a live process that really owns it is respected', await waitFor(() => d2.exitCode != null, 12000) && d2.exitCode === 3, { code: d2.exitCode, out: d2out.slice(0, 160) });
    ok('and the refusal says the bypass is an advanced, unsafe option', /متقدم وغير آمن/.test(d2out), d2out.slice(0, 200));
    other.kill('SIGKILL');
    await stop(d2);

    /* the owner releases its own lock on a clean stop */
    const d3 = start('i', db4, { UNO_BACKUP_EVERY_MINUTES: '0' }, 18967);
    ok('a clean start after the dead owner is gone', await waitFor(() => d3.out.includes('listening'), 15000), d3.out.slice(-160));
    const ownedPid = d3.pid;
    await stop(d3);
    await sleep(400);
    ok('a clean stop removes the lock it owns', !fs.existsSync(db4 + '.lock') || (() => { try { return JSON.parse(fs.readFileSync(db4 + '.lock', 'utf8')).pid !== ownedPid; } catch (e) { return true; } })(), (() => { try { return fs.readFileSync(db4 + '.lock', 'utf8'); } catch (e) { return 'none'; } })());

    /* a shop that never backed up must not look healthy */
    const tok2 = await login(port2, 'admin@uno.local', 'Admin123!');
    const st2 = (await rpc(port2, tok2, 'erp_backup_status')).d || {};
    ok('a shop with no backup at all is reported stale, not fine', st2.stale === true && st2.newest === null, st2);
  } catch (e) {
    fail++; console.log('FAIL suite threw', e && e.stack ? e.stack.slice(0, 600) : e);
  } finally {
    await stop(a); await stop(b);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n== backup schedule: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
