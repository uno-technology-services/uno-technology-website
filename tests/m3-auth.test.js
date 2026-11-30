#!/usr/bin/env node
'use strict';
/* M3 auth tests against the LOCAL backend only (spawns it on 127.0.0.1:18787 with a temp db). */
const { spawn } = require('child_process'); const vm = require('vm'); const fs = require('fs'); const path = require('path'); const os = require('os');
const PORT = 18787, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'm3-' + process.pid + '.db');
const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'cloud.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x === undefined ? '' : JSON.stringify(x)); } };
const mem = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, _m: m }; };
function client(storage, fetchImpl, events) {
  const listeners = {};
  const G = { UNO_CFG: { url: URL_, key: 'local' }, localStorage: storage, fetch: fetchImpl || fetch, navigator: {}, Date, Math, JSON, Promise, Error, setTimeout,
    addEventListener: (t, f) => { listeners[t] = f; }, console };
  G.window = G; G.globalThis = G; G.module = undefined;
  vm.runInNewContext(src.replace(/typeof window!=="undefined"\?window:globalThis/, 'window'), Object.assign(G, { fetch: fetchImpl || fetch }));
  G.CLOUD.onChange((t, d) => events && events.push([t, d && d.reason]));
  G._fire = (ev) => listeners.storage && listeners.storage(ev);
  return G;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function rej(p) { try { await p; return null; } catch (e) { return e; } }
async function main() {
  const srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(URL_ + '/x'); break; } catch (e) { await wait(100); } }
  try {
    const st = mem(), ev = [], A = client(st, null, ev), C = A.CLOUD;
    ok('no session at start', !C.loggedIn() && (await rej(C.token())).code === 'NO_SESSION');
    await C.login(' Cashier@UNO.local ', 'Cashier123!');
    ok('login ok (email trimmed/lowercased)', C.loggedIn() && C.email() === 'cashier@uno.local' && !!C.uid());
    ok('no password stored', !JSON.stringify(st._m).includes('Cashier123'));
    ok('session persists across reload', client(st).CLOUD.loggedIn());
    const u = await C.check(); ok('check() returns user', u.email === 'cashier@uno.local');

    // wrong password and lockout
    const B = client(mem()).CLOUD; let last;
    for (let i = 1; i <= 4; i++) last = await rej(B.login('manager@uno.local', 'nope'));
    ok('bad password code + remaining counter', last.code === 'BAD_CREDENTIALS' && last.remaining === 1, last);
    last = await rej(B.login('manager@uno.local', 'nope'));
    ok('5th failure locks', last.code === 'LOCKED' && last.seconds > 0, last);
    last = await rej(B.login('manager@uno.local', 'Manager123!'));
    ok('correct password refused while locked', last.code === 'LOCKED');
    ok('other account unaffected by lock', !(await rej(client(mem()).CLOUD.login('admin@uno.local', 'Admin123!'))));
    // persistence of lock across reload
    const st2 = mem(); const D = client(st2).CLOUD; for (let i = 0; i < 5; i++) await rej(D.login('manager@uno.local', 'x'));
    ok('lock survives reload', (await rej(client(st2).CLOUD.login('manager@uno.local', 'Manager123!'))).code === 'LOCKED');
    // lock expiry
    const lk = JSON.parse(st2._m.uno_lock); lk['manager@uno.local'].until = Date.now() / 1000 - 1; st2.setItem('uno_lock', JSON.stringify(lk));
    ok('lock expires, good password signs in', !(await rej(client(st2).CLOUD.login('manager@uno.local', 'Manager123!'))));
    ok('lock cleared after success', client(st2).CLOUD.lockState('manager@uno.local').fails === 0);
    // second lockout is longer
    const st3 = mem(); const E = client(st3).CLOUD; for (let i = 0; i < 5; i++) await rej(E.login('admin@uno.local', 'x'));
    const l1 = E.lockState('admin@uno.local').seconds; const o = JSON.parse(st3._m.uno_lock); o['admin@uno.local'].until = 1; st3.setItem('uno_lock', JSON.stringify(o));
    for (let i = 0; i < 5; i++) await rej(client(st3).CLOUD.login('admin@uno.local', 'x'));
    ok('repeat lockout escalates', client(st3).CLOUD.lockState('admin@uno.local').seconds > l1);

    // refresh: expired access token, single flight
    let refreshes = 0; const counting = (u, o) => { if (String(u).includes('grant_type=refresh_token')) refreshes++; return fetch(u, o); };
    const st4 = mem(), F = client(st4, counting).CLOUD; await F.login('cashier@uno.local', 'Cashier123!');
    const s4 = JSON.parse(st4._m.uno_sess); s4.expires_at = 0; st4.setItem('uno_sess', JSON.stringify(s4));
    const F2 = client(st4, counting).CLOUD; const [t1, t2, t3] = await Promise.all([F2.token(), F2.token(), F2.token()]);
    ok('3 concurrent callers share one refresh', refreshes === 1 && t1 === t2 && t2 === t3 && F2.expiresIn() > 3000, { refreshes });
    ok('refreshed token works', (await F2.check()).email === 'cashier@uno.local');

    // offline during refresh keeps session
    const st5 = mem(); const G5 = client(st5); await G5.CLOUD.login('cashier@uno.local', 'Cashier123!');
    const s5 = JSON.parse(st5._m.uno_sess); s5.expires_at = 0; st5.setItem('uno_sess', JSON.stringify(s5));
    const evs = []; const down = client(st5, () => Promise.reject(new TypeError('fetch failed')), evs);
    const e5 = await rej(down.CLOUD.token());
    ok('offline refresh -> NETWORK, session kept, no lost event', e5.code === 'NETWORK' && down.CLOUD.loggedIn() && !evs.length, [e5.code, evs]);
    const e5b = await rej(client(mem(), () => Promise.reject(new TypeError('x'))).CLOUD.login('a@b.c', 'x'));
    ok('offline login -> NETWORK and does NOT count as a failed attempt', e5b.code === 'NETWORK');
    const stN = mem(), cn = client(stN, () => Promise.reject(new TypeError('x'))).CLOUD; for (let i = 0; i < 7; i++) await rej(cn.login('a@b.c', 'x'));
    ok('7 offline attempts never lock', !cn.lockState('a@b.c').locked);
    const e5c = await rej(client(st5, () => Promise.resolve(new Response('boom', { status: 503 })), []).CLOUD.token());
    ok('server 5xx on refresh is treated as outage, session kept', e5c.code === 'NETWORK' && !!st5._m.uno_sess);

    // revoked/invalid refresh token
    const st6 = mem(), ev6 = [], G6 = client(st6, null, ev6); await G6.CLOUD.login('cashier@uno.local', 'Cashier123!');
    const s6 = JSON.parse(st6._m.uno_sess); s6.expires_at = 0; s6.refresh_token = 'bogus'; st6.setItem('uno_sess', JSON.stringify(s6));
    const G6b = client(st6, null, ev6); const e6 = await rej(G6b.CLOUD.token());
    ok('invalid refresh token -> SESSION_EXPIRED, cleared, lost event', e6.code === 'SESSION_EXPIRED' && !G6b.CLOUD.loggedIn() && !st6._m.uno_sess && ev6.some((x) => x[0] === 'lost' && x[1] === 'expired'), ev6);

    // tampered access token: 401 -> check() forces refresh and recovers
    const st7 = mem(), G7 = client(st7); await G7.CLOUD.login('cashier@uno.local', 'Cashier123!');
    const s7 = JSON.parse(st7._m.uno_sess); s7.access_token = s7.access_token.slice(0, -3) + 'abc'; st7.setItem('uno_sess', JSON.stringify(s7));
    const G7b = client(st7); ok('forged/invalid access token recovers via refresh in check()', (await G7b.CLOUD.check()).email === 'cashier@uno.local');
    const r401 = await fetch(URL_ + '/rest/v1/products?limit=1', { headers: { Authorization: 'Bearer x.y.z' } }); ok('server rejects garbage bearer with 401', r401.status === 401);
    const rNo = await fetch(URL_ + '/rest/v1/products?limit=1'); ok('server rejects missing bearer with 401', rNo.status === 401);

    // logout + cross-tab + user switch
    const st8 = mem(), ev8 = [], G8 = client(st8, null, ev8); await G8.CLOUD.login('cashier@uno.local', 'Cashier123!'); G8.CLOUD.setProfile({ role: 'cashier' });
    ok('profile cached for offline start', G8.CLOUD.profile().role === 'cashier');
    G8.CLOUD.logout(); ok('logout clears session + profile + emits lost', !G8.CLOUD.loggedIn() && !st8._m.uno_sess && !st8._m.uno_prof && ev8.some((x) => x[0] === 'lost'));
    ok('token() after logout is refused', (await rej(G8.CLOUD.token())).code === 'NO_SESSION');
    await G8.CLOUD.login('manager@uno.local', 'Manager123!'); G8.CLOUD.setProfile({ role: 'manager' });
    await G8.CLOUD.login('cashier@uno.local', 'Cashier123!'); ok('switching user drops the previous user profile', G8.CLOUD.profile() === null);
    const st9 = mem(), ev9 = [], G9 = client(st9, null, ev9); await G9.CLOUD.login('cashier@uno.local', 'Cashier123!');
    delete st9._m.uno_sess; G9._fire({ key: 'uno_sess' });
    ok('sign-out in another tab signs this tab out', !G9.CLOUD.loggedIn() && ev9.some((x) => x[1] === 'signed_out_elsewhere'));

    // roles + manager PIN against server
    const tok = async (e, p) => (await (await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
    const rpc = async (t, n, p) => { const r = await fetch(URL_ + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p }) }); return { s: r.status, d: await r.json() }; };
    const ct = await tok('cashier@uno.local', 'Cashier123!'), mt = await tok('manager@uno.local', 'Manager123!');
    const roles = async (t) => (await (await fetch(URL_ + '/rest/v1/admin_roles?select=role&user_id=eq.u-manager', { headers: { Authorization: 'Bearer ' + t } })).json());
    ok('manager role readable as manager', (await roles(mt))[0] && (await roles(mt))[0].role === 'manager');
    let r = await rpc(ct, 'verify_manager_pin', { p_pin: '0000' }); ok('wrong PIN rejected', r.s === 400 && /غير صحيح/.test(r.d.message));
    r = await rpc(ct, 'verify_manager_pin', { p_pin: '' }); ok('empty PIN rejected', r.s === 400);
    r = await rpc(ct, 'verify_manager_pin', { p_pin: '1234' }); ok('right PIN gives a token', r.s === 200 && !!r.d.token && r.d.expires_in === 300);
    for (let i = 0; i < 5; i++) await rpc(mt, 'verify_manager_pin', { p_pin: '9999' });
    r = await rpc(mt, 'verify_manager_pin', { p_pin: '1234' }); ok('PIN rate limit blocks even the right PIN after 5 wrong', r.s === 400 && /محاولات كثيرة/.test(r.d.message), r);
    r = await rpc(ct, 'pos_sale', { idem: 'm3-x', items: [{ description: 'x', qty: 1, unit_price: 1, discount: 0 }], payments: [{ method: 'cash', amount: 1 }], manager_token: 'not-a-token', discount: 0 });
    ok('invalid manager token is not a free pass (sale without needing approval still ok or refused, never 500)', r.s !== 500, r);
    r = await rpc(ct, 'pos_sale', { idem: 'm3-y', items: [{ description: 'x', qty: 1, unit_price: 100, discount: 50 }], payments: [{ method: 'cash', amount: 100 }], manager_token: 'forged', discount: 0 });
    ok('discount above cashier cap with a forged manager token is refused', r.s === 400, r);

    /* a stopped account: the phone in their hand stops working, and the screen says why */
    const { DatabaseSync } = require('node:sqlite');
    const setActive = (uid, v) => { const d = new DatabaseSync(DB); try { d.prepare('update admin_roles set active=? where user_id=?').run(v, uid); } finally { d.close(); } };
    const stS = mem(), evS = [], GS = client(stS, null, evS);
    await GS.CLOUD.login('tech@uno.local', 'Tech123!');
    ok('technician signs in', GS.CLOUD.loggedIn());
    setActive('u-tech', 0);
    const stopLogin = await rej(client(mem()).CLOUD.login('tech@uno.local', 'Tech123!'));
    ok('stopped account: sign-in says the account is stopped, not a wrong password', stopLogin && stopLogin.code === 'ACCOUNT_DISABLED' && /موقوف/.test(stopLogin.ar || ''), stopLogin);
    const stopAgain = await rej(client(mem()).CLOUD.login('tech@uno.local', 'Tech123!'));
    ok('stopped account: repeated tries never turn into a lockout message', stopAgain.code === 'ACCOUNT_DISABLED', stopAgain);
    stS._m.uno_sess = JSON.stringify(Object.assign(JSON.parse(stS._m.uno_sess), { expires_at: 0 }));
    const GS2 = client(stS, null, evS);
    const stopCheck = await rej(GS2.CLOUD.check());
    ok('stopped account: the live session ends with its own reason', stopCheck && stopCheck.code === 'ACCOUNT_DISABLED' && !GS2.CLOUD.loggedIn() && evS.some((x) => x[1] === 'account_disabled'), { stopCheck, ev: evS });
    setActive('u-tech', 1);
    const backTech = await rej(client(mem()).CLOUD.login('tech@uno.local', 'Tech123!'));
    ok('reinstated technician signs in again', !backTech);
  } finally { srv.kill(); for (const x of ['', '-shm', '-wal']) try { fs.unlinkSync(DB + x); } catch (e) {} }
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
