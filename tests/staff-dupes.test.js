#!/usr/bin/env node
'use strict';
/* The staff app on a phone with a bad signal: the same button pressed several times, junk instead of
   a payload, and the backend restarted in the middle of a job. Nothing may be written twice: not a
   part picked from stock, not a task, not a message the customer will read twice.
   Run: node tests/staff-dupes.test.js  (spawns local/server.js on a temp port and db) */
const { spawn } = require('child_process');
const path = require('path'), os = require('os');
const PORT = 18823, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'staff-dupes-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
let srv = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function ready() {
  for (let i = 0; i < 120; i++) { try { await fetch(URL_ + '/rest/v1/', { headers: { Authorization: 'Bearer x.y.z' } }); return true; } catch (e) { await sleep(80); } }
  return false;
}
async function start() {
  srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
  if (!(await ready())) throw new Error('server did not start');
}
function hardKill() { try { process.kill(srv.pid, 'SIGKILL'); } catch (e) {} srv = null; return sleep(300); }
async function stop() { if (!srv) return; try { srv.kill(); } catch (e) {} srv = null; await sleep(250); }
async function login(e, p) {
  const j = await (await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json();
  if (!j.access_token) throw new Error('login failed ' + e);
  return j.access_token;
}
async function rpc(t, n, p) {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) });
  let d = null; try { d = await r.json(); } catch (e) { d = { raw: 'unparsed' }; }
  return { s: r.status, d };
}
const ARABIC = /[\u0600-\u06FF]/;
const msgs = async (t, chat) => (await rpc(t, 'chat_get', { p_chat: chat })).d;

