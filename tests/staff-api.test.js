#!/usr/bin/env node
'use strict';
/* Staff app RPCs (jobs, parts and stock, photos, hr, overview, lookup, report, chats) against a spawned local server. */
const { spawn } = require('child_process');
const path = require('path'), os = require('os');
const PORT = 18796, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'staff-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
const login = async (email, pw) => {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  return (await r.json()).access_token;
};
const rpc = async (tok, name, p) => {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify(p || {}) });
  return { s: r.status, d: await r.json() };
};
const bad = (r, code) => r.s === 400 && String(r.d.message).startsWith(code + ':');
(async () => {
  await new Promise((r) => setTimeout(r, 1500));
  try {
    const adm = await login('admin@uno.local', 'Admin123!'), mgr = await login('manager@uno.local', 'Manager123!');
    const cash = await login('cashier@uno.local', 'Cashier123!'), tech = await login('tech@uno.local', 'Tech123!');
    ok('demo technician can sign in', !!tech);

    /* visibility */
    const tl = await rpc(tech, 'jobs_list');
    ok('technician sees only his 3 demo jobs', tl.s === 200 && tl.d.length === 3 && tl.d.every((j) => j.is_demo === true && j.assigned_to === 'u-tech'), tl.d);
    ok('manager sees all 4 demo jobs', (await rpc(mgr, 'jobs_list')).d.length === 4);
    ok('cashier sees no jobs', (await rpc(cash, 'jobs_list')).d.length === 0);
    ok('cashier cannot open a job', bad(await rpc(cash, 'job_get', { p_job: 'sj-demo-1' }), 'FORBIDDEN'));
    ok('technician cannot open an unassigned job', bad(await rpc(tech, 'job_get', { p_job: 'sj-demo-3' }), 'FORBIDDEN'));
    const g = await rpc(tech, 'job_get', { p_job: 'sj-demo-1' });
    ok('job_get returns checklist, parts, history and the demo flag', g.s === 200 && g.d.checklist.length === 4 && Array.isArray(g.d.parts) && g.d.history.length === 1 && g.d.is_demo === true, g.d);

    /* create + idempotency */
    ok('technician cannot create jobs', bad(await rpc(tech, 'job_create', { p_title: 'x' }), 'FORBIDDEN'));
    ok('empty title is refused', bad(await rpc(mgr, 'job_create', { p_title: '  ' }), 'TITLE'));
    ok('bad priority is refused', bad(await rpc(mgr, 'job_create', { p_title: 'x', p_priority: 'zzz' }), 'PRIORITY'));
    const c1 = await rpc(mgr, 'job_create', { p_title: 'تركيب كاميرا', p_details: 'اختبار', p_site: 'موقع اختبار', p_phone: '0100', p_priority: 'high', p_checklist: ['بند أ', 'بند ب'], p_ref: 'r1' });
    const c2 = await rpc(mgr, 'job_create', { p_title: 'تركيب كاميرا', p_ref: 'r1' });
    ok('job_create returns an id and replays on the same ref', c1.s === 200 && typeof c1.d === 'string' && c2.d === c1.d, [c1.d, c2.d]);
    const J = c1.d;
    const jg = await rpc(mgr, 'job_get', { p_job: J });
    ok('new job is numbered JOB-00001, status new, 2 checklist items', jg.d.job_no === 'JOB-00001' && jg.d.status === 'new' && jg.d.checklist.length === 2 && jg.d.is_demo === false, jg.d);
    ok('only an assigned technician can start: unassigned tech refused', bad(await rpc(tech, 'job_set_status', { p_job: J, p_to: 'in_progress' }), 'FORBIDDEN'));
    const st = await rpc(mgr, 'jobs_staff');
    ok('jobs_staff lists staff with roles', st.s === 200 && st.d.some((u) => u.user_id === 'u-tech' && u.role === 'technician'), st.d);
    ok('technician cannot list staff', bad(await rpc(tech, 'jobs_staff'), 'FORBIDDEN'));
    ok('assign to a missing user is refused', bad(await rpc(mgr, 'job_assign', { p_job: J, p_user: 'nope' }), 'USER'));
    const as = await rpc(mgr, 'job_assign', { p_job: J, p_user: 'u-tech' });
    ok('job_assign moves new to assigned', as.d.status === 'assigned', as.d);

    /* status machine */
    ok('illegal jump assigned to approved is refused', bad(await rpc(mgr, 'job_set_status', { p_job: J, p_to: 'approved' }), 'STATE'));
    ok('unknown status is refused', bad(await rpc(mgr, 'job_set_status', { p_job: J, p_to: 'flying' }), 'STATUS'));
    ok('on_the_way by the technician', (await rpc(tech, 'job_set_status', { p_job: J, p_to: 'on_the_way' })).d.status === 'on_the_way');
    ok('in_progress sets started_at', (await rpc(tech, 'job_set_status', { p_job: J, p_to: 'in_progress', p_note: 'وصلت' })).s === 200 && (await rpc(tech, 'job_get', { p_job: J })).d.started_at);
    ok('cannot send for approval with open checklist items', bad(await rpc(tech, 'job_set_status', { p_job: J, p_to: 'pending_approval' }), 'CHECKLIST'));
    const items = (await rpc(tech, 'job_get', { p_job: J })).d.checklist;
    ok('job_check on a foreign job is refused', bad(await rpc(cash, 'job_check', { p_item: items[0].id, p_done: true }), 'FORBIDDEN'));
    for (const it of items) await rpc(tech, 'job_check', { p_item: it.id, p_done: true });
    ok('checklist all done', (await rpc(tech, 'job_get', { p_job: J })).d.checklist.every((c) => c.done));

    /* parts and stock (0142) */
    const before = (await rpc(adm, 'erp_stock_balances')).d.rows.find((r) => r.product_id === 'p-rice').qty;
    ok('part with zero qty is refused', bad(await rpc(tech, 'job_add_part', { p_job: J, p_name: 'x', p_qty: 0 }), 'QTY'));
    ok('part with unknown stock item is refused', bad(await rpc(tech, 'job_add_part', { p_job: J, p_name: 'x', p_qty: 1, p_item: 'zzz' }), 'ITEM'));
    ok('part without a name is refused', bad(await rpc(tech, 'job_add_part', { p_job: J, p_qty: 1 }), 'NAME'));
    const pa = await rpc(tech, 'job_add_part', { p_job: J, p_name: 'أرز 1كجم', p_qty: 3, p_item: 'p-rice' });
    const pf = await rpc(tech, 'job_add_part', { p_job: J, p_name: 'كابل حر', p_qty: 2 });
    ok('stock part and free-text part are logged', pa.s === 200 && pf.s === 200, [pa.d, pf.d]);
    const srch = await rpc(tech, 'jobs_items_search', { p_q: 'أرز' });
    ok('jobs_items_search returns stock', srch.s === 200 && srch.d.some((x) => x.id === 'p-rice' && x.stock === before), srch.d);
    ok('stock is untouched before approval', (await rpc(adm, 'erp_stock_balances')).d.rows.find((r) => r.product_id === 'p-rice').qty === before);

    /* photos (0144) */
    const ph1 = await rpc(tech, 'job_photo_add', { p_job: J, p_path: J + '/a.jpg', p_data: 'data:image/png;base64,iVBORw0KGgo=' });
    const ph2 = await rpc(tech, 'job_photo_add', { p_job: J, p_path: J + '/a.jpg' });
    ok('job_photo_add is idempotent on the path', ph1.s === 200 && ph1.d === ph2.d, [ph1.d, ph2.d]);
    ok('non-image data is refused', bad(await rpc(tech, 'job_photo_add', { p_job: J, p_path: J + '/b.jpg', p_data: 'data:text/html;base64,AAAA' }), 'IMAGE'));
    const phs = await rpc(tech, 'job_photos', { p_job: J });
    ok('job_photos lists one photo', phs.d.length === 1 && phs.d[0].path === J + '/a.jpg' && phs.d[0].data.startsWith('data:image/png'), phs.d);

    const pend = await rpc(tech, 'job_set_status', { p_job: J, p_to: 'pending_approval' });
    ok('send for approval', pend.d.status === 'pending_approval', pend.d);
    ok('technician cannot approve', bad(await rpc(tech, 'job_set_status', { p_job: J, p_to: 'approved' }), 'FORBIDDEN'));
    ok('technician cannot cancel a job', bad(await rpc(tech, 'job_set_status', { p_job: J, p_to: 'cancelled' }), 'FORBIDDEN'));

    /* approval deducts stock atomically; short stock rolls everything back */
    const big = await rpc(tech, 'job_add_part', { p_job: J, p_name: 'أرز كثير', p_qty: 100000, p_item: 'p-rice' });
    const fail1 = await rpc(mgr, 'job_set_status', { p_job: J, p_to: 'approved' });
    ok('approval with short stock fails with STOCK', bad(fail1, 'STOCK'), fail1.d);
    ok('rolled back: status unchanged, nothing consumed, stock unchanged',
      (await rpc(tech, 'job_get', { p_job: J })).d.status === 'pending_approval' && (await rpc(tech, 'job_get', { p_job: J })).d.parts.every((p) => !p.consumed_at)
      && (await rpc(adm, 'erp_stock_balances')).d.rows.find((r) => r.product_id === 'p-rice').qty === before);
    void big;
    const sendBack = await rpc(mgr, 'job_set_status', { p_job: J, p_to: 'assigned', p_note: 'تعديل' });
    ok('manager can send the job back', sendBack.d.status === 'assigned', sendBack);
    await rpc(tech, 'job_set_status', { p_job: J, p_to: 'in_progress' });
    await rpc(tech, 'job_set_status', { p_job: J, p_to: 'pending_approval' });
    const parts = (await rpc(tech, 'job_get', { p_job: J })).d.parts;
    const bigPart = parts.find((p) => p.qty === 100000);
    ok('the oversized part is still there to remove', !!bigPart);
    /* no remove RPC upstream: cancel path instead. Make a clean job for the success path. */
    const c3 = (await rpc(mgr, 'job_create', { p_title: 'مهمة مخزون', p_checklist: ['أ'], p_assigned_to: 'u-tech', p_ref: 'r3' })).d;
    ok('job_create with an assignee starts assigned', (await rpc(mgr, 'job_get', { p_job: c3 })).d.status === 'assigned');
    await rpc(tech, 'job_add_part', { p_job: c3, p_name: 'أرز 1كجم', p_qty: 3, p_item: 'p-rice' });
    await rpc(tech, 'job_set_status', { p_job: c3, p_to: 'in_progress' });
    await rpc(tech, 'job_check', { p_item: (await rpc(tech, 'job_get', { p_job: c3 })).d.checklist[0].id, p_done: true });
    await rpc(tech, 'job_set_status', { p_job: c3, p_to: 'pending_approval' });
    const ap = await rpc(mgr, 'job_set_status', { p_job: c3, p_to: 'approved' });
    ok('approval succeeds and deducts 3 from stock', ap.s === 200 && (await rpc(adm, 'erp_stock_balances')).d.rows.find((r) => r.product_id === 'p-rice').qty === before - 3, ap.d);
    const g3 = (await rpc(mgr, 'job_get', { p_job: c3 })).d;
    ok('part is marked consumed, approved_by set', g3.parts[0].consumed_at && g3.approved_by === 'u-manager', g3);
    ok('stock ledger has a job_consume move referencing the job', (await rpc(adm, 'erp_stock_ledger', { product_id: 'p-rice' })).d.rows.some((r) => r.kind === 'job_consume' || r.doc === g3.job_no), 'ledger');
    ok('closing an approved job', (await rpc(mgr, 'job_set_status', { p_job: c3, p_to: 'closed' })).d.status === 'closed');
    ok('closed job is final', bad(await rpc(mgr, 'job_set_status', { p_job: c3, p_to: 'assigned' }), 'STATE'));
    ok('parts cannot be added to an ended job', bad(await rpc(tech, 'job_add_part', { p_job: c3, p_name: 'x', p_qty: 1 }), 'STATE'));
    ok('cancel by manager', (await rpc(mgr, 'job_set_status', { p_job: J, p_to: 'cancelled' })).d.status === 'cancelled');

    /* attendance (0139) */
    ok('hr_today starts empty', (await rpc(tech, 'hr_today')).d.today === null);
    ok('check-out before check-in refused', bad(await rpc(tech, 'hr_checkout'), 'NO_CHECKIN'));
    const ci = await rpc(tech, 'hr_checkin');
    ok('check in', ci.s === 200 && ci.d.check_in, ci.d);
    ok('second check-in refused', bad(await rpc(tech, 'hr_checkin'), 'ALREADY'));
    ok('technician cannot list attendance', bad(await rpc(tech, 'hr_attendance_list'), 'FORBIDDEN'));
    const al = await rpc(mgr, 'hr_attendance_list', {});
    ok('manager sees today attendance with the technician', al.d.some((x) => x.user_id === 'u-tech' && x.check_in && !x.check_out), al.d);
    ok('bad date refused', bad(await rpc(mgr, 'hr_attendance_list', { p_from: 'x' }), 'DATE'));
    ok('check out', (await rpc(tech, 'hr_checkout')).s === 200 && (await rpc(tech, 'hr_today')).d.today.check_out);
    const lv = await rpc(tech, 'hr_leave_request', { p_kind: 'annual', p_from: '2026-12-10', p_to: '2026-12-11', p_reason: 'x' });
    ok('leave request, list, decide', lv.s === 200 && (await rpc(mgr, 'hr_leave_list')).d.some((l) => l.id === lv.d) && (await rpc(mgr, 'hr_leave_decide', { p_id: lv.d, p_approve: true })).d.status === 'approved');
    ok('leave dates validated', bad(await rpc(tech, 'hr_leave_request', { p_kind: 'annual', p_from: '2026-12-10', p_to: '2026-12-01' }), 'DATE'));
    const tk = await rpc(mgr, 'task_create', { p_title: 'مهمة', p_user: 'u-tech', p_due: '2026-12-05' });
    ok('task create, list for the technician, done', tk.s === 200 && (await rpc(tech, 'tasks_list')).d.length === 1 && (await rpc(tech, 'task_done', { p_id: tk.d, p_done: true })).s === 200);

    /* overview (0145) */
    const ov = await rpc(mgr, 'mgr_overview');
    ok('overview for a manager has jobs, attendance and stock', ov.s === 200 && ov.d.jobs && typeof ov.d.jobs.active === 'number' && ov.d.attendance && ov.d.stock, ov.d);
    ok('technician cannot read the overview', bad(await rpc(tech, 'mgr_overview'), 'FORBIDDEN'));

    /* page helpers */
    const me = await rpc(tech, 'staff_me');
    ok('staff_me: identity, role, perms, branch, attendance', me.d.email === 'tech@uno.local' && me.d.role === 'technician' && me.d.perms.includes('hr.self') && me.d.branch_ar && me.d.attendance && me.d.can_manage === false, me.d);
    ok('lookup a job by number', (await rpc(tech, 'staff_lookup', { p_code: 'job-d0001' })).d.kind === 'job');
    ok('lookup hides jobs the technician cannot see', (await rpc(tech, 'staff_lookup', { p_code: 'JOB-D0003' })).d.kind === 'none');
    const li = await rpc(tech, 'staff_lookup', { p_code: '6221000000103' });
    ok('lookup a product by barcode with stock', li.d.kind === 'item' && li.d.stock > 0 && li.d.is_demo === true, li.d);
    ok('lookup of garbage finds nothing', (await rpc(tech, 'staff_lookup', { p_code: 'zzz999' })).d.kind === 'none');
    ok('empty lookup refused', bad(await rpc(tech, 'staff_lookup', { p_code: '' }), 'CODE'));
    const rp = await rpc(tech, 'staff_report', { p_range: 'month' });
    ok('report counts the technician jobs and flags demo rows', rp.s === 200 && rp.d.jobs >= 3 && rp.d.done >= 1 && Array.isArray(rp.d.log) && rp.d.log.some((j) => j.is_demo), rp.d);
    ok('report today works', (await rpc(tech, 'staff_report', { p_range: 'today' })).s === 200);

    /* chats */
    ok('cashier has no chats access', bad(await rpc(cash, 'chats_list'), 'FORBIDDEN'));
    const cl = await rpc(tech, 'chats_list');
    ok('5 demo chats, 3 unread messages, all flagged demo', cl.d.length === 5 && cl.d.reduce((s, c) => s + c.unread, 0) === 3 && cl.d.every((c) => c.is_demo), cl.d);
    const cg = await rpc(tech, 'chat_get', { p_chat: 'sc-demo-1' });
    ok('opening a chat marks it read and open', cg.d.messages.length === 2 && cg.d.status === 'open' && (await rpc(tech, 'chats_list')).d.find((c) => c.id === 'sc-demo-1').unread === 0, cg.d);
    ok('empty reply refused', bad(await rpc(tech, 'chat_send', { p_chat: 'sc-demo-1', p_body: ' ' }), 'BODY'));
    ok('reply stores a staff message and sets waiting', (await rpc(tech, 'chat_send', { p_chat: 'sc-demo-1', p_body: 'تمام' })).s === 200 && (await rpc(tech, 'chat_get', { p_chat: 'sc-demo-1' })).d.status === 'wait');
    ok('resolve a chat', (await rpc(tech, 'chat_set_status', { p_chat: 'sc-demo-1', p_status: 'done' })).d.status === 'done');
    ok('bad chat status refused', bad(await rpc(tech, 'chat_set_status', { p_chat: 'sc-demo-1', p_status: 'x' }), 'STATUS'));

    /* auth */
    const noauth = await fetch(URL_ + '/rest/v1/rpc/jobs_list', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    ok('no token is 401', noauth.status === 401);
  } catch (e) { fail++; console.log('FAIL exception', e && e.stack || e); }
  srv.kill();
  for (const x of ['', '-wal', '-shm']) { try { require('fs').unlinkSync(DB + x); } catch (e) {} }
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
