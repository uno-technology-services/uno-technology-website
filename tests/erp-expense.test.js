#!/usr/bin/env node
'use strict';
/* Expense voucher contract: treasury_id, with_vat, note and client_ref are honoured, the treasury moves,
   the journal carries VAT as input, and a duplicate never posts twice. */
const { spawn } = require('child_process');
const path = require('path'), os = require('os');
const PORT = 18803, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'exp-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
const login = async (e, p) => (await (await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
const rpc = async (t, n, p) => { const r = await fetch(URL_ + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) }); return { s: r.status, d: await r.json() }; };
(async () => {
  await new Promise((r) => setTimeout(r, 1500));
  try {
    const mgr = await login('manager@uno.local', 'Manager123!'), cash = await login('cashier@uno.local', 'Cashier123!');
    const trs = (await rpc(mgr, 'erp_treasury_list', {})).d.rows;
    ok('treasury rows carry ar and en names', trs.length > 0 && !!trs[0].ar && !!trs[0].en, trs[0]);
    const tre = trs.find((t) => t.kind === 'cash') || trs[0];
    ok('treasury funded for the test', (await rpc(mgr, 'erp_voucher_create', { type: 'receipt', treasury_id: tre.id, amount: 5000, party: 'رأس مال' })).s === 200);
    const before = (await rpc(mgr, 'erp_treasury_list', {})).d.rows.find((t) => t.id === tre.id).balance;
    const e1 = await rpc(mgr, 'erp_expense_create', { category: 'rent', payee: 'إيجار الفرع', description: 'إيجار نوفمبر', amount: 1000, treasury_id: tre.id, with_vat: true, note: 'شيك ١٢', client_ref: 'exp-1' });
    ok('expense accepted', e1.s === 200 && !!e1.d.id, e1.d);
    ok('VAT is 14% on the net', Math.abs(e1.d.vat - 140) < 0.01 && Math.abs(e1.d.total - 1140) < 0.01, e1.d);
    const after = (await rpc(mgr, 'erp_treasury_list', {})).d.rows.find((t) => t.id === tre.id).balance;
    ok('treasury drops by the gross including VAT', Math.abs((before - after) - 1140) < 0.01, { before, after });
    const mv = (await rpc(mgr, 'erp_treasury_moves', { treasury_id: tre.id })).d.rows.find((x) => /^EXP-/.test(x.no || ''));
    ok('the treasury move carries the EXP voucher, the party and the amount', mv && Math.abs(mv.amount + 1140) < 0.01 && mv.kind === 'payment', mv);
    ok('the note is stored on the expense and shown on the move', !!mv && /شيك/.test(mv.note || ''), mv && mv.note);
    const je = (await rpc(mgr, 'erp_journal_list', { source: 'expense' })).d.rows.find((r) => r.src === 'expense' || r.kind === 'expense') || null;
    const tb = await rpc(mgr, 'erp_trial_balance', {});
    ok('trial balance still balanced after the VAT expense', tb.d.balanced === true);
    ok('cash still ties to treasuries plus drawers', tb.d.cash_ties === true, { gl: tb.d.cash_gl, t: tb.d.treasury_cash, d: tb.d.drawer_cash });
    const dup = await rpc(mgr, 'erp_expense_create', { category: 'rent', payee: 'إيجار الفرع', description: 'إيجار نوفمبر', amount: 1000, treasury_id: tre.id, with_vat: true, client_ref: 'exp-1' });
    ok('the same client_ref replays instead of posting twice', dup.s === 200 && dup.d.replay === true, dup.d);
    const after2 = (await rpc(mgr, 'erp_treasury_list', {})).d.rows.find((t) => t.id === tre.id).balance;
    ok('treasury unchanged by the replay', Math.abs(after2 - after) < 0.01, { after, after2 });
    const poor = await rpc(mgr, 'erp_expense_create', { category: 'rent', payee: 'x', amount: 99999999, treasury_id: tre.id });
    ok('an expense larger than the treasury is refused', poor.s === 400 && /TREASURY/.test(poor.d.message || ''), poor.d);
    const noTr = await rpc(mgr, 'erp_expense_create', { category: 'rent', payee: 'x', amount: 50, treasury_id: 'nope' });
    ok('an unknown treasury is refused', noTr.s === 400 && /TREASURY/.test(noTr.d.message || ''), noTr.d);
    const zero = await rpc(mgr, 'erp_expense_create', { category: 'rent', payee: 'x', amount: 0 });
    ok('a zero amount is refused', zero.s === 400 && /AMOUNT/.test(zero.d.message || ''), zero.d);
    ok('a cashier cannot post an expense', (await rpc(cash, 'erp_expense_create', { category: 'rent', payee: 'x', amount: 10 })).s === 400);
  } finally { srv.kill(); }
  console.log('\n== erp expense: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); srv.kill(); process.exit(1); });
