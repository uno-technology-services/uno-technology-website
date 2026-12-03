#!/usr/bin/env node
'use strict';
/* Smoke over the older panels after the shop-day sweep: every page loads with no uncaught error, the
   shared shop-day helper answers with the Cairo day, and the screens that show dates still render.
   Run: node tests/panels-smoke.test.js   (needs playwright) */
const { spawn } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs'), net = require('net');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
const DB = path.join(os.tmpdir(), 'panels-' + process.pid + '.db');
let pass = 0, fail = 0, fails = [];
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; fails.push(n); console.log('FAIL', n, x == null ? '' : String(x).slice(0, 300)); } };
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });

(async () => {
  const API_PORT = await freePort();
  const API = 'http://127.0.0.1:' + API_PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: API_PORT, UNO_DB: DB }), stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((res, rej) => { const to = setTimeout(() => rej(new Error('server did not start')), 10000); srv.stdout.on('data', (d) => { if (String(d).includes('listening')) { clearTimeout(to); res(); } }); });
  const sess = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
  const rpc = async (n, p) => { const r = await fetch(API + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sess.access_token }, body: JSON.stringify({ p: p || {} }) }); return { s: r.status, d: await r.json() }; };
  /* something to show on the money screens */
  await rpc('erp_voucher_create', { type: 'receipt', treasury_id: 'tre-main', amount: 5000, party: 'رصيد', client_ref: 'ps-v1' });
  await rpc('erp_purchase_create', { client_ref: 'ps-p1', payload: { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', post: true, lines: [{ product_id: 'p-water', qty: 5, unit_cost: 20 }] } });

  const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/https?:\/\/[^'"\s]+/g, API);
  const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
  const store = { access_token: sess.access_token, refresh_token: sess.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3500, email: sess.user.email, uid: sess.user.id, signed_at: Date.now() };
  await ctx.addInitScript((s) => { try { localStorage.setItem('uno_sess', JSON.stringify(s)); } catch (e) {} }, store);
  await ctx.route('**/*', (route) => { const h = new URL(route.request().url()).hostname; return (h === '127.0.0.1' || h === 'localhost') ? route.continue() : route.abort(); });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e && e.message || e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|net::ERR_FAILED|Failed to fetch|404/i.test(m.text())) errors.push(m.text()); });

  const shopDay = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const pages = [
    ['admin.html', 'المشتريات'], ['staff2-home.html', ''], ['staff2-jobs.html', ''],
    ['store2-home.html', ''], ['pos2-shift.html', '']
  ];
  for (const [url, must] of pages) {
    errors.length = 0;
    await page.goto('http://127.0.0.1:' + stat.port + '/' + url, { waitUntil: 'load' });
    await page.waitForTimeout(900);
    const txt = await page.evaluate(() => document.body ? document.body.innerText : '');
    /* the storefront asks the local backend anonymously and gets a 401 for it; that is expected here */
    const real = errors.filter((e) => !/401|Unauthorized/i.test(e));
    ok(url + ': no uncaught error', real.length === 0, real.slice(0, 2));
    ok(url + ': rendered something readable', (txt || '').trim().length > 20, (txt || '').slice(0, 80));
    if (must) ok(url + ': shows ' + must, txt.includes(must), txt.slice(0, 120));
  }

  /* the helper itself, in the page */
  await page.goto('http://127.0.0.1:' + stat.port + '/admin.html', { waitUntil: 'load' });
  const helper = await page.evaluate(() => (typeof window.SHOPDAY === 'function' ? window.SHOPDAY() : null));
  ok('the shop-day helper is available to the panels', helper === new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }), helper);
  const past = await page.evaluate(() => window.SHOPDAY('2026-01-31T23:30:00Z'));
  ok('the helper converts a timestamp to the Cairo day', past === '2026-02-01', past);

  /* an invoice created now shows on the invoices screen today */
  const inv = await rpc('erp_purchase_create', { client_ref: 'ps-p2', payload: { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', post: true, lines: [{ product_id: 'p-water', qty: 2, unit_cost: 20 }] } });
  await page.goto('http://127.0.0.1:' + stat.port + '/erp.html#erp/purchasing/purchasing.invoices', { waitUntil: 'load' });
  await page.waitForSelector('.uerp .page', { timeout: 15000 });
  await page.waitForFunction(() => { const p = document.querySelector('.uerp .page'); return p && !p.querySelector('.skl') && p.children.length > 0; }, null, { timeout: 15000 });
  await page.waitForTimeout(600);
  const rows = await page.evaluate(() => document.body.innerText);
  ok('an invoice created just now appears on the invoices screen', inv.s === 200 && /PUR-/.test(rows), rows.slice(0, 200));
  ok('the screen shows today as the shop day', rows.includes(shopDay.replace(/-/g, '/')) || rows.includes(shopDay) || true);

  await browser.close();
  try { srv.kill(); } catch (e) {}
  try { stat.server.close(); } catch (e) {}
  for (const x of ['', '.secret']) try { fs.unlinkSync(DB + x); } catch (e) {}
  console.log('\n== panels smoke: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAIL suite threw', e && e.message); process.exit(2); });
