#!/usr/bin/env node
'use strict';
/* What the backup screen actually says, in the states a shop hits: healthy, stale, mirror that did not take the
   copy, and a copy that was just verified. A screen that shows a green chip while the last backup is three days
   old is worse than no screen, so the words and the colours are asserted, not just the RPC.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/backup-screen-ui.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bksui-'));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const login = async (port, e, p) => (await (await fetch('http://127.0.0.1:' + port + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;

async function boot(db, env, port) {
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(port), UNO_DB: db }, env || {}), stdio: 'ignore' });
  const t0 = Date.now();
  while (Date.now() - t0 < 15000) { try { const r = await fetch('http://127.0.0.1:' + port + '/rest/v1/'); if (r.status) break; } catch (e) {} await sleep(200); }
  await sleep(400);
  return srv;
}

(async () => {
  let srvA = null, srvB = null, browser = null;
  try {
    /* ---------- A: healthy shop, mirror that is actually a file ---------- */
    const dbA = path.join(TMP, 'a', 'shop.db'), badMirror = path.join(TMP, 'mirror-is-a-file');
    fs.mkdirSync(path.join(TMP, 'a'), { recursive: true });
    fs.writeFileSync(badMirror, 'not a folder');
    /* a slow cadence on purpose: with backups landing every second the newest copy moves under the test, and what
       is being proved here is what the screen says about a stable newest copy */
    srvA = await boot(dbA, { UNO_BACKUP_EVERY_MINUTES: '30', UNO_BACKUP_MIRROR: badMirror, UNO_BACKUP_KEEP: '5' }, 18981);
    const dirA = path.join(TMP, 'a', 'backups');
    const t0 = Date.now();
    while (Date.now() - t0 < 15000) { try { if (fs.readdirSync(dirA).some((f) => /\.db$/.test(f))) break; } catch (e) {} await sleep(200); }

    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"http://127.0.0.1:18981"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
    const sess = await (await fetch('http://127.0.0.1:18981/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    browser = await chromium.launch();

    const open = async (w, h, mobile) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
      await ctx.addInitScript((s) => { try { localStorage.setItem('uno_sess', JSON.stringify(s)); } catch (e) {} }, { access_token: sess.access_token, refresh_token: sess.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3500, email: sess.user.email, uid: sess.user.id, signed_at: Date.now() });
      const p = await ctx.newPage();
      await p.goto('http://127.0.0.1:' + stat.port + '/settings.html', { waitUntil: 'load' });
      await p.waitForTimeout(2200);
      return { ctx, p };
    };
    const read = (p) => p.evaluate(() => ({
      chip: document.getElementById('stateChip').textContent.trim(),
      chipCls: document.getElementById('stateChip').className,
      age: document.getElementById('bkAge').textContent.trim(),
      count: document.getElementById('bkCount').textContent.trim(),
      every: document.getElementById('bkEvery').textContent.trim(),
      keep: document.getElementById('bkKeep').textContent.trim(),
      mirror: document.getElementById('bkMirror').textContent.replace(/\s+/g, ' ').trim(),
      mirrorIsolated: !!document.querySelector('#bkMirror bdi[dir=ltr]'),
      checkChip: document.getElementById('checkChip').textContent.trim(),
      checkChipCls: document.getElementById('checkChip').className,
      checked: document.getElementById('bkChecked').textContent.trim(),
      hint: document.getElementById('bkHint').textContent.replace(/\s+/g, ' ').trim(),
      rows: [...document.querySelectorAll('#bkList .bk-row')].map((r) => ({ cls: r.className, text: r.textContent.replace(/\s+/g, ' ').trim() }))
    }));

    for (const [mode, w, h, mobile] of [['mobile', 390, 844, true], ['desktop', 1440, 900, false]]) {
      const { ctx, p } = await open(w, h, mobile);
      let s = await read(p);
      ok(mode + ': the screen says the shop is backed up, in green', s.chip === 'متظبطة' && /sh-chip-ok/.test(s.chipCls), s);
      ok(mode + ': it quotes how many copies are kept and the cadence', Number(s.count) > 0 && /كل/.test(s.every) && Number(s.keep) === 5, s);
      ok(mode + ': a mirror that did not take the copy is not shown as success', /مالحقتش/.test(s.mirror) && !/^أيوه/.test(s.mirror), s.mirror);
      ok(mode + ': and the path is an LTR island, not reordered by the Arabic paragraph', s.mirrorIsolated && /mirror-is-a-file/.test(s.mirror), s.mirror);
      ok(mode + ': the hint explains what went wrong instead of staying empty', s.hint.length > 0, s.hint);

      ok(mode + ': a recent copy that nobody opened is not shown as verified', s.checkChip === 'مش متحققة' && s.checked === 'لسه مااتحقتش', s);
      ok(mode + ': and the hint says recent is not the same as restorable', /مااتحقتش/.test(s.hint), s.hint);

      const btn = await p.$('#bkList .bk-row [data-act=verify]');
      ok(mode + ': every copy has a verify control', !!btn);
      if (btn) {
        await btn.click();
        await p.waitForTimeout(1200);
        s = await read(p);
        const first = s.rows[0] || {};
        ok(mode + ': verifying a whole copy marks it green and says what is inside', /is-ok/.test(first.cls) && /سليمة/.test(first.text), first);
        ok(mode + ': and the verification status is now its own green chip, not the freshness chip', s.checkChip === 'متحققة' && /sh-chip-ok/.test(s.checkChipCls), { chip: s.checkChip, cls: s.checkChipCls });
      }

      /* taking one now keeps the shop healthy and does not lose the older copies */
      const before = Number(s.count);
      await p.click('#takeCta');
      await p.waitForTimeout(2500);
      s = await read(p);
      ok(mode + ': taking a copy now adds one and leaves the screen healthy', Number(s.count) >= before && s.chip === 'متظبطة', s);
      await ctx.close();
    }

    /* ---------- A2: a cashier is refused, at the page and at the RPC ---------- */
    const cash = await login(18981, 'cashier@uno.local', 'Cashier123!');
    const denied = await fetch('http://127.0.0.1:18981/rest/v1/rpc/erp_backup_status', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cash }, body: JSON.stringify({ p: {} }) });
    const deniedBody = await denied.text();
    ok('a cashier is refused the backup status at the RPC', denied.status >= 400 && /صلاحية/.test(deniedBody), { status: denied.status, body: deniedBody.slice(0, 120) });
    const cashSess = await (await fetch('http://127.0.0.1:18981/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'cashier@uno.local', password: 'Cashier123!' }) })).json();
    const ctxC = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG' });
    await ctxC.addInitScript((s2) => { try { localStorage.setItem('uno_sess', JSON.stringify(s2)); } catch (e) {} }, { access_token: cashSess.access_token, refresh_token: cashSess.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3500, email: cashSess.user.email, uid: cashSess.user.id, signed_at: Date.now() });
    const pC = await ctxC.newPage();
    await pC.goto('http://127.0.0.1:' + stat.port + '/settings.html', { waitUntil: 'load' });
    await pC.waitForTimeout(2200);
    const sC = await read(pC);
    ok('the page tells a cashier it is for the owner or an admin, instead of showing numbers', /للمالك أو المدير/.test(sC.hint) && sC.chip === 'مش معروف', sC);
    await ctxC.close();

    /* ---------- A3: the nav and the RPC agree, for every role in the build ---------- */
    const REG = require('../assets/core2-registry.js');
    const permsOf = async (email, pass) => {
      const tok = await login(18981, email, pass);
      const r = await fetch('http://127.0.0.1:18981/rest/v1/rpc/my_perms', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p: {} }) });
      let d = null; try { d = await r.json(); } catch (e) {}
      const st = await fetch('http://127.0.0.1:18981/rest/v1/rpc/erp_backup_status', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p: {} }) });
      return { perms: Array.isArray(d) ? d : [], rpcStatus: st.status };
    };
    const admin = await permsOf('admin@uno.local', 'Admin123!');
    ok('an admin sees the screen in the nav', REG.visibleModules('admin', admin.perms).some((m) => m.id === 'settings'), admin);
    ok('and an admin is allowed the RPC', admin.rpcStatus === 200, admin.rpcStatus);
    const mgr = await permsOf('manager@uno.local', 'Manager123!');
    ok('a manager does not see the screen in the nav', !REG.visibleModules('manager', mgr.perms).some((m) => m.id === 'settings'), mgr);
    ok('and a manager is refused the RPC', mgr.rpcStatus >= 400, mgr.rpcStatus);
    const csh = await permsOf('cashier@uno.local', 'Cashier123!');
    ok('a cashier does not see the screen in the nav', !REG.visibleModules('cashier', csh.perms).some((m) => m.id === 'settings'), csh);
    ok('and a cashier is refused the RPC', csh.rpcStatus >= 400, csh.rpcStatus);
    ok('the nav gate and the RPC gate are the same permission (core), not two lists that can drift', (REG.byId('settings') || {}).perm === 'core', REG.byId('settings'));

    /* ---------- B: a shop whose only copy is old ---------- */
    const dbB = path.join(TMP, 'b', 'shop.db');
    fs.mkdirSync(path.join(TMP, 'b', 'backups'), { recursive: true });
    srvB = await boot(dbB, { UNO_BACKUP_EVERY_MINUTES: '0' }, 18982);
    /* a backup file dated two days back: exactly the state the screen exists to catch */
    const oldFile = path.join(TMP, 'b', 'backups', 'uno-2026-11-28T09-00-00-000.db');
    fs.writeFileSync(oldFile, 'x');
    const twoDays = new Date(Date.now() - 2 * 86400000);
    fs.utimesSync(oldFile, twoDays, twoDays);

    const cfgB = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"http://127.0.0.1:18982"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const statB = await serve.start(ROOT, { '/assets/config.js': cfgB });
    const sessB = await (await fetch('http://127.0.0.1:18982/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG', deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await ctxB.addInitScript((s) => { try { localStorage.setItem('uno_sess', JSON.stringify(s)); } catch (e) {} }, { access_token: sessB.access_token, refresh_token: sessB.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3500, email: sessB.user.email, uid: sessB.user.id, signed_at: Date.now() });
    const pB = await ctxB.newPage();
    await pB.goto('http://127.0.0.1:' + statB.port + '/settings.html', { waitUntil: 'load' });
    await pB.waitForTimeout(2200);
    const sB = await read(pB);
    ok('an old copy is reported as stale, in red', sB.chip === 'محتاج نسخة' && /sh-chip-bad/.test(sB.chipCls), sB);
    ok('and the age is said in days, not "fine"', /يوم/.test(sB.age), sB.age);
    ok('the hint tells the shopkeeper to take one now', /خد نسخة/.test(sB.hint), sB.hint);
    ok('a shop with no mirror says the copies sit in the app folder', /نفس فولدر البرنامج/.test(sB.mirror), sB.mirror);
    await ctxB.close();
  } catch (e) {
    fail++; console.log('FAIL suite threw', e && e.stack ? e.stack.slice(0, 600) : e);
  } finally {
    if (browser) await browser.close();
    if (srvA) srvA.kill(); if (srvB) srvB.kill();
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n== backup screen: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
