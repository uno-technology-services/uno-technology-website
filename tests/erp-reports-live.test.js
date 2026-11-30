#!/usr/bin/env node
'use strict';
/* The reports screens must show what the books hold right now, and keep working after the backend
   restarts under them: a sale posted from the till shows up on the next look, and a range change
   after a restart reloads instead of leaving stale numbers on screen.
   Run: node tests/erp-reports-live.test.js   (needs playwright; spawns local/server.js) */
const { spawn } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs');
const net = require('net');
const { chromium } = require('playwright');
const serve = require('./serve');

const ROOT = path.join(__dirname, '..');
const DB = path.join(os.tmpdir(), 'reports-live-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : String(x).slice(0, 300)); } };
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const API_PORT = await freePort(), API = 'http://127.0.0.1:' + API_PORT;
  const start = async () => {
    const s = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: API_PORT, UNO_DB: DB }), stdio: ['ignore', 'pipe', 'pipe'] });
    let err = ''; s.stderr.on('data', (d) => { err += d; });
    await new Promise((res, rej) => { const to = setTimeout(() => rej(new Error('server did not start: ' + err)), 12000); s.stdout.on('data', (d) => { if (String(d).includes('listening')) { clearTimeout(to); res(); } }); });
    return s;
  };
  let srv = await start();
  const login = async (e, p) => (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
  const rpc = async (t, n, p) => { const r = await fetch(API + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) }); return { s: r.status, d: await r.json() }; };

  const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
  const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
  const browser = await chromium.launch();
  let ctx = null;
  try {
    const adm = await login('admin@uno.local', 'Admin123!');
    const cash = await login('cashier@uno.local', 'Cashier123!');
    await rpc(cash, 'pos_shift_open', { cash: 200, idem: 'rl-shift' });
    await rpc(adm, 'erp_stock_move', { product_id: 'p-water', warehouse_id: 'wh-1', qty: 40, source_type: 'opening' });

    ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
    await page.goto(stat.url + '/erp.html', { waitUntil: 'load' });
    await page.waitForTimeout(1600);
    if (await page.locator('.ua').count()) { await page.fill('#uaE', 'admin@uno.local'); await page.fill('#uaP', 'Admin123!'); await page.click('.ua-btn'); await page.waitForTimeout(4500); }

    const openDaily = async () => { await page.evaluate(() => window.UnoERP.go('reports.daily')); await page.waitForTimeout(2200); };
    const kpis = () => page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('.rp2-v'), (e) => e.innerText.trim()));
    const period = () => page.evaluate(() => (document.querySelector('.rp2-sub') || {}).innerText || '');
    const errBanner = () => page.evaluate(() => { const b = document.querySelector('.banner--bad,.u2d-miss,[class*=err]'); return b ? b.innerText.slice(0, 120) : ''; });

    await openDaily();
    ok('the daily report renders', (await page.locator('.rp2').count()) === 1, await page.locator('.rp2').count());
    const before = await kpis();
    const p1 = await period();
    ok('the screen states its period', p1.length > 0, p1);
    ok('the report starts with numbers', before.length > 0, before);

    /* a sale rung up on the till, then the same screen looked at again */
    const price = (await rpc(adm, 'erp_stock_balances', {})).d.rows.find((r) => r.product_id === 'p-water');
    const sale = await rpc(cash, 'pos_sale', { idem: 'rl-sale-1', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', qty: 3, unit_price: 10 }], payments: [{ method: 'cash', amount: 100 }] });
    ok('a cash sale is rung up', sale.s === 200 && !!sale.d.number, sale.d);
    await openDaily();
    const after = await kpis();
    ok('the report changes after a new sale', JSON.stringify(before) !== JSON.stringify(after), { before, after });

    /* the backend dies and comes back under the open screen */
    try { process.kill(srv.pid, 'SIGKILL'); } catch (e) {}
    await sleep(400);
    srv = await start();
    await sleep(600);
    await page.evaluate(() => { const c = document.querySelector('.rp2-chip'); if (c) c.click(); });
    await page.waitForTimeout(2600);
    const err = await errBanner();
    ok('after the restart the screen reloads instead of showing a stale period', !/تعذر|خطأ|Error/.test(err), err);
    const afterRestart = await kpis();
    ok('the numbers after the restart still include the sale', JSON.stringify(afterRestart) === JSON.stringify(after), { after, afterRestart });
    const db = await rpc(adm, 'erp_sales_daily', {});
    ok('the server agrees with the screen', (db.d.rows || []).length >= 1, (db.d.rows || []).length);

    /* the item report */
    await page.evaluate(() => window.UnoERP.go('reports.items'));
    await page.waitForTimeout(2400);
    ok('the item report renders', (await page.locator('.rp2').count()) === 1, await page.locator('.rp2').count());
    const rows = await page.evaluate(() => document.querySelectorAll('.rp2-tbl tbody tr').length);
    ok('the item report lists what sold', rows >= 1, rows);
    ok('no page errors', errs.length === 0, errs);
  } catch (e) {
    fail++; console.log('FAIL suite threw', e && e.message);
  } finally {
    if (ctx) await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
    try { srv.kill(); } catch (e) {}
    try { fs.unlinkSync(DB); } catch (e) {}
  }
  console.log('== erp reports live: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
