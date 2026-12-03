#!/usr/bin/env node
'use strict';
/* Backup growth: a ceiling on retained copies, a refusal before a full disk, and the warnings the screen reads.
   Test configuration (accelerated keep/max, unwritable mirror), not deployed defaults.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/backup-ceiling.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function boot(port, env) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bcl-'));
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(port), UNO_DB: path.join(tmp, 'shop.db'), UNO_BACKUP_EVERY_MINUTES: '0' }, env(tmp)), stdio: 'ignore' });
  await sleep(2400);
  const API = 'http://127.0.0.1:' + port;
  const t = (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json()).access_token;
  const rpc = async (n, p) => { const r = await fetch(API + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) }); let d = null; try { d = await r.json(); } catch (e) {} return { s: r.status, d }; };
  return { srv, rpc, tmp };
}
(async () => {
  // 1. ceiling with a failing mirror
  let a = await boot(19051, (tmp) => { const ro = path.join(tmp, 'ro'); fs.mkdirSync(ro); fs.chmodSync(ro, 0o500); return { UNO_BACKUP_MIRROR: path.join(ro, 'm'), UNO_BACKUP_KEEP: '2', UNO_BACKUP_MAX: '4', UNO_BACKUP_MIN_FREE_MB: '1' }; });
  try {
    const first = await a.rpc('erp_backup');
    const firstName = first.d && first.d.name;
    const v = await a.rpc('erp_backup_verify', { name: firstName });
    ok('first copy verifies', v.d && v.d.ok === true, v.d);
    for (let i = 0; i < 6; i++) await a.rpc('erp_backup');
    const st = (await a.rpc('erp_backup_status')).d;
    const codes = (st.warn || []).map((w) => w.code);
    ok('count stays within the ceiling plus the one protected verified copy', st.count <= 5 && st.count >= 4, st.count);
    ok('the newest verified copy survives the ceiling', (st.files || []).some((f) => f.name === firstName) || fs.existsSync(path.join(a.tmp, 'backups', firstName)), st.files);
    ok('warnings name the failing mirror', codes.includes('mirror-failing'), codes);
    ok('warnings name the ceiling', codes.includes('ceiling'), codes);
    ok('status reports max and free bytes', st.max === 4 && typeof st.free_bytes === 'number', { max: st.max, free: st.free_bytes });
  } finally { a.srv.kill(); }
  // 2. refusal before writing
  let b = await boot(19052, () => ({ UNO_BACKUP_MIN_FREE_MB: String(10 * 1024 * 1024) }));
  try {
    const r = await b.rpc('erp_backup');
    ok('backup is refused when free space is below the floor', r.d && r.d.ok === false && r.d.refused === true && r.d.error === 'NO_SPACE', r.d);
    ok('the refusal carries free and needed bytes and an Arabic message', r.d && r.d.free_bytes > 0 && r.d.need_bytes > r.d.free_bytes && /المساحة/.test(r.d.message || ''), r.d);
    const st = (await b.rpc('erp_backup_status')).d;
    ok('nothing was written by the refused backup', st.count === 0, st.count);
    ok('status shows the disk-low warning', (st.warn || []).some((w) => w.code === 'disk-low'), st.warn);
  } finally { b.srv.kill(); }
  // 3. fresh install: no backups folder yet, free space must still be known and the floor must still refuse
  let c = await boot(19053, () => ({ UNO_BACKUP_MIN_FREE_MB: String(10 * 1024 * 1024) }));
  try {
    const dirGone = !fs.existsSync(path.join(c.tmp, 'backups'));
    const st0 = (await c.rpc('erp_backup_status')).d;
    ok('fresh install (no backups folder) still reports free space', dirGone && typeof st0.free_bytes === 'number' && st0.free_bytes > 0, { dirGone, free: st0.free_bytes });
    ok('fresh install still warns when below the floor', (st0.warn || []).some((w) => w.code === 'disk-low'), st0.warn);
  } finally { c.srv.kill(); }
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
