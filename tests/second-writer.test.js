#!/usr/bin/env node
'use strict';
/* One process owns the database file. Covers: refusal, simultaneous start, stale lock from a dead pid,
   the unsafe bypass (UNO_ALLOW_SECOND_WRITER, advanced) and that it never steals or deletes the owner's lock.
   Run: node tests/second-writer.test.js */
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (port, tmp, extra) => { const p = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(port), UNO_DB: path.join(tmp, 'shop.db'), UNO_BACKUP_EVERY_MINUTES: '0' }, extra || {}), stdio: 'ignore' }); p.done = new Promise((r) => p.on('exit', (c) => r(c))); return p; };
const lockOf = (tmp) => { try { return JSON.parse(fs.readFileSync(path.join(tmp, 'shop.db.lock'), 'utf8')); } catch (e) { return null; } };
(async () => {
  let tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-'));
  const a = run(19071, tmp); await sleep(2200);
  ok('owner writes a lock naming itself', lockOf(tmp) && lockOf(tmp).pid === a.pid, lockOf(tmp));
  const b = run(19072, tmp); const code = await Promise.race([b.done, sleep(4000).then(() => 'alive')]);
  ok('a second server on the same file refuses (exit 3)', code === 3, code);
  ok('the refusal leaves the owner lock alone', lockOf(tmp) && lockOf(tmp).pid === a.pid);
  const c = run(19073, tmp, { UNO_ALLOW_SECOND_WRITER: '1' }); await sleep(2200);
  ok('the bypass starts, and is the only way to', c.exitCode === null);
  ok('the bypass does not take over the owner lock', lockOf(tmp) && lockOf(tmp).pid === a.pid);
  c.kill(); await sleep(500);
  ok('the bypass exiting does not delete the owner lock', lockOf(tmp) && lockOf(tmp).pid === a.pid);
  a.kill(); await a.done; await sleep(200);
  ok('the owner releases its own lock on exit', lockOf(tmp) === null);
  // stale lock: a dead pid
  fs.writeFileSync(path.join(tmp, 'shop.db.lock'), JSON.stringify({ pid: 999999, ticks: '1', token: 'x' }));
  const d = run(19074, tmp); await sleep(2200);
  ok('a lock left by a dead process is replaced', d.exitCode === null && lockOf(tmp) && lockOf(tmp).pid === d.pid, lockOf(tmp));
  d.kill(); await d.done;
  // reused pid: live pid (this test) with a start time that does not match
  fs.writeFileSync(path.join(tmp, 'shop.db.lock'), JSON.stringify({ pid: process.pid, ticks: '1', token: 'x' }));
  const e = run(19075, tmp); await sleep(2200);
  ok('a lock naming a reused live pid with another start time is replaced', e.exitCode === null && lockOf(tmp) && lockOf(tmp).pid === e.pid, lockOf(tmp));
  e.kill(); await e.done;
  // simultaneous start
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-'));
  const x = run(19076, tmp), y = run(19077, tmp);
  await sleep(3500);
  const alive = [x, y].filter((p) => p.exitCode === null).length;
  ok('two servers started in the same instant leave exactly one running', alive === 1, alive);
  [x, y].forEach((p) => p.kill());
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
