#!/usr/bin/env node
'use strict';
/* Hardening tests, LOCAL only. Builds a temp copy of local/server.js with the integrator lines applied (server.js itself is
   untouched), runs it on 127.0.0.1 in both flag states, and unit-tests install() with the flag unset. */
const { spawn } = require('child_process'); const fs = require('fs'); const path = require('path'); const os = require('os');
const LOCAL = path.join(__dirname, '..', 'local');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x === undefined ? '' : JSON.stringify(x)); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function patched() {
  let s = fs.readFileSync(path.join(LOCAL, 'server.js'), 'utf8');
  /* integrated into the real server by the integrator: nothing to patch */
  if (s.includes("require('./hardening')")) return path.join(LOCAL, 'server.js');
  const rep = (a, b) => { if (!s.includes(a)) throw new Error('anchor missing: ' + a); s = s.replace(a, b); };
  rep("Object.assign(RPC, purchMod.R, repMod.R);", "Object.assign(RPC, purchMod.R, repMod.R);\nconst hardening = require('./hardening').install({ db, r2, uuid, nn, num, raise, hasPerm, audit, COMPANY, tx });\nObject.assign(RPC, hardening.rpcs);");
  rep("res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*',\n    'Access-Control-Allow-Headers': 'apikey,authorization,content-type,prefer', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' });",
      "res.writeHead(status, Object.assign({ 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*',\n    'Access-Control-Allow-Headers': 'apikey,authorization,content-type,prefer', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }, hardening.headersFor(res.req, res)));");
  rep("    if (req.method === 'OPTIONS') return send(res, 200, {});", "    const sc = hardening.onRequest(req);\n    if (sc) { res.writeHead(sc.status, Object.assign({ 'Content-Type': 'application/json' }, sc.headers)); return res.end(JSON.stringify(sc.body)); }\n    if (req.method === 'OPTIONS') return send(res, 200, {});");
  const f = path.join(LOCAL, '_hard_test_server_' + process.pid + '.js');
  fs.writeFileSync(f, s); return f;
}
async function boot(file, port, db, env) {
  const p = spawn('node', [file], { env: Object.assign({}, process.env, { UNO_PORT: port, UNO_DB: db, UNO_HARDEN: '', UNO_ALLOW_ORIGINS: '' }, env), stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { await fetch('http://127.0.0.1:' + port + '/x'); break; } catch (e) { await wait(100); } }
  return p;
}
const J = (B) => ({
  login: async (e, pw) => (await fetch(B + '/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: e, password: pw }) })).json(),
  rpc: async (t, fn, p, h) => { const r = await fetch(B + '/rest/v1/rpc/' + fn, { method: 'POST', headers: Object.assign({ Authorization: 'Bearer ' + t }, h || {}), body: JSON.stringify(p || {}) }); return { status: r.status, h: r.headers, d: await r.json().catch(() => null) }; },
  user: async (t) => fetch(B + '/auth/v1/user', { headers: { Authorization: 'Bearer ' + t } }),
  refresh: async (rt) => fetch(B + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: rt }) })
});

