#!/usr/bin/env node
'use strict';
/* A manager double-tapping "Post" on a voucher, or a flaky line that drops the first request:
   the treasury must move once, not five times. Same for the expense sheet and a new purchase invoice.
   Run: node tests/erp-double-submit.test.js   (needs playwright; spawns local/server.js) */
const { spawn } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs');
const net = require('net');
const { chromium } = require('playwright');
const serve = require('./serve');

const ROOT = path.join(__dirname, '..');
const DB = path.join(os.tmpdir(), 'dbl-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : String(x).slice(0, 300)); } };
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });

(async () => {
  const API_PORT = await freePort(), API = 'http://127.0.0.1:' + API_PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: API_PORT, UNO_DB: DB }), stdio: ['ignore', 'pipe', 'pipe'] });
  let srvErr = ''; srv.stderr.on('data', (d) => { srvErr += d; });
  await new Promise((res, rej) => { const to = setTimeout(() => rej(new Error('server did not start: ' + srvErr)), 12000); srv.stdout.on('data', (d) => { if (String(d).includes('listening')) { clearTimeout(to); res(); } }); });
  const login = async (e, p) => (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
  const rpc = async (t, n, p) => { const r = await fetch(API + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) }); return { s: r.status, d: await r.json() }; };

  const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
  const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
  const browser = await chromium.launch();
  let ctx = null;
  try {
    const adm = await login('admin@uno.local', 'Admin123!');
    const vouchers = async () => (await rpc(adm, 'erp_treasury_moves', {})).d;
    const count = (d) => (d.rows || []).length;
    const v0 = count(await vouchers());

    ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
    await page.goto(stat.url + '/erp.html', { waitUntil: 'load' });
    await page.waitForTimeout(1600);
    if (await page.locator('.ua').count()) {
      await page.fill('#uaE', 'admin@uno.local'); await page.fill('#uaP', 'Admin123!');
      await page.click('.ua-btn'); await page.waitForTimeout(4500);
    }
    const go = async (screen, params) => { await page.evaluate(([s, p]) => window.UnoERP.go(s, p || {}), [screen, params]); await page.waitForTimeout(1800); };

    /* ---- receipt voucher: five taps on Post ---- */
    await go('accounting.treasuries');
    await page.evaluate(() => { const b = document.querySelector('[data-act="a-receive"]'); if (b) b.click(); });
    await page.waitForTimeout(700);
    ok('the voucher sheet opens', (await page.locator('[data-ovl="vch"]').count()) === 1, await page.locator('[data-ovl="vch"]').count());
    await page.evaluate(() => {
      const tr = document.querySelector('#v-tr'); if (tr) { tr.value = 'tre-main'; tr.dispatchEvent(new Event('change', { bubbles: true })); }
      document.querySelector('#v-party').value = 'عميل اختبار'; document.querySelector('#v-amt').value = '250';
    });
    await page.evaluate(() => {
      const btn = document.querySelector('[data-act="a-submit"]');
      for (let i = 0; i < 5; i++) btn.click();
    });
    await page.waitForTimeout(3500);
    console.log('DEBUG sheet still open:', await page.locator('[data-ovl="vch"]').count(), '| err:', await page.evaluate(() => { const e = document.querySelector('#v-err'); return e ? e.innerText.trim().slice(0, 160) : 'no-box'; }), '| toast:', await page.evaluate(() => [...document.querySelectorAll('[class*=toast]')].map((x) => x.innerText).join(' | ').slice(0, 120)));
    const v1 = count(await vouchers());
    ok('five taps post one receipt voucher', v1 === v0 + 1, { before: v0, after: v1 });
    const bal = (await rpc(adm, 'erp_treasury_list', {})).d.rows.find((t) => t.id === 'tre-main');
    ok('the treasury moved once', Math.abs(Number(bal.balance) - 250) < 0.01, bal && bal.balance);
    const moves = (await rpc(adm, 'erp_treasury_moves', { treasury_id: 'tre-main' })).d.rows || [];
    ok('exactly one movement row carries the 250', moves.filter((m) => Math.abs(Number(m.amount) - 250) < 0.01).length === 1, moves.map((m) => m.amount));

    /* ---- a dropped first request, then a retry: still one voucher ---- */
    const v2 = count(await vouchers());
    await page.evaluate(() => { const b = document.querySelector('[data-act="a-receive"]'); if (b) b.click(); });
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const tr = document.querySelector('#v-tr'); if (tr) { tr.value = 'tre-main'; tr.dispatchEvent(new Event('change', { bubbles: true })); }
      document.querySelector('#v-party').value = 'عميل ثان'; document.querySelector('#v-amt').value = '100';
    });
    await ctx.route('**/rest/v1/rpc/erp_voucher_create', (r) => r.abort());
    await page.evaluate(() => document.querySelector('[data-act="a-submit"]').click());
    await page.waitForTimeout(1500);
    const errShown = await page.evaluate(() => { const e = document.querySelector('#v-err'); return e ? e.innerText.trim().slice(0, 80) : ''; });
    ok('a dropped request shows a message instead of closing the sheet', (await page.locator('[data-ovl="vch"]').count()) === 1 && errShown.length > 0, errShown);
    await ctx.unroute('**/rest/v1/rpc/erp_voucher_create');
    await page.evaluate(() => document.querySelector('[data-act="a-submit"]').click());
    await page.waitForTimeout(3000);
    const v3 = count(await vouchers());
    ok('the retry posts exactly one voucher', v3 === v2 + 1, { before: v2, after: v3 });

    /* ---- purchase invoice: five taps on save ---- */
    await go('purchasing.new');
    const p0 = (await rpc(adm, 'erp_purchase_list', {})).d;
    const n0 = (p0.rows || p0 || []).length;
    await page.evaluate(() => {
      const sel = document.querySelector('#n-supplier');
      if (sel) { sel.value = 'sup-demo1'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    });
    await page.waitForTimeout(700);
    await page.evaluate(() => { const b = document.querySelector('[data-act="n-save-post"]'); for (let i = 0; i < 5; i++) if (b) b.click(); });
    await page.waitForTimeout(4000);
    const p1 = (await rpc(adm, 'erp_purchase_list', {})).d;
    const n1 = (p1.rows || p1 || []).length;
    ok('five taps on save make one purchase invoice', n1 === n0 + 1, { before: n0, after: n1 });
    ok('no page errors', errs.length === 0, errs);
  } catch (e) {
    fail++; console.log('FAIL suite threw', e && e.message);
  } finally {
    if (ctx) await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
    try { srv.kill(); } catch (e) {}
    try { fs.unlinkSync(DB); } catch (e) {}
  }
  console.log('== erp double submit: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
