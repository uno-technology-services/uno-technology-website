#!/usr/bin/env node
'use strict';
/* Integrator cross-review of the M6 staff bundle against upstream 0136/0139/0142/0144/0145:
   photo cap and closed-job refusal (0144), part consumption on approval posting exactly one stock
   move per part (0142 _job_consume), and no double consumption when the status is replayed. */
const { spawn } = require('child_process');
const path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
const dbq = (sql, ...a) => { const d = new DatabaseSync(DB, { readOnly: true }); try { return d.prepare(sql).all(...a); } finally { d.close(); } };
const PORT = 18797, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'stafffix-' + process.pid + '.db');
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
const get = async (tok, q) => (await fetch(URL_ + '/rest/v1/' + q, { headers: { Authorization: 'Bearer ' + tok } })).json();
const bad = (r, code) => r.s === 400 && String(r.d.message).startsWith(code + ':');
(async () => {
  await new Promise((r) => setTimeout(r, 1500));
  try {
    const mgr = await login('manager@uno.local', 'Manager123!'), tech = await login('tech@uno.local', 'Tech123!');
    const stockOf = async (pid) => Number((await get(mgr, 'core_stock_levels?product_id=eq.' + pid + '&warehouse_id=eq.wh-1'))[0].qty);

    /* 0142: a part picked from stock is deducted once, at approval, and only then */
    const j = (await rpc(mgr, 'job_create', { p_title: 'مهمة قطع', p_checklist: ['بند'], p_ref: 'fix-job-1' })).d;
    ok('job created for the parts test', !!j);
    await rpc(mgr, 'job_assign', { p_job: j, p_user: 'u-tech' });
    const before = await stockOf('p-soap');
    const pt = await rpc(tech, 'job_add_part', { p_job: j, p_name: 'صابون', p_qty: 2, p_item: 'p-soap' });
    ok('part added against a stock item', pt.s === 200 && !!pt.d, pt.d);
    ok('stock is untouched while the part is only recorded', (await stockOf('p-soap')) === before);
    ok('technician moves the job to in progress', (await rpc(tech, 'job_set_status', { p_job: j, p_to: 'in_progress' })).s === 200);
    ok('pending approval needs the checklist done', bad(await rpc(tech, 'job_set_status', { p_job: j, p_to: 'pending_approval' }), 'CHECKLIST'));
    const items = (await rpc(tech, 'job_get', { p_job: j })).d.checklist;
    await rpc(tech, 'job_check', { p_item: items[0].id, p_done: true });
    ok('job reaches pending approval', (await rpc(tech, 'job_set_status', { p_job: j, p_to: 'pending_approval' })).s === 200);
    ok('technician cannot approve his own job', bad(await rpc(tech, 'job_set_status', { p_job: j, p_to: 'approved' }), 'FORBIDDEN'));
    ok('manager approves', (await rpc(mgr, 'job_set_status', { p_job: j, p_to: 'approved' })).s === 200);
    ok('stock deducted exactly once on approval', Math.abs((before - (await stockOf('p-soap'))) - 2) < 0.0001, { before, after: await stockOf('p-soap') });
    const moves = dbq('select id,kind,qty,source_type,client_ref from core_stock_moves where source_id=?', j);
    ok('exactly one stock move for the part', moves.length === 1, moves);
    ok('the move is a job consumption of -2', moves[0] && Math.abs(moves[0].qty + 2) < 0.0001 && moves[0].source_type === 'job', moves[0]);
    const again = await rpc(mgr, 'job_set_status', { p_job: j, p_to: 'approved' });
    ok('re-approving is refused, so no second consumption', again.s === 400, again.d);
    ok('stock still deducted once after the replay', Math.abs((before - (await stockOf('p-soap'))) - 2) < 0.0001);

    /* 0144: photos stop at 30 and a closed job takes none */
    const p1 = await rpc(tech, 'job_photo_add', { p_job: j, p_path: 'p1.jpg' });
    ok('photo on an approved job is allowed (only closed and cancelled are shut)', p1.s === 200, p1.d);
    for (let i = 2; i <= 30; i++) await rpc(tech, 'job_photo_add', { p_job: j, p_path: 'p' + i + '.jpg' });
    ok('31st photo is refused at the cap', bad(await rpc(tech, 'job_photo_add', { p_job: j, p_path: 'p31.jpg' }), 'LIMIT'));
    await rpc(mgr, 'job_set_status', { p_job: j, p_to: 'closed' });
    ok('a closed job takes no photos', bad(await rpc(tech, 'job_photo_add', { p_job: j, p_path: 'p32.jpg' }), 'STATE'));

    /* 0142: a part without stock on hand is refused instead of going negative */
    const j2 = (await rpc(mgr, 'job_create', { p_title: 'مهمة بلا مخزون', p_checklist: ['بند'], p_ref: 'fix-job-2' })).d;
    await rpc(mgr, 'job_assign', { p_job: j2, p_user: 'u-tech' });
    await rpc(tech, 'job_add_part', { p_job: j2, p_name: 'زيت', p_qty: 9999, p_item: 'p-oil' });
    await rpc(tech, 'job_set_status', { p_job: j2, p_to: 'in_progress' });
    const it2 = (await rpc(tech, 'job_get', { p_job: j2 })).d.checklist;
    await rpc(tech, 'job_check', { p_item: it2[0].id, p_done: true });
    await rpc(tech, 'job_set_status', { p_job: j2, p_to: 'pending_approval' });
    const ap = await rpc(mgr, 'job_set_status', { p_job: j2, p_to: 'approved' });
    ok('approval with insufficient stock is refused', ap.s === 400 && /STOCK/.test(ap.d.message || ''), ap.d);
    ok('job stays in pending approval after the refusal', (await rpc(mgr, 'job_get', { p_job: j2 })).d.status === 'pending_approval');
    ok('no stock move was written for the refused approval', dbq('select id from core_stock_moves where source_id=?', j2).length === 0);
  } finally {
    srv.kill();
  }
  console.log('\n== staff cross-review: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); srv.kill(); process.exit(1); });