async function main() {
  /* unit: flag unset is inert */
  const inst = require(path.join(LOCAL, 'hardening.js')).install;
  const touched = [];
  const fakeDb = { exec: () => touched.push('exec'), prepare: () => { touched.push('prepare'); return { run() {}, get() {}, all() { return []; } }; } };
  const off = inst({ db: fakeDb, env: {} });
  ok('off: onRequest null', off.onRequest({ method: 'GET', headers: { origin: 'http://evil' }, url: '/' }) === null);
  ok('off: no headers', Object.keys(off.headersFor({ headers: {} }, {})).length === 0);
  ok('off: no rpcs, no db touched', Object.keys(off.rpcs).length === 0 && touched.length === 0);
  ok('off: UNO_HARDEN=0 also inert', inst({ db: fakeDb, env: { UNO_HARDEN: '0' } }).enabled === false);

  const file = patched();
  const A = 18801, Bp = 18802, C = 18803;
  const dbOff = path.join(os.tmpdir(), 'h-off-' + process.pid + '.db'), dbOn = path.join(os.tmpdir(), 'h-on-' + process.pid + '.db'), dbWild = path.join(os.tmpdir(), 'h-wild-' + process.pid + '.db');
  let sOff, sOn, sWild;
  try {
    /* ---- flag unset: server behaves as today ---- */
    sOff = await boot(file, A, dbOff, {});
    let B = 'http://127.0.0.1:' + A, c = J(B);
    let r = await fetch(B + '/rest/v1/products', { method: 'OPTIONS', headers: { Origin: 'http://evil.example' } });
    ok('off: preflight any origin allowed with *', r.status === 200 && r.headers.get('access-control-allow-origin') === '*');
    ok('off: no security headers', !r.headers.get('x-frame-options') && !r.headers.get('x-content-type-options') && !r.headers.get('content-security-policy'));
    let lg = await c.login('cashier@uno.local', 'Cashier123!');
    let x = await c.rpc(lg.access_token, 'session_revoke_all', {});
    ok('off: hardening rpc does not exist', x.status === 404);
    x = await c.rpc(lg.access_token, 'pos_void', { p_number: 'INV-00001', reason: 'x' });
    ok('off: denial answered as before (400 Arabic) with CORS *', x.status === 400 && /صلاحية/.test(x.d.message) && x.h.get('access-control-allow-origin') === '*', x.d);
    ok('off: token still works after "logout"-less usage', (await c.user(lg.access_token)).status === 200);
    sOff.kill(); sOff = null;

    /* ---- flag on, allowlist ---- */
    sOn = await boot(file, Bp, dbOn, { UNO_HARDEN: '1', UNO_ALLOW_ORIGINS: 'https://app.uno.example, http://127.0.0.1:3000/' });
    B = 'http://127.0.0.1:' + Bp; c = J(B);
    r = await fetch(B + '/rest/v1/products', { method: 'OPTIONS', headers: { Origin: 'https://app.uno.example' } });
    ok('on: allowed origin preflight echoes origin + Vary', r.status === 200 && r.headers.get('access-control-allow-origin') === 'https://app.uno.example' && /Origin/.test(r.headers.get('vary') || ''));
    ok('on: trailing slash in allowlist normalised', (await fetch(B + '/x', { method: 'OPTIONS', headers: { Origin: 'http://127.0.0.1:3000' } })).headers.get('access-control-allow-origin') === 'http://127.0.0.1:3000');
    r = await fetch(B + '/rest/v1/products', { method: 'OPTIONS', headers: { Origin: 'http://evil.example' } });
    let body = await r.json();
    ok('on: disallowed origin preflight 403 Arabic, no ACAO', r.status === 403 && !r.headers.get('access-control-allow-origin') && /غير مسموح/.test(body.message), body);
    r = await fetch(B + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { Origin: 'http://evil.example' }, body: '{}' });
    ok('on: disallowed origin real request 403', r.status === 403);
    r = await fetch(B + '/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: 'cashier@uno.local', password: 'Cashier123!' }) });
    ok('on: no Origin (non-browser) still served', r.status === 200);
    ok('on: nosniff + DENY + referrer + CSP + no-store on JSON', r.headers.get('x-content-type-options') === 'nosniff' && r.headers.get('x-frame-options') === 'DENY'
      && r.headers.get('referrer-policy') === 'no-referrer' && /default-src 'none'/.test(r.headers.get('content-security-policy')) && r.headers.get('cache-control') === 'no-store');
    ok('on: same-origin (Origin == Host) allowed', (await fetch(B + '/x', { method: 'OPTIONS', headers: { Origin: B } })).status === 200);

    lg = await c.login('cashier@uno.local', 'Cashier123!');
    const t1 = lg.access_token, rt1 = lg.refresh_token;
    ok('on: login works', !!t1 && !!rt1);
    /* permission denial audit */
    x = await c.rpc(t1, 'pos_void', { p_number: 'INV-00001', reason: 'x' });
    const mg = await c.login('admin@uno.local', 'Admin123!');
    ok('on: denial still Arabic 400', x.status === 400 && /ليس لديك صلاحية/.test(x.d.message), x.d);
    /* revoke */
    x = await c.rpc(t1, 'session_revoke', {});
    ok('on: revoke with nothing -> Arabic error', x.status === 400 && /لا يوجد رمز/.test(x.d.message), x.d);
    x = await c.rpc(t1, 'session_revoke', { access_token: mg.access_token });
    ok('on: cannot revoke another user token', x.status === 400 && /لا يخص/.test(x.d.message), x.d);
    x = await c.rpc(mg.access_token, 'session_revocations_list', {});
    ok('on: revocation list for core user', x.status === 200 && Array.isArray(x.d.tokens));
    x = await c.rpc(t1, 'session_revocations_list', {});
    ok('on: revocation list denied for cashier', x.status === 400 && /صلاحية/.test(x.d.message));
    /* refresh rotates, old refresh dead */
    await wait(1100); /* access tokens are deterministic per second (iat): force a distinct one */
    r = await c.refresh(rt1); const rj = await r.json();
    ok('on: refresh grant rotates', r.status === 200 && rj.refresh_token && rj.refresh_token !== rt1);
    ok('on: old refresh dead', (await c.refresh(rt1)).status === 400);
    const t2 = rj.access_token, rt2 = rj.refresh_token;
    x = await c.rpc(t2, 'session_revoke', { access_token: t2, refresh_token: rt2 });
    ok('on: revoke own access+refresh', x.status === 200 && x.d.revoked === 2, x.d);
    r = await c.user(t2); body = await r.json();
    ok('on: revoked access token -> 401 Arabic', r.status === 401 && /تم إلغاء/.test(body.message), body);
    ok('on: revoked refresh dead', (await c.refresh(rt2)).status === 400);
    ok('on: other token of same user (t1) still valid', (await c.user(t1)).status === 200);
    /* revoke all */
    await wait(1100);
    const lg2 = await c.login('cashier@uno.local', 'Cashier123!');
    x = await c.rpc(lg2.access_token, 'session_revoke_all', {});
    ok('on: revoke_all ok', x.status === 200 && x.d.revoked_all === true, x.d);
    ok('on: revoke_all kills old access tokens', (await c.user(t1)).status === 401 && (await c.user(lg2.access_token)).status === 401);
    ok('on: revoke_all kills refresh tokens', (await c.refresh(lg2.refresh_token)).status === 400);
    x = await c.rpc(mg.access_token, 'session_revoke_all', { user_id: 'u-manager' });
    ok('on: core user can revoke another user', x.status === 200 && x.d.user_id === 'u-manager');
    const lg3 = await c.login('cashier@uno.local', 'Cashier123!');
    /* cashier (no core) cannot revoke others */
    await wait(1100);
    const lg4 = await c.login('cashier@uno.local', 'Cashier123!');
    x = await c.rpc(lg4.access_token, 'session_revoke_all', { user_id: 'u-admin' });
    ok('on: cashier cannot revoke admin', x.status === 400 && /صلاحية/.test(x.d.message), x.d);
    ok('on: fresh login after revoke_all works', (await c.user(lg4.access_token)).status === 200);

    /* restart persistence */
    sOn.kill(); await wait(300);
    sOn = await boot(file, Bp, dbOn, { UNO_HARDEN: '1', UNO_ALLOW_ORIGINS: 'https://app.uno.example' });
    ok('on: revocation survives restart (access)', (await c.user(t2)).status === 401);
    ok('on: revoke_all survives restart', (await c.user(t1)).status === 401);
    ok('on: valid token survives restart', (await c.user(lg4.access_token)).status === 200);
    sOn.kill(); sOn = null;

    /* audit rows via sqlite */
    const { DatabaseSync } = require('node:sqlite');
    const d = new DatabaseSync(dbOn);
    const n = (a) => d.prepare('select count(*) n from audit_log where action=?').get(a).n;
    ok('audit: perm_denied rows written', n('perm_denied') >= 2, n('perm_denied'));
    ok('audit: revoked_token_used rows written', n('revoked_token_used') >= 1);
    ok('audit: session_revoke_all rows written', n('session_revoke_all') >= 2);
    const row = d.prepare("select actor,actor_role,target_ref from audit_log where action='perm_denied' order by id limit 1").get();
    ok('audit: denial carries actor + path', row.actor === 'u-cashier' && /pos_void/.test(row.target_ref), row);
    ok('audit: no raw tokens stored', d.prepare("select count(*) n from hardening_revoked where key_hash like 'eyJ%'").get().n === 0);
    d.close();

    /* ---- flag on, allowlist unset: falls back to * ---- */
    sWild = await boot(file, C, dbWild, { UNO_HARDEN: '1' });
    r = await fetch('http://127.0.0.1:' + C + '/x', { method: 'OPTIONS', headers: { Origin: 'http://anything.example' } });
    ok('on+no allowlist: preflight *', r.status === 200 && r.headers.get('access-control-allow-origin') === '*');
    r = await fetch('http://127.0.0.1:' + C + '/auth/v1/user', { headers: { Origin: 'http://anything.example' } });
    ok('on+no allowlist: * on responses + security headers', r.headers.get('access-control-allow-origin') === '*' && r.headers.get('x-frame-options') === 'DENY');
  } finally {
    for (const s of [sOff, sOn, sWild]) if (s) s.kill();
    if (file.includes('_hard_test_server_')) { try { fs.unlinkSync(file); } catch (e) {} }  /* never delete the real server.js */
    for (const f of [dbOff, dbOn, dbWild]) for (const e of ['', '-wal', '-shm']) try { fs.unlinkSync(f + e); } catch (x) {}
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
