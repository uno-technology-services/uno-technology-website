'use strict';
/* Staff app RPCs for the local backend: ports of upstream 0136 (jobs), 0139 (hr basic), 0142 (job parts and stock),
   0144 (job photos), 0145 (manager overview), plus local-only helpers for the staff pages (staff_me, staff_lookup,
   staff_report, chats_*). Error strings are Arabic with an upstream-style CODE: prefix (the repo holds no migration
   text, so wording is local). */
const crypto = require('crypto');
module.exports = function install({ db, r2, uuid, nn, num, raise, hasPerm, nextSeq, audit, COMPANY, tx, stockMove, acc }) {
  const R = {};
  const all = (q, ...a) => db.prepare(q).all(...a);
  const one = (q, ...a) => db.prepare(q).get(...a);
  const run = (q, ...a) => db.prepare(q).run(...a);
  const nowIso = () => new Date().toISOString();
  /* Cairo calendar day (attendance and "today" are branch-local) */
  const cairoDay = (d) => new Date(d || Date.now()).toLocaleDateString('en-CA', { timeZone: process.env.UNO_TZ || 'Africa/Cairo' });
  const DAY = /^\d{4}-\d{2}-\d{2}$/;

  /* demo technician (local-only seed; password hashed at runtime like the other seed users) */
  (function seedTech() {
    const salt = crypto.randomBytes(16).toString('hex');
    const h = 'scrypt:' + salt + ':' + crypto.scryptSync('Tech123!', salt, 32).toString('hex');
    run('insert or ignore into users(id,email,pw_hash,name) values(?,?,?,?)', 'u-tech', 'tech@uno.local', h, 'فني تجريبي');
    run('insert or ignore into admin_roles(user_id,role,active) values(?,?,1)', 'u-tech', 'technician');
  })();

  const isMgr = (c) => hasPerm(c, 'jobs.assign') || hasPerm(c, 'jobs.approve') || hasPerm(c, 'jobs.view_all');
  const canSee = (c, j) => isMgr(c) || j.assigned_to === c.uid || j.created_by === c.uid;
  const ENDED = ['approved', 'closed', 'cancelled'];
  const jobOrRaise = (c, id) => {
    const j = one('select * from staff_jobs where id=?', nn(id));
    if (!j) raise('NOT_FOUND: المهمة غير موجودة');
    if (!canSee(c, j)) raise('FORBIDDEN: ليس لديك صلاحية على هذه المهمة');
    return j;
  };
  const hist = (j, from, to, note, uid) =>
    run('insert into staff_job_history(job_id,from_status,to_status,note,by_user) values(?,?,?,?,?)', j, from, to, nn(note) ? String(note).slice(0, 300) : null, uid);

  /* ---------- jobs (0136) ---------- */
  R.job_create = (ctx, p) => tx(() => {
    if (!hasPerm(ctx, 'jobs.assign')) raise('FORBIDDEN: ليس لديك صلاحية إنشاء مهام');
    const title = nn(p.p_title) ? String(p.p_title).trim().slice(0, 120) : null;
    if (!title) raise('TITLE: عنوان المهمة مطلوب');
    const ref = nn(p.p_ref);
    if (ref) { const d = one('select id from staff_jobs where client_ref=?', ref); if (d) return d.id; }
    const pr = nn(p.p_priority) || 'normal';
    if (!['low', 'normal', 'high', 'urgent'].includes(pr)) raise('PRIORITY: أولوية غير صحيحة');
    const asg = nn(p.p_assigned_to);
    if (asg && !one('select 1 v from users where id=?', asg)) raise('USER: الفني غير موجود');
    const sch = nn(p.p_scheduled_at);
    if (sch && isNaN(Date.parse(sch))) raise('DATE: موعد غير صحيح');
    const id = uuid(), no = 'JOB-' + String(nextSeq('staff_job_seq')).padStart(5, '0'), st = asg ? 'assigned' : 'new';
    run(`insert into staff_jobs(id,job_no,title,details,site_address,contact_phone,partner_name,priority,status,assigned_to,created_by,scheduled_at,client_ref)
      values(?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, no, title, nn(p.p_details) ? String(p.p_details).slice(0, 1000) : null,
      nn(p.p_site) ? String(p.p_site).slice(0, 200) : null, nn(p.p_phone) ? String(p.p_phone).slice(0, 30) : null,
      nn(p.p_partner) ? String(p.p_partner).slice(0, 120) : null, pr, st, asg, ctx.uid, sch ? new Date(sch).toISOString() : null, ref);
    (Array.isArray(p.p_checklist) ? p.p_checklist : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 40)
      .forEach((l, i) => run('insert into staff_job_items(id,job_id,label,sort) values(?,?,?,?)', uuid(), id, l.slice(0, 200), i + 1));
    hist(id, null, st, null, ctx.uid);
    audit(ctx, 'job_create', 'staff_job', no, { priority: pr });
    return id;
  });

  R.jobs_list = (ctx) => {
    const rows = isMgr(ctx)
      ? all('select * from staff_jobs order by case when status in (\'approved\',\'closed\',\'cancelled\') then 1 else 0 end, coalesce(scheduled_at,created_at)')
      : all('select * from staff_jobs where assigned_to=? or created_by=? order by case when status in (\'approved\',\'closed\',\'cancelled\') then 1 else 0 end, coalesce(scheduled_at,created_at)', ctx.uid, ctx.uid);
    return rows.map((j) => {
      const t = one('select count(*) n, coalesce(sum(done),0) d from staff_job_items where job_id=?', j.id);
      return { id: j.id, job_no: j.job_no, title: j.title, status: j.status, priority: j.priority, partner_name: j.partner_name,
        site_address: j.site_address, contact_phone: j.contact_phone, scheduled_at: j.scheduled_at, assigned_to: j.assigned_to,
        started_at: j.started_at, completed_at: j.completed_at, total_items: t.n, done_items: t.d, is_demo: !!j.is_demo };
    });
  };

  R.job_get = (ctx, p) => {
    const j = jobOrRaise(ctx, p.p_job);
    const asg = j.assigned_to ? one('select name,email from users where id=?', j.assigned_to) : null;
    return Object.assign({}, j, {
      is_demo: !!j.is_demo, assigned_name: asg && (asg.name || asg.email),
      checklist: all('select id,label,done from staff_job_items where job_id=? order by sort', j.id).map((c) => ({ id: c.id, label: c.label, done: !!c.done })),
      parts: all('select id,name,qty,item_id,consumed_at from staff_job_parts where job_id=? order by created_at', j.id),
      history: all('select from_status,to_status,note,at from staff_job_history where job_id=? order by id', j.id),
    });
  };

  R.job_check = (ctx, p) => tx(() => {
    const it = one('select * from staff_job_items where id=?', nn(p.p_item));
    if (!it) raise('NOT_FOUND: البند غير موجود');
    const j = jobOrRaise(ctx, it.job_id);
    if (ENDED.includes(j.status)) raise('STATE: المهمة منتهية');
    if (!(j.assigned_to === ctx.uid || hasPerm(ctx, 'jobs.assign'))) raise('FORBIDDEN: المهمة غير معيّنة لك');
    const d = p.p_done === true || p.p_done === 'true' || p.p_done === 1;
    run('update staff_job_items set done=?, done_at=?, done_by=? where id=?', d ? 1 : 0, d ? nowIso() : null, d ? ctx.uid : null, it.id);
    return { ok: true, done: d };
  });

  const FLOW = {
    new: ['assigned', 'cancelled'],
    assigned: ['on_the_way', 'in_progress', 'cancelled'],
    on_the_way: ['in_progress', 'cancelled'],
    in_progress: ['waiting_parts', 'pending_approval', 'cancelled'],
    waiting_parts: ['in_progress', 'cancelled'],
    pending_approval: ['approved', 'assigned', 'cancelled'],
    approved: ['closed', 'cancelled'],
    closed: [], cancelled: [],
  };
  const defaultWh = () => (one("select id from core_branches where kind='warehouse' and active=1 order by code limit 1") || {}).id || null;
  const stockOf = (pid, wh) => (one('select coalesce(sum(qty),0) v from core_stock_moves where product_id=? and warehouse_id=?', pid, wh) || {}).v || 0;

  R.job_set_status = (ctx, p) => tx(() => {
    const j = jobOrRaise(ctx, p.p_job), to = nn(p.p_to);
    if (!to || !(to in FLOW)) raise('STATUS: حالة غير صحيحة');
    if (!FLOW[j.status].includes(to)) raise('STATE: لا يمكن الانتقال من هذه الحالة');
    const mine = j.assigned_to === ctx.uid;
    if (['on_the_way', 'in_progress', 'waiting_parts', 'pending_approval'].includes(to) && !(mine || hasPerm(ctx, 'jobs.assign')))
      raise('FORBIDDEN: المهمة غير معيّنة لك');
    if (['approved', 'closed'].includes(to) || (to === 'assigned' && j.status === 'pending_approval')) {
      if (!hasPerm(ctx, 'jobs.approve')) raise('FORBIDDEN: ليس لديك صلاحية الاعتماد');
    }
    if (to === 'cancelled' && !hasPerm(ctx, 'jobs.assign')) raise('FORBIDDEN: ليس لديك صلاحية الإلغاء');
    if (to === 'assigned' && j.status === 'new') raise('STATE: عيّن فنيًا أولًا');
    if (to === 'pending_approval') {
      const open = one('select count(*) n from staff_job_items where job_id=? and done=0', j.id).n;
      if (open) raise('CHECKLIST: أكمل قائمة الفحص أولًا (' + open + ' بند متبقٍ)');
    }
    const t = nowIso();
    if (to === 'approved') {
      /* 0142: parts picked from stock are deducted on approval, atomically with the status change */
      for (const pt of all('select * from staff_job_parts where job_id=? and item_id is not null and consumed_at is null', j.id)) {
        const wh = pt.warehouse_id || defaultWh();
        if (!wh) raise('WAREHOUSE: لا يوجد مخزن');
        if (stockOf(pt.item_id, wh) < pt.qty - 0.0001) raise('STOCK: الكمية المتاحة لا تكفي للقطعة ' + pt.name);
        stockMove(pt.item_id, wh, 'job_consume', -pt.qty, j.job_no, 'مهمة ' + j.job_no, ctx.uid,
          { source_type: 'job', source_id: j.id, doc: j.job_no, client_ref: 'job-part-' + pt.id, reason_code: 'job_consume' });
        /* Local addition beyond upstream 0142: the part leaves inventory as a job cost, so the inventory
           account keeps tying to the stock ledger. Upstream posts the stock move only. */
        const mv = one("select unit_cost from core_stock_moves where client_ref=?", 'job-part-' + pt.id);
        const cost = r2(pt.qty * ((mv && mv.unit_cost) || 0));
        if (acc && cost > 0 && (!acc.autoPost || acc.autoPost())) {
          acc.accPostEntry({ entry_date: cairoDay(), entry_kind: 'job_parts', source_type: 'job_part', source_id: pt.id,
            memo_ar: 'قطع مستخدمة في مهمة ' + j.job_no,
            lines: [{ role: 'ar_cogs_parts', debit: cost, doc_ref: j.job_no, description_ar: 'قطع مهمة ' + j.job_no },
              { role: 'ar_inventory_goods', credit: cost, doc_ref: j.job_no, description_ar: 'صرف قطع ' + j.job_no }] });
        }
        run('update staff_job_parts set consumed_at=?, warehouse_id=? where id=?', t, wh, pt.id);
      }
    }
    run('update staff_jobs set status=?, updated_at=?, started_at=case when ?=\'in_progress\' and started_at is null then ? else started_at end, completed_at=case when ?=\'pending_approval\' then ? else completed_at end, approved_at=case when ?=\'approved\' then ? else approved_at end, approved_by=case when ?=\'approved\' then ? else approved_by end where id=?',
      to, t, to, t, to, t, to, t, to, ctx.uid, j.id);
    hist(j.id, j.status, to, p.p_note, ctx.uid);
    audit(ctx, 'job_set_status', 'staff_job', j.job_no, { from: j.status, to });
    return { ok: true, status: to };
  });

  R.job_add_part = (ctx, p) => tx(() => {
    const ref = nn(p.p_client_ref) || nn(p.p_idem);
    if (ref) { const ex = one('select id from staff_job_parts where client_ref=?', ref); if (ex) return ex.id; }
    const j = jobOrRaise(ctx, p.p_job);
    if (ENDED.includes(j.status)) raise('STATE: المهمة منتهية');
    if (!(j.assigned_to === ctx.uid || hasPerm(ctx, 'jobs.assign'))) raise('FORBIDDEN: المهمة غير معيّنة لك');
    const q = num(p.p_qty);
    if (!(q > 0)) raise('QTY: الكمية يجب أن تكون أكبر من صفر');
    const item = nn(p.p_item);
    let name = nn(p.p_name) ? String(p.p_name).trim().slice(0, 120) : null;
    if (item) {
      const pr = one('select name_ar from products where id=?', item);
      if (!pr) raise('ITEM: الصنف غير موجود');
      name = name || pr.name_ar;
    }
    if (!name) raise('NAME: اسم القطعة مطلوب');
    const id = uuid();
    run('insert into staff_job_parts(id,job_id,name,qty,item_id,warehouse_id,created_by,client_ref) values(?,?,?,?,?,?,?,?)', id, j.id, name, q, item, item ? defaultWh() : null, ctx.uid, ref);
    audit(ctx, 'job_add_part', 'staff_job', j.job_no, { name, qty: q });
    return id;
  });

  /* 0144. Local has no object storage: the path is the identity (upsert), and an optional p_data data-URL is kept in the row. */
  R.job_photo_add = (ctx, p) => tx(() => {
    const j = jobOrRaise(ctx, p.p_job), path = nn(p.p_path);
    if (!path) raise('PATH: مسار الصورة مطلوب');
    if (!(j.assigned_to === ctx.uid || hasPerm(ctx, 'jobs.assign'))) raise('FORBIDDEN: المهمة غير معيّنة لك');
    /* 0144: no photos on a finished job, and at most 30 per job */
    if (['closed', 'cancelled'].includes(j.status)) raise('STATE: المهمة مغلقة');
    if (one('select count(*) n from staff_job_photos where job_id=?', j.id).n >= 30) raise('LIMIT: الحد الأقصى 30 صورة لكل مهمة');
    const data = nn(p.p_data);
    if (data && (!/^data:image\/(jpeg|png|webp);base64,/.test(data) || data.length > 1500000)) raise('IMAGE: صورة غير صالحة أو كبيرة');
    const ex = one('select id from staff_job_photos where path=?', path);
    if (ex) { if (data) run('update staff_job_photos set data=? where id=?', data, ex.id); return ex.id; }
    const id = uuid();
    run('insert into staff_job_photos(id,job_id,path,caption,data,created_by) values(?,?,?,?,?,?)', id, j.id, path, nn(p.p_caption) ? String(p.p_caption).slice(0, 120) : null, data, ctx.uid);
    return id;
  });
  R.job_photos = (ctx, p) => {
    const j = jobOrRaise(ctx, p.p_job);
    return all('select id,path,caption,data,created_at from staff_job_photos where job_id=? order by created_at', j.id);
  };

  R.job_assign = (ctx, p) => tx(() => {
    if (!hasPerm(ctx, 'jobs.assign')) raise('FORBIDDEN: ليس لديك صلاحية التعيين');
    const j = jobOrRaise(ctx, p.p_job), u = nn(p.p_user);
    if (!u || !one('select 1 v from users where id=?', u)) raise('USER: الفني غير موجود');
    if (ENDED.includes(j.status)) raise('STATE: المهمة منتهية');
    const st = j.status === 'new' ? 'assigned' : j.status;
    run('update staff_jobs set assigned_to=?, status=?, updated_at=? where id=?', u, st, nowIso(), j.id);
    hist(j.id, j.status, st, 'تعيين', ctx.uid);
    audit(ctx, 'job_assign', 'staff_job', j.job_no, { user: u });
    return { ok: true, status: st };
  });

  R.jobs_staff = (ctx) => {
    if (!(hasPerm(ctx, 'jobs.assign') || hasPerm(ctx, 'hr.manage'))) raise('FORBIDDEN: ليس لديك صلاحية');
    return all("select u.id user_id, u.email, u.name, r.role from users u join admin_roles r on r.user_id=u.id where r.active=1 order by u.email");
  };

  R.jobs_items_search = (ctx, p) => {
    const q = nn(p.p_q) ? '%' + String(p.p_q).trim().replace(/[%_]/g, '') + '%' : null;
    if (!q || q.length < 3) return [];
    return all(`select p.id, p.name_ar name, p.barcode, coalesce((select sum(qty) from core_stock_levels where product_id=p.id),0) stock
      from products p where p.active=1 and (p.name_ar like ? or p.name_en like ? or p.barcode like ?) order by p.name_ar limit 20`, q, q, q);
  };

  /* ---------- hr basic (0139) ---------- */
  R.hr_today = (ctx) => ({ day: cairoDay(), today: one('select id,day,check_in,check_out from staff_attendance where user_id=? and day=?', ctx.uid, cairoDay()) || null });
  R.hr_checkin = (ctx) => tx(() => {
    if (!hasPerm(ctx, 'hr.self')) raise('FORBIDDEN: ليس لديك صلاحية الحضور');
    const d = cairoDay();
    if (one('select 1 v from staff_attendance where user_id=? and day=?', ctx.uid, d)) raise('ALREADY: سجّلت حضورك اليوم');
    const id = uuid(), t = nowIso();
    run('insert into staff_attendance(id,user_id,day,check_in) values(?,?,?,?)', id, ctx.uid, d, t);
    return { ok: true, id, check_in: t };
  });
  R.hr_checkout = (ctx) => tx(() => {
    if (!hasPerm(ctx, 'hr.self')) raise('FORBIDDEN: ليس لديك صلاحية الحضور');
    const a = one('select * from staff_attendance where user_id=? and day=?', ctx.uid, cairoDay());
    if (!a) raise('NO_CHECKIN: لم تسجّل حضورًا اليوم');
    if (a.check_out) raise('ALREADY: سجّلت انصرافك اليوم');
    const t = nowIso();
    run('update staff_attendance set check_out=? where id=?', t, a.id);
    return { ok: true, check_out: t };
  });
  R.hr_attendance_list = (ctx, p) => {
    if (!hasPerm(ctx, 'hr.manage')) raise('FORBIDDEN: ليس لديك صلاحية');
    const f = nn(p.p_from) || cairoDay(), t = nn(p.p_to) || f;
    if (!DAY.test(f) || !DAY.test(t)) raise('DATE: تاريخ غير صحيح');
    return all(`select a.id,a.user_id,u.email,u.name,a.day,a.check_in,a.check_out from staff_attendance a join users u on u.id=a.user_id
      where a.day>=? and a.day<=? order by a.day desc, a.check_in`, f, t);
  };
  R.hr_leave_request = (ctx, p) => tx(() => {
    if (!hasPerm(ctx, 'hr.self')) raise('FORBIDDEN: ليس لديك صلاحية');
    const k = nn(p.p_kind), f = nn(p.p_from), t = nn(p.p_to);
    if (!['annual', 'sick', 'unpaid', 'other'].includes(k)) raise('KIND: نوع إجازة غير صحيح');
    if (!f || !t || !DAY.test(f) || !DAY.test(t) || t < f) raise('DATE: تواريخ غير صحيحة');
    const id = uuid();
    run('insert into staff_leave(id,user_id,kind,from_day,to_day,reason) values(?,?,?,?,?,?)', id, ctx.uid, k, f, t, nn(p.p_reason) ? String(p.p_reason).slice(0, 200) : null);
    return id;
  });
  R.hr_leave_list = (ctx) => (hasPerm(ctx, 'hr.manage')
    ? all('select l.*,u.email from staff_leave l join users u on u.id=l.user_id order by l.created_at desc limit 100')
    : all('select l.*,u.email from staff_leave l join users u on u.id=l.user_id where l.user_id=? order by l.created_at desc limit 100', ctx.uid));
  R.hr_leave_decide = (ctx, p) => tx(() => {
    if (!hasPerm(ctx, 'hr.manage')) raise('FORBIDDEN: ليس لديك صلاحية');
    const l = one('select * from staff_leave where id=?', nn(p.p_id));
    if (!l) raise('NOT_FOUND: الطلب غير موجود');
    if (l.status !== 'pending') raise('STATE: الطلب لم يعد قيد المراجعة');
    const s = (p.p_approve === true || p.p_approve === 'true') ? 'approved' : 'rejected';
    run('update staff_leave set status=?, decided_by=? where id=?', s, ctx.uid, l.id);
    return { ok: true, status: s };
  });
  R.hr_leave_cancel = (ctx, p) => tx(() => {
    const l = one('select * from staff_leave where id=? and user_id=?', nn(p.p_id), ctx.uid);
    if (!l) raise('NOT_FOUND: الطلب غير موجود');
    if (l.status !== 'pending') raise('STATE: لا يمكن إلغاء هذا الطلب');
    run("update staff_leave set status='cancelled' where id=?", l.id);
    return { ok: true };
  });
  R.tasks_list = (ctx) => (hasPerm(ctx, 'hr.manage')
    ? all('select t.*,u.email from staff_tasks t join users u on u.id=t.user_id order by t.status, coalesce(t.due_day,\'9999\') limit 100')
    : all('select t.*,u.email from staff_tasks t join users u on u.id=t.user_id where t.user_id=? order by t.status, coalesce(t.due_day,\'9999\') limit 100', ctx.uid));
  R.task_create = (ctx, p) => tx(() => {
    if (!(hasPerm(ctx, 'hr.manage') || hasPerm(ctx, 'jobs.assign'))) raise('FORBIDDEN: ليس لديك صلاحية');
    const ref = nn(p.p_client_ref) || nn(p.p_idem);
    if (ref) { const ex = one('select id from staff_tasks where client_ref=?', ref); if (ex) return ex.id; }
    const title = nn(p.p_title) ? String(p.p_title).trim().slice(0, 160) : null;
    if (!title) raise('TITLE: عنوان المهمة مطلوب');
    if (!one('select 1 v from users where id=?', nn(p.p_user))) raise('USER: الموظف غير موجود');
    if (nn(p.p_due) && !DAY.test(p.p_due)) raise('DATE: تاريخ غير صحيح');
    const id = uuid();
    run('insert into staff_tasks(id,title,user_id,due_day,created_by,client_ref) values(?,?,?,?,?,?)', id, title, p.p_user, nn(p.p_due), ctx.uid, ref);
    return id;
  });
  R.task_done = (ctx, p) => tx(() => {
    const t = one('select * from staff_tasks where id=?', nn(p.p_id));
    if (!t || !(t.user_id === ctx.uid || hasPerm(ctx, 'hr.manage'))) raise('NOT_FOUND: المهمة غير موجودة');
    const d = p.p_done === true || p.p_done === 'true';
    run('update staff_tasks set status=? where id=?', d ? 'done' : 'open', t.id);
    return { ok: true };
  });

  /* ---------- manager overview (0145): each block only for a role allowed to see it ---------- */
  R.mgr_overview = (ctx) => {
    if (!isMgr(ctx) && !hasPerm(ctx, 'hr.manage')) raise('FORBIDDEN: ليس لديك صلاحية');
    const o = {}, d = cairoDay();
    if (isMgr(ctx)) {
      const c = (w) => one('select count(*) n from staff_jobs where ' + w, ...(w.includes('?') ? [d] : [])).n;
      o.jobs = { active: c("status in ('assigned','on_the_way','in_progress','waiting_parts')"), today: c("substr(scheduled_at,1,10)=? and status not in ('cancelled')"),
        unassigned: c("assigned_to is null and status='new'"), pending_approval: c("status='pending_approval'"),
        urgent: all("select job_no,title from staff_jobs where priority in ('urgent','high') and status not in ('approved','closed','cancelled') limit 5") };
    }
    if (hasPerm(ctx, 'hr.manage')) {
      o.attendance = { in: one("select count(*) n from staff_attendance where day=? and check_in is not null and check_out is null", d).n,
        out: one('select count(*) n from staff_attendance where day=? and check_out is not null', d).n };
    }
    if (hasPerm(ctx, 'inventory.view') || hasPerm(ctx, 'jobs.assign')) {
      const rows = all(`select p.name_ar name, coalesce(sum(l.qty),0) qty, coalesce(i.min_qty,0) min from products p
        left join core_stock_levels l on l.product_id=p.id left join core_item_settings i on i.product_id=p.id where p.active=1
        group by p.id having coalesce(sum(l.qty),0) <= coalesce(i.min_qty,0) order by qty limit 8`);
      o.stock = { out: rows.filter((r) => r.qty <= 0).length, low: rows.filter((r) => r.qty > 0).length, items: rows };
    }
    return o;
  };

  /* ---------- local helpers for the staff pages ---------- */
  R.staff_me = (ctx) => {
    const u = one('select id,email,name from users where id=?', ctx.uid) || {};
    const br = one("select name_ar,name_en from core_branches where kind='branch' and active=1 order by code limit 1") || one('select name_ar,name_en from core_branches where active=1 limit 1') || {};
    const a = one('select id,day,check_in,check_out from staff_attendance where user_id=? and day=?', ctx.uid, cairoDay()) || null;
    return { uid: ctx.uid, email: u.email, name: u.name, role: ctx.role, perms: Array.from(ctx.perms), branch_ar: br.name_ar || null, branch_en: br.name_en || null,
      day: cairoDay(), attendance: a, can_manage: isMgr(ctx), can_approve: hasPerm(ctx, 'jobs.approve'), can_assign: hasPerm(ctx, 'jobs.assign') };
  };

  R.staff_lookup = (ctx, p) => {
    const code = nn(p.p_code) ? String(p.p_code).trim().slice(0, 60) : null;
    if (!code) raise('CODE: اكتب الكود أولًا');
    const jobs = all('select * from staff_jobs where upper(job_no)=upper(?)', code).filter((j) => canSee(ctx, j));
    if (jobs.length) { const j = jobs[0]; return { kind: 'job', id: j.id, job_no: j.job_no, title: j.title, partner_name: j.partner_name, status: j.status, scheduled_at: j.scheduled_at, is_demo: !!j.is_demo }; }
    const pr = one('select id,name_ar,barcode,price,is_demo from products where active=1 and (barcode=? or id=? or scale_code=?)', code, code, code)
      || one('select p.id,p.name_ar,p.barcode,p.price,p.is_demo from products p join core_item_settings i on i.product_id=p.id where p.active=1 and upper(i.sku)=upper(?)', code);
    if (pr) {
      return { kind: 'item', id: pr.id, name: pr.name_ar, barcode: pr.barcode, price: r2(pr.price), is_demo: !!pr.is_demo,
        stock: (one('select coalesce(sum(qty),0) v from core_stock_levels where product_id=?', pr.id) || {}).v || 0 };
    }
    return { kind: 'none' };
  };

  /* personal report: counts, on-site time (started to completed) and attendance hours over a range */
  R.staff_report = (ctx, p) => {
    const rg = nn(p.p_range) || 'today', today = cairoDay();
    const days = rg === 'month' ? 30 : rg === 'week' ? 7 : 1;
    const from = cairoDay(Date.now() - (days - 1) * 86400000);
    const rows = all(`select * from staff_jobs where assigned_to=? and substr(coalesce(scheduled_at,created_at),1,10)>=? and substr(coalesce(scheduled_at,created_at),1,10)<=? and status<>'cancelled' order by coalesce(scheduled_at,created_at)`, ctx.uid, from, today)
      .concat(rg === 'today' ? all("select * from staff_jobs where assigned_to=? and status in ('on_the_way','in_progress','waiting_parts') and substr(coalesce(scheduled_at,created_at),1,10)<?", ctx.uid, today) : []);
    const done = rows.filter((j) => ['pending_approval', 'approved', 'closed'].includes(j.status));
    let mins = 0;
    for (const j of done) if (j.started_at && j.completed_at) mins += Math.max(0, (Date.parse(j.completed_at) - Date.parse(j.started_at)) / 60000);
    let att = 0;
    for (const a of all('select check_in,check_out from staff_attendance where user_id=? and day>=? and day<=?', ctx.uid, from, today))
      if (a.check_in && a.check_out) att += (Date.parse(a.check_out) - Date.parse(a.check_in)) / 60000;
    return { range: rg, from, to: today, jobs: rows.length, done: done.length, open: rows.length - done.length, site_minutes: Math.round(mins), attendance_minutes: Math.round(att),
      log: rows.map((j) => ({ id: j.id, job_no: j.job_no, title: j.title, partner_name: j.partner_name, status: j.status, scheduled_at: j.scheduled_at, is_demo: !!j.is_demo })) };
  };

  /* ---------- chats (local model: staff-side inbox; no customer channel is connected) ---------- */
  const chatOk = (c) => { if (!(hasPerm(c, 'chats.reply') || hasPerm(c, 'jobs.assign'))) raise('FORBIDDEN: ليس لديك صلاحية المحادثات'); };
  R.chats_list = (ctx) => {
    chatOk(ctx);
    return all(`select c.id,c.customer_name,c.channel,c.status,c.is_demo,c.updated_at,
      (select count(*) from staff_chat_msgs m where m.chat_id=c.id and m.side='customer' and m.read_at is null) unread,
      (select body from staff_chat_msgs m where m.chat_id=c.id order by m.id desc limit 1) last_body
      from staff_chats c order by c.updated_at desc limit 200`).map((r) => Object.assign(r, { is_demo: !!r.is_demo }));
  };
  R.chat_get = (ctx, p) => tx(() => {
    chatOk(ctx);
    const c = one('select * from staff_chats where id=?', nn(p.p_chat));
    if (!c) raise('NOT_FOUND: المحادثة غير موجودة');
    run("update staff_chat_msgs set read_at=? where chat_id=? and side='customer' and read_at is null", nowIso(), c.id);
    if (c.status === 'new') run("update staff_chats set status='open' where id=?", c.id);
    return Object.assign({}, c, { status: c.status === 'new' ? 'open' : c.status, is_demo: !!c.is_demo,
      messages: all('select id,side,body,at from staff_chat_msgs where chat_id=? order by id', c.id) });
  });
  R.chat_send = (ctx, p) => tx(() => {
    chatOk(ctx);
    const ref = nn(p.p_client_ref) || nn(p.p_idem);
    if (ref) { const ex = one('select id from staff_chat_msgs where client_ref=?', ref); if (ex) return { ok: true, id: ex.id, replay: true }; }
    const c = one('select * from staff_chats where id=?', nn(p.p_chat));
    if (!c) raise('NOT_FOUND: المحادثة غير موجودة');
    const b = nn(p.p_body) ? String(p.p_body).trim().slice(0, 2000) : null;
    if (!b) raise('BODY: الرسالة فارغة');
    const t = nowIso();
    run("insert into staff_chat_msgs(chat_id,side,body,by_user,at,read_at,client_ref) values(?,?,?,?,?,?,?)", c.id, 'staff', b, ctx.uid, t, t, ref);
    run("update staff_chats set status=case when status in ('new','open') then 'wait' else status end, updated_at=? where id=?", t, c.id);
    return { ok: true };
  });
  R.chat_set_status = (ctx, p) => tx(() => {
    chatOk(ctx);
    const s = nn(p.p_status);
    if (!['open', 'wait', 'done'].includes(s)) raise('STATUS: حالة غير صحيحة');
    const r = run('update staff_chats set status=?, updated_at=? where id=?', s, nowIso(), nn(p.p_chat));
    if (!r.changes) raise('NOT_FOUND: المحادثة غير موجودة');
    return { ok: true, status: s };
  });

  return { R };
};
