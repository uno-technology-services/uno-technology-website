#!/usr/bin/env node
'use strict';
/* Staff app permission matrix per role, checked against upstream 0136/0139/0142/0144/0145 rules.
   Prints the matrix and asserts the allow/deny decisions that matter. */
const { spawn } = require('child_process');
const path = require('path'), os = require('os');
const PORT = 18799, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'staffperm-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
const login = async (e, p) => (await (await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
const rpc = async (t, n, p) => { const r = await fetch(URL_ + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) }); return { s: r.status, d: await r.json() }; };
(async () => {
  await new Promise((r) => setTimeout(r, 1500));
  try {
    const roles = { admin: await login('admin@uno.local', 'Admin123!'), manager: await login('manager@uno.local', 'Manager123!'),
      cashier: await login('cashier@uno.local', 'Cashier123!'), tech: await login('tech@uno.local', 'Tech123!') };
    const calls = [
      ['jobs_list', {}], ['job_get', { p_job: 'sj-demo-3' }], ['job_create', { p_title: 'x' }],
      ['job_assign', { p_job: 'sj-demo-3', p_user: 'u-tech' }], ['job_check', { p_item: 'si-d1a', p_done: true }],
      ['job_photo_add', { p_job: 'sj-demo-1', p_path: 'perm.jpg' }], ['job_add_part', { p_job: 'sj-demo-1', p_name: 'x', p_qty: 1 }],
      ['hr_today', {}], ['hr_checkin', {}], ['hr_attendance_list', { p_from: '2026-01-01', p_to: '2026-12-31' }],
      ['hr_leave_request', { p_kind: 'annual', p_from: '2026-12-10', p_to: '2026-12-11' }], ['hr_leave_list', {}],
      ['task_create', { p_title: 'x', p_user: 'u-tech' }], ['tasks_list', {}], ['mgr_overview', {}],
      ['staff_me', {}], ['staff_report', { p_range: 'today' }], ['chats_list', {}], ['chat_send', { p_chat: 'sc-demo-1', p_body: 'x' }],
    ];
    const matrix = {};
    for (const [name, p] of calls) {
      matrix[name] = {};
      for (const [role, tok] of Object.entries(roles)) {
        const r = await rpc(tok, name, p);
        matrix[name][role] = r.s === 200 ? 'allow' : (String(r.d.message || '').split(':')[0] === 'FORBIDDEN' ? 'deny' : 'refuse:' + String(r.d.message || '').slice(0, 24));
        if (process.env.PERM_DBG && name === 'job_get') console.log('DBG', role, r.s, JSON.stringify(r.d).slice(0, 120));
      }
    }
    const pad = (x, n) => String(x).padEnd(n);
    console.log('\n' + pad('rpc', 20) + pad('admin', 22) + pad('manager', 22) + pad('cashier', 22) + 'tech');
    for (const k of Object.keys(matrix)) console.log(pad(k, 20) + pad(matrix[k].admin, 22) + pad(matrix[k].manager, 22) + pad(matrix[k].cashier, 22) + matrix[k].tech);
    console.log('');
    /* upstream 0136: creating and assigning jobs is jobs.assign (manager and above) */
    ok('job_create: manager allowed, cashier and technician denied', matrix.job_create.manager === 'allow' && matrix.job_create.cashier === 'deny' && matrix.job_create.tech === 'deny');
    ok('job_assign: manager allowed, cashier denied', matrix.job_assign.manager === 'allow' && matrix.job_assign.cashier === 'deny');
    /* 0136 _job_can: an unassigned job is not visible to a technician */
    ok('job_get: technician cannot open an unassigned job', matrix.job_get.tech === 'deny');
    ok('job_get: cashier denied on every job', matrix.job_get.cashier === 'deny');
    ok('jobs_list: cashier gets an empty list, not an error', matrix.jobs_list.cashier === 'allow');
    /* 0139 hr.self vs hr.manage */
    ok('hr_attendance_list: manager allowed, technician denied', matrix.hr_attendance_list.manager === 'allow' && matrix.hr_attendance_list.tech === 'deny');
    ok('hr_today: every role can read its own day', Object.values(matrix.hr_today).every((x) => x === 'allow'));
    ok('hr_leave_list: technician allowed (own rows)', matrix.hr_leave_list.tech === 'allow');
    /* 0139 tasks: hr.manage or jobs.assign creates, everyone lists their own */
    ok('task_create: manager allowed, technician denied', matrix.task_create.manager === 'allow' && matrix.task_create.tech === 'deny');
    ok('tasks_list: technician allowed', matrix.tasks_list.tech === 'allow');
    /* 0145 manager overview is manager and above only */
    ok('mgr_overview: manager and admin allowed, cashier and technician denied',
      matrix.mgr_overview.manager === 'allow' && matrix.mgr_overview.admin === 'allow' && matrix.mgr_overview.cashier === 'deny' && matrix.mgr_overview.tech === 'deny');
    ok('staff_me: every role reads its own profile', Object.values(matrix.staff_me).every((x) => x === 'allow'));
    ok('chats_list: technician allowed', matrix.chats_list.tech === 'allow');
    ok('chat_send: cashier denied (no chats.reply)', matrix.chat_send.cashier === 'deny');
    /* 0144 photos on someone else's job */
    ok('job_photo_add: cashier denied on a job that is not theirs', matrix.job_photo_add.cashier === 'deny');
    ok('job_check: cashier denied', matrix.job_check.cashier === 'deny');
    ok('job_add_part: cashier denied', matrix.job_add_part.cashier === 'deny');
  } finally { srv.kill(); }
  console.log('\n== staff perms: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); srv.kill(); process.exit(1); });
