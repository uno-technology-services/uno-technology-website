#!/usr/bin/env node
'use strict';
/* A dead or restarted backup timer must read as stale, never healthy. Staleness comes from the newest copy's age,
   not from the timer, so nothing has to be alive to report it. Test configuration: 3-second cadence.
   Run: node tests/backup-silent-stop.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function start(port, tmp, every) {
  return spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(port), UNO_DB: path.join(tmp, 'shop.db'), UNO_BACKUP_EVERY_MINUTES: String(every), UNO_BACKUP_MIN_FREE_MB: '1' }), stdio: 'ignore' });
}
async function client(port) {
  const API = 'http://127.0.0.1:' + port;
  const t = (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json()).access_token;
  return async (n, p) => (await (await fetch(API + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) })).json());
}
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bss-'));
  // 1. auto off (timer never runs): a fresh copy is healthy, the same copy aged past twice the cadence is stale
  let s = start(19061, tmp, 0); await sleep(2400);
  let rpc = await client(19061);
  const made = await rpc('erp_backup');
  let st = await rpc('erp_backup_status');
  ok('fresh copy with the timer off reads healthy but says auto is off', st.stale === false && st.auto === false, { stale: st.stale, auto: st.auto });
  s.kill(); await sleep(400);
  const f = path.join(tmp, 'backups', made.name);
  const old = new Date(Date.now() - 13 * 3600 * 1000); fs.utimesSync(f, old, old);
  s = start(19062, tmp, 0); await sleep(2400); rpc = await client(19062);
  st = await rpc('erp_backup_status');
  ok('a process restarted with no timer and a 13h-old copy reads stale', st.stale === true && st.auto === false, { stale: st.stale, auto: st.auto });
  ok('stale status carries the age so the screen can say how old', st.newest && st.newest.age_ms > 12 * 3600 * 1000, st.newest);
  s.kill(); await sleep(400);
  // 2. timer on, copy older than twice the cadence: stale until the first tick, then healthy again after the restart
  const old2 = new Date(Date.now() - 20 * 1000); fs.utimesSync(f, old2, old2);
  s = start(19063, tmp, 0.05); await sleep(1500); rpc = await client(19063);
  st = await rpc('erp_backup_status');
  ok('after a restart the old copy reads stale before the first tick', st.stale === true && st.auto === true, { stale: st.stale, auto: st.auto });
  await sleep(3500);
  st = await rpc('erp_backup_status');
  ok('the restarted timer takes a copy and the status recovers', st.stale === false && st.count >= 2, { stale: st.stale, count: st.count });
  s.kill();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
