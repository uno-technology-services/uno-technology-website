#!/usr/bin/env node
'use strict';
/* No RPC answers 500 to hostile input. Every function (except backup, restore, reset, password and pin ones) is called as admin with
   every common field set to text, infinity, a huge number, null, an object, an array, a boolean, markup and an SQL-looking string.
   Three were found crashing: the sales-by-day and overview reports on a bad date, and opening a shift with a text amount.
   A refusal must be a business error (400), never "internal error".
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/input-fuzz.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const names = new Set();
  for (const f of ['server.js', 'accounting-rpc.js', 'accounting-reports.js', 'receivables.js', 'staff.js', 'store.js', 'hardening.js']) {
    const src = fs.readFileSync(path.join(ROOT, 'local', f), 'utf8');
    for (const m of src.matchAll(/\b(?:RPC|R)(?:\.([a-zA-Z_0-9]+)|\[['"]([a-zA-Z_0-9]+)['"]\])\s*=[^=]/g)) names.add(m[1] || m[2]);
  }
  const list = [...names].filter((n) => !/backup|restore|wipe|reset|logout|password|pin/.test(n));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'if-')), PORT = 19127, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  const bad = [];
  try {
    await sleep(1500);
    const t = (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json()).access_token;
    const keys = ['amount', 'qty', 'price', 'unit_price', 'unit_cost', 'total', 'cash', 'counted', 'discount', 'quantity', 'limit', 'offset', 'days', 'p_qty', 'p_amount', 'from', 'to', 'date', 'range', 'id', 'p_id', 'q', 'name', 'reason', 'note'];
    const vals = ['abc', '1e999', -1, 1e18, null, {}, [], true, '<b>x</b>', "x'; drop table users;--"];
    for (const n of list) for (const v of vals) {
      const p = {}; keys.forEach((k) => { p[k] = v; });
      const x = await fetch(API + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t, apikey: 'k' }, body: JSON.stringify({ p }) });
      if (x.status >= 500) bad.push(n + ' ' + x.status + ' ' + JSON.stringify(v).slice(0, 20));
    }
  } finally { srv.kill(); }
  bad.forEach((b) => console.log('FAIL', b));
  console.log('== input fuzz: ' + list.length + ' functions, ' + (bad.length ? bad.length + ' server errors' : 'no server errors') + ' ==');
  process.exit(bad.length ? 1 : 0);
})();
