#!/usr/bin/env node
'use strict';
/* Offline sales review and the greeting. The tile "مبيعات أوفلاين" on the staff home called pos_offline_review, and
   the till reported to pos_offline_report; neither existed locally, so the page showed an error and no report was kept.
   The session also dropped the person's name, so the home greeted "admin".
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/offline-review.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright'); const serve = require('./serve');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ofr-')), PORT = 19102, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 'shop.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' }); await sleep(2400);
  const login = async (e, p) => (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json());
  const rpc = async (t, n, p) => { const r = await fetch(API + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) }); let d = null; try { d = await r.json(); } catch (e) {} return { s: r.status, d }; };
  try {
    const adm = await login('admin@uno.local', 'Admin123!'), cash = await login('cashier@uno.local', 'Cashier123!');
    ok('the session carries the person\'s name', adm.user.user_metadata && adm.user.user_metadata.full_name === 'المدير العام', adm.user);
    const me = await (await fetch(API + '/auth/v1/user', { headers: { Authorization: 'Bearer ' + adm.access_token } })).json();
    ok('/auth/v1/user carries it too', me.user_metadata && me.user_metadata.full_name === 'المدير العام', me);
    await rpc(cash.access_token, 'pos_shift_open', { cash: 100, idem: 'ofr-sh' });
    const rep = (idem, status, extra) => rpc(cash.access_token, 'pos_offline_report', Object.assign({ idem, offline_no: 'OFF-D1-' + idem, queued_at: new Date().toISOString(), total: 76, device_id: 'D1', status }, extra || {}));
    ok('the till can report a queued sale', (await rep('o1', 'pending')).s === 200);
    ok('a replayed report is harmless', (await rep('o1', 'pending')).s === 200);
    await rep('o2', 'pending'); await rep('o2', 'failed', { error: 'CODE:STOCK: الكمية مش كفاية' });
    await rpc(cash.access_token, 'pos_sale', { idem: 'o3', items: [{ product_id: 'p-rice', warehouse_id: 'wh-1', description: 'أرز', qty: 2, unit_price: 38 }], payments: [{ method: 'cash', amount: 100 }] });
    await rep('o3', 'pending'); await rep('o3', 'synced'); await rep('o3', 'pending');
    const list = (await rpc(adm.access_token, 'pos_offline_review', {})).d || [];
    const by = Object.fromEntries(list.map((r) => [r.idem, r]));
    ok('review lists all three, failed first', list.length === 3 && list[0].idem === 'o2' && list[0].status === 'failed', list.map((r) => r.idem + ':' + r.status));
    ok('a failed sale keeps its error text', by.o2 && /الكمية/.test(by.o2.error || ''), by.o2);
    ok('a synced sale is not moved back to pending by a late report', by.o3 && by.o3.status === 'synced', by.o3);
    ok('a synced sale shows its real document number', by.o3 && /^INV-/.test(by.o3.doc_number || ''), by.o3);
    ok('a pending sale has no document number yet', by.o1 && by.o1.doc_number == null && by.o1.status === 'pending', by.o1);
    ok('a cashier cannot read the review list', (await rpc(cash.access_token, 'pos_offline_review', {})).s !== 200);
    ok('a report with no key is refused', (await rpc(cash.access_token, 'pos_offline_report', { status: 'pending' })).s !== 200);
    // pages
    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); const b = await chromium.launch();
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG', isMobile: true, hasTouch: true });
    await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_sa_onb', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3500, email: adm.user.email, uid: adm.user.id, signed_at: Date.now(), user: adm.user });
    const pg = await ctx.newPage(); await pg.goto('http://127.0.0.1:' + stat.port + '/app.html', { waitUntil: 'load' }); await pg.waitForTimeout(3000);
    const h1 = await pg.evaluate(() => (document.querySelector('.hero h1') || {}).textContent);
    ok('the home greets by name', /المدير العام/.test(h1 || '') && !/admin/.test(h1 || ''), h1);
    await pg.screenshot({ path: '/downloads/ui-shots/staff-greeting-mobile.png' });
    await pg.goto('http://127.0.0.1:' + stat.port + '/app.html#offline', { waitUntil: 'load' }); await pg.waitForTimeout(3000);
    const txt = await pg.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
    ok('the page shows the error without its CODE: prefix', /الكمية مش كفاية/.test(txt) && !/CODE:/.test(txt), txt.slice(0, 200));
    ok('the offline page lists the sales and counts the failed one', /OFF-D1-o2/.test(txt) && /OFF-D1-o3/.test(txt) && /INV-/.test(txt), txt.slice(0, 300));
    await pg.screenshot({ path: '/downloads/ui-shots/staff-offline-mobile.png' });
    await b.close();
  } finally { srv.kill(); }
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
