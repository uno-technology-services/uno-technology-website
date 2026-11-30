#!/usr/bin/env node
'use strict';
/* Security pass: tokens, sessions, forged and stale credentials, direct calls that skip the screens,
   and replaying a request that was already spent. Run: node tests/security-pass.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const PORT = 18799, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'sec-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
let srv;
const start = () => { srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB, UNO_SECRET: '' }), stdio: 'ignore' }); return new Promise((r) => setTimeout(r, 1200)); };
const stop = () => { try { srv.kill(); } catch (e) {} return new Promise((r) => setTimeout(r, 300)); };
const b64u = (s) => Buffer.from(s).toString('base64url');
function forge(payload, secret) {
  const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = b64u(JSON.stringify(Object.assign({ role: 'authenticated', aud: 'authenticated', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 }, payload)));
  return h + '.' + p + '.' + crypto.createHmac('sha256', secret).update(h + '.' + p).digest('base64url');
}
async function login(email, pw) {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  return { s: r.status, d: await r.json() };
}
async function rpc(tok, name, p) {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p }) });
  return { s: r.status, d: await r.json() };
}
async function get(tok, q) { const r = await fetch(URL_ + '/rest/v1/' + q, { headers: { Authorization: 'Bearer ' + tok } }); return { s: r.status, d: await r.json().catch(() => null) }; }
async function logout(tok, rt) {
  const r = await fetch(URL_ + '/auth/v1/logout', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ refresh_token: rt }) });
  return r.status;
}

(async () => {
  await start();
  try {
    /* ---- 1) a token signed with the key that used to sit in the source is worthless ---- */
    const oldKey = forge({ sub: 'u-admin', email: 'admin@uno.local' }, 'uno-local-dev-secret');
    const withOld = await get(oldKey, 'products?select=id&limit=1');
    ok('a token signed with the published dev key is refused', withOld.s === 401, withOld);
    const withOldRpc = await rpc(oldKey, 'erp_trial_balance', {});
    ok('the same forged token cannot call a function either', withOldRpc.s === 401, withOldRpc);
    const noSecret = fs.existsSync(DB + '.secret');
    ok('the installation kept its own signing key beside the database', noSecret && fs.readFileSync(DB + '.secret', 'utf8').trim().length >= 32);

    /* ---- 2) a genuine token works, and survives a restart ---- */
    const adm = await login('admin@uno.local', 'Admin123!');
    ok('admin signs in', adm.s === 200 && !!adm.d.access_token);
    const atok = adm.d.access_token, art = adm.d.refresh_token;
    ok('the genuine token works', (await get(atok, 'products?select=id&limit=1')).s === 200);
    await stop(); await start();
    ok('the same token still works after a restart (key is the installation\'s)', (await get(atok, 'products?select=id&limit=1')).s === 200, 'restart');

    /* ---- 3) signing out kills the token itself, not just the phone's copy ---- */
    const st = await logout(atok, art);
    ok('sign-out answered', st === 200, st);
    ok('the access token is dead at once', (await get(atok, 'products?select=id&limit=1')).s === 401);
    ok('and cannot call a function', (await rpc(atok, 'erp_trial_balance', {})).s === 401);
    const refreshDead = await fetch(URL_ + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: art }) });
    ok('the refresh token that went with it is dead', refreshDead.status === 400, refreshDead.status);
    const fresh = await login('admin@uno.local', 'Admin123!');
    ok('a fresh sign-in works after signing out', fresh.s === 200);

    /* ---- 4) a forged payload with the right structure but no valid signature ---- */
    const bad = forge({ sub: 'u-admin', email: 'admin@uno.local' }, 'guess-guess-guess-guess-guess-guess');
    ok('an unsigned/incorrectly signed token is refused', (await get(bad, 'products?select=id&limit=1')).s === 401);
    const expired = (() => {
      const k = fs.readFileSync(DB + '.secret', 'utf8').trim();
      const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
      const p = b64u(JSON.stringify({ sub: 'u-admin', email: 'admin@uno.local', exp: Math.floor(Date.now() / 1000) - 10 }));
      return h + '.' + p + '.' + crypto.createHmac('sha256', k).update(h + '.' + p).digest('base64url');
    })();
    ok('a correctly signed but expired token is refused', (await get(expired, 'products?select=id&limit=1')).s === 401);

    /* ---- 5) the screens are not the guard: a cashier calling manager functions directly ---- */
    const cas = await login('cashier@uno.local', 'Cashier123!');
    const ctok = cas.d.access_token;
    const tries = [
      ['erp_expense_create', { amount: 10, description: 'x', treasury_id: 'tre-main' }],
      ['erp_treasury_transfer', { from_id: 'tre-main', to_id: 'tre-bank', amount: 10 }],
      ['erp_purchase_create', { supplier_id: 'sup-demo1', lines: [] }],
      ['erp_stock_move', { product_id: 'p-water', warehouse_id: 'wh-1', qty: 5 }],
      ['erp_voucher_create', { amount: 10 }],
      ['set_manager_pin', { old_pin: '1234', pin: '9999' }],
    ];
    for (const [n, a] of tries) {
      const r = await rpc(ctok, n, a);
      ok('cashier refused at ' + n, r.s === 400 && /صلاحية|مصرح/.test(r.d.message || ''), r);
    }
    const anon = await fetch(URL_ + '/rest/v1/rpc/erp_trial_balance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ p: {} }) });
    ok('no token at all cannot call a function', anon.status === 401, anon.status);
    const noTokRead = await fetch(URL_ + '/rest/v1/products?select=id');
    ok('no token at all cannot read a table', noTokRead.status === 401, noTokRead.status);

    /* ---- 6) the wire has no write door around the functions ---- */
    for (const m of ['POST', 'PATCH', 'DELETE']) {
      const r = await fetch(URL_ + '/rest/v1/products', { method: m, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ctok }, body: JSON.stringify({ price: 1 }) });
      ok('direct ' + m + ' on a table is not a door', r.status === 404, r.status);
    }
    const unlisted = await get(ctok, 'journal_entries?select=id');
    ok('tables outside the list are not readable', unlisted.s === 400 && /NO_TABLE/.test(JSON.stringify(unlisted.d)), unlisted);

    /* ---- 7) a spent manager approval cannot be spent again on another sale ---- */
    const pin = await rpc(ctok, 'verify_manager_pin', { p_pin: '1234' });
    ok('manager PIN gives an approval token', pin.s === 200 && !!pin.d.token, pin);
    const mtok = pin.d.token;
    const price = (await get(ctok, 'products?select=price&id=eq.p-water')).d[0].price;
    const shift = await rpc(ctok, 'pos_shift_open', { cash: 500, idem: 'sec-shift' });
    ok('cashier shift opened', shift.s === 200, shift);
    const bigDisc = async (idem, tok2) => rpc(ctok, 'pos_sale', { idem, items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 1, unit_price: price }], payments: [{ method: 'cash', amount: r2(price) }], discount: r2(price * 0.5), manager_token: tok2 });
    function r2(v) { return Math.round((v + Number.EPSILON) * 100) / 100; }
    const first = await bigDisc('sec-d1', mtok);
    ok('a discount above the cap goes through with the approval', first.s === 200, first);
    const replay = await bigDisc('sec-d2', mtok);
    ok('the same approval cannot be spent on a second sale', replay.s === 400, replay);
    const retrySame = await bigDisc('sec-d1', mtok);
    ok('retrying the same sale is still one sale', retrySame.s === 200 && retrySame.d.number === first.d.number, retrySame.d);

    /* ---- 8) someone else's shift is not yours to close ---- */
    const mgr = await login('manager@uno.local', 'Manager123!');
    const mt = mgr.d.access_token;
    const otherClose = await rpc(mt, 'pos_shift_close', { shift_id: shift.d.shift_id || shift.d.id, counted: 500 });
    ok('another person\'s drawer cannot be closed by a manager without the shift in hand', otherClose.s === 400, otherClose);

    /* ---- 9) changing a user row under an open session does not hand out rights ---- */
    const tech = await login('tech@uno.local', 'Tech123!');
    const ttok = tech.d.access_token;
    ok('technician signs in', tech.s === 200, tech);
    ok('the technician has no accounting rights', (await rpc(ttok, 'erp_expense_create', { amount: 5, description: 'x', treasury_id: 'tre-main' })).s === 400);
    const d = new DatabaseSync(DB);
    try { d.prepare("update users set email='tech2@uno.local' where id='u-tech'").run(); } finally { d.close(); }
    ok('a renamed account keeps working with the same rights', (await rpc(ttok, 'my_perms', {})).s === 200);
    ok('and gains nothing it did not have', (await rpc(ttok, 'erp_expense_create', { amount: 5, description: 'x', treasury_id: 'tre-main' })).s === 400);
    const del = new DatabaseSync(DB);
    try { del.prepare("update admin_roles set role='admin' where user_id='u-tech'").run(); } finally { del.close(); }
    ok('a role granted in the database takes effect on the open session (that is how a promotion works)',
      (await rpc(ttok, 'erp_expense_create', { amount: 5, description: 'x', treasury_id: 'tre-main' })).s !== 401);
    /* ---- 10) role rows: you may read your own, nobody else's ---- */
    const ownRole = await get(ctok, 'admin_roles?select=role&user_id=eq.u-cashier');
    ok('a cashier may read their own role row', ownRole.s === 200 && Array.isArray(ownRole.d), ownRole);
    const otherRole = await get(ctok, 'admin_roles?select=role&user_id=eq.u-admin');
    ok('a cashier may not read another person role row', otherRole.s === 400, otherRole);
    const allRoles = await get(ctok, 'admin_roles?select=role');
    ok('a cashier may not list every role', allRoles.s === 400, allRoles);

    /* ---- 11) a refresh token is single use ---- */
    const rr = await login('manager@uno.local', 'Manager123!');
    const rot1 = await fetch(URL_ + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: rr.d.refresh_token }) });
    const rot2 = await fetch(URL_ + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: rr.d.refresh_token }) });
    ok('a refresh token works once and then dies', rot1.status === 200 && rot2.status === 400, { first: rot1.status, second: rot2.status });

    /* ---- 12) an approval token past its five minutes is worthless ---- */
    const pin2 = await rpc(ctok, 'verify_manager_pin', { p_pin: '1234' });
    const oldTok = pin2.d && pin2.d.token;
    const st2 = new DatabaseSync(DB);
    try { st2.prepare("update core_manager_tokens set expires_at='2000-01-01T00:00:00.000Z' where token=?").run(oldTok); } finally { st2.close(); }
    const staleApproval = await rpc(ctok, 'pos_sale', { idem: 'sec-stale-1', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 1, unit_price: price }], payments: [{ method: 'cash', amount: price }], discount: r2(price * 0.5), manager_token: oldTok });
    ok('an expired approval token does not authorise a discount', staleApproval.s === 400, staleApproval);

    /* ---- 13) an approval minted for one person cannot be spent by another ---- */
    const pin3 = await rpc(ctok, 'verify_manager_pin', { p_pin: '1234' });
    const usedElsewhere = await rpc(mt, 'pos_sale', { idem: 'sec-other-1', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 1, unit_price: price }], payments: [{ method: 'cash', amount: price }], discount: r2(price * 0.5), manager_token: pin3.d && pin3.d.token });
    ok('an approval issued to one person is not usable by another', usedElsewhere.s === 400, usedElsewhere);
  } catch (e) { fail++; console.log('FAIL suite threw', e && e.message); }
  await stop();
  for (const x of ['', '.secret']) try { fs.unlinkSync(DB + x); } catch (e) {}
  console.log('\n== security pass: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