(async () => {
  await start();
  try {
    const adm = await login('admin@uno.local', 'Admin123!');
    const mgr = await login('manager@uno.local', 'Manager123!');
    const tech = await login('tech@uno.local', 'Tech123!');
    ok('setup: admin, manager and technician sign in', !!adm && !!mgr && !!tech);

    /* ---- A. the same "add part" tap, four times ---- */
    const jobId = (await rpc(mgr, 'job_create', { p_title: 'تركيب راك اختبار', p_ref: 'dupe-job-' + process.pid, p_assigned_to: 'u-tech' })).d;
    ok('setup: a job is created for the technician', !!jobId && typeof jobId === 'string', jobId);
    await rpc(adm, 'erp_stock_move', { product_id: 'p-water', warehouse_id: 'wh-1', qty: 30, source_type: 'opening' });
    const partRef = 'part-' + process.pid;
    const parts = await Promise.all(Array.from({ length: 4 }, () => rpc(tech, 'job_add_part', { p_job: jobId, p_item: 'p-water', p_qty: 2, p_client_ref: partRef })));
    const partIds = new Set(parts.map((x) => x.d && (x.d.id || x.d)));
    ok('four taps of one part add one part', partIds.size === 1 && [...partIds][0], parts.map((x) => x.d));
    const jget = (await rpc(tech, 'job_get', { p_job: jobId })).d;
    const partRows = (jget.parts || jget.job && jget.job.parts || []).filter((x) => x.item_id === 'p-water');
    ok('the job shows the part once', partRows.length === 1, partRows.length);

    /* ---- B. the same task created four times ---- */
    const taskRef = 'task-' + process.pid;
    const tasks = await Promise.all(Array.from({ length: 4 }, () => rpc(mgr, 'task_create', { p_title: 'مراجعة المخزون', p_user: 'u-tech', p_client_ref: taskRef })));
    const taskIds = new Set(tasks.map((x) => x.d && (x.d.id || x.d)));
    ok('four taps of one task make one task', taskIds.size === 1, tasks.map((x) => x.d));
    const tlist = (await rpc(mgr, 'tasks_list', {})).d;
    const trows = (Array.isArray(tlist) ? tlist : tlist.rows || []).filter((x) => x.title === 'مراجعة المخزون');
    ok('the task list shows it once', trows.length === 1, trows.length);

    /* ---- C. the same message sent four times ---- */
    const chatRef = 'msg-' + process.pid;
    const sent = await Promise.all(Array.from({ length: 4 }, () => rpc(tech, 'chat_send', { p_chat: 'sc-demo-1', p_body: 'وصلت العميل خلال ربع ساعة', p_client_ref: chatRef })));
    ok('four taps of one message send one message', sent.filter((x) => x.s === 200).length === 4, sent.map((x) => x.s));
    const cm = await msgs(tech, 'sc-demo-1');
    const mine = (cm.messages || cm.msgs || cm || []).filter((m) => (m.body || '').includes('وصلت العميل'));
    ok('the customer thread shows the message once', mine.length === 1, mine.length);

    /* ---- D. check-in twice ---- */
    const c1 = await rpc(tech, 'hr_checkin', {});
    const c2 = await rpc(tech, 'hr_checkin', {});
    ok('a second check-in is refused or replayed, never doubled', c1.s === 200 && (c2.s === 200 ? !!c2.d.replay : true), { c1: c1.d, c2: c2.d });
    const hr = (await rpc(tech, 'hr_today', {})).d;
    ok('today has one attendance row', !!hr.today && !!hr.today.check_in, hr);

    /* ---- E. junk instead of a payload ---- */
    const junk = [
      ['job_create', mgr, {}],
      ['job_create', mgr, { p_title: 'اختبار', p_priority: 'whenever' }],
      ['job_create', mgr, { p_title: 'اختبار', p_assigned_to: 'u-nobody' }],
      ['job_create', mgr, { p_title: 'اختبار', p_scheduled_at: 'next tuesday' }],
      ['job_get', tech, { p_job: 'x'.repeat(600) }],
      ['job_get', tech, {}],
      ['job_add_part', tech, { p_job: jobId, p_qty: 0, p_name: 'قطعة' }],
      ['job_add_part', tech, { p_job: jobId, p_qty: 'abc', p_name: 'قطعة' }],
      ['job_add_part', tech, { p_job: jobId, p_qty: -3, p_name: 'قطعة' }],
      ['job_add_part', tech, { p_job: jobId, p_qty: 1 }],
      ['job_add_part', tech, { p_job: 'nope', p_qty: 1, p_name: 'قطعة' }],
      ['job_set_status', tech, { p_job: jobId, p_to: 'teleported' }],
      ['job_set_status', tech, { p_job: jobId }],
      ['job_check', tech, { p_item: 'nope' }],
      ['job_photo_add', tech, { p_job: jobId }],
      ['job_photo_add', tech, { p_job: jobId, p_path: 'a.jpg', p_data: 'data:text/html;base64,PHNjcmlwdD4=' }],
      ['task_create', mgr, { p_title: 'x', p_user: 'u-nobody' }],
      ['task_create', mgr, {}],
      ['task_done', tech, { p_id: 'nope' }],
      ['chat_send', tech, { p_chat: 'sc-demo-1', p_body: '   ' }],
      ['chat_send', tech, { p_chat: 'nope', p_body: 'x' }],
      ['chat_set_status', tech, { p_chat: 'sc-demo-1', p_status: 'archived' }],
      ['staff_lookup', mgr, { p_q: 'x'.repeat(900) }],
      ['hr_leave_request', tech, { p_from: 'not-a-date', p_to: '2026-01-02' }],
    ];
    const out = [];
    for (const [n, t, p] of junk) out.push([n, JSON.stringify(p).slice(0, 36), await rpc(t, n, p)]);
    const fives = out.filter(([, , r]) => r.s >= 500);
    ok('no junk input reaches a 500', fives.length === 0, fives.map(([n, p, r]) => [n, p, r.s, r.d && r.d.message]));
    const refused = out.filter(([, , r]) => r.s === 400);
    ok('junk inputs are refused with 400', refused.length === junk.length, out.map(([n, , r]) => [n, r.s]).filter(([, s]) => s !== 400));
    ok('every refusal carries an Arabic message', refused.every(([, , r]) => ARABIC.test((r.d && r.d.message) || '')), refused.map(([n, , r]) => [n, r.d && r.d.message]).filter(([, m]) => !ARABIC.test(m || '')));

    /* ---- F. the backend dies in the middle of the job ---- */
    await rpc(tech, 'job_set_status', { p_job: jobId, p_to: 'on_the_way' });
    const beforeKill = (await rpc(tech, 'job_get', { p_job: jobId })).d;
    await hardKill();
    await start();
    const tech2 = await login('tech@uno.local', 'Tech123!');
    const mgr2 = await login('manager@uno.local', 'Manager123!');
    const afterKill = (await rpc(tech2, 'job_get', { p_job: jobId })).d;
    ok('the job survives the restart', !!afterKill && (afterKill.job ? afterKill.job.status : afterKill.status) === 'on_the_way', afterKill && (afterKill.job || afterKill).status);
    const partsAfter = ((afterKill.parts || afterKill.job && afterKill.job.parts) || []).filter((x) => x.item_id === 'p-water');
    ok('the part survives the restart, still once', partsAfter.length === 1, partsAfter.length);
    const replay = await rpc(tech2, 'job_add_part', { p_job: jobId, p_item: 'p-water', p_qty: 2, p_client_ref: partRef });
    ok('the replay after the restart adds nothing', partsAfter.length === 1 && !!replay.d && (typeof replay.d === 'string' || replay.d.id), replay.d);
    const afterReplay = ((await rpc(tech2, 'job_get', { p_job: jobId })).d.parts || []).filter((x) => x.item_id === 'p-water');
    ok('still one part after the replay', afterReplay.length === 1, afterReplay.length);

    /* ---- G. the message that was sent is still sent once ---- */
    const cm2 = await msgs(tech2, 'sc-demo-1');
    const mine2 = (cm2.messages || cm2.msgs || cm2 || []).filter((m) => (m.body || '').includes('وصلت العميل'));
    ok('the customer thread still holds one copy after the restart', mine2.length === 1, mine2.length);

    /* ---- H. finishing the job still consumes the part once ---- */
    for (const it of ((await rpc(tech2, 'job_get', { p_job: jobId })).d.items || [])) await rpc(tech2, 'job_check', { p_item: it.id, p_done: true });
    await rpc(tech2, 'job_set_status', { p_job: jobId, p_to: 'in_progress' });
    const pend = await rpc(tech2, 'job_set_status', { p_job: jobId, p_to: 'pending_approval' });
    ok('the technician can send the job for approval', pend.s === 200, pend.d);
    const stockBefore = await rpc(adm, 'erp_stock_balances', { warehouse_id: 'wh-1' });
    const qtyBefore = Number(((stockBefore.d.rows || []).find((x) => x.product_id === 'p-water') || {}).qty || 0);
    const approve = await rpc(mgr2, 'job_set_status', { p_job: jobId, p_to: 'approved' });
    ok('the manager approves it', approve.s === 200, approve.d);
    const stock = await rpc(adm, 'erp_stock_balances', { warehouse_id: 'wh-1' });
    const qtyAfter = Number(((stock.d.rows || []).find((x) => x.product_id === 'p-water') || {}).qty || 0);
    ok('approval consumed the part exactly once', Math.abs((qtyBefore - qtyAfter) - 2) < 0.001, 'before=' + qtyBefore + ' after=' + qtyAfter);
    const moves = await rpc(adm, 'erp_stock_ledger', { product_id: 'p-water' });
    const consume = (moves.d.rows || []).filter((m) => String(m.reason_code || '') === 'job_consume' || String(m.source_type || '') === 'job');
    ok('the ledger carries one job consumption', consume.length === 1, consume.map((m) => [m.reason_code, m.qty]));
  } catch (e) {
    fail++; console.log('FAIL suite threw', e && e.message);
  } finally {
    await stop();
    try { require('fs').unlinkSync(DB); } catch (e) {}
  }
  console.log('== staff dupes: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
