#!/usr/bin/env node
'use strict';
/* Cross-module E2E over the whole staff cycle: manager creates a job with a stock part and assigns it,
   technician checks in, works the checklist, sends it for approval, manager approves, stock is deducted
   once and the ledger agrees, the task and the chat land on the manager overview, then the same item is
   sold at the POS and every number still reconciles. Restart in the middle, and duplicate operations. */
const { spawn } = require('child_process');
const path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
const PORT = 18802, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'staff-e2e-' + process.pid + '.db');
let pass = 0, fail = 0, srv = null;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const dbq = (sql, ...a) => { const d = new DatabaseSync(DB, { readOnly: true }); try { return d.prepare(sql).all(...a); } finally { d.close(); } };
async function ready() { for (let i = 0; i < 100; i++) { try { await fetch(URL_ + '/rest/v1/', { headers: { Authorization: 'Bearer x.y.z' } }); return true; } catch (e) { await new Promise((r) => setTimeout(r, 80)); } } return false; }
async function start() { srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' }); if (!(await ready())) throw new Error('server did not start'); }
const stop = async () => { if (srv) { srv.kill('SIGKILL'); srv = null; await new Promise((r) => setTimeout(r, 250)); } };
const login = async (e, p) => (await (await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
const rpc = async (t, n, p) => { const r = await fetch(URL_ + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) }); return { s: r.status, d: await r.json() }; };
const get = async (t, q) => (await fetch(URL_ + '/rest/v1/' + q, { headers: { Authorization: 'Bearer ' + t } })).json();
const bad = (r, code) => r.s === 400 && String(r.d.message || '').startsWith(code + ':');
(async () => {
  await start();
  try {
    let admin = await login('admin@uno.local', 'Admin123!'), mgr = await login('manager@uno.local', 'Manager123!');
    let cash = await login('cashier@uno.local', 'Cashier123!'), tech = await login('tech@uno.local', 'Tech123!');
    const stockOf = async (pid) => Number((await get(mgr, 'core_stock_levels?product_id=eq.' + pid + '&warehouse_id=eq.wh-1'))[0].qty);

    /* 1) manager plans the work: a job with a checklist and a part taken from stock */
    const j = await rpc(mgr, 'job_create', { p_title: 'تركيب شبكة عميل', p_details: '٦ نقاط', p_site: 'شارع الجمهورية', p_phone: '01000000000',
      p_priority: 'high', p_checklist: ['تمديد الكابل', 'تركيب السويتش', 'اختبار السرعة'], p_ref: 'e2e-job-1' });
    ok('manager creates the job', j.s === 200 && !!j.d, j.d);
    const jobId = j.d;
    ok('job_create is idempotent on the client ref', (await rpc(mgr, 'job_create', { p_title: 'x', p_ref: 'e2e-job-1' })).d === jobId);
    const part = await rpc(mgr, 'job_add_part', { p_job: jobId, p_name: 'زبادي', p_qty: 4, p_item: 'p-yogurt' });
    ok('part recorded against a real item', part.s === 200, part.d);
    ok('manager assigns the technician', (await rpc(mgr, 'job_assign', { p_job: jobId, p_user: 'u-tech' })).s === 200);
    ok('assigned job shows on the technician list', (await rpc(tech, 'jobs_list')).d.some((x) => x.id === jobId));
    const yogurtBefore = await stockOf('p-yogurt');

    /* 2) attendance */
    ok('technician checks in', (await rpc(tech, 'hr_checkin')).s === 200);
    ok('a second check-in the same day is refused', bad(await rpc(tech, 'hr_checkin'), 'ALREADY'));
    ok('hr_today shows the check-in', (await rpc(tech, 'hr_today')).d.today.check_in != null);
    ok('manager sees one person checked in today', (await rpc(mgr, 'mgr_overview')).d.attendance.in >= 1);

    /* 3) the technician works the job */
    ok('on the way', (await rpc(tech, 'job_set_status', { p_job: jobId, p_to: 'on_the_way' })).s === 200);
    ok('in progress', (await rpc(tech, 'job_set_status', { p_job: jobId, p_to: 'in_progress' })).s === 200);
    ok('a bad transition is refused', bad(await rpc(tech, 'job_set_status', { p_job: jobId, p_to: 'closed' }), 'STATE'));
    const items = (await rpc(tech, 'job_get', { p_job: jobId })).d.checklist;
    for (const it of items) ok('checklist item done: ' + it.label, (await rpc(tech, 'job_check', { p_item: it.id, p_done: true })).s === 200);
    ok('technician sends it for approval', (await rpc(tech, 'job_set_status', { p_job: jobId, p_to: 'pending_approval' })).s === 200);
    ok('technician cannot approve his own job', bad(await rpc(tech, 'job_set_status', { p_job: jobId, p_to: 'approved' }), 'FORBIDDEN'));
    ok('manager sees it waiting for approval', (await rpc(mgr, 'mgr_overview')).d.jobs.pending_approval === 1);
    ok('stock untouched before approval', (await stockOf('p-yogurt')) === yogurtBefore);

    /* 4) approval deducts stock exactly once */
    ok('manager approves', (await rpc(mgr, 'job_set_status', { p_job: jobId, p_to: 'approved' })).s === 200);
    ok('stock deducted by 4 on approval', Math.abs((yogurtBefore - (await stockOf('p-yogurt'))) - 4) < 0.0001, { before: yogurtBefore, after: await stockOf('p-yogurt') });
    const moves = dbq('select id,qty,source_type,client_ref from core_stock_moves where source_id=?', jobId);
    ok('exactly one job stock move', moves.length === 1 && Math.abs(moves[0].qty + 4) < 0.0001, moves);
    ok('re-approval is refused, so nothing is deducted twice', (await rpc(mgr, 'job_set_status', { p_job: jobId, p_to: 'approved' })).s === 400);
    ok('stock still deducted once', Math.abs((yogurtBefore - (await stockOf('p-yogurt'))) - 4) < 0.0001);
    ok('the ledger reconciles after the job', (await rpc(mgr, 'erp_stock_reconcile')).d.ok === true);
    const jl = dbq("select id from journal_entries where source_type='job_part' and entry_kind='job_parts'");
    ok('the consumed part posts one job cost entry', jl.length === 1, jl);
    const tbJob = await rpc(mgr, 'erp_trial_balance', {});
    ok('inventory GL still ties after the job cost', tbJob.d.ties_inventory === true, { gl: tbJob.d.ties_inventory, stock: tbJob.d.stock_value });

    /* 5) tasks and chats */
    const taskId = (await rpc(mgr, 'task_create', { p_title: 'تسليم تقرير التركيب', p_user: 'u-tech', p_due: new Date().toISOString().slice(0, 10) })).d;
    ok('manager creates a task for the technician', !!taskId);
    ok('the task shows on the technician list', (await rpc(tech, 'tasks_list')).d.some((t) => t.id === taskId));
    ok('technician completes the task', (await rpc(tech, 'task_done', { p_id: taskId, p_done: true })).s === 200);
    ok('task is done on the manager list', (await rpc(mgr, 'tasks_list')).d.find((t) => t.id === taskId).status === 'done');
    ok('technician replies in the customer chat', (await rpc(tech, 'chat_send', { p_chat: 'sc-demo-2', p_body: 'تم التواصل مع العميل' })).s === 200);
    const chat = (await rpc(mgr, 'chat_get', { p_chat: 'sc-demo-2' })).d;
    ok('the reply is stored and the chat waits for the customer', chat.status === 'wait' && chat.messages.some((m) => /تم التواصل/.test(m.body)), chat.status);
    ok('duplicate photo upload of the same path returns the same id', (await rpc(tech, 'job_photo_add', { p_job: jobId, p_path: 'e2e.jpg' })).d === (await rpc(tech, 'job_photo_add', { p_job: jobId, p_path: 'e2e.jpg' })).d);

    /* 6) the same item is sold at the till and everything still ties */
    ok('cashier opens a shift', (await rpc(cash, 'pos_shift_open', { cash: 300, idem: 'e2e-shift' })).s === 200);
    const s1 = await rpc(cash, 'pos_sale', { idem: 'e2e-sale-1', items: [{ product_id: 'p-yogurt', warehouse_id: 'wh-1', description: 'زبادي', qty: 2, unit_price: 7.5 }], payments: [{ method: 'cash', amount: 15 }] });
    ok('sale of the same item succeeds', s1.s === 200, s1.d);
    ok('stock after the sale is the job level minus 2', Math.abs((yogurtBefore - 4 - (await stockOf('p-yogurt'))) - 2) < 0.0001);
    ok('the duplicate sale books once', (await rpc(cash, 'pos_sale', { idem: 'e2e-sale-1', items: [{ product_id: 'p-yogurt', warehouse_id: 'wh-1', description: 'زبادي', qty: 2, unit_price: 7.5 }], payments: [{ method: 'cash', amount: 15 }] })).d.replay === true);
    ok('stock unchanged after the duplicate', Math.abs(yogurtBefore - 6 - (await stockOf('p-yogurt'))) < 0.0001);
    const tb = await rpc(mgr, 'erp_trial_balance', {});
    ok('trial balance still balanced', tb.d.balanced === true);
    ok('inventory GL still ties to stock value', tb.d.ties_inventory === true);
    ok('cash still ties to treasuries plus drawers', tb.d.cash_ties === true, { gl: tb.d.cash_gl, t: tb.d.treasury_cash, d: tb.d.drawer_cash });
    ok('the sale shows in the daily report', (await rpc(mgr, 'erp_sales_daily', {})).d.totals.invoices === 1);
    ok('the item shows in item profitability', (await rpc(mgr, 'erp_item_profit', {})).d.items.some((x) => x.product_id === 'p-yogurt' && Math.abs(x.qty - 2) < 0.0001));

    /* 7) power cut: kill the backend and prove the whole chain survived intact */
    await stop(); await start();
    mgr = await login('manager@uno.local', 'Manager123!'); tech = await login('tech@uno.local', 'Tech123!');
    const after = (await rpc(mgr, 'job_get', { p_job: jobId })).d;
    ok('job is still approved after the restart', after.status === 'approved', after.status);
    ok('the part is still marked consumed', after.parts[0] && after.parts[0].consumed_at != null, after.parts);
    ok('the checklist is still complete', after.checklist.every((c) => c.done === true));
    ok('the history survived', after.history.length >= 5, after.history.length);
    ok('attendance survived', (await rpc(tech, 'hr_today')).d.today.check_in != null);
    ok('the task is still done', (await rpc(mgr, 'tasks_list')).d.find((t) => t.id === taskId).status === 'done');
    ok('the chat reply survived', (await rpc(mgr, 'chat_get', { p_chat: 'sc-demo-2' })).d.messages.some((m) => /تم التواصل/.test(m.body)));
    ok('stock is unchanged by the restart', Math.abs(yogurtBefore - 6 - (await stockOf('p-yogurt'))) < 0.0001);
    ok('nothing double-deducted after restart', (await rpc(mgr, 'job_set_status', { p_job: jobId, p_to: 'approved' })).s === 400 && Math.abs(yogurtBefore - 6 - (await stockOf('p-yogurt'))) < 0.0001);
    ok('the ledger reconciles after the restart', (await rpc(mgr, 'erp_stock_reconcile')).d.ok === true);

    /* 8) error states the pages rely on */
    ok('unknown job id is NOT_FOUND', bad(await rpc(mgr, 'job_get', { p_job: 'nope' }), 'NOT_FOUND'));
    const j2 = (await rpc(mgr, 'job_create', { p_title: 'مهمة أخطاء', p_ref: 'e2e-job-2' })).d;
    ok('a part with no quantity is refused', bad(await rpc(mgr, 'job_add_part', { p_job: j2, p_name: 'x', p_qty: 0 }), 'QTY'));
    ok('a part on an unknown item is refused', bad(await rpc(mgr, 'job_add_part', { p_job: j2, p_name: 'x', p_qty: 1, p_item: 'nope' }), 'ITEM'));
    ok('a part on an approved job is refused', bad(await rpc(mgr, 'job_add_part', { p_job: jobId, p_name: 'x', p_qty: 1 }), 'STATE'));
    ok('an empty task title is refused', bad(await rpc(mgr, 'task_create', { p_title: '  ', p_user: 'u-tech' }), 'TITLE'));
    ok('a leave request with bad dates is refused', bad(await rpc(tech, 'hr_leave_request', { p_kind: 'annual', p_from: '2026-12-10', p_to: '2026-12-01' }), 'DATE'));
    ok('a bad date range on attendance is refused', bad(await rpc(mgr, 'hr_attendance_list', { p_from: 'xx' }), 'DATE'));
    ok('an empty chat message is refused', bad(await rpc(tech, 'chat_send', { p_chat: 'sc-demo-1', p_body: '   ' }), 'BODY'));
    const forged = await fetch(URL_ + '/rest/v1/rpc/jobs_list', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer a.b.c' }, body: '{}' });
    ok('a forged token is 401', forged.status === 401, forged.status);
  } finally {
    await stop();
    for (const x of ['', '-shm', '-wal']) try { require('fs').unlinkSync(DB + x); } catch (e) {}
  }
  console.log('\n== staff e2e: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error('FATAL', e); await stop(); process.exit(1); });
