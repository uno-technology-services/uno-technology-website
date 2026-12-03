#!/usr/bin/env node
'use strict';
/* RPC names are looked up as own keys only. Before this, the anonymous gate read ANON_STORE[name] and the dispatcher read RPC[name]
   straight off the objects, so a name like "constructor" or "toString" was truthy: an anonymous caller got past the 401 and the
   function table answered 200 (it echoed the caller context) or 500 for __proto__. Now each is 401 without a session and 404 with one.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/rpc-names.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rn-')), PORT = 19119, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  try {
    await sleep(1500);
    const tok = (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'cashier@uno.local', password: 'Cashier123!' }) })).json()).access_token;
    const call = async (n, t) => { const h = { 'Content-Type': 'application/json', apikey: 'k' }; if (t) h.Authorization = 'Bearer ' + t; return (await fetch(API + '/rest/v1/rpc/' + n, { method: 'POST', headers: h, body: '{"p":{}}' })).status; };
    for (const n of ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__', 'isPrototypeOf']) {
      ok('anon ' + n + ' is 401', (await call(n, null)) === 401);
      ok('signed-in ' + n + ' is 404', (await call(n, tok)) === 404);
    }
    ok('anon store_order_track still reaches its function', (await call('store_order_track', null)) !== 401);
    ok('anon staff_me still 401', (await call('staff_me', null)) === 401);
    ok('signed-in staff_me still 200', (await call('staff_me', tok)) === 200);
  } finally { srv.kill(); }
  console.log('== rpc names: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
