#!/usr/bin/env node
'use strict';
/* One shop day where the field team is part of it: a till sale, a job whose parts come out of stock,
   a treasury expense, the shift closed, and then the books. The point is the join: the job must cost
   the inventory account, the ledger must still tie, and the manager's overview must reflect the job
   the technician finished.  Run: node tests/day-with-jobs.test.js */
const { spawn } = require('child_process');
const path = require('path'), os = require('os');
const PORT = 18833, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'dayjobs-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
const login = async (e, p) => (await (await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
const rpc = async (t, n, p) => { const r = await fetch(URL_ + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) }); return { s: r.status, d: await r.json() }; };

(async () => {
  await sleep(1800);
  try {
    const adm = await login('admin@uno.local', 'Admin123!');
    const mgr = await login('manager@uno.local', 'Manager123!');
    const tech = await login('tech@uno.local', 'Tech123!');
    const cash = await login('cashier@uno.local', 'Cashier123!');
    ok('every role signs in', !!adm && !!mgr && !!tech && !!cash);

    const stockOf = async () => {
      const r = await rpc(adm, 'erp_stock_balances', { warehouse_id: 'wh-1' });
      return Number(((r.d.rows || []).find((x) => x.product_id === 'p-water') || {}).qty || 0);
    };
    const cogsNow = async () => Number((await rpc(adm, 'erp_pnl', { range: 'month' })).d.cogs || 0);

    /* the day starts */
    ok('shift opens with 300 in the drawer', (await rpc(cash, 'pos_shift_open', { cash: 300, idem: 'dj-shift' })).s === 200);
    await rpc(adm, 'erp_stock_move', { product_id: 'p-water', warehouse_id: 'wh-1', qty: 50, source_type: 'opening', unit_cost: 4 });
    const stockStart = await stockOf();
    ok('the opening stock lands', stockStart >= 50, stockStart);

    /* a sale over the counter */
    const sale = await rpc(cash, 'pos_sale', { idem: 'dj-sale', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', qty: 2, unit_price: 10 }], payments: [{ method: 'cash', amount: 22.8 }] });
    ok('a cash sale of 2 units goes through', sale.s === 200 && !!sale.d.number, sale.d);

    /* the field team: a job that takes 3 units out of the same stock */
    const cogsBefore = await cogsNow();
    const jobId = (await rpc(mgr, 'job_create', { p_title: 'تركيب مضخة', p_ref: 'dj-job', p_assigned_to: 'u-tech', p_checklist: ['تسجيل الوصول'] })).d;
    ok('the manager creates the job', !!jobId && typeof jobId === 'string', jobId);
    const part = await rpc(tech, 'job_add_part', { p_job: jobId, p_item: 'p-water', p_qty: 3, p_client_ref: 'dj-part' });
    ok('the technician adds a part from stock', part.s === 200, part.d);
    const jobGet = (await rpc(tech, 'job_get', { p_job: jobId })).d;
    for (const it of (jobGet.checklist || jobGet.items || [])) await rpc(tech, 'job_check', { p_item: it.id, p_done: true });
    for (const to of ['on_the_way', 'in_progress', 'pending_approval']) {
      const r = await rpc(tech, 'job_set_status', { p_job: jobId, p_to: to });
      ok('the technician moves the job to ' + to, r.s === 200, r.d);
    }
    const approve = await rpc(mgr, 'job_set_status', { p_job: jobId, p_to: 'approved' });
    ok('the manager approves the job', approve.s === 200, approve.d);
    const cogsAfter = await cogsNow();
    ok('approval costs the parts against profit', cogsAfter > cogsBefore, { cogsBefore, cogsAfter });
    const stockAfterJob = await stockOf();
    ok('the part left stock exactly once', Math.abs((stockStart - stockAfterJob) - 5) < 0.001, { stockStart, stockAfterJob });

    /* a treasury expense and the shift closing */
    ok('the treasury is funded', (await rpc(adm, 'erp_voucher_create', { type: 'receipt', treasury_id: 'tre-main', amount: 3000, party: 'رأس مال', client_ref: 'dj-cap' })).s === 200);
    const expR = await rpc(adm, 'erp_expense_create', { category: 'utilities', description: 'كهرباء', amount: 100, treasury_id: 'tre-main', client_ref: 'dj-exp' });
    ok('a treasury expense posts', expR.s === 200, expR.d);
    const exp = (await rpc(cash, 'pos_shift_expected', {})).d;
    const close = await rpc(cash, 'pos_shift_close', { counted: exp.expected });
    ok('the shift closes with the drawer it computed', close.s === 200 && Math.abs(close.d.diff) < 0.01, close.d);

    /* the books */
    const tb = (await rpc(adm, 'erp_trial_balance', {})).d;
    ok('the trial balance is balanced', tb.balanced === true, tb);
    ok('inventory GL ties the stock ledger', tb.ties_inventory === true, { stock: tb.stock_value });
    const rec = (await rpc(adm, 'erp_stock_reconcile', {})).d;
    ok('the stock ledger agrees with the cached levels', rec.ok === true && (rec.mismatches || []).length === 0, rec.mismatches);
    const pnl = (await rpc(adm, 'erp_pnl', { range: 'month' })).d;
    ok('the P&L carries both the sale and the job cost', pnl.sales > 0 && pnl.cogs > 0 && pnl.gross < pnl.sales, pnl);
    const vat = (await rpc(adm, 'erp_vat_report', { range: 'month' })).d;
    ok('VAT output equals input plus net', Math.abs(vat.output - (vat.input + vat.net)) < 0.02, vat);
    const ov = (await rpc(mgr, 'mgr_overview', {})).d;
    ok('the manager overview answers for the day', !!ov && (ov.jobs || ov.tasks || ov.attendance), Object.keys(ov || {}));
    const jobs = (await rpc(mgr, 'jobs_list', {})).d;
    const mine = (Array.isArray(jobs) ? jobs : jobs.rows || []).filter((j) => j.id === jobId);
    ok('the approved job shows as approved in the list', mine.length === 1 && (mine[0].status === 'approved' || mine[0].status === 'closed'), mine[0] && mine[0].status);
  } catch (e) {
    fail++; console.log('FAIL suite threw', e && e.message);
  } finally {
    try { srv.kill(); } catch (e) {}
    try { require('fs').unlinkSync(DB); } catch (e) {}
  }
  console.log('== day with jobs: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
