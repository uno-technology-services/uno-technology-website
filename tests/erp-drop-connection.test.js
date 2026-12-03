#!/usr/bin/env node
'use strict';
/* A manager's form when the connection drops mid-submit: the typed data has to survive, the sheet has
   to say what happened, and the retry has to post exactly once. Same for the receive sheet, where a
   duplicate would move stock twice.  Run: node tests/erp-drop-connection.test.js */
const { spawn } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs');
const net = require('net');
const { chromium } = require('playwright');
const serve = require('./serve');

const ROOT = path.join(__dirname, '..');
const DB = path.join(os.tmpdir(), 'drop-' + process.pid + '.db');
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
    const purchases = async () => { const d = (await rpc(adm, 'erp_purchase_list', {})).d; return (d.rows || d || []).length; };

    ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
    await page.goto(stat.url + '/erp.html', { waitUntil: 'load' });
    await page.waitForTimeout(1600);
    if (await page.locator('.ua').count()) { await page.fill('#uaE', 'admin@uno.local'); await page.fill('#uaP', 'Admin123!'); await page.click('.ua-btn'); await page.waitForTimeout(4500); }

    /* ---- a new purchase invoice whose save is cut off ---- */
    await page.evaluate(() => window.UnoERP.go('purchasing.new'));
    await page.waitForTimeout(2000);
    const n0 = await purchases();
    await page.evaluate(() => {
      const sup = document.querySelector('#n-supplier');
      if (sup) { sup.value = 'sup-demo1'; sup.dispatchEvent(new Event('change', { bubbles: true })); }
    });
    await page.waitForTimeout(500);
    await page.locator('#n-notes').fill('ملاحظة مهمة');
    await page.waitForTimeout(400);
    await page.locator('[data-act="n-line"][data-field="qty"]').first().fill('7');
    await page.waitForTimeout(400);

    await ctx.route('**/rest/v1/rpc/erp_purchase_create', (r) => r.abort());
    await page.evaluate(() => { const b = document.querySelector('[data-act="n-save-post"]'); if (b) b.click(); });
    await page.waitForTimeout(2500);
    const kept = await page.evaluate(() => ({
      supplier: (document.querySelector('#n-supplier') || {}).value || '',
      qty: (document.querySelector('[data-act="n-line"][data-field="qty"]') || {}).value || '',
      note: (document.querySelector('#n-notes') || {}).value || '',
      stillHere: !!document.querySelector('[data-act="n-save-post"]'),
      msg: (document.querySelector('[class*=toast]') || {}).innerText || '',
    }));
    ok('a dropped save leaves the form open', kept.stillHere === true, kept);
    ok('the supplier the manager chose is still chosen', kept.supplier === 'sup-demo1', kept.supplier);
    ok('the quantity typed is still there', kept.qty === '7', kept.qty);
    ok('the note typed is still there', kept.note === 'ملاحظة مهمة', kept.note);
    ok('the manager is told the save did not go through', kept.msg.length > 0, kept.msg);
    ok('nothing was created by the dropped save', (await purchases()) === n0, { before: n0, after: await purchases() });

    await ctx.unroute('**/rest/v1/rpc/erp_purchase_create');
    await page.evaluate(() => { const b = document.querySelector('[data-act="n-save-post"]'); if (b) b.click(); });
    await page.waitForTimeout(3500);
    ok('the retry creates exactly one invoice', (await purchases()) === n0 + 1, { before: n0, after: await purchases() });

    /* ---- the receive sheet on that invoice, cut off mid-submit ---- */
    const list = (await rpc(adm, 'erp_purchase_list', {})).d;
    const inv = (list.rows || list || [])[0];
    const lineProduct = ((await rpc(adm, 'erp_purchase_get', { id: inv.id })).d.invoice.lines[0] || {}).product_id;
    const stockOf = async (pid) => Number((((await rpc(adm, 'erp_stock_balances', { warehouse_id: 'wh-1' })).d.rows || []).find((x) => x.product_id === pid) || {}).qty || 0);
    const stockBefore = await stockOf(lineProduct);
    await page.evaluate((id) => window.UnoERP.go('purchasing.invoice', { id }), inv.id);
    await page.waitForTimeout(2200);
    await page.evaluate(() => { const b = document.querySelector('[data-act="p-receive-start"]'); if (b) b.click(); });
    await page.waitForTimeout(1200);
    const inputs = await page.locator('[data-act="p-recv-input"]').count();
    ok('the receive sheet opens with the lines to count', inputs >= 1, inputs);
    await ctx.route('**/rest/v1/rpc/erp_purchase_receive', (r) => r.abort());
    await page.evaluate(() => { const b = document.querySelector('[data-act="p-receive-submit"]'); if (b) b.click(); });
    await page.waitForTimeout(2500);
    const afterDrop = await page.evaluate(() => ({
      inputs: document.querySelectorAll('[data-act="p-recv-input"]').length,
      vals: Array.prototype.map.call(document.querySelectorAll('[data-act="p-recv-input"]'), (i) => i.value),
      msg: (document.querySelector('[class*=toast]') || {}).innerText || '',
    }));
    ok('a dropped receive keeps the counted quantities on screen', afterDrop.inputs >= 1 && afterDrop.vals.every((v) => v !== ''), afterDrop);
    ok('the manager is told the receive did not go through', afterDrop.msg.length > 0, afterDrop.msg);
    const stockMid = await stockOf(lineProduct);
    ok('a dropped receive moved no stock', Math.abs(stockMid - stockBefore) < 0.001, { stockBefore, stockMid });
    await ctx.unroute('**/rest/v1/rpc/erp_purchase_receive');
    await page.evaluate(() => { const b = document.querySelector('[data-act="p-receive-submit"]'); if (b) b.click(); });
    await page.waitForTimeout(3200);
    const got = (await rpc(adm, 'erp_purchase_get', { id: inv.id })).d;
    const stockAfter = await stockOf(lineProduct);
    ok('the retry receives the goods', ['received', 'partially_received'].includes(got.invoice.status), got.invoice.status);
    ok('the stock moved by the ordered quantity, once', Math.abs((stockAfter - stockBefore) - Number(got.invoice.lines[0].qty)) < 0.001, 'before=' + stockBefore + ' after=' + stockAfter + ' ordered=' + got.invoice.lines[0].qty);

    /* ---- the staff app with no connection ---- */
    const sp = await ctx.newPage();
    const serrs = []; sp.on('pageerror', (e) => serrs.push(String(e).slice(0, 120)));
    await sp.goto(stat.url + '/staff2-jobs.html', { waitUntil: 'load' });
    await sp.waitForTimeout(2000);
    if (await sp.locator('form.ua-form, .ua-form').count()) {
      const e = sp.locator('form.ua-form input[type=email], #uaE').first();
      const pw = sp.locator('form.ua-form input[type=password], #uaP').first();
      if (await e.count()) await e.fill('tech@uno.local');
      if (await pw.count()) await pw.fill('Tech123!');
      await sp.locator('form.ua-form button[type=submit], .ua-btn').first().click().catch(() => {});
      await sp.waitForTimeout(4000);
    }
    const okBefore = await sp.evaluate(() => document.body.innerText.length);
    await sp.route('**/rest/v1/**', (r) => r.abort());
    await sp.reload({ waitUntil: 'load' });
    await sp.waitForTimeout(3000);
    const offline = await sp.evaluate(() => ({ text: document.body.innerText.replace(/\n+/g, ' ').slice(0, 200), len: document.body.innerText.length }));
    ok('the staff screen still renders with no connection', offline.len > 40, offline);
    ok('the staff screen says something readable instead of a blank page', /تعذر|خطأ|اتصال|حاول|لا يوجد|إعادة/.test(offline.text) || offline.len > 120, offline.text);
    ok('the staff screen does not throw', serrs.length === 0, serrs);
    await sp.unroute('**/rest/v1/**');
    ok('no page errors on the manager screens', errs.length === 0, errs);
  } catch (e) {
    fail++; console.log('FAIL suite threw', e && e.message);
  } finally {
    if (ctx) await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
    try { srv.kill(); } catch (e) {}
    try { fs.unlinkSync(DB); } catch (e) {}
  }
  console.log('== erp drop connection: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
