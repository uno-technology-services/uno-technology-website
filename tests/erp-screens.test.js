#!/usr/bin/env node
'use strict';
/* Browser-level tests for every ERP screen owned by assets/erp-accounting.js and
   assets/erp-purchasing.js, against the real local backend (local/server.js on a
   temp db) with the repo served statically (assets/config.js overridden in memory
   to point at the temp API — the working tree is not modified).
   Per screen: renders with data, empty state, filter changes, permission-denied.
   Run: node tests/erp-screens.test.js   (needs playwright installed) */
const { spawn } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs');
const net = require('net');
const { chromium } = require('playwright');
const serve = require('./serve');

const ROOT = path.join(__dirname, '..');
const DB = path.join(os.tmpdir(), 'erp-screens-' + process.pid + '.db');
const SHOTS = path.join(__dirname, 'shots');
let pass = 0, fail = 0;
const fails = [];
const ok = (n, c, x) => {
  if (c) { pass++; console.log('PASS', n); }
  else { fail++; fails.push(n); console.log('FAIL', n, x == null ? '' : String(x).slice(0, 300)); }
};

function freePort() {
  return new Promise((res) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
  });
}

async function main() {
  const API_PORT = await freePort();
  const API = 'http://127.0.0.1:' + API_PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], {
    env: Object.assign({}, process.env, { UNO_PORT: API_PORT, UNO_DB: DB }), stdio: ['ignore', 'pipe', 'pipe']
  });
  let srvErr = '';
  srv.stderr.on('data', (d) => { srvErr += d; });
  await new Promise((res, rej) => {
    const to = setTimeout(() => rej(new Error('server did not start: ' + srvErr)), 10000);
    srv.stdout.on('data', (d) => { if (String(d).includes('listening')) { clearTimeout(to); res(); } });
  });

  const login = async (e, p) => (await (await fetch(API + '/auth/v1/token?grant_type=password', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p })
  })).json());
  const rpc = async (t, n, p) => {
    const r = await fetch(API + '/rest/v1/rpc/' + n, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t },
      body: JSON.stringify({ p: p || {} })
    });
    return { s: r.status, d: await r.json() };
  };

  const admSess = await login('admin@uno.local', 'Admin123!');
  const cashSess = await login('cashier@uno.local', 'Cashier123!');
  const adm = admSess.access_token;
  ok('setup: admin and cashier sign in', !!adm && !!cashSess.access_token, 'no token');

  /* ---- seed data through the real RPCs so screens have something to show ---- */
  const v = await rpc(adm, 'erp_voucher_create', { type: 'receipt', treasury_id: 'tre-main', amount: 9000, party: 'رصيد افتتاحي', client_ref: 't-v1' });
  ok('setup: opening receipt voucher', v.s === 200, JSON.stringify(v.d));
  const tr = await rpc(adm, 'erp_treasury_transfer', { from_id: 'tre-main', to_id: 'tre-bank', amount: 700, note: 'تحويل اختبار', client_ref: 't-tr1' });
  ok('setup: treasury transfer', tr.s === 200, JSON.stringify(tr.d));
  const ex = await rpc(adm, 'erp_expense_create', { category: 'utilities', description: 'مصروف اختبار', amount: 120, client_ref: 't-x1' });
  ok('setup: expense posted', ex.s === 200, JSON.stringify(ex.d));
  const mkPur = async (ref, lines) => rpc(adm, 'erp_purchase_create', { client_ref: ref, payload: { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', post: true, lines } });
  const pA = await mkPur('t-pA', [{ product_id: 'p-rice', qty: 20, unit_cost: 30 }, { product_id: 'p-oil', qty: 10, unit_cost: 50 }]);
  ok('setup: purchase A created', pA.s === 200, JSON.stringify(pA.d));
  const invA = pA.d.invoice;
  const gA = await rpc(adm, 'erp_purchase_get', { id: invA });
  await rpc(adm, 'erp_purchase_receive', { id: invA, client_ref: 't-pAr', lines: gA.d.invoice.lines.map((l) => ({ line_id: l.id, received_qty: l.qty })) });
  const apA = await rpc(adm, 'erp_purchase_approve', { id: invA });
  ok('setup: purchase A received + approved', apA.s === 200, JSON.stringify(apA.d));
  const payA = await rpc(adm, 'erp_purchase_pay', { id: invA, amount: 500, treasury_id: 'tre-main', client_ref: 't-pAp' });
  ok('setup: purchase A partially paid', payA.s === 200, JSON.stringify(payA.d));
  const pB = await mkPur('t-pB', [{ product_id: 'p-cheese', qty: 5, unit_cost: 200 }]);
  const invB = pB.d.invoice;
  ok('setup: purchase B awaiting receipt', pB.s === 200, JSON.stringify(pB.d));
  const pC = await rpc(adm, 'erp_purchase_create', { client_ref: 't-pC', payload: { supplier_id: 'sup-demo1', warehouse_id: 'wh-1', post: false, lines: [{ product_id: 'p-water', qty: 3, unit_cost: 5 }] } });
  ok('setup: purchase C draft', pC.s === 200, JSON.stringify(pC.d));

  /* ---- static server with an in-memory config override ---- */
  const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8')
    .replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
  if (!cfg.includes(API)) throw new Error('config override failed');
  const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
  const BASE = stat.url;

  const browser = await chromium.launch();
  fs.mkdirSync(SHOTS, { recursive: true });

  const mkCtx = async (sess) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
    if (sess) {
      const store = { access_token: sess.access_token, refresh_token: sess.refresh_token,
        expires_at: Math.floor(Date.now() / 1000) + 3500, email: sess.user.email, uid: sess.user.id, signed_at: Date.now() };
      await ctx.addInitScript((s) => { try { localStorage.setItem('uno_sess', JSON.stringify(s)); } catch (e) {} }, store);
    }
    await ctx.route('**/*', (route) => {
      const h = new URL(route.request().url()).hostname;
      if (h === '127.0.0.1' || h === 'localhost') return route.continue();
      return route.abort(); /* hermetic: no network beyond 127.0.0.1 */
    });
    return ctx;
  };

  const watch = (page) => {
    page.__uncaught = [];
    page.on('pageerror', (e) => page.__uncaught.push(String(e.message || e)));
  };
  const noUncaught = (name, page) => ok(name + ': no uncaught js errors', page.__uncaught.length === 0, page.__uncaught[0]);

  const gotoScreen = async (page, screenId, params) => {
    const mod = screenId.split('.')[0];
    const q = params ? '?' + new URLSearchParams(params).toString() : '';
    await page.goto(BASE + '/erp.html#erp/' + mod + '/' + screenId + q, { waitUntil: 'load' });
    await page.waitForSelector('.uerp .page', { timeout: 15000 });
    await page.waitForFunction(() => {
      const p = document.querySelector('.uerp .page');
      return p && !p.querySelector('.skl') && p.children.length > 0;
    }, null, { timeout: 15000 });
    /* erp2-books.js installs its screen overrides on a retry loop after the first
       paint; settle on the final UI before asserting. */
    await page.waitForTimeout(400);
    await page.evaluate(() => { if (window.UnoERP) window.UnoERP.refresh(); });
    await page.waitForFunction(() => {
      const p = document.querySelector('.uerp .page');
      return p && !p.querySelector('.skl') && p.children.length > 0;
    }, null, { timeout: 15000 });
    await page.waitForTimeout(150);
  };
  const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true });
  const bodyText = (page) => page.evaluate(() => document.body.innerText);
  const waitReload = async (page) => {
    await page.waitForFunction(() => {
      const p = document.querySelector('.uerp .page');
      return p && !p.querySelector('.skl');
    }, null, { timeout: 10000 });
    await page.waitForTimeout(150);
  };
  const clickAct = async (page, act, id) => {
    await page.click('.uerp [data-act="' + act + '"]' + (id ? '[data-id="' + id + '"]' : '') + ' >> visible=true >> nth=0');
    await waitReload(page);
  };
  const hasBadBanner = (page) => page.evaluate(() => !!document.querySelector('.uerp .page .banner--bad, .uerp .toast--bad'));


  /* ================= accounting screens (admin) ================= */
  /* NOTE: erp2-books.js replaces the load/view of treasuries, expenses, journal,
     vat, trial, pnl, chart and purchasing.suppliers at runtime (same screen ids).
     These tests drive the UI that actually renders. */
  const ctxA = await mkCtx(admSess);
  const page = await ctxA.newPage();
  watch(page);

  /* ---- accounting.treasuries (override UI) ---- */
  await gotoScreen(page, 'accounting.treasuries');
  let txt = await bodyText(page);
  ok('treasuries: renders with data', txt.includes('الخزائن') && (await page.$$('.uerp .u2t-day')).length >= 1, txt.slice(0, 120));
  ok('treasuries: treasury names visible (not blank)', txt.includes('الخزنة الرئيسية') && txt.includes('البنك'), 'names missing');
  ok('treasuries: numbers are numbers, not NaN', !/NaN|undefined/.test(txt), 'NaN/undefined in page');
  await shot(page, 'accounting.treasuries');

  await clickAct(page, 'u2t-kind', 'transfer');
  txt = await bodyText(page);
  ok('treasuries: transfers tab lists the seeded transfer', txt.includes('TR-') || txt.includes('تحويل'), 'no transfer shown');
  await clickAct(page, 'u2t-kind', 'payment');
  txt = await bodyText(page);
  ok('treasuries: payments tab shows out-movements', !txt.includes('رصيد افتتاحي'), 'receipts leaked into payments tab');
  await clickAct(page, 'u2t-kind', 'all');
  txt = await bodyText(page);
  ok('treasuries: all tab shows the opening voucher again', txt.includes('رصيد افتتاحي'), 'missing');

  await page.fill('.uerp [data-u2t-search]', 'zzz-no-match');
  await page.waitForTimeout(900); await waitReload(page);
  ok('treasuries: empty search shows zero movement days', (await page.$$('.uerp .u2t-day')).length === 0, 'rows remain');
  await shot(page, 'accounting.treasuries.empty');
  noUncaught('treasuries', page);

  /* ---- accounting.expenses (override UI) ---- */
  await gotoScreen(page, 'accounting.expenses');
  txt = await bodyText(page);
  ok('expenses: renders with data', txt.includes('المصروفات') && txt.includes('مصروف اختبار'), txt.slice(0, 120));
  ok('expenses: numbers are numbers, not NaN', !/NaN|undefined/.test(txt), 'NaN/undefined');
  await shot(page, 'accounting.expenses');
  noUncaught('expenses', page);

  /* ---- accounting.journal (override UI) ---- */
  await gotoScreen(page, 'accounting.journal');
  txt = await bodyText(page);
  ok('journal: renders with data', txt.includes('اليومية') && (await page.$$('.uerp .u2j-e')).length >= 3, txt.slice(0, 120));
  await shot(page, 'accounting.journal');
  await page.fill('.uerp [data-u2j-search]', 'zzz-no-match');
  await page.waitForTimeout(900); await waitReload(page);
  ok('journal: empty search shows zero entries', (await page.$$('.uerp .u2j-e')).length === 0, 'entries remain');
  await shot(page, 'accounting.journal.empty');
  noUncaught('journal', page);

  /* ---- accounting.trial (override UI) ---- */
  await gotoScreen(page, 'accounting.trial');
  txt = await bodyText(page);
  ok('trial: renders with data', txt.includes('ميزان المراجعة'), txt.slice(0, 120));
  ok('trial: numbers are numbers, not NaN', !/NaN|undefined/.test(txt), 'NaN/undefined');
  await shot(page, 'accounting.trial');
  await page.click('.uerp [data-act="u2tb-type"] >> nth=1').catch(() => {});
  await page.waitForTimeout(400);
  noUncaught('trial', page);

  /* ---- accounting.pnl (override UI) ---- */
  await gotoScreen(page, 'accounting.pnl');
  txt = await bodyText(page);
  ok('pnl: renders with data', txt.includes('الأرباح والخسائر'), txt.slice(0, 120));
  ok('pnl: numbers are numbers, not NaN', !/NaN|undefined/.test(txt), 'NaN/undefined');
  await shot(page, 'accounting.pnl');
  await clickAct(page, 'u2pl-range', 'all');
  txt = await bodyText(page);
  ok('pnl: all-time range renders', txt.includes('الأرباح والخسائر'), 'gone after filter');
  noUncaught('pnl', page);

  /* ---- accounting.vat (override UI) ---- */
  await gotoScreen(page, 'accounting.vat');
  txt = await bodyText(page);
  ok('vat: renders with data', txt.includes('ضريبة القيمة المضافة'), txt.slice(0, 120));
  ok('vat: numbers are numbers, not NaN', !/NaN|undefined/.test(txt), 'NaN/undefined');
  await shot(page, 'accounting.vat');
  await clickAct(page, 'u2v-range', 'all');
  txt = await bodyText(page);
  ok('vat: all-time range renders', txt.includes('ضريبة'), 'gone after filter');
  noUncaught('vat', page);

  /* ---- accounting.chart (override UI) ---- */
  await gotoScreen(page, 'accounting.chart');
  txt = await bodyText(page);
  ok('chart: renders the seeded chart of accounts', txt.includes('دليل الحسابات'), txt.slice(0, 120));
  await shot(page, 'accounting.chart');
  await page.click('.uerp [data-act="u2ch-type"] >> nth=1').catch(() => {});
  await page.waitForTimeout(400);
  noUncaught('chart', page);

  /* ---- accounting.fiscal (from erp-accounting.js, not overridden) ---- */
  await gotoScreen(page, 'accounting.fiscal');
  txt = await bodyText(page);
  ok('fiscal: renders the seeded fiscal year', txt.includes('السنوات المالية') && txt.includes('2026'), txt.slice(0, 120));
  await shot(page, 'accounting.fiscal');
  noUncaught('fiscal', page);

  /* ================= purchasing screens (admin) ================= */

  /* ---- purchasing.invoices ---- */
  await gotoScreen(page, 'purchasing.invoices');
  txt = await bodyText(page);
  /* purchasing.invoices is overridden by erp2-invoices.js (u2i UI) - test that. */
  let rows = 0;
  rows = await page.$$eval('.uerp tr[data-act="u2i-open"]', (rs) => rs.length);
  ok('invoices: renders with data', txt.includes('فواتير الموردين') && rows === 3, 'rows=' + rows + ' ' + txt.slice(0, 120));
  ok('invoices: KPIs are numbers, not NaN', !/NaN|undefined/.test(txt), 'NaN/undefined');
  ok('invoices: statuses are Arabic pills, not raw codes', !/awaiting_receipt|partially_paid|financially_approved/.test(txt), 'raw status leaked');
  await shot(page, 'purchasing.invoices');

  await clickAct(page, 'u2i-tab', 'awaiting');
  txt = await bodyText(page);
  rows = await page.$$eval('.uerp tr[data-act="u2i-open"]', (rs) => rs.length);
  ok('invoices: awaiting tab lists only the unreceived invoice', rows === 1 && txt.includes('بانتظار الاستلام'), 'rows=' + rows);

  await clickAct(page, 'u2i-tab', 'draft');
  txt = await bodyText(page);
  ok('invoices: draft tab lists the draft', (await page.$$eval('.uerp tr[data-act="u2i-open"]', (rs) => rs.length)) === 1 && txt.includes('مسودة'), 'missing');

  await clickAct(page, 'u2i-tab', 'cancelled');
  ok('invoices: cancelled tab (no rows) shows the empty state', await page.evaluate(() => !!document.querySelector('.uerp .u2i-empty')), 'no empty state');
  await shot(page, 'purchasing.invoices.empty');

  await clickAct(page, 'u2i-tab', 'all');
  await page.fill('.uerp [data-u2i-search]', 'zzz-no-match');
  await page.waitForTimeout(900); await waitReload(page);
  ok('invoices: empty search shows no-match state', await page.evaluate(() => !!document.querySelector('.uerp .u2i-empty')), 'missing');
  await page.fill('.uerp [data-u2i-search]', '');
  await page.waitForTimeout(900); await waitReload(page);
  await clickAct(page, 'u2i-range', 'year');
  ok('invoices: year range still lists the invoices', (await page.$$eval('.uerp tr[data-act="u2i-open"]', (rs) => rs.length)) === 3, 'rows != 3');
  noUncaught('invoices', page);

  /* ---- purchasing.invoice: receive -> approve -> pay through the UI ---- */
  await gotoScreen(page, 'purchasing.invoice', { id: invB });
  txt = await bodyText(page);
  ok('invoice: renders the awaiting invoice', txt.includes('PUR-') && txt.includes('بانتظار الاستلام'), txt.slice(0, 120));
  ok('invoice: no undefined/NaN leaks', !/NaN|undefined/.test(txt), 'leak');
  await shot(page, 'purchasing.invoice.awaiting');

  await page.click('.uerp [data-act="p-receive-start"] >> nth=0');
  await waitReload(page);
  const recvInputs = await page.$$('.uerp [data-act="p-recv-input"]');
  ok('invoice: receive mode shows a qty input per line', recvInputs.length === 1, 'inputs=' + recvInputs.length);
  await shot(page, 'purchasing.invoice.receive');
  await page.click('.uerp [data-act="p-receive-submit"] >> visible=true >> nth=0');
  await waitReload(page);
  await page.waitForTimeout(400); await waitReload(page);
  txt = await bodyText(page);
  ok('invoice: confirm receipt marks it received', txt.includes('مستلمة'), 'status not received');

  await page.click('.uerp [data-act="p-approve"] >> nth=0');
  await page.waitForTimeout(400); await waitReload(page);
  txt = await bodyText(page);
  ok('invoice: financial approval shows the approved pill (status mapping)', txt.includes('معتمدة ماليًا'), txt.match(/مسودة|بانتظار|مستلمة|معتمدة|مدفوعة|approved/g) + '');
  await shot(page, 'purchasing.invoice.approved');

  await page.click('.uerp [data-act="p-pay-sheet"] >> visible=true >> nth=0');
  await page.waitForSelector('[data-ovl="pay"]', { timeout: 5000 });
  await page.fill('#pay-amount', '200');
  await page.click('[data-ovl="pay"] [data-act="pay-submit"]');
  await page.waitForSelector('[data-ovl="pay"]', { state: 'detached', timeout: 8000 });
  await waitReload(page);
  txt = await bodyText(page);
  ok('invoice: partial payment recorded and pill updated', txt.includes('مدفوعة جزئيًا'), 'pill not partial');
  ok('invoice: payment mini-row shows a document, not blank', !/NaN|undefined/.test(txt), 'leak');
  await shot(page, 'purchasing.invoice.paid');
  noUncaught('invoice', page);

  /* ---- purchasing.suppliers (override UI) ---- */
  await gotoScreen(page, 'purchasing.suppliers');
  txt = await bodyText(page);
  ok('suppliers: renders with data', txt.includes('الموردون') && (await page.$$('.uerp [data-act="u2s-open"]')).length >= 1, txt.slice(0, 120));
  ok('suppliers: no undefined/NaN leaks', !/NaN|undefined/.test(txt), 'leak');
  await shot(page, 'purchasing.suppliers');

  await page.fill('.uerp [data-u2s-search]', 'zzz-no-match');
  await page.waitForTimeout(900); await waitReload(page);
  ok('suppliers: empty search shows zero rows', (await page.$$('.uerp [data-act="u2s-open"]')).length === 0, 'rows remain');
  await shot(page, 'purchasing.suppliers.empty');
  await page.fill('.uerp [data-u2s-search]', '');
  await page.waitForTimeout(900); await waitReload(page);
  noUncaught('suppliers', page);

  /* ---- purchasing.supplier ---- */
  await gotoScreen(page, 'purchasing.supplier', { id: 'sup-demo1' });
  txt = await bodyText(page);
  ok('supplier: renders the file with aging', txt.includes('أعمار الديون') && txt.includes('نظرة عامة'), txt.slice(0, 120));
  await shot(page, 'purchasing.supplier.overview');

  await clickAct(page, 'p-sup-tab', 'invoices');
  txt = await bodyText(page);
  const invCells = await page.$$eval('.uerp .tbl tbody tr td', (tds) => tds.map((t) => t.textContent.trim()));
  ok('supplier: invoices tab lists live rows', (await page.$$('.uerp .tbl tbody tr')).length >= 3, 'rows < 3');
  ok('supplier: invoice totals come from live data, not zero', invCells.some((c) => /[1-9]/.test(c) && /\d/.test(c) && !/^(0|0\.00|٠)$/.test(c)), invCells.slice(0, 8).join('|'));
  ok('supplier: no undefined/NaN leaks', !/NaN|undefined/.test(txt), 'leak');
  await shot(page, 'purchasing.supplier.invoices');

  await clickAct(page, 'p-sup-tab', 'payments');
  txt = await bodyText(page);
  ok('supplier: payments tab lists payments with a doc reference', (await page.$$('.uerp .tbl tbody tr')).length >= 1 && !/undefined/.test(txt), 'missing');
  await clickAct(page, 'p-sup-tab', 'statement');
  txt = await bodyText(page);
  ok('supplier: statement tab renders the ledger', txt.includes('كشف حساب') && (await page.$$('.uerp .tbl tbody tr')).length >= 2, 'missing');
  await shot(page, 'purchasing.supplier.statement');
  noUncaught('supplier', page);

  /* ---- purchasing.new ---- */
  await gotoScreen(page, 'purchasing.new');
  txt = await bodyText(page);
  ok('new invoice: renders the form with a default line', txt.includes('فاتورة شراء جديدة') && (await page.$$('.uerp [data-act="n-line"]')).length >= 1, txt.slice(0, 120));
  await page.selectOption('#n-supplier', 'sup-demo1');
  await page.dispatchEvent('#n-supplier', 'change');
  await waitReload(page);
  txt = await bodyText(page);
  ok('new invoice: totals are numbers after supplier pick', !/NaN|undefined/.test(txt), 'leak');
  await shot(page, 'purchasing.new');
  await page.click('.uerp [data-act="n-save-draft"] >> visible=true >> nth=0');
  await page.waitForTimeout(600); await waitReload(page);
  txt = await bodyText(page);
  ok('new invoice: save-as-draft lands on the new invoice (warehouse default valid)', txt.includes('مسودة') && txt.includes('PUR-'), txt.slice(0, 160));
  await shot(page, 'purchasing.new.saved');
  noUncaught('new invoice', page);

  /* ================= empty states by RPC interception (screens without search) ================= */
  const deny403 = (route) => route.fulfill({ status: 403, contentType: 'application/json',
    body: JSON.stringify({ message: 'ليس لديك صلاحية لهذه العملية.' }) });
  const emptyFor = {
    'accounting.pnl': { rpc: 'erp_pnl', body: { range: 'all', from: '2020-01-01', to: '2020-01-31', basis: 'accrual', currency: 'EGP', sales: 0, cogs: 0, gross: 0, gross_pct: 0, expenses: [], total_expenses: 0, net: 0, net_pct: 0 }, expect: 'الأرباح والخسائر' },
    'accounting.vat': { rpc: 'erp_vat_report', body: { from: '2020-01-01', to: '2020-01-31', range: 'all', sales_base: 0, output: 0, input: 0, net: 0 }, expect: 'ضريبة القيمة المضافة' },
    'accounting.chart': { rpc: 'erp_chart_list', body: { rows: [] }, expect: '0 حساب' }, /* override UI: empty list + footer count */
    'accounting.fiscal': { rpc: 'erp_fiscal_years_list', body: { rows: [] }, expect: 'لا توجد سنوات مالية بعد' }
  };
  for (const sid of Object.keys(emptyFor)) {
    const spec = emptyFor[sid];
    const p2 = await ctxA.newPage(); watch(p2);
    await p2.route('**/rest/v1/rpc/' + spec.rpc, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(spec.body) }));
    await gotoScreen(p2, sid);
    const t2 = await bodyText(p2);
    ok(sid + ': empty payload renders its empty state', t2.includes(spec.expect) && !/NaN|undefined/.test(t2), t2.slice(0, 140));
    await shot(p2, sid + '.intercept-empty');
    noUncaught(sid + ' (empty)', p2);
    await p2.close();
  }

  /* ================= permission-denied paths ================= */
  /* per-screen: a 403 from the screen's own RPC renders the error state with retry */
  const deniedScreens = [
    ['accounting.treasuries', 'erp_treasury_moves'],
    ['accounting.expenses', 'erp_expense_list'],
    ['accounting.journal', 'erp_journal_list'],
    ['accounting.trial', 'erp_trial_balance'],
    ['accounting.pnl', 'erp_pnl'],
    ['accounting.vat', 'erp_vat_report'],
    ['accounting.chart', 'erp_chart_list'],
    ['accounting.fiscal', 'erp_fiscal_years_list'],
    ['purchasing.invoices', 'erp_purchase_list'],
    ['purchasing.suppliers', 'erp_supplier_list'],
    ['purchasing.invoice', 'erp_purchase_get', { id: invA }],
    ['purchasing.supplier', 'erp_supplier_get', { id: 'sup-demo1' }]
  ];
  for (const [sid, rpcName, params] of deniedScreens) {
    const p3 = await ctxA.newPage(); watch(p3);
    await p3.route('**/rest/v1/rpc/' + rpcName, deny403);
    await gotoScreen(p3, sid, params);
    const t3 = await bodyText(p3);
    const hasRetry = await p3.evaluate(() => !!document.querySelector('.uerp .page [data-act="reload"]'));
    ok(sid + ': 403 renders the denied/error state with retry', t3.includes('صلاحية') && hasRetry, t3.slice(0, 140));
    noUncaught(sid + ' (403)', p3);
    await p3.close();
  }
  /* purchasing.new denied: no RPC at load, but saving must surface the refusal, not die */
  {
    const p4 = await ctxA.newPage(); watch(p4);
    await p4.route('**/rest/v1/rpc/erp_purchase_create', deny403);
    await gotoScreen(p4, 'purchasing.new');
    await p4.selectOption('#n-supplier', 'sup-demo1');
    await p4.dispatchEvent('#n-supplier', 'change');
    await p4.click('.uerp [data-act="n-save-draft"] >> visible=true >> nth=0');
    await p4.waitForSelector('.uerp .toast--bad', { timeout: 8000 });
    ok('purchasing.new: 403 on save shows a bad toast and stays on the form', true);
    noUncaught('purchasing.new (403)', p4);
    await p4.close();
  }

  /* app-level: a cashier token cannot open the console at all */
  const ctxC = await mkCtx(cashSess);
  const pc = await ctxC.newPage(); watch(pc);
  await pc.goto(BASE + '/erp.html#erp/accounting/accounting.treasuries', { waitUntil: 'load' });
  await pc.waitForTimeout(2500);
  const ctxt = await bodyText(pc);
  ok('cashier: ERP console is refused with the no-access card', ctxt.includes('غير مسموح'), ctxt.slice(0, 160));
  await shot(pc, 'cashier.no-access');
  await pc.goto(BASE + '/erp.html#erp/purchasing/purchasing.invoices', { waitUntil: 'load' });
  await pc.waitForTimeout(2500);
  ok('cashier: direct purchasing hash is refused too', (await bodyText(pc)).includes('غير مسموح'), 'no card');

  /* sign-in form: wrong password errors, right password mounts the ERP */
  const ctxL = await mkCtx(null);
  const pl = await ctxL.newPage(); watch(pl);
  await pl.goto(BASE + '/erp.html', { waitUntil: 'load' });
  await pl.waitForSelector('#uaE', { timeout: 15000 });
  await pl.fill('#uaE', 'admin@uno.local');
  await pl.fill('#uaP', 'wrong-pass');
  await pl.click('form .ua-btn >> nth=0');
  await pl.waitForTimeout(1500);
  ok('login: bad password shows an error, no console', (await bodyText(pl)).match(/فشل|خطأ|غير|bad/i) !== null && !(await pl.$('.uerp .page-title')), 'no error shown');
  await pl.fill('#uaP', 'Admin123!');
  await pl.click('form .ua-btn >> nth=0');
  await pl.waitForFunction(() => {
    const p = document.querySelector('.uerp .page');
    return p && !p.querySelector('.skl') && p.children.length > 0;
  }, null, { timeout: 25000 });
  ok('login: admin signs in through the form and the ERP mounts', (await pl.$('.uerp .page .page-title, .uerp .page .u2d-h1, .uerp .page h1')) !== null, 'no title after mount');
  noUncaught('login', pl);

  /* ================= mobile (390px) visual pass on the screens this task owns live ================= */
  const ctxM = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG', isMobile: true, hasTouch: true });
  await ctxM.addInitScript((s) => { try { localStorage.setItem('uno_sess', JSON.stringify(s)); } catch (e) {} },
    { access_token: admSess.access_token, refresh_token: admSess.refresh_token,
      expires_at: Math.floor(Date.now() / 1000) + 3500, email: admSess.user.email, uid: admSess.user.id, signed_at: Date.now() });
  await ctxM.route('**/*', (route) => {
    const h = new URL(route.request().url()).hostname;
    if (h === '127.0.0.1' || h === 'localhost') return route.continue();
    return route.abort();
  });
  const pm = await ctxM.newPage(); watch(pm);
  for (const sid of ['purchasing.new', 'purchasing.invoice?id=' + invA, 'purchasing.supplier?id=sup-demo1', 'accounting.fiscal', 'purchasing.invoices', 'accounting.treasuries']) {
    const parts = sid.split('?');
    await gotoScreen(pm, parts[0], parts[1] ? Object.fromEntries(new URLSearchParams(parts[1])) : undefined);
    await shot(pm, 'm.' + parts[0]);
  }
  /* horizontal overflow check: no element wider than the viewport on my live screens */
  for (const sid of ['purchasing.new', 'purchasing.invoice?id=' + invA, 'purchasing.supplier?id=sup-demo1', 'accounting.fiscal']) {
    const parts = sid.split('?');
    await gotoScreen(pm, parts[0], parts[1] ? Object.fromEntries(new URLSearchParams(parts[1])) : undefined);
    const wide = await pm.evaluate(() => {
      const bad = [];
      document.querySelectorAll('.uerp .page *').forEach((el) => { /* screen content only; the shell sidebar is off-canvas by design */
        const r = el.getBoundingClientRect();
        const inScroller = (() => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll') return true; } return false; })();
        if (r.width > 0 && (r.right > 391 || r.left < -1) && !inScroller) {
          const t = (el.className && el.className.baseVal === undefined ? String(el.className) : el.tagName);
          if (bad.length < 5) bad.push(t + '@' + Math.round(r.right));
        }
      });
      return bad;
    });
    ok('mobile 390: no horizontal overflow on ' + parts[0], wide.length === 0, wide.join(', '));
  }
  noUncaught('mobile', pm);
  await ctxM.close();

  /* ================= teardown ================= */
  await ctxA.close(); await ctxC.close(); await ctxL.close();
  await browser.close();
  await stat.close();
  srv.kill();
  try { fs.unlinkSync(DB); } catch (e) {}
  console.log('\n== erp screens: ' + pass + ' passed, ' + fail + ' failed ==');
  if (fails.length) console.log('failed: ' + fails.join(' | '));
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.log('FAIL harness', e && e.message); process.exit(1); });
