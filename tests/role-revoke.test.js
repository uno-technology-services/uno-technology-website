#!/usr/bin/env node
'use strict';
/* Stopping or changing someone's role has to take effect on the phone in their hand, not when the
   hour-long access token happens to expire. Run: node tests/role-revoke.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
const PORT = 18797, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'revoke-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
let srv;
const start = () => { srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' }); return new Promise((r) => setTimeout(r, 1200)); };
const stop = () => { try { srv.kill(); } catch (e) {} return new Promise((r) => setTimeout(r, 300)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* the test acts as the manager sitting in the staff list */
function setRole(user_id, role, active) {
  const d = new DatabaseSync(DB);
  try {
    for (let i = 0; i < 40; i++) {
      try {
        d.prepare('update admin_roles set role=?, active=? where user_id=?').run(role, active, user_id);
        return;
      } catch (e) { if (!/busy|locked/i.test(e.message)) throw e; }
      const until = Date.now() + 50; while (Date.now() < until) {}
    }
    throw new Error('could not write admin_roles, database busy');
  } finally { d.close(); }
}
function sessionCount(uid) {
  const d = new DatabaseSync(DB);
  try { return d.prepare('select count(*) c from sessions where user_id=?').get(uid).c; } finally { d.close(); }
}
async function login(email, password) {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }) });
  return { s: r.status, d: await r.json() };
}
async function refresh(rt) {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: rt }) });
  return { s: r.status, d: await r.json() };
}
async function rpc(tok, name, p) {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p }) });
  return { s: r.status, d: await r.json() };
}
async function get(tok, q) { const r = await fetch(URL_ + '/rest/v1/' + q, { headers: { Authorization: 'Bearer ' + tok } }); return { s: r.status, d: await r.json().catch(() => null) }; }

(async () => {
  await start();
  try {
    /* ---- 1) baseline: the manager can do a manager-only thing ---- */
    const m = await login('manager@uno.local', 'Manager123!');
    ok('manager signs in', m.s === 200 && !!m.d.access_token, m.d);
    const mtok = m.d.access_token, mrt = m.d.refresh_token;
    const before = await rpc(mtok, 'erp_item_settings_set', { product_id: 'p-water', min: 5 });
    ok('manager may change item settings', before.s === 200, before);

    /* ---- 2) the manager is stopped in the staff list ---- */
    setRole('u-manager', 'manager', 0);
    const afterStop = await rpc(mtok, 'erp_item_settings_set', { product_id: 'p-water', min: 6 });
    ok('stopped account: old access token is refused at once', afterStop.s === 401, afterStop);
    const readStop = await get(mtok, 'products?select=id&limit=1');
    ok('stopped account: even reading is refused', readStop.s === 401, readStop);
    const loginStop = await login('manager@uno.local', 'Manager123!');
    ok('stopped account: signing in again is refused with a readable reason', loginStop.s === 403 && /موقوف/.test(loginStop.d.error_description || ''), loginStop);
    const refreshStop = await refresh(mrt);
    ok('stopped account: the stored refresh token is refused', refreshStop.s === 403, refreshStop);
    ok('stopped account: their sessions are cleared', sessionCount('u-manager') === 0, sessionCount('u-manager'));

    /* ---- 3) nobody else is affected ---- */
    const c = await login('cashier@uno.local', 'Cashier123!');
    ok('the cashier still signs in', c.s === 200 && !!c.d.access_token, c.d);
    const ctok = c.d.access_token;
    const shift = await rpc(ctok, 'pos_shift_open', { cash: 300, idem: 'rv-shift' });
    ok('the cashier still opens a shift', shift.s === 200, shift);
    const cManagerOnly = await rpc(ctok, 'erp_item_settings_set', { product_id: 'p-water', min: 5 });
    ok('the cashier still cannot touch item settings', cManagerOnly.s === 400, cManagerOnly);

    /* ---- 4) letting them back in works at once ---- */
    setRole('u-manager', 'manager', 1);
    const back = await login('manager@uno.local', 'Manager123!');
    ok('reinstated account signs in again', back.s === 200 && !!back.d.access_token, back.d);
    const mtok2 = back.d.access_token;
    const backRpc = await rpc(mtok2, 'erp_item_settings_set', { product_id: 'p-water', min: 7 });
    ok('reinstated account has their rights back', backRpc.s === 200, backRpc);

    /* ---- 5) demotion takes effect on the live session ---- */
    setRole('u-manager', 'cashier', 1);
    const demoted = await rpc(mtok2, 'erp_item_settings_set', { product_id: 'p-water', min: 8 });
    ok('demoted manager loses the manager-only action without signing out', demoted.s === 400 && /صلاحية/.test(demoted.d.message || ''), demoted);
    const mShift = await rpc(mtok2, 'pos_shift_open', { cash: 100, idem: 'rv-m-shift' });
    ok('demoted manager opens their own shift', mShift.s === 200, mShift);
    const price = (await get(mtok2, 'products?select=price&id=eq.p-water')).d[0].price;
    const stillSells = await rpc(mtok2, 'pos_sale', { idem: 'rv-sell-1', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 1, unit_price: price }], payments: [{ method: 'cash', amount: price }] });
    ok('demoted manager keeps what a cashier may do', stillSells.s === 200, stillSells);

    /* ---- 6) promotion also takes effect on the live session ---- */
    setRole('u-manager', 'manager', 1);
    const promoted = await rpc(mtok2, 'erp_item_settings_set', { product_id: 'p-water', min: 9 });
    ok('promotion works on the same session, no sign-out needed', promoted.s === 200, promoted);

    /* ---- 7) a stopped cashier cannot sell with the token already in their hand ---- */
    setRole('u-cashier', 'cashier', 0);
    const stoppedSale = await rpc(ctok, 'pos_sale', { idem: 'rv-sell-2', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 1, unit_price: price }], payments: [{ method: 'cash', amount: price }] });
    ok('stopped cashier: the sale in flight is refused', stoppedSale.s === 401, stoppedSale);
    const docs = await get(mtok2, 'core_sales_docs?select=number&idem_key=eq.rv-sell-2');
    ok('stopped cashier: nothing was booked', Array.isArray(docs.d) && docs.d.length === 0, docs.d);

    /* ---- 8) the audit trail kept who did what while they were allowed ---- */
    const ad = new DatabaseSync(DB);
    let audit = [];
    try { audit = ad.prepare('select action, actor, actor_role from audit_log order by rowid desc limit 20').all(); } finally { ad.close(); }
    ok('the audit trail names who sold and in what role', audit.some((r) => r.action === 'pos_sale' && r.actor === 'u-manager' && r.actor_role), audit);
    ok('the refused attempt after the stop is in the audit trail', audit.some((r) => r.action === 'perm_denied' || r.action === 'auth_refused'), audit);
  } catch (e) {
    fail++; console.log('FAIL suite threw', e && e.message);
  }
  await stop();
  try { fs.unlinkSync(DB); } catch (e) {}
  console.log('\n== role revoke: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
