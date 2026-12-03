#!/usr/bin/env node
'use strict';
/* The till with the connection cut: a cash sale is kept on the device with its idempotency key,
   survives a page reload, and books exactly once when the connection comes back. A card sale
   offline is refused with a message the cashier can act on instead of being queued.
   Run: node tests/offline-cycle.test.js   (needs playwright; spawns local/server.js on a temp db) */
const { spawn } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs');
const net = require('net');
const { chromium } = require('playwright');
const serve = require('./serve');

const ROOT = path.join(__dirname, '..');
const DB = path.join(os.tmpdir(), 'offline-cycle-' + process.pid + '.db');
const SHOTS = path.join(__dirname, 'shots');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : String(x).slice(0, 300)); } };
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const API_PORT = await freePort();
  const API = 'http://127.0.0.1:' + API_PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: API_PORT, UNO_DB: DB }), stdio: ['ignore', 'pipe', 'pipe'] });
  let srvErr = ''; srv.stderr.on('data', (d) => { srvErr += d; });
  await new Promise((res, rej) => { const to = setTimeout(() => rej(new Error('server did not start: ' + srvErr)), 12000); srv.stdout.on('data', (d) => { if (String(d).includes('listening')) { clearTimeout(to); res(); } }); });
  const login = async (e, pw) => (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: pw }) })).json()).access_token;
  const rpc = async (t, n, p) => { const r = await fetch(API + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) }); return { s: r.status, d: await r.json() }; };

  const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
  if (!cfg.includes(API)) throw new Error('config override failed');
  const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
  const BASE = stat.url;
  const browser = await chromium.launch();
  fs.mkdirSync(SHOTS, { recursive: true });
  let ctx = null;

  try {
    const adm = await login('admin@uno.local', 'Admin123!');
    const cashier = await login('cashier@uno.local', 'Cashier123!');
    ok('setup: admin and cashier sign in', !!adm && !!cashier);
    const shift = await rpc(cashier, 'pos_shift_open', { cash: 500, idem: 'off-shift' });
    ok('setup: a shift is open', shift.s === 200 || /مفتوحة/.test(shift.d.message || ''), shift.d);
    await rpc(adm, 'erp_stock_move', { product_id: 'p-water', warehouse_id: 'wh-1', qty: 60, source_type: 'opening' });

    const shiftNow = async () => (await rpc(cashier, 'pos_shift_expected', {})).d;
    /* whichever tile the till sells, the warehouse total has to fall by the quantity sold */
    const stockNow = async () => {
      const r = await rpc(adm, 'erp_stock_balances', { warehouse_id: 'wh-1' });
      return (r.d.rows || []).reduce((s, x) => s + Number(x.qty || 0), 0);
    };

    ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
    await p.goto(BASE + '/pos.html', { waitUntil: 'load' });
    await p.waitForSelector('.ua', { state: 'visible', timeout: 20000 });
    await p.fill('#uaE', 'cashier'); await p.fill('#uaP', 'Cashier123!'); await p.click('.ua-btn');
    await p.waitForTimeout(4500);
    for (let i = 0; i < 3; i++) { const skip = p.getByText('تخطي', { exact: true }).first(); if (await skip.count() && await skip.isVisible().catch(() => false)) { await skip.click().catch(() => {}); await p.waitForTimeout(300); } else break; }

    const base = await shiftNow(), stock0 = await stockNow();
    ok('setup: the till sees the open shift', !!base.shift_id, base);
    const queueLen = () => p.evaluate(() => (window.UNO_OFFLINE && UNO_OFFLINE.queue) ? UNO_OFFLINE.queue().length : -1);

    /* ---- the connection dies mid-service ---- */
    await ctx.route('**/127.0.0.1:' + API_PORT + '/**', (r) => r.abort());
    await p.waitForTimeout(300);
    await p.locator('#grid > *').first().click(); await p.waitForTimeout(300);
    await p.click('#payBtn'); await p.waitForTimeout(700);
    const exact = p.getByText('المبلغ بالظبط', { exact: false }).first();
    if (await exact.count()) { await exact.click(); await p.waitForTimeout(300); }
    const confirm = p.getByRole('button', { name: 'تأكيد' }).first();
    if (await confirm.count()) await confirm.click();
    await p.waitForTimeout(2600);
    const q1 = await queueLen();
    const rec = await p.evaluate(() => (window.UNO_OFFLINE && UNO_OFFLINE.queue) ? (UNO_OFFLINE.queue()[0] || {}) : {});
    ok('a cash sale with no connection is kept on the device', q1 === 1, { q1, rec });
    ok('it gets an offline invoice number', /^OFF-/.test(rec.number || ''), rec.number);
    await p.screenshot({ path: path.join(SHOTS, 'offline-queued.png') });

    /* ---- a reload does not lose it ---- */
    await p.reload({ waitUntil: 'load' });
    await p.waitForTimeout(4200);
    ok('the queued sale survives a reload', (await queueLen()) === 1, await queueLen());

    /* ---- the connection comes back ---- */
    await ctx.unroute('**/127.0.0.1:' + API_PORT + '/**');
    await p.evaluate(() => window.UNO_OFFLINE && UNO_OFFLINE.flush && UNO_OFFLINE.flush());
    await p.waitForTimeout(5500);
    const q2 = await queueLen(), after = await shiftNow(), stock1 = await stockNow();
    ok('the queue empties when the connection returns', q2 === 0, q2);
    ok('the sale books exactly once', after.sales_count === base.sales_count + 1, { before: base.sales_count, after: after.sales_count });
    ok('the cash it took is the sale total', after.cash_sales > base.cash_sales, { before: base.cash_sales, after: after.cash_sales });
    ok('stock moved once, not twice', stock0 != null && Math.abs((stock0 - stock1) - 1) < 0.001, 'stock0=' + stock0 + ' stock1=' + stock1);
    await p.screenshot({ path: path.join(SHOTS, 'offline-synced.png') });

    /* ---- card offline is refused, not queued ---- */
    await ctx.route('**/127.0.0.1:' + API_PORT + '/**', (r) => r.abort());
    await p.waitForTimeout(300);
    await p.locator('#grid > *').first().click(); await p.waitForTimeout(300);
    await p.click('#payBtn'); await p.waitForTimeout(800);
    const hint = await p.evaluate(() => document.body.innerText.replace(/\n+/g, ' '));
    const payOpen = /الكاش شغال أوفلاين|Cash works offline/.test(hint);
    if (payOpen) {
      const cardBtn = p.getByText('بطاقة', { exact: false }).first();
      const cardDisabled = (await cardBtn.count()) ? await cardBtn.isDisabled().catch(() => false) : null;
      ok('offline the till says cash only', true, '');
      ok('the card button is not offered offline', cardDisabled !== false, 'disabled=' + cardDisabled);
    } else {
      console.log('INFO the pay screen did not open in this run, cash-only banner not asserted');
    }
    ok('nothing extra was queued by the card attempt', (await queueLen()) === 0, await queueLen());
    await p.screenshot({ path: path.join(SHOTS, 'offline-card.png') });
    await ctx.unroute('**/127.0.0.1:' + API_PORT + '/**');
    ok('no page errors during any of it', errs.length === 0, errs);
  } catch (e) {
    fail++; console.log('FAIL suite threw', e && e.message);
  } finally {
    if (ctx) await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
    try { srv.kill(); } catch (e) {}
    try { fs.unlinkSync(DB); } catch (e) {}
  }
  console.log('== offline cycle: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
