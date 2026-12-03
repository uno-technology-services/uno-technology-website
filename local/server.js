#!/usr/bin/env node
'use strict';
/* UNO POS local backend: Supabase-compatible wire surface over SQLite (node:sqlite).
   Business logic is a faithful port of the reviewed Postgres functions
   (migrations 0102/0103/0128/0130/0149/0174 + sales.sql core_issue_doc).
   LOCAL DEV ONLY: no TLS, static HMAC secret. */
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = __dirname, PORT = Number(process.env.UNO_PORT || 8787);
const DB_PATH = process.env.UNO_DB || path.join(ROOT, 'uno.db');
const COMPANY = 'local-company';
/* The signing key belongs to the installation, not to the source tree: a key written in the code is a key
   anyone can read, and a token signed with it is a free pass to any account. First run makes one and keeps
   it beside the database; a later run reuses it, so live sessions survive a restart. */
function loadSecret() {
  if (process.env.UNO_SECRET) return String(process.env.UNO_SECRET);
  const f = DB_PATH + '.secret';
  try {
    const k = fs.readFileSync(f, 'utf8').trim();
    if (k.length >= 32) return k;
  } catch (e) {}
  const k = crypto.randomBytes(32).toString('hex');
  try { fs.writeFileSync(f, k, { mode: 0o600 }); } catch (e) { console.error('could not save the signing key next to the database:', e.message); }
  return k;
}
const SECRET = loadSecret();

const db = new DatabaseSync(DB_PATH);
/* A second process on the same file - a backup copy, a report export, a second till pointed at the same
   database - would otherwise make a sale fail the instant the file is busy: SQLite's default wait is zero,
   so the cashier sees "internal error" for a lock that clears in milliseconds. Wait instead, and keep the
   rollback journal (WAL needs shared memory, which a shop folder on a network share does not have). */
db.exec('pragma busy_timeout=5000');
/* Two servers on one file do not crash - they both keep a copy of the shop in memory (offline queue, sequence
   cache, open shift) and quietly disagree. busy_timeout above covers the lock, not that. One process owns the
   file; a second refuses to start and says why. UNO_ALLOW_SECOND_WRITER=1 is the deliberate escape hatch
   (a read-only report machine, or a test that wants to prove the guard). */
const LOCK_FILE = DB_PATH + '.lock';
if (String(process.env.UNO_ALLOW_SECOND_WRITER || '') !== '1') {
  /* A pid alone does not prove ownership: pids are reused, so a lock left behind by a machine that lost power
     can name a live process that has nothing to do with the shop, and the shop would refuse to start forever.
     The lock records the pid and the process's own start time; it is live only if that pid is alive AND its
     start time is the one written here. Where /proc is not available the start time is unknown and the check
     falls back to the pid, which is what the old code did. */
  const startTicks = (pid) => { try { const st = fs.readFileSync('/proc/' + pid + '/stat', 'utf8'); const f = st.slice(st.lastIndexOf(')') + 2).split(' '); return f[19] || ''; } catch (e) { return ''; } };
  const readLock = () => { try { return JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8')); } catch (e) { return null; } };
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
  const held = readLock();
  const myTicks = startTicks(process.pid);
  if (held && held.pid && held.pid !== process.pid && alive(held.pid)) {
    const sameProcess = !held.ticks || !myTicks || held.ticks === startTicks(held.pid);
    if (sameProcess) {
      console.log('uno-pos-local: قاعدة البيانات مفتوحة بالفعل في عملية تانية (pid ' + held.pid + '). اقفلها الأول أو شغّل بـ UNO_ALLOW_SECOND_WRITER=1 (خيار متقدم وغير آمن)');
      process.exit(3);
    }
    console.log('uno-pos-local: لقيت قفل قديم من عملية اتقفلت (pid ' + held.pid + ' اتعاد استخدامه)، بكمّل عادي');
  }
  const token = String(process.pid) + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  /* create-exclusive: two servers started in the same instant both read "no lock" above, and a plain write lets
     both think they own the file. 'wx' lets exactly one create it; the loser re-reads and refuses. */
  const body = JSON.stringify({ pid: process.pid, ticks: myTicks, token, db: DB_PATH, at: new Date().toISOString() });
  if (held) { try { fs.unlinkSync(LOCK_FILE); } catch (e) {} }
  try { fs.writeFileSync(LOCK_FILE, body, { flag: 'wx' }); }
  catch (e) {
    const other = readLock();
    if (other && other.pid && other.pid !== process.pid && alive(other.pid)) {
      console.log('uno-pos-local: قاعدة البيانات مفتوحة بالفعل في عملية تانية (pid ' + other.pid + '). اقفلها الأول أو شغّل بـ UNO_ALLOW_SECOND_WRITER=1 (خيار متقدم وغير آمن)');
      process.exit(3);
    }
  }
  const dropLock = () => { try { const cur = readLock(); if (cur && cur.token === token) fs.unlinkSync(LOCK_FILE); } catch (e) {} };
  process.on('exit', dropLock);
  process.on('SIGINT', () => process.exit(0));
  process.on('SIGTERM', () => process.exit(0));
}
/* A shop machine with a small disk can be told how far the database may grow, so the file stops cleanly
   inside the space that exists instead of filling the drive the operating system lives on. UNO_MAX_PAGES
   is that ceiling, in 4 KB pages; unset means no ceiling. */
if (process.env.UNO_MAX_PAGES) {
  const cap = Number(process.env.UNO_MAX_PAGES);
  if (Number.isFinite(cap) && cap > 8) db.exec('pragma max_page_count=' + Math.floor(cap));
}
db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
db.exec(fs.readFileSync(path.join(ROOT, 'acct_schema.sql'), 'utf8'));
if (!db.prepare('select 1 from users limit 1').get())
  db.exec(fs.readFileSync(path.join(ROOT, 'seed.sql'), 'utf8'));
/* the shop's calendar day (see accounting.js): UTC would date a 00:30 sale to the day before */
const SHOP_TZ = process.env.UNO_TZ || 'Africa/Cairo';
/* a test can pin the clock (UNO_FAKE_NOW, an ISO instant) so the Cairo-midnight behaviour is provable instead
   of depending on when the suite happens to run */
const FAKE_NOW = process.env.UNO_FAKE_NOW ? Date.parse(process.env.UNO_FAKE_NOW) : null;
const nowMs = () => (FAKE_NOW != null && !Number.isNaN(FAKE_NOW) ? FAKE_NOW : Date.now());
const shopDay = (d) => new Date(d || nowMs()).toLocaleDateString('en-CA', { timeZone: SHOP_TZ });
if (!db.prepare('select 1 from accounts limit 1').get()) {
  /* the seeded opening entry is dated in the shop's day, like every other entry */
  const seedSql = fs.readFileSync(path.join(ROOT, 'acct_seed.sql'), 'utf8').replace(/date\('now'\)/g, "'" + shopDay() + "'");
  db.exec(seedSql);
}
/* core_expenses grew treasury_id, vat, client_ref, no and note for the voucher sheet; SQLite needs the
   columns added on an existing file, so check before altering. */
{
  const have = new Set(db.prepare('pragma table_info(core_expenses)').all().map((c) => c.name));
  const add = [['treasury_id', 'TEXT'], ['vat', 'REAL NOT NULL DEFAULT 0'], ['client_ref', 'TEXT'], ['no', 'TEXT'], ['note', 'TEXT']];
  for (const [name, type] of add) if (!have.has(name)) db.exec('alter table core_expenses add column ' + name + ' ' + type);
}
/* products grew an optional photo path: the till tile shows it when the catalogue carries one and keeps
   the painted fallback otherwise. Existing database files need the column added once. */
{
  const have = new Set(db.prepare('pragma table_info(products)').all().map((c) => c.name));
  if (!have.has('image')) db.exec('alter table products add column image TEXT');
}
/* stock limits grew a shelf top: the Smart Stock Bar needs the product's own top level before it can
   draw a proportion. Existing database files need the column added once. */
{
  const have = new Set(db.prepare('pragma table_info(core_item_settings)').all().map((c) => c.name));
  if (!have.has('max_qty')) db.exec('alter table core_item_settings add column max_qty REAL NOT NULL DEFAULT 0');
}
/* staff app (M6): jobs, parts, photos, HR basics, chats. Both files are idempotent. */
db.exec(fs.readFileSync(path.join(ROOT, 'staff_schema.sql'), 'utf8'));
/* the technician's phone loses signal and taps twice: a part, a task and a chat message each
   carry the client's key so the second tap returns the first row instead of writing another. */
{
  for (const t of ['staff_job_parts', 'staff_tasks', 'staff_chat_msgs', 'core_hold_carts']) {
    const have = new Set(db.prepare('pragma table_info(' + t + ')').all().map((c) => c.name));
    if (!have.has('client_ref')) db.exec('alter table ' + t + ' add column client_ref TEXT');
    db.exec('create unique index if not exists ux_' + t + '_ref on ' + t + '(client_ref) where client_ref is not null');
  }
}
db.exec(fs.readFileSync(path.join(ROOT, 'staff_seed.sql'), 'utf8'));
/* the admin sub-assistant: its conversations, its drafts and its idempotency keys (assist.html) */
db.exec(fs.readFileSync(path.join(ROOT, 'assist_schema.sql'), 'utf8'));
{
  /* the assistant is a section of its own in the shell; an existing file has no grant for it yet */
  for (const role of ['admin', 'manager']) db.prepare("insert or ignore into perm_registry(role,perm) values(?,'assistant.view')").run(role);
}
/* Upstream 0102 grants the admin the nine till keys. A database created before that line existed here
   has no pos_void at all, which made the void function unreachable for everyone. Add what is missing. */
{
  const nine = ['pos_sell', 'pos_discount', 'pos_return', 'pos_return_noinv', 'pos_void', 'pos_credit', 'pos_cash_move', 'pos_close_shift', 'pos_report'];
  const have = new Set(db.prepare("select perm from perm_registry where role='admin'").all().map((r) => r.perm));
  const add = db.prepare("insert or ignore into perm_registry(role,perm) values('admin',?)");
  for (const k of nine) if (!have.has(k)) add.run(k);
}
/* signing out has to mean the token in the world stops working, not that the phone forgets it */
db.exec('create table if not exists auth_revoked(jti text primary key, user_id text, expires_at integer)');

const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const uuid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const nn = (v) => (v === undefined || v === null || v === '' ? null : String(v));
const b64u = (s) => Buffer.from(s).toString('base64url');

function scryptHash(pw, salt) {
  salt = salt || crypto.randomBytes(16).toString('hex');
  return 'scrypt:' + salt + ':' + crypto.scryptSync(String(pw), salt, 32).toString('hex');
}
function scryptVerify(pw, stored) {
  try {
    const parts = String(stored).split(':');
    const h = crypto.scryptSync(String(pw), parts[1], 32);
    return crypto.timingSafeEqual(Buffer.from(parts[2], 'hex'), h);
  } catch (e) { return false; }
}
function signTok(u) {
  const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = b64u(JSON.stringify({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated',
    iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600,
    jti: crypto.randomBytes(8).toString('hex') }));
  return h + '.' + p + '.' + crypto.createHmac('sha256', SECRET).update(h + '.' + p).digest('base64url');
}
function verifyTok(t) {
  try {
    const [a, b, c] = String(t).split('.');
    if (crypto.createHmac('sha256', SECRET).update(a + '.' + b).digest('base64url') !== c) return null;
    const p = JSON.parse(Buffer.from(b, 'base64url').toString());
    return p.exp * 1000 < Date.now() ? null : p;
  } catch (e) { return null; }
}

(function seedUsers() {
  const mk = (id, email, pw, name, role) => {
    db.prepare('insert or ignore into users(id,email,pw_hash,name) values(?,?,?,?)').run(id, email, scryptHash(pw), name);
    db.prepare('insert or ignore into admin_roles(user_id,role,active) values(?,?,1)').run(id, role);
  };
  mk('u-admin', 'admin@uno.local', 'Admin123!', 'المدير العام', 'admin');
  mk('u-manager', 'manager@uno.local', 'Manager123!', 'مدير الفرع', 'manager');
  mk('u-cashier', 'cashier@uno.local', 'Cashier123!', 'كاشير ١', 'cashier');
  const s = db.prepare('select pin_hash from core_pos_settings where company_id=?').get(COMPANY);
  if (s && !s.pin_hash) db.prepare('update core_pos_settings set pin_hash=? where company_id=?').run(scryptHash('1234'), COMPANY);
})();

/* A person is only live while their role row is active: stopping someone in the staff list has to stop
   the phone in their hand, not wait for an hour-old access token to expire. */
function roleRow(uid) {
  return db.prepare('select role, active from admin_roles where user_id=?').get(uid) || null;
}
const stopped = (uid) => { const r = roleRow(uid); return !!(r && !r.active); };
/* someone whose access was just stopped should show up in the trail, but a phone retrying every few
   seconds must not bury the log: one line per person per five minutes. */
const stopLog = new Map();
function noteStopped(u) {
  const k = 'stop:' + u.id, last = stopLog.get(k) || 0;
  if (Date.now() - last < 300000) return;
  stopLog.set(k, Date.now());
  try { audit({ uid: u.id, role: (roleRow(u.id) || {}).role }, 'auth_refused', 'user', u.id, { reason: 'account_disabled' }); } catch (e) {}
}
function ctxOf(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  const p = m && verifyTok(m[1]);
  if (!p) return null;
  if (p.jti && db.prepare('select 1 from auth_revoked where jti=?').get(p.jti)) return null;
  const u = db.prepare('select * from users where id=?').get(p.sub);
  if (!u) return null;
  if (stopped(u.id)) { noteStopped(u); return null; }
  const role = (roleRow(u.id) || {}).role || 'cashier';
  const perms = new Set(db.prepare('select perm from perm_registry where role=?').all(role).map((r) => r.perm));
  return { uid: u.id, email: u.email, role, perms };
}
const hasPerm = (c, p) => c.perms.has(p) || c.perms.has('core');
class RE extends Error { constructor(msg, code) { super(msg); this.code = code || null; } }
const raise = (msg, code) => { throw new RE(msg, code); };
/* SQLite compares dates as text, so a date that is not a real YYYY-MM-DD does not
   fail - it quietly filters nothing and a report answers for a different period.
   Every date parameter goes through here before it reaches a query. */
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const asDay = (v, what) => {
  const s = nn(v);
  if (!s) return null;
  const d = new Date(s + 'T00:00:00Z');
  if (!DAY_RE.test(s) || isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s)
    raise('DATE: التاريخ غير صحيح (' + (what || 'تاريخ') + ': ' + s.slice(0, 24) + ')');
  return s;
};

let XID = 0, IN_TX = false, CUR_XID = 0;
function tx(fn) {
  if (IN_TX) return fn(CUR_XID);
  db.exec('BEGIN IMMEDIATE'); IN_TX = true; CUR_XID = ++XID;
  try { const r = fn(CUR_XID); db.exec('COMMIT'); IN_TX = false; return r; }
  catch (e) { try { db.exec('ROLLBACK'); } catch (_) {} IN_TX = false; throw e; }
}
function audit(ctx, action, tType, tRef, details) {
  db.prepare('insert into audit_log(actor,actor_role,action,target_type,target_ref,details) values(?,?,?,?,?,?)')
    .run(ctx ? ctx.uid : null, ctx ? ctx.role : null, action, tType, String(tRef == null ? '' : tRef), JSON.stringify(details || {}));
}
/* A shop that imports its history, or restores a database from another install, arrives with document
   numbers already in use while this install's counter starts at zero. The first sale then collided with an
   existing number and the till answered "internal error" for a bookkeeping accident. Before a number is
   allocated the counter is lifted past what the file already holds, and a number already taken is skipped
   rather than failing the sale. */
function syncSeq(seqName, table, col, prefix) {
  try {
    const row = db.prepare('select max(cast(substr(' + col + ',?) as integer)) n from ' + table + ' where ' + col + ' like ?')
      .get(prefix.length + 1, prefix + '%');
    const maxN = Number((row && row.n) || 0);
    if (!maxN) return;
    const cur = db.prepare('select value from seq where name=?').get(seqName);
    if (!cur) db.prepare('insert or ignore into seq(name,value) values(?,?)').run(seqName, maxN);
    else if (Number(cur.value) < maxN) db.prepare('update seq set value=? where name=?').run(maxN, seqName);
  } catch (e) { /* the table may not exist yet on a very first run; the counter then simply starts at 1 */ }
}
function nextDocNumber(prefix, seqName, table, col) {
  const column = col || 'number';
  syncSeq(seqName, table, column, prefix);
  for (let i = 0; i < 100; i++) {
    const num = prefix + pad5(nextSeq(seqName));
    if (!db.prepare('select 1 from ' + table + ' where ' + column + '=?').get(num)) return num;
  }
  raise('NUMBER: تعذر توليد رقم مستند جديد، راجع أرقام المستندات', 'NUMBER');
}
function nextSeq(name) {
  const r = db.prepare('update seq set value=value+1 where name=? returning value').get(name);
  if (r) return r.value;
  db.prepare('insert or ignore into seq(name,value) values(?,0)').run(name);
  return db.prepare('update seq set value=value+1 where name=? returning value').get(name).value;
}
const pad5 = (n) => String(n).padStart(5, '0');

function posShift(ctx) {
  return db.prepare('select * from core_shifts where opened_by=? and closed_at is null limit 1').get(ctx.uid);
}
function posExpected(sid) {
  const s = db.prepare('select * from core_shifts where id=?').get(sid);
  if (!s) return 0;
  const g = (q) => db.prepare(q).get(sid).v || 0;
  return r2(s.opening_cash
    + g("select coalesce(sum(amount),0) v from core_payments where shift_id=? and method='cash'")
    + g("select coalesce(sum(amount),0) v from core_cash_moves where shift_id=? and type='pay_in'")
    - g("select coalesce(sum(amount),0) v from core_cash_moves where shift_id=? and type in ('pay_out','expense','safe_drop')")
    - g("select coalesce(sum(refund_cash),0) v from core_returns where shift_id=?"));
}
function posToken(ctx, tok, xid) {
  if (!tok) return false;
  const t = db.prepare('select * from core_manager_tokens where token=? and company_id=? and issued_to=? and expires_at>?')
    .get(tok, COMPANY, ctx.uid, now());
  if (!t) return false;
  if (!t.used_at) { db.prepare('update core_manager_tokens set used_at=?, used_xid=? where token=?').run(now(), xid, t.token); return true; }
  return t.used_xid === xid;
}
/* Ledger insert with the upstream fill rules (0104 core_stock_moves_fill): running balance,
   weighted average cost, sequence, move_date, source_type. core_stock_levels stays a cache. */
function stockMove(pid, wh, kind, qty, ref, note, uid, extra) {
  extra = extra || {};
  const b = (db.prepare('select coalesce(sum(qty),0) v from core_stock_moves where product_id=? and warehouse_id=?').get(pid, wh) || {}).v || 0;
  const last = db.prepare('select avg_after from core_stock_moves where product_id=? and warehouse_id=? and avg_after is not null order by seq desc limit 1').get(pid, wh);
  const a = last && last.avg_after != null ? last.avg_after : 0;
  let cost = extra.unit_cost != null ? Number(extra.unit_cost) : a, avg;
  if (qty > 0) {
    if (cost == null) cost = a;
    avg = b + qty > 0 ? Math.round((b <= 0 ? cost : (b * a + qty * cost) / (b + qty)) * 10000) / 10000 : cost;
  } else { cost = cost == null ? a : cost; avg = a; }
  const seq = nextSeq('core_stock_seq');
  /* the shop's day, not UTC's: after 10pm in Cairo a UTC date puts the sale on yesterday's ledger, so a
     shopkeeper looking at today's movements sees nothing. */
  const date = extra.move_date || shopDay();
  db.prepare(`insert into core_stock_moves(id,company_id,product_id,warehouse_id,kind,qty,ref,note,created_by,seq,unit_cost,source_type,source_id,doc,reason_code,client_ref,balance_after,avg_after,move_date)
    values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(uuid(), COMPANY, pid, wh, kind, qty, ref || null, note || null, uid || null, seq,
      cost == null ? null : Math.round(cost * 10000) / 10000, extra.source_type || kind, extra.source_id || null,
      extra.doc || null, extra.reason_code || null, extra.client_ref || null, Math.round((b + qty) * 10000) / 10000, avg, date);
  db.prepare('insert into core_stock_levels(product_id,warehouse_id,qty) values(?,?,0) on conflict(product_id,warehouse_id) do nothing').run(pid, wh);
  db.prepare('update core_stock_levels set qty=qty+? where product_id=? and warehouse_id=?').run(qty, pid, wh);
}
/* port of core_issue_doc (sales.sql): totals, VAT, numbering, stock moves */
function issueDoc(docId, ctx) {
  const d = db.prepare('select * from core_sales_docs where id=?').get(docId);
  if (!d) raise('not_found');
  if (d.status !== 'draft') raise('not_draft');
  const lines = db.prepare('select * from core_sales_lines where doc_id=? order by sort').all(docId);
  if (!lines.length) raise('no_lines');
  const t = db.prepare('select * from core_tax_settings where id=1').get();
  const c = db.prepare('select * from core_company where id=1').get();
  const rate = t && t.vat_rate != null ? t.vat_rate : 14;
  const sub = r2(lines.reduce((s, l) => s + l.qty * l.unit_price, 0));
  if (d.discount > sub) raise('discount_too_high');
  let tax = 0;
  for (const l of lines) {
    const mode = (l.vat_mode && l.vat_mode !== 'inherit') ? l.vat_mode
      : (d.vat_mode && d.vat_mode !== 'inherit') ? d.vat_mode : (t.vat_enabled ? 'on' : 'off');
    const lr = mode === 'on' ? rate : 0;
    const share = sub === 0 ? 0 : d.discount * (l.qty * l.unit_price) / sub;
    const base = l.qty * l.unit_price - share;
    tax += t.prices_include_vat ? base - base / (1 + lr / 100) : base * lr / 100;
  }
  const num = d.kind === 'quote' ? nextDocNumber('QUO-', 'core_quo_seq', 'core_sales_docs')
    : nextDocNumber('INV-', 'core_inv_seq', 'core_sales_docs');
  const total = r2(t.prices_include_vat ? sub - d.discount : sub - d.discount + tax);
  const official = d.kind === 'invoice' && !c.is_placeholder && !['', '000-000-000'].includes((c.tax_id || ''));
  db.prepare('update core_sales_docs set number=?, status=?, subtotal=?, tax=?, total=?, is_official=? where id=?')
    .run(num, 'issued', sub, r2(tax), total, official ? 1 : 0, docId);
  if (d.kind === 'invoice')
    for (const l of lines)
      if (l.product_id && l.warehouse_id) stockMove(l.product_id, l.warehouse_id, 'sale', -l.qty, num, null, ctx && ctx.uid,
        { source_type: 'sale', source_id: docId, doc: num });
  return { num, total };
}

const RPC = {};
RPC.pos_shift_open = (ctx, p) => tx(() => {
  if (!hasPerm(ctx, 'pos')) raise('ليس لديك صلاحية فتح وردية');
  const cash = p.cash != null ? Number(p.cash) : 0;
  if (!Number.isFinite(cash) || cash > 1e9) raise('مبلغ الافتتاح غير صحيح');
  if (cash < 0) raise('مبلغ الافتتاح لا يمكن أن يكون سالبًا');
  const idem = nn(p.idem);
  if (idem) {
    const ex = db.prepare('select id from core_shifts where idem_key=? and opened_by=?').get(idem, ctx.uid);
    if (ex) return { shift_id: ex.id, replay: true };
  }
  if (posShift(ctx)) raise('لديك وردية مفتوحة بالفعل');
  const id = uuid();
  db.prepare('insert into core_shifts(id,opened_by,opening_cash,idem_key,status,company_id,note) values(?,?,?,?,?,?,?)')
    .run(id, ctx.uid, cash, idem, 'open', COMPANY, String(p.note || '').trim().slice(0, 300) || null);
  audit(ctx, 'pos_shift_open', 'shift', id, { opening: cash });
  return { shift_id: id, opening: cash };
});
RPC.pos_shift_expected = (ctx, body) => {
  if (!hasPerm(ctx, 'pos')) raise('ليس لديك صلاحية');
  const sid = nn(body.p_shift) || (posShift(ctx) || {}).id;
  const r = sid && db.prepare('select * from core_shifts where id=?').get(sid);
  if (!r) raise('لا توجد وردية');
  if (r.opened_by !== ctx.uid && !hasPerm(ctx, 'pos_report')) raise('ليس لديك صلاحية عرض وردية غيرك');
  const g = (q) => db.prepare(q).get(r.id).v || 0;
  return { shift_id: r.id, opening: r.opening_cash, expected: posExpected(r.id),
    cash_sales: g("select coalesce(sum(amount),0) v from core_payments where shift_id=? and method='cash'"),
    other_sales: g("select coalesce(sum(amount),0) v from core_payments where shift_id=? and method<>'cash'"),
    sales_count: g("select count(*) v from core_sales_docs where shift_id=? and status in ('issued','paid')"),
    pay_in: g("select coalesce(sum(amount),0) v from core_cash_moves where shift_id=? and type='pay_in'"),
    pay_out: g("select coalesce(sum(amount),0) v from core_cash_moves where shift_id=? and type<>'pay_in'"),
    cash_refunds: g("select coalesce(sum(refund_cash),0) v from core_returns where shift_id=?") };
};
RPC.pos_shift_close = (ctx, p) => tx(() => {
  if (!hasPerm(ctx, 'pos_close_shift')) raise('ليس لديك صلاحية إغلاق الوردية');
  const s = posShift(ctx);
  if (!s) raise('لا توجد وردية مفتوحة');
  if (p.counted == null) raise('أدخل المبلغ المعدود');
  const counted = Number(p.counted);
  if (!(counted >= 0)) raise('المبلغ المعدود غير صحيح');
  const note = String(p.note || '').trim().slice(0, 300);
  const expected = posExpected(s.id), diff = r2(counted - expected);
  if (Math.abs(diff) > Math.max(200, 0.2 * expected) && !note)
    raise('الفرق كبير (' + diff + '): اكتب ملاحظة قبل الإغلاق');
  const st = db.prepare('select coalesce(sum(amount),0) v from core_payments where shift_id=?').get(s.id).v || 0;
  const sc = db.prepare("select count(*) v from core_sales_docs where shift_id=? and status in ('issued','paid')").get(s.id).v;
  db.prepare("update core_shifts set closed_at=?,status='closed',expected_cash=?,counted_cash=?,diff=?,sales_total=?,sales_count=?,note=? where id=?")
    .run(now(), expected, counted, diff, st, sc, note || null, s.id);
  accounting.hookShiftClose(s.id, diff);
  audit(ctx, 'pos_shift_close', 'shift', s.id, { expected, counted, diff });
  return { shift_id: s.id, expected, counted, diff, sales: st, count: sc };
});
RPC.pos_cash_move = (ctx, p) => tx(() => {
  if (!hasPerm(ctx, 'pos_cash_move')) raise('ليس لديك صلاحية حركات الدرج');
  const s = posShift(ctx);
  if (!s) raise('افتح وردية أولًا');
  const type = String(p.type || '');
  if (!['pay_in', 'pay_out', 'expense', 'safe_drop'].includes(type)) raise('نوع الحركة غير صحيح');
  const amount = Number(p.amount);
  if (!(amount > 0)) raise('المبلغ يجب أن يكون أكبر من صفر');
  const reason = String(p.reason || '').trim().slice(0, 200);
  if (!reason) raise('اختر سبب الحركة');
  const idem = nn(p.idem);
  if (idem) {
    const ex = db.prepare('select id,voucher_no from core_cash_moves where idem_key=?').get(idem);
    if (ex) return { id: ex.id, voucher: ex.voucher_no, replay: true };
  }
  if (type !== 'pay_in' && amount > posExpected(s.id)) raise('المبلغ أكبر من النقدية الموجودة بالدرج');
  const voucher = nextDocNumber('V-', 'core_voucher_seq', 'core_treasury_moves', 'no');
  const id = uuid();
  db.prepare('insert into core_cash_moves(id,company_id,shift_id,type,amount,reason,voucher_no,user_id,idem_key) values(?,?,?,?,?,?,?,?,?)')
    .run(id, COMPANY, s.id, type, amount, reason, voucher, ctx.uid, idem);
  if (type === 'expense')
    db.prepare("insert into core_expenses(id,category,description,amount,method) values(?,?,?,?,'cash')")
      .run(uuid(), 'POS', reason + ' (' + voucher + ')', amount);
  accounting.hookCashMove(id);
  audit(ctx, 'pos_cash_move', 'cash_move', voucher, { type, amount, reason });
  return { id, voucher, expected: posExpected(s.id) };
});
RPC.pos_sale = (ctx, p) => tx((xid) => {
  if (!hasPerm(ctx, 'pos_sell')) raise('ليس لديك صلاحية البيع');
  const idem = nn(p.idem);
  if (idem) {
    const d = db.prepare('select * from core_sales_docs where idem_key=? and company_id=?').get(idem, COMPANY);
    if (d) return { id: d.id, number: d.number, total: d.total, paid: d.paid_total,
      due: r2(d.total - d.paid_total), change: d.change_due, replay: true };
  }
  const s = posShift(ctx);
  if (!s) raise('افتح وردية أولًا');
  const items = Array.isArray(p.items) ? p.items : null;
  if (!items || items.length < 1 || items.length > 60) raise('السلة فارغة أو أكبر من الحد');
  /* a line for a stocked item without a warehouse used to skip the availability check and the
     stock move entirely, so the ledger drifted while the sale looked fine. The till now falls
     back to the first active warehouse instead of silently selling stock it never moved. */
  const defWh = (db.prepare("select id from core_branches where kind='warehouse' and active=1 order by name_ar limit 1").get() || {}).id;
  if (defWh) for (const it of items) if (nn(it.product_id) && !nn(it.warehouse_id)) it.warehouse_id = defWh;
  let sub = 0, lineDisc = 0;
  for (const it of items) {
    const q = Number(it.qty), pr = Number(it.unit_price);
    if (!(q > 0)) raise('كمية غير صحيحة');
    if (!(pr >= 0)) raise('سعر غير صحيح');
    if (nn(it.product_id)) {
      const prod = db.prepare('select price from products where id=?').get(it.product_id);
      if (prod && Math.abs(pr - prod.price) > 0.005 && !hasPerm(ctx, 'pos_price_override'))
        raise('السعر لا يطابق السعر المسجل: ' + (it.description || 'صنف'));
    } else if (!hasPerm(ctx, 'pos_price_override')) {
      raise('صنف بسعر مفتوح يلزمه صلاحية تعديل السعر');
    }
    lineDisc += Number(it.discount) || 0;
    sub += q * pr;
    if (nn(it.product_id) && nn(it.warehouse_id)) {
      const av = (db.prepare('select qty from core_stock_levels where product_id=? and warehouse_id=?')
        .get(it.product_id, it.warehouse_id) || {}).qty || 0;
      if (av < q) raise('الكمية المتاحة غير كافية: ' + (it.description || 'صنف'));
    }
  }
  const disc = (Number(p.discount) || 0) + lineDisc;
  if (disc < 0) raise('الخصم غير صحيح');
  const maxDiscRow = db.prepare('select max_disc_pct from core_pos_settings where company_id=?').get(COMPANY);
  const maxDisc = maxDiscRow && maxDiscRow.max_disc_pct != null ? maxDiscRow.max_disc_pct : 10;
  const tok = nn(p.manager_token);
  if (disc > 0 && sub > 0 && disc / sub * 100 > maxDisc && !(hasPerm(ctx, 'core') || posToken(ctx, tok, xid)))
    raise('الخصم أكبر من الحد المسموح (' + maxDisc + ' %)، يلزم إذن المدير', 'DISC_CAP');
  if (disc > 0 && !(hasPerm(ctx, 'pos_discount') || posToken(ctx, tok, xid))) raise('ليس لديك صلاحية الخصم');
  if (disc > sub) raise('الخصم أكبر من قيمة الفاتورة');
  const partner = nn(p.customer_id);
  const docId = uuid();
  db.prepare(`insert into core_sales_docs(id,kind,partner_id,customer_name,customer_phone,status,doc_date,vat_mode,discount,idem_key,shift_id,device_id,company_id)
    values(?,'invoice',?,?,?,'draft',?,'inherit',?,?,?,?,?)`)
    .run(docId, partner, (String(p.customer_name || '').trim().slice(0, 120)) || 'عميل نقدي',
      String(p.customer_phone || '').slice(0, 30) || null, shopDay(), disc, idem, s.id, String(p.device_id || '').slice(0, 60) || null, COMPANY);
  items.forEach((it, i) => {
    db.prepare('insert into core_sales_lines(id,doc_id,product_id,warehouse_id,description,qty,unit_price,vat_mode,sort) values(?,?,?,?,?,?,?,?,?)')
      .run(uuid(), docId, nn(it.product_id), nn(it.warehouse_id),
        String(it.description || 'صنف').slice(0, 200), Number(it.qty), Number(it.unit_price), 'inherit', i + 1);
  });
  const issued = issueDoc(docId, ctx);
  accounting.hookSale(docId);
  const total = issued.total;
  if (!(total > 0)) raise('إجمالي الفاتورة صفر');
  const pays = Array.isArray(p.payments) ? p.payments : [];
  let cash = 0, non = 0, creditAmt = 0;
  for (const e of pays) {
    const m = String(e.method || '').toLowerCase(), a = Number(e.amount);
    if (!['cash', 'card', 'transfer', 'wallet', 'other', 'credit'].includes(m)) raise('طريقة دفع غير معروفة');
    if (!(a > 0)) raise('مبلغ دفع غير صحيح');
    if (m === 'cash') cash += a; else if (m === 'credit') creditAmt += a; else non += a;
  }
  if (non > total + 0.001) raise('المبلغ أكبر من المستحق');
  let change = 0;
  if (cash + non > total + 0.001) {
    change = r2(cash + non - total);
    if (change > cash + 0.001) raise('المبلغ أكبر من المستحق');
    cash = r2(cash - change);
  }
  if (cash > 0)
    db.prepare("insert into core_payments(id,doc_id,amount,method,paid_at,created_by,shift_id) values(?,?,?,'cash',?,?,?)")
      .run(uuid(), docId, r2(cash), shopDay(), ctx.uid, s.id);
  const groups = {};
  for (const e of pays) {
    const m = String(e.method || '').toLowerCase();
    if (m === 'cash' || m === 'credit') continue;
    if (!groups[m]) groups[m] = { a: 0, refs: [] };
    groups[m].a += Number(e.amount);
    if (nn(e.ref)) groups[m].refs.push(String(e.ref));
  }
  for (const m of Object.keys(groups))
    db.prepare('insert into core_payments(id,doc_id,amount,method,paid_at,ref,created_by,shift_id) values(?,?,?,?,?,?,?,?)')
      .run(uuid(), docId, r2(groups[m].a), m, shopDay(), groups[m].refs.join(',') || null, ctx.uid, s.id);
  const paid = r2(cash + non), due = r2(total - paid);
  /* a stated credit amount is a promise about the remainder: refuse the sale when it does not
     match what the server computed, instead of silently booking a different debt */
  if (creditAmt > 0 && Math.abs(creditAmt - due) > 0.01) raise('مبلغ الآجل لا يطابق المتبقي على الفاتورة', 'CREDIT_MISMATCH');
  if (due > 0.009) {
    if (!partner) raise('البيع الآجل يلزمه عميل مسجل');
    if (!hasPerm(ctx, 'pos_credit')) raise('ليس لديك صلاحية البيع الآجل');
    const pp = db.prepare('select * from core_partners where id=?').get(partner);
    if (!pp) raise('العميل غير موجود');
    if (!(pp.credit_limit > 0) || pp.balance + due > pp.credit_limit) raise('يتجاوز حد الائتمان للعميل');
    db.prepare('update core_partners set balance=balance+? where id=?').run(due, partner);
  }
  db.prepare("update core_sales_docs set paid_total=?, change_due=?, status=case when ?<=0.009 then 'paid' else status end where id=?")
    .run(paid, change, due, docId);
  for (const pay of db.prepare('select id from core_payments where doc_id=?').all(docId)) accounting.hookReceipt(pay.id);
  audit(ctx, 'pos_sale', 'sales_doc', issued.num, { total, paid, due, discount: disc });
  return { id: docId, number: issued.num, total, paid, due: Math.max(due, 0), change };
});
RPC.pos_return = (ctx, p) => tx((xid) => {
  if (!(hasPerm(ctx, 'pos_return') || hasPerm(ctx, 'core'))) raise('ليس لديك صلاحية المرتجعات');
  const idem = nn(p.idem);
  if (idem) {
    const r = db.prepare('select * from core_returns where idem_key=? and company_id=?').get(idem, COMPANY);
    if (r) return { id: r.id, number: r.number, total: r.total, refund_cash: r.refund_cash, replay: true };
  }
  const s = posShift(ctx);
  if (!s) raise('افتح وردية أولًا');
  const reason = String(p.reason || '');
  if (!['defect', 'wrong_item', 'change_mind', 'expired', 'wrong_price', 'void'].includes(reason)) raise('اختر سبب المرتجع');
  const method = String(p.refund_method || 'original').toLowerCase();
  if (!['cash', 'original', 'credit'].includes(method)) raise('طريقة الرد غير صحيحة');
  const d = db.prepare('select * from core_sales_docs where id=?').get(nn(p.doc_id));
  if (!d || d.kind !== 'invoice' || !['issued', 'paid'].includes(d.status)) raise('الفاتورة غير قابلة للإرجاع');
  if (!(d.subtotal > 0)) raise('فاتورة بلا قيمة');
  const winRow = db.prepare('select return_window_days from core_pos_settings where company_id=?').get(COMPANY);
  const win = winRow && winRow.return_window_days != null ? winRow.return_window_days : 14;
  const tok = nn(p.manager_token);
  if (new Date(d.created_at).getTime() < Date.now() - win * 86400000 && !(hasPerm(ctx, 'core') || posToken(ctx, tok, xid)))
    raise('انتهت مدة الإرجاع (' + win + ' يوم)، يلزم إذن المدير', 'WINDOW');
  const lines = Array.isArray(p.lines) ? p.lines : null;
  if (!lines || !lines.length) raise('اختر الأصناف المرتجعة');
  const num = nextDocNumber('RET-', 'core_ret_seq', 'core_returns');
  const retId = uuid();
  db.prepare('insert into core_returns(id,number,doc_id,shift_id,partner_id,reason,refund_method,total,user_id,idem_key,company_id) values(?,?,?,?,?,?,?,0,?,?,?)')
    .run(retId, num, d.id, s.id, d.partner_id, reason, 'pending', ctx.uid, idem, COMPANY);
  let tot = 0;
  for (const it of lines) {
    const l = db.prepare('select * from core_sales_lines where id=? and doc_id=?').get(nn(it.line_id), d.id);
    if (!l) raise('سطر غير تابع للفاتورة');
    const q = Number(it.qty);
    if (!(q > 0)) raise('كمية المرتجع غير صحيحة');
    const prev = db.prepare('select coalesce(sum(qty),0) v from core_return_lines where line_id=?').get(l.id).v || 0;
    if (q > l.qty - prev) raise('الكمية أكبر من المتاح للإرجاع (' + (l.qty - prev) + ')');
    const rs = it.restock != null ? String(it.restock) : 'stock';
    if (!['stock', 'damaged'].includes(rs)) raise('حالة الصنف غير صحيحة');
    const amt = r2(q * l.unit_price * d.total / d.subtotal);
    tot = r2(tot + amt);
    db.prepare('insert into core_return_lines(id,return_id,line_id,product_id,warehouse_id,qty,amount,restock) values(?,?,?,?,?,?,?,?)')
      .run(uuid(), retId, l.id, l.product_id, l.warehouse_id, q, amt, rs);
    if (rs === 'stock' && l.product_id && l.warehouse_id)
      stockMove(l.product_id, l.warehouse_id, 'return', q, num, 'return of ' + d.number, ctx.uid);
  }
  if (d.returned_total + tot > d.total + 0.01) raise('إجمالي المرتجع أكبر من الفاتورة');
  if (d.returned_total + tot >= d.total - 0.01 && !(hasPerm(ctx, 'pos_void') || posToken(ctx, tok, xid)))
    raise('المرتجع الكامل يلزمه إذن المدير', 'FULL_RETURN');
  tot = Math.min(tot, r2(d.total - d.returned_total));
  const priorDue = db.prepare('select coalesce(sum(due_reduced),0) v from core_returns where doc_id=? and id<>?').get(d.id, retId).v || 0;
  const unpaid = Math.max(0, r2(d.total - d.paid_total - priorDue));
  const dueRed = Math.min(tot, unpaid), rest = r2(tot - dueRed);
  let cn = 0, refundPaid = 0;
  if (method === 'credit') cn = rest; else refundPaid = rest;
  let pm = method;
  if (method === 'original') {
    const row = db.prepare('select method from core_payments where doc_id=? order by amount desc limit 1').get(d.id);
    pm = (row && row.method) || 'cash';
  }
  let cashRefund = 0;
  if (method === 'cash' || pm === 'cash') cashRefund = refundPaid;
  if (dueRed + cn > 0) {
    if (!d.partner_id) raise('الرد كرصيد أو على الآجل يلزمه عميل مسجل');
    db.prepare('update core_partners set balance=balance-? where id=?').run(dueRed + cn, d.partner_id);
  }
  if (cashRefund > 0 && cashRefund > posExpected(s.id)) raise('النقدية بالدرج لا تكفي للرد');
  db.prepare('update core_returns set total=?,refund_method=?,due_reduced=?,credit_note=?,refund_paid=?,refund_cash=? where id=?')
    .run(tot, pm, dueRed, cn, refundPaid, cashRefund, retId);
  db.prepare('update core_sales_docs set returned_total=returned_total+? where id=?').run(tot, d.id);
  accounting.hookReturn(retId);
  audit(ctx, 'pos_return', 'return', num, { invoice: d.number, total: tot, refund_cash: cashRefund, reason });
  return { id: retId, number: num, total: tot, refund_cash: cashRefund, credit_note: cn, due_reduced: dueRed, method: pm };
});
RPC.pos_void = (ctx, p) => tx((xid) => {
  if (!(hasPerm(ctx, 'pos_void') || hasPerm(ctx, 'core'))) raise('ليس لديك صلاحية إلغاء الفاتورة');
  const reason = String(p.reason || '').trim().slice(0, 200);
  if (!reason) raise('اكتب سبب الإلغاء');
  const mode = String(p.refund_mode || 'cash').toLowerCase();
  if (!['cash', 'credit', 'original'].includes(mode)) raise('طريقة رد المبلغ غير صحيحة');
  const d = db.prepare('select * from core_sales_docs where id=?').get(nn(p.doc_id));
  if (!d || d.kind !== 'invoice' || !['issued', 'paid'].includes(d.status)) raise('الفاتورة غير قابلة للإلغاء');
  if (db.prepare('select 1 from core_returns where doc_id=? limit 1').get(d.id))
    raise('عليها مرتجعات، استخدم مرتجعًا للباقي', 'HAS_RETURNS');
  const lines = db.prepare('select id, qty from core_sales_lines where doc_id=?').all(d.id)
    .map((l) => ({ line_id: l.id, qty: l.qty, restock: 'stock' }));
  const r = RPC.pos_return(ctx, { idem: nn(p.idem) || undefined, doc_id: d.id, reason: 'void',
    refund_method: mode, lines, manager_token: nn(p.manager_token) || undefined });
  db.prepare("update core_sales_docs set status='cancelled', notes=substr(coalesce(notes,'') || ? ,1,500) where id=?")
    .run(' | void: ' + reason, d.id);
  audit(ctx, 'pos_void', 'sales_doc', d.number, { reason, mode, return: r.number });
  return Object.assign({}, r, { voided: d.number });
});
RPC.pos_hold_save = (ctx, p) => tx(() => {
  if (!hasPerm(ctx, 'pos_sell')) raise('ليس لديك صلاحية');
  if (!p.payload || typeof p.payload !== 'object' || Array.isArray(p.payload)) raise('سلة غير صحيحة');
  /* the hold button is easy to hit twice on a slow phone: one key, one held cart */
  const hRef = nn(p.idem) || nn(p.client_ref);
  if (hRef) { const ex = db.prepare('select id from core_hold_carts where client_ref=?').get(hRef); if (ex) return { id: ex.id, replay: true }; }
  const c = db.prepare('select count(*) v from core_hold_carts where company_id=?').get(COMPANY).v;
  if (c >= 50) raise('عدد الفواتير المعلّقة وصل الحد (50)');
  const id = uuid();
  db.prepare('insert into core_hold_carts(id,company_id,name,customer_id,payload,total,user_id,client_ref) values(?,?,?,?,?,?,?,?)')
    .run(id, COMPANY, String(p.name || '').slice(0, 80) || null, nn(p.customer_id), JSON.stringify(p.payload), Number(p.total) || 0, ctx.uid, hRef);
  return { id };
});
RPC.pos_hold_delete = (ctx, body) => tx(() => {
  if (!hasPerm(ctx, 'pos_sell')) raise('ليس لديك صلاحية');
  db.prepare('delete from core_hold_carts where id=? and company_id=?' + (shopFullView(ctx) ? '' : ' and user_id=?')).run(...[nn(body.p_id), COMPANY].concat(shopFullView(ctx) ? [] : [ctx.uid]));
  return { ok: true };
});
RPC.pos_hold_take = (ctx, body) => tx(() => {
  if (!hasPerm(ctx, 'pos_sell')) raise('ليس لديك صلاحية');
  const r = db.prepare('delete from core_hold_carts where id=? and company_id=?' + (shopFullView(ctx) ? '' : ' and user_id=?') + ' returning *').get(...[nn(body.p_id), COMPANY].concat(shopFullView(ctx) ? [] : [ctx.uid]));
  if (!r) return { ok: false };
  audit(ctx, 'pos_hold_resume', 'hold', body.p_id, { total: r.total, held_by: r.user_id });
  return { ok: true, payload: JSON.parse(r.payload), customer_id: r.customer_id, total: r.total };
});
RPC.pos_item_units = (ctx) => {
  if (!(hasPerm(ctx, 'pos_sell') || hasPerm(ctx, 'inventory.view'))) raise('ليس لديك صلاحية');
  return db.prepare("select product_id, sold_by, coalesce(unit_code,'') unit, qty_step step from core_item_settings where sold_by<>'unit' or unit_code is not null").all();
};
function rateHit(key, max, windowMs) {
  const row = db.prepare('select attempts from rate_limits where key=?').get(key);
  let arr = [];
  try { arr = row ? JSON.parse(row.attempts) : []; } catch (e) {}
  const cutoff = Date.now() - windowMs;
  arr = arr.filter((t) => t > cutoff);
  const blocked = arr.length >= max;
  if (!blocked) arr.push(Date.now());
  db.prepare('insert into rate_limits(key,attempts) values(?,?) on conflict(key) do update set attempts=excluded.attempts')
    .run(key, JSON.stringify(arr));
  return !blocked;
}
const loginAttempts = new Map();
RPC.verify_manager_pin = (ctx, body) => {
  if (!hasPerm(ctx, 'pos')) raise('ليس لديك صلاحية');
  /* rate limit OUTSIDE the transaction (a raise would roll the attempt record back);
     counts every call, matching the upstream rate_hit('pin:'||uid,5,300) placement. */
  if (!rateHit('pin:' + ctx.uid, 5, 300000)) raise('محاولات كثيرة، انتظر 5 دقائق', 'PIN_LOCKED');
  return tx(() => {
  const nowMs = Date.now();
  const row = db.prepare('select pin_hash from core_pos_settings where company_id=?').get(COMPANY);
  if (!row || !row.pin_hash) raise('لم يتم تعيين رمز المدير بعد');
  if (!body.p_pin || !scryptVerify(body.p_pin, row.pin_hash)) {
    audit(ctx, 'pos_pin_fail', 'settings', 'pos', {});
    raise('رمز المدير غير صحيح');
  }
  const tok = uuid();
  db.prepare('insert into core_manager_tokens(token,company_id,issued_to,expires_at) values(?,?,?,?)')
    .run(tok, COMPANY, ctx.uid, new Date(nowMs + 300000).toISOString());
  audit(ctx, 'pos_pin_ok', 'settings', 'pos', {});
  return { token: tok, expires_in: 300 };
  });
};
RPC.doc_settings_get = (ctx) => {
  if (!(hasPerm(ctx, 'pos') || hasPerm(ctx, 'pos.manager'))) raise('غير مصرح');
  const row = db.prepare('select cfg from core_doc_settings where company_id=?').get(COMPANY);
  const co = db.prepare('select name_ar,name_en,phone,address,tax_id,commercial_reg,coalesce(is_placeholder,0) is_placeholder from core_company where id=1').get();
  return { cfg: row && row.cfg ? JSON.parse(row.cfg) : {}, company: co || {} };
};
RPC.print_defaults_get = (ctx) => {
  if (!(hasPerm(ctx, 'pos') || hasPerm(ctx, 'pos.manager') || hasPerm(ctx, 'inventory.view') || hasPerm(ctx, 'sales'))) raise('غير مصرح');
  const row = db.prepare('select cfg from core_print_defaults where company_id=?').get(COMPANY);
  return row && row.cfg ? JSON.parse(row.cfg) : {};
};
RPC.loyalty_earn_for_sale = () => ({ points: 0 });

/* ---------------- ERP inventory (port of 0104_erp_inventory.sql) ---------------- */
const invView = (c) => hasPerm(c, 'inventory.view') || hasPerm(c, 'core');
const costView = (c) => hasPerm(c, 'report.view_cost') || hasPerm(c, 'core');
const num = (v) => (v == null || v === '' ? null : Number(v));
const r4 = (v) => (v == null ? null : Math.round(v * 10000) / 10000);
const r2n = (v) => (v == null ? null : r2(v));
function stockBal(pid, wh) {
  return (db.prepare('select coalesce(sum(qty),0) v from core_stock_moves where product_id=? and warehouse_id=?').get(pid, wh) || {}).v || 0;
}
function lastAvg(pid, wh) {
  const r = db.prepare('select avg_after from core_stock_moves where product_id=? and warehouse_id=? and avg_after is not null order by seq desc limit 1').get(pid, wh);
  return r && r.avg_after != null ? r.avg_after : 0;
}
function productRow(pid, cost) {
  const pr = db.prepare('select * from products where id=?').get(pid);
  if (!pr) return null;
  const s = db.prepare('select * from core_item_settings where product_id=?').get(pid) || {};
  return { id: pr.id, sku: s.sku || null, ar: pr.name_ar, en: pr.name_en || pr.name_ar, unit: s.unit_code || 'قطعة',
    cost: cost ? (s.cost || 0) : undefined, price: pr.price, min: s.min_qty || 0, max: s.max_qty || 0, vat: s.vat_rate || 0, allow_negative: !!s.allow_negative, image: pr.image || null };
}
RPC.erp_meta = (ctx) => {
  if (!(invView(ctx) || hasPerm(ctx, 'purchases.view') || hasPerm(ctx, 'accounting.view'))) raise('ليس لديك صلاحية');
  const cost = costView(ctx);
  return {
    branches: db.prepare("select id,name_ar ar,coalesce(name_en,name_ar) en,code from core_branches where active=1 and kind<>'warehouse' order by name_ar").all(),
    warehouses: db.prepare("select id,name_ar ar,coalesce(name_en,name_ar) en,code from core_branches where active=1 and kind='warehouse' order by name_ar").all(),
    products: db.prepare('select id from products where active=1 order by name_ar').all().map((p) => productRow(p.id, cost)),
    suppliers: db.prepare('select id,name ar,name en,code,phone,terms_days terms from core_suppliers where active=1 order by name limit 300').all(),
    treasuries: db.prepare('select id,name ar,name en,kind from core_treasuries where active=1 order by name').all(),
    customers: db.prepare("select id,name ar,name en,phone from core_partners where kind in ('customer','both') and active=1 order by name limit 300").all(),
    units: { kg: { ar: 'كجم', en: 'kg' }, pc: { ar: 'قطعة', en: 'pc' }, l: { ar: 'لتر', en: 'L' }, m: { ar: 'متر', en: 'm' } },
    demo: false, tenant: (db.prepare('select name_ar from core_company where id=1').get() || {}).name_ar || ''
  };
};
RPC.erp_stock_balances = (ctx, p) => {
  if (!invView(ctx)) raise('ليس لديك صلاحية');
  const cost = costView(ctx);
  const wh = nn(p.warehouse_id), q = String(p.q || '').trim().toLowerCase(), low = !!p.low_only, asof = asDay(p.as_of, 'حتى تاريخ');
  const groups = db.prepare('select warehouse_id, product_id, sum(qty) qty from core_stock_moves where (? is null or move_date<=?) group by warehouse_id, product_id').all(asof, asof);
  let rows = [];
  for (const g of groups) {
    const pr = db.prepare('select * from products where id=?').get(g.product_id);
    if (!pr) continue;
    const s = db.prepare('select min_qty, max_qty from core_item_settings where product_id=?').get(g.product_id) || {};
    const avg = lastAvg(g.product_id, g.warehouse_id);
    const status = g.qty <= 0 ? 'out' : g.qty <= (s.min_qty || 0) ? 'low' : 'ok';
    rows.push({ warehouse_id: g.warehouse_id, product_id: g.product_id, qty: r4(g.qty),
      avg_cost: cost ? r4(avg) : undefined, cost_value: cost ? r2(g.qty * avg) : undefined,
      retail_value: r2(g.qty * pr.price), margin: cost ? r2(g.qty * pr.price - g.qty * avg) : undefined,
      status, min_qty: s.min_qty || 0, max_qty: s.max_qty || 0, ar: pr.name_ar, en: pr.name_en || pr.name_ar, sku: (db.prepare('select sku from core_item_settings where product_id=?').get(g.product_id) || {}).sku || null });
  }
  if (wh) rows = rows.filter((r) => r.warehouse_id === wh);
  if (q) rows = rows.filter((r) => (r.ar || '').toLowerCase().includes(q) || (r.en || '').toLowerCase().includes(q) || (r.sku || '').toLowerCase().includes(q));
  if (low) rows = rows.filter((r) => r.status !== 'ok');
  rows.sort((a, b) => (a.status === b.status ? String(a.product_id).localeCompare(String(b.product_id)) : a.status < b.status ? 1 : -1));
  return { rows, totals: { cost_value: cost ? r2(rows.reduce((s, r) => s + (r.cost_value || 0), 0)) : undefined,
    retail_value: r2(rows.reduce((s, r) => s + (r.retail_value || 0), 0)),
    margin: cost ? r2(rows.reduce((s, r) => s + (r.margin || 0), 0)) : undefined,
    low: rows.filter((r) => r.status !== 'ok').length } };
};
RPC.erp_stock_summary = (ctx, p) => {
  if (!invView(ctx)) raise('ليس لديك صلاحية');
  const cost = costView(ctx);
  const from = asDay(p.from, 'من تاريخ') || new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const to = asDay(p.to, 'إلى تاريخ') || new Date().toISOString().slice(0, 10);
  const mv = db.prepare('select * from core_stock_moves where move_date between ? and ?').all(from, to);
  const series = {};
  for (const m of mv) {
    const d = m.move_date; series[d] = series[d] || { date: d, in: 0, out: 0 };
    if (m.qty > 0) series[d].in += m.qty; else series[d].out += -m.qty;
  }
  /* the same basis the trial balance ties against the inventory account: the value the movements posted,
     summed exactly and rounded once. On-hand quantity times a per-move rounded average drifted a piaster
     away from the books (30,998.24 against 30,998.25) and made two screens disagree about the same stock. */
  const stockValue = db.prepare('select coalesce(sum(qty*unit_cost),0) v from core_stock_moves where move_date<=?').get(shopDay()).v;
  const lowCount = db.prepare('select product_id, sum(qty) q from core_stock_moves group by product_id').all()
    .filter((g) => { const s = db.prepare('select min_qty from core_item_settings where product_id=?').get(g.product_id) || {}; return g.q <= (s.min_qty || 0); }).length;
  return { stock_value: cost ? r2(stockValue) : undefined, movement_count: mv.length, low_count: lowCount,
    in_value: cost ? r2(mv.filter((m) => m.qty > 0).reduce((s, m) => s + m.qty * (m.unit_cost || 0), 0)) : undefined,
    out_value: cost ? r2(-mv.filter((m) => m.qty < 0).reduce((s, m) => s + m.qty * (m.unit_cost || 0), 0)) : undefined,
    series: Object.values(series).sort((a, b) => String(a.date).localeCompare(String(b.date))) };
};
RPC.erp_stock_reconcile = (ctx) => {
  if (!(invView(ctx) || hasPerm(ctx, 'audit'))) raise('ليس لديك صلاحية');
  const groups = db.prepare('select product_id, warehouse_id, sum(qty) ledger from core_stock_moves group by product_id, warehouse_id').all();
  const mism = [];
  for (const g of groups) {
    const cached = (db.prepare('select qty from core_stock_levels where product_id=? and warehouse_id=?').get(g.product_id, g.warehouse_id) || {}).qty || 0;
    if (Math.abs(g.ledger - cached) > 0.0001) mism.push({ key: g.product_id + '/' + g.warehouse_id, ledger: r4(g.ledger), cached: r4(cached), diff: r4(g.ledger - cached) });
  }
  return { ok: mism.length === 0, checked: groups.length, mismatches: mism };
};
RPC.erp_stock_ledger = (ctx, p) => {
  if (!invView(ctx)) raise('ليس لديك صلاحية');
  const cost = costView(ctx);
  const from = asDay(p.from, 'من تاريخ'), to = asDay(p.to, 'إلى تاريخ'), wh = nn(p.warehouse_id), pr = nn(p.product_id);
  const grp = nn(p.source_group) || 'all', q = String(p.q || '').trim().toLowerCase();
  const pg = Math.max(Number(p.page) || 1, 1), ps = Math.min(Math.max(Number(p.page_size) || 50, 1), 200);
  /* Filter, count, total and page in SQL. The stock ledger is the biggest table in the shop: pulling
     every movement into memory to filter it in JS cost ~1s at 100k rows and grows without bound,
     and the old name search ran one products lookup per row. */
  const where = [], args = [];
  if (from) { where.push('m.move_date >= ?'); args.push(from); }
  if (to) { where.push('m.move_date <= ?'); args.push(to); }
  if (wh) { where.push('m.warehouse_id = ?'); args.push(wh); }
  if (pr) { where.push('m.product_id = ?'); args.push(pr); }
  if (grp === 'in') where.push('m.qty > 0');
  else if (grp === 'out') where.push('m.qty < 0');
  else if (grp === 'purchase') where.push("m.kind = 'purchase'");
  else if (grp === 'sale') where.push("m.kind = 'sale'");
  else if (grp === 'transfer') where.push("m.kind like 'transfer%'");
  else if (grp === 'adjust') where.push("m.kind in ('adjust','opening')");
  if (q) {
    const like = '%' + q + '%';
    where.push("(lower(coalesce(m.doc,'')) like ? or lower(coalesce(m.ref,'')) like ? or lower(coalesce(p.name_ar,'')) like ? or lower(coalesce(p.name_en,'')) like ?)");
    args.push(like, like, like, like);
  }
  const w = where.length ? ' where ' + where.join(' and ') : '';
  const agg = db.prepare('select count(*) n,'
    + ' coalesce(sum(case when m.qty > 0 then m.qty else 0 end),0) inq,'
    + ' coalesce(sum(case when m.qty < 0 then -m.qty else 0 end),0) outq,'
    + ' coalesce(sum(case when m.qty > 0 then m.qty * coalesce(m.unit_cost,0) else 0 end),0) inv,'
    + ' coalesce(sum(case when m.qty < 0 then -m.qty * coalesce(m.unit_cost,0) else 0 end),0) outv'
    + ' from core_stock_moves m left join products p on p.id = m.product_id' + w).get(...args);
  const rows = db.prepare('select m.* from core_stock_moves m left join products p on p.id = m.product_id'
    + w + ' order by m.seq desc limit ? offset ?').all(...args, ps, (pg - 1) * ps);
  const count = Number(agg.n) || 0;
  const page = rows.map((m) => ({
    id: m.id, doc: m.doc || m.ref, date: m.move_date, warehouse_id: m.warehouse_id, product_id: m.product_id,
    qty: r4(m.qty), unit_cost: cost ? r4(m.unit_cost) : undefined, value: cost ? r2(m.qty * (m.unit_cost || 0)) : undefined,
    source_type: m.source_type, source_id: m.source_id, reason_code: m.reason_code, note: m.note,
    balance_after: r4(m.balance_after), created_by: m.created_by }));
  return { rows: page, count, page: pg, page_size: ps,
    totals: { count, in_qty: r4(agg.inq), out_qty: r4(agg.outq),
      in_value: cost ? r2(agg.inv) : undefined, out_value: cost ? r2(agg.outv) : undefined } };
};
RPC.erp_stock_move = (ctx, p) => tx(() => {
  if (!(hasPerm(ctx, 'inventory.adjust_manual') || hasPerm(ctx, 'core'))) raise('ليس لديك صلاحية تعديل المخزون');
  const pr = nn(p.product_id), wh = nn(p.warehouse_id), qty = num(p.qty), ref = nn(p.client_ref);
  const src = nn(p.source_type) || 'adjust';
  if (ref) {
    const m = db.prepare('select * from core_stock_moves where client_ref=?').get(ref);
    if (m) return { ok: true, replay: true, movement: m, balance: { qty: r4(m.balance_after), avg: r4(m.avg_after) } };
  }
  if (qty == null || !Number.isFinite(qty) || r4(qty) === 0) raise('الكمية غير صحيحة', 'QTY');
  if (Math.abs(qty) > 1e7) raise('الكمية أكبر من الحد المسموح', 'QTY');
  const unitCost = num(p.unit_cost);
  if (unitCost != null && (!Number.isFinite(unitCost) || unitCost < 0 || unitCost > 1e9)) raise('التكلفة غير صحيحة', 'COST');
  const prod = db.prepare('select name_ar from products where id=?').get(pr);
  if (!prod) raise('الصنف غير موجود', 'ITEM');
  const branch = db.prepare('select * from core_branches where id=?').get(wh);
  if (!branch || branch.kind !== 'warehouse' || !branch.active) raise('المخزن غير موجود', 'ITEM');
  const kind = { opening: 'opening', purchase: 'purchase', sale: 'sale', return: 'return', transfer_in: 'transfer_in', transfer_out: 'transfer_out' }[src] || 'adjust';
  if (kind === 'opening' && qty < 0) raise('رصيد افتتاحي لا يكون سالبًا', 'QTY');
  const set = db.prepare('select allow_negative from core_item_settings where product_id=?').get(pr) || {};
  const bal = stockBal(pr, wh);
  if (qty < 0 && bal + qty < 0 && !set.allow_negative) raise('المتاح من ' + prod.name_ar + ' هو ' + r4(bal) + ' فقط', 'NEGATIVE_STOCK');
  stockMove(pr, wh, kind, qty, null, nn(p.note), ctx.uid, { unit_cost: unitCost, source_type: src,
    doc: nn(p.doc), reason_code: nn(p.reason_code), client_ref: ref, move_date: asDay(p.date, 'تاريخ الحركة') });
  const m = db.prepare('select * from core_stock_moves where client_ref=? or id=(select id from core_stock_moves order by seq desc limit 1) order by seq desc limit 1').get(ref || '');
  /* A manual opening balance or adjustment moves inventory value with no document behind it.
     Without its own entry the inventory account drifts from the stock ledger and the trial
     balance reports a broken tie, so the move posts against opening equity (in) or a stock
     loss (out). Purchases, sales, returns and transfers keep their own hooks. */
  if (['opening', 'adjust'].includes(kind) && m && typeof accounting.accPostEntry === 'function') {
    const unit = Number(m.unit_cost || 0) || Number(m.avg_after || 0);
    const value = r2(Math.abs(Number(m.qty)) * unit);
    if (value > 0 && (!accounting.autoPost || accounting.autoPost())) {
      const up = Number(m.qty) > 0;
      accounting.accPostEntry({ entry_date: String(m.move_date || today()).slice(0, 10), entry_kind: up ? 'stock_opening' : 'stock_adjust',
        source_type: 'stock_move', source_id: m.id,
        memo_ar: (up ? 'رصيد مخزون افتتاحي ' : 'تسوية مخزون ') + prod.name_ar,
        lines: up
          ? [{ role: 'ar_inventory_goods', debit: value, description_ar: 'مخزون ' + prod.name_ar },
            { role: 'ar_opening_equity', credit: value, description_ar: 'رصيد افتتاحي ' + prod.name_ar }]
          : [{ role: 'ar_loss_disposal', debit: value, description_ar: 'تسوية مخزون ' + prod.name_ar },
            { role: 'ar_inventory_goods', credit: value, description_ar: 'مخزون ' + prod.name_ar }] });
    }
  }
  audit(ctx, 'erp_stock_move', 'product', pr, { qty, warehouse: wh, source: src, reason: nn(p.reason_code) });
  return { ok: true, movement: m, balance: { qty: r4(m.balance_after), avg: r4(m.avg_after) } };
});
RPC.erp_stock_count = (ctx, p) => tx(() => {
  if (!(hasPerm(ctx, 'inventory.count.create') || hasPerm(ctx, 'core'))) raise('ليس لديك صلاحية الجرد');
  const wh = nn(p.warehouse_id), ref = nn(p.client_ref), date = asDay(p.date, 'تاريخ الجرد') || new Date().toISOString().slice(0, 10);
  const branch = db.prepare('select * from core_branches where id=?').get(wh);
  if (!branch || branch.kind !== 'warehouse' || !branch.active) raise('المخزن غير موجود', 'ITEM');
  if (!Array.isArray(p.lines)) raise('لا توجد أسطر للجرد', 'QTY');
  let posted = 0, skipped = 0; const out = [];
  for (const ln of p.lines) {
    const pr = nn(ln.product_id);
    if (ln.counted_qty == null || ln.counted_qty === '') { skipped++; continue; }
    const cnt = Number(ln.counted_qty);
    if (!(cnt >= 0)) raise('كمية الجرد غير صحيحة', 'QTY');
    const bal = stockBal(pr, wh), diff = r4(cnt - bal);
    if (diff === 0) { skipped++; continue; }
    if (ref && db.prepare('select 1 from core_stock_moves where client_ref=?').get(ref + '-' + pr)) { skipped++; continue; }
    stockMove(pr, wh, 'adjust', diff, null, 'جرد: المعدود ' + cnt + ' مقابل ' + bal, ctx.uid,
      { source_type: 'count_adjust', doc: nn(p.doc), reason_code: 'count', client_ref: ref ? ref + '-' + pr : null, move_date: date });
    posted++; out.push({ product_id: pr, diff });
  }
  audit(ctx, 'erp_stock_count', 'warehouse', wh, { posted, skipped });
  return { ok: true, posted, skipped, lines: out };
});
RPC.erp_item_card = (ctx, p) => {
  if (!invView(ctx)) raise('ليس لديك صلاحية');
  const cost = costView(ctx), pr = nn(p.product_id);
  const product = productRow(pr, cost);
  const groups = db.prepare('select warehouse_id, sum(qty) q from core_stock_moves where product_id=? group by warehouse_id').all(pr);
  const balances = groups.map((g) => ({ warehouse_id: g.warehouse_id, qty: r4(g.q), avg_cost: cost ? r4(lastAvg(pr, g.warehouse_id)) : undefined, value: cost ? r2(g.q * lastAvg(pr, g.warehouse_id)) : undefined }));
  const mv = db.prepare('select * from core_stock_moves where product_id=? order by seq desc limit 100').all(pr);
  const totalQty = balances.reduce((s, b) => s + b.qty, 0), totalValue = balances.reduce((s, b) => s + (b.value || 0), 0);
  return { product, balances, movements: mv.map((m) => ({ id: m.id, doc: m.doc || m.ref, date: m.move_date, warehouse_id: m.warehouse_id,
      qty: r4(m.qty), unit_cost: cost ? r4(m.unit_cost) : undefined, source_type: m.source_type, note: m.note, balance_after: r4(m.balance_after) })),
    movement_count: db.prepare('select count(*) c from core_stock_moves where product_id=?').get(pr).c,
    total_qty: r4(totalQty), total_value: cost ? r2(totalValue) : undefined,
    avg_cost: cost ? (totalQty !== 0 ? r4(totalValue / totalQty) : 0) : undefined };
};
RPC.erp_item_settings_set = (ctx, p) => tx(() => {
  if (!(hasPerm(ctx, 'inventory.adjust_manual') || hasPerm(ctx, 'core'))) raise('ليس لديك صلاحية');
  const pr = nn(p.product_id);
  if (!db.prepare('select 1 from products where id=?').get(pr)) raise('الصنف غير موجود', 'ITEM');
  const ex = db.prepare('select * from core_item_settings where product_id=?').get(pr);
  /* the limits: a shelf top has to sit above the reorder point, otherwise it cannot hold a restock and
     the bar would have nothing honest to fill against. An omitted limit keeps the stored one. */
  const given = (v) => { const n = num(v); return n === null || !Number.isFinite(n) ? null : Math.max(0, n); };
  const min = given(p.min) === null ? (ex ? ex.min_qty : 0) : given(p.min);
  const max = given(p.max) === null ? (ex ? (ex.max_qty || 0) : 0) : given(p.max);
  if (max > 0 && max <= min) raise('سقف المخزون لازم يكون أكبر من الحد الأدنى', 'MAX_BELOW_MIN');
  const vals = [nn(p.sku), min, max, num(p.cost) ?? 0, num(p.vat) ?? 0, p.allow_negative ? 1 : 0, nn(p.unit)];
  if (ex) db.prepare('update core_item_settings set sku=?,min_qty=?,max_qty=?,cost=?,vat_rate=?,allow_negative=?,unit_code=? where product_id=?').run(...vals, pr);
  else db.prepare('insert into core_item_settings(product_id,sku,min_qty,max_qty,cost,vat_rate,allow_negative,unit_code) values(?,?,?,?,?,?,?,?)').run(pr, ...vals);
  return { ok: true };
});
/* M3 request: manager-only PIN change, requires the old PIN (0103 perm rule: pos_void or core). */
RPC.set_manager_pin = (ctx, body) => tx(() => {
  if (!(hasPerm(ctx, 'pos_void'))) raise('ليس لديك صلاحية تعيين رمز المدير');
  const pin = String(body.p_pin || ''), oldPin = String(body.p_old || '');
  if (!/^[0-9]{4,8}$/.test(pin)) raise('الرمز يجب أن يكون من 4 إلى 8 أرقام');
  const row = db.prepare('select pin_hash from core_pos_settings where company_id=?').get(COMPANY);
  if (row && row.pin_hash && !scryptVerify(oldPin, row.pin_hash)) raise('رمز المدير الحالي غير صحيح');
  db.prepare('update core_pos_settings set pin_hash=?, updated_at=? where company_id=?').run(scryptHash(pin), now(), COMPANY);
  audit(ctx, 'pos_set_manager_pin', 'settings', 'pos', {});
  return { ok: true };
});
/* M3 request 3: the caller's own permission keys. */
RPC.my_perms = (ctx) => Array.from(ctx.perms);
/* M2 request: the till needs the discount cap (and return window) without reading core_pos_settings. */
/* ---------- backup and restore ----------
   A copy of the database file taken with `cp` while the till is selling can be torn: SQLite may be mid-write,
   and the copy can also miss the journal. VACUUM INTO writes a complete, consistent database to a new file
   while the shop keeps trading, which is what a backup has to be. Restoring is deliberately not an RPC that
   overwrites the live file: it is "stop the shop, put the file in place, start", and `erp_backup_verify`
   reads a backup and says whether it is whole before anyone relies on it. */
const BACKUP_DIR = path.join(path.dirname(DB_PATH), 'backups');
/* freshness, a successful check and a mirrored copy are three different facts. A copy written two minutes ago
   that nobody has opened is fresh, not proven; this table is what lets the screen say which of the three it
   knows, instead of letting "recent" stand in for "restorable". */
db.exec('create table if not exists backup_checks(name text primary key, at text not null, ok integer not null, invoices integer, entries integer)');
/* A backup nobody remembers to take is not a backup. The server takes one itself on a cadence
   (UNO_BACKUP_EVERY_MINUTES, default 360 = every 6 hours), keeps the newest UNO_BACKUP_KEEP (default 14),
   and can write a second copy outside the database folder (UNO_BACKUP_MIRROR) so one dead disk does not take
   the shop and its copies together. */
const BACKUP_EVERY_MS = Math.max(1000, Math.round((Number(process.env.UNO_BACKUP_EVERY_MINUTES) || 360) * 60000));
const BACKUP_KEEP = Math.max(1, Math.floor(Number(process.env.UNO_BACKUP_KEEP) || 14));
const BACKUP_MIRROR = process.env.UNO_BACKUP_MIRROR ? path.resolve(process.env.UNO_BACKUP_MIRROR) : '';
const BACKUP_AUTO = String(process.env.UNO_BACKUP_EVERY_MINUTES || '') !== '0';
let lastMirrorError = '';
/* A mirror that keeps failing stops pruning on purpose (see writeBackup), so without a ceiling the backup
   folder grows until the disk fills and the next backup is the one that dies. The ceiling is deliberately far
   above UNO_BACKUP_KEEP: it is a last resort, not the retention policy. The newest copy and the newest verified
   copy are never deleted, whatever the ceiling says. */
const BACKUP_MAX = Math.max(BACKUP_KEEP, Math.floor(Number(process.env.UNO_BACKUP_MAX) || Math.max(60, BACKUP_KEEP * 4)));
const BACKUP_MIN_FREE_MB = Math.max(0, Number(process.env.UNO_BACKUP_MIN_FREE_MB) || 64);
function freeBytes(dir) {
  /* the backups folder does not exist on a fresh install or right after a restore; ask the nearest folder that does,
     it is the same disk. Without this the floor check was silently skipped until the first copy existed. */
  let d = dir;
  for (let i = 0; i < 8; i++) {
    try { const st = fs.statfsSync(d); return Number(st.bavail) * Number(st.bsize); } catch (e) {}
    const up = path.dirname(d); if (up === d) break; d = up;
  }
  return null;
}
function newestVerifiedName() {
  try { const v = db.prepare('select name from backup_checks where ok=1 order by at desc limit 1').get(); return v ? v.name : null; } catch (e) { return null; }
}
function backupFiles() {
  try {
    return fs.readdirSync(BACKUP_DIR).filter((f) => /^uno-.*\.db$/.test(f)).map((f) => {
      const st = fs.statSync(path.join(BACKUP_DIR, f));
      return { name: f, size: st.size, at: st.mtime.toISOString(), ms: st.mtimeMs };
    }).sort((a, b) => b.ms - a.ms);
  } catch (e) { return []; }
}
/* take one backup: whole file, checked, pruned, mirrored. ctx is null for the automatic run (no user to audit) */
function writeBackup(reason, ctx) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  /* the stamp carries milliseconds: two backups inside the same second would otherwise collide, and
     VACUUM INTO refuses to write over an existing file */
  /* refuse before writing rather than fail mid-copy: a half-written backup on a full disk is worse than none */
  let dbSize = 0;
  try { dbSize = fs.statSync(DB_PATH).size; } catch (e) { dbSize = 0; }
  const need = Math.round(dbSize * 1.2) + BACKUP_MIN_FREE_MB * 1024 * 1024;
  const free = freeBytes(BACKUP_DIR);
  if (free != null && free < need) {
    const out = { ok: false, refused: true, error: 'NO_SPACE', free_bytes: free, need_bytes: need,
      message: 'المساحة الحرة لا تكفي لنسخة كاملة (' + Math.floor(free / 1048576) + ' م.ب متاحة، ' + Math.ceil(need / 1048576) + ' م.ب مطلوبة). امسح نسخ قديمة أو فرّغ مساحة ثم أعد المحاولة.',
      message_en: 'Not enough free space for a complete copy (' + Math.floor(free / 1048576) + ' MB free, ' + Math.ceil(need / 1048576) + ' MB needed). Free space or remove old copies, then try again.', reason };
    try { audit(ctx || { uid: null, role: 'system' }, 'erp_backup', 'database', null, { refused: true, free, need, reason }); } catch (e) {}
    return out;
  }
  const stamp = new Date(nowMs()).toISOString().replace(/[:.]/g, '-').slice(0, 23);
  let file = path.join(BACKUP_DIR, 'uno-' + stamp + '.db');
  for (let n = 2; fs.existsSync(file); n++) file = path.join(BACKUP_DIR, 'uno-' + stamp + '-' + n + '.db');
  db.exec("vacuum into '" + file.replace(/'/g, "''") + "'");
  const check = new DatabaseSync(file, { readOnly: true });
  let integrity = '', counts = {};
  try {
    integrity = check.prepare('pragma integrity_check').get().integrity_check;
    counts = {
      invoices: check.prepare("select count(*) c from core_sales_docs where kind='invoice'").get().c,
      payments: check.prepare('select count(*) c from core_payments').get().c,
      stock_moves: check.prepare('select count(*) c from core_stock_moves').get().c,
      journal_entries: check.prepare('select count(*) c from journal_entries').get().c,
      users: check.prepare('select count(*) c from users').get().c
    };
  } finally { check.close(); }
  const size = fs.statSync(file).size;
  /* a copy on the same disk is not a second copy: mirror it where the shop asked */
  let mirror = { dir: BACKUP_MIRROR, ok: false };
  if (BACKUP_MIRROR) {
    try {
      fs.mkdirSync(BACKUP_MIRROR, { recursive: true });
      fs.copyFileSync(file, path.join(BACKUP_MIRROR, path.basename(file)));
      mirror = { dir: BACKUP_MIRROR, ok: true, file: path.join(BACKUP_MIRROR, path.basename(file)) };
    } catch (e) { mirror = { dir: BACKUP_MIRROR, ok: false, error: String(e && e.code || e).slice(0, 80) }; }
  }
  /* keep the newest N; an old copy on a full disk is what stops the next one from being written.
     Never prune on a failed run: if this backup is not whole, or the mirror copy did not land, deleting the
     older copies would be trading the only good backups for a bad one. */
  let pruned = [];
  const out0Name = path.basename(file);
  const all = backupFiles();
  const safeToPrune = integrity === 'ok' && (!BACKUP_MIRROR || mirror.ok);
  if (!safeToPrune) lastMirrorError = BACKUP_MIRROR && !mirror.ok ? String(mirror.error || 'mirror failed') : lastMirrorError;
  /* hard ceiling, whatever the mirror is doing: the newest copy and the newest verified copy are protected,
     everything older than BACKUP_MAX goes. Without this a failing mirror grows the folder until the disk fills. */
  const protectedNames = new Set([out0Name, newestVerifiedName()].filter(Boolean));
  const overCeiling = all.length > BACKUP_MAX ? all.slice(BACKUP_MAX).filter((f) => !protectedNames.has(f.name)).map((f) => f.name) : [];
  (safeToPrune ? all.slice(BACKUP_KEEP).map((f) => f.name) : []).concat(overCeiling).forEach((nm) => {
    const f = { name: nm };
    try { fs.unlinkSync(path.join(BACKUP_DIR, f.name)); pruned.push(f.name); } catch (e) {}
    if (BACKUP_MIRROR) { try { fs.unlinkSync(path.join(BACKUP_MIRROR, f.name)); } catch (e) {} }
  });
  const out = { ok: integrity === 'ok', file, name: path.basename(file), size, integrity, counts, mirror, pruned, reason };
  if (ctx) audit(ctx, 'erp_backup', 'database', out.name, { size, integrity, counts, reason, mirror: mirror.ok });
  else audit({ uid: null, role: 'system' }, 'erp_backup', 'database', out.name, { size, integrity, counts, reason, mirror: mirror.ok });
  return out;
}
/* one tick: is a backup due? (the newest one decides, so a restart does not double up) */
function backupTick() {
  try {
    const newest = backupFiles()[0];
    if (newest && Date.now() - newest.ms < BACKUP_EVERY_MS) return null;
    return writeBackup('auto', null);
  } catch (e) {
    console.log('backup failed: ' + String(e && e.message || e).slice(0, 200));
    return null;
  }
}
RPC.erp_backup_status = (ctx) => {
  if (!(hasPerm(ctx, 'core') || hasPerm(ctx, 'admin'))) raise('ليس لديك صلاحية النسخ الاحتياطي');
  const files = backupFiles();
  const newest = files[0] || null;
  const ageMs = newest ? Date.now() - newest.ms : null;
  const stale = !newest || ageMs > BACKUP_EVERY_MS * 2;
  let mirrorNewest = null, mirrorInSync = null;
  if (BACKUP_MIRROR) {
    try {
      const m = fs.readdirSync(BACKUP_MIRROR).filter((f) => /^uno-.*\.db$/.test(f)).map((f) => ({ name: f, ms: fs.statSync(path.join(BACKUP_MIRROR, f)).mtimeMs })).sort((a, b) => b.ms - a.ms)[0];
      mirrorNewest = m ? { name: m.name, age_ms: Date.now() - m.ms } : null;
      mirrorInSync = !!(newest && m && m.name === newest.name);
    } catch (e) { mirrorNewest = null; mirrorInSync = false; }
  }
  let checks = [];
  try { checks = db.prepare('select name,at,ok,invoices,entries from backup_checks order by at desc limit 50').all().map((v) => ({ name: v.name, at: v.at, ok: Number(v.ok) === 1, invoices: v.invoices, entries: v.entries })); } catch (e) { checks = []; }
  let verified = null;
  if (newest) {
    try {
      const v = db.prepare('select name,at,ok,invoices,entries from backup_checks where name=?').get(newest.name);
      if (v) verified = { name: v.name, at: v.at, ok: Number(v.ok) === 1, invoices: v.invoices, entries: v.entries };
    } catch (e) { verified = null; }
  }
  /* one place that says out loud what is wrong, so the screen does not have to infer it from four fields */
  const warn = [];
  if (BACKUP_MIRROR && lastMirrorError) warn.push({ code: 'mirror-failing', message: 'النسخة الثانية (المرآة) بتفشل: ' + lastMirrorError, message_en: 'Mirror copy is failing: ' + lastMirrorError });
  if (files.length >= BACKUP_MAX) warn.push({ code: 'ceiling', message: 'عدد النسخ وصل الحد الأقصى (' + BACKUP_MAX + ')', message_en: 'Backup count reached the ceiling (' + BACKUP_MAX + ')' });
  const freeNow = freeBytes(BACKUP_DIR);
  if (freeNow != null && freeNow < BACKUP_MIN_FREE_MB * 1024 * 1024) warn.push({ code: 'disk-low', message: 'المساحة الحرة أقل من ' + BACKUP_MIN_FREE_MB + ' م.ب', message_en: 'Less than ' + BACKUP_MIN_FREE_MB + ' MB free' });
  return {
    dir: BACKUP_DIR, every_ms: BACKUP_EVERY_MS, keep: BACKUP_KEEP, auto: BACKUP_AUTO,
    max: BACKUP_MAX, free_bytes: freeNow, min_free_bytes: BACKUP_MIN_FREE_MB * 1024 * 1024, warn,
    verified, checks,
    count: files.length, newest: newest ? { name: newest.name, at: newest.at, size: newest.size, age_ms: ageMs } : null,
    stale, mirror: BACKUP_MIRROR ? { dir: BACKUP_MIRROR, newest: mirrorNewest, in_sync: mirrorInSync, last_error: lastMirrorError || null } : null,
    files: files.slice(0, 20)
  };
};
RPC.erp_backup = (ctx) => {
  if (!(hasPerm(ctx, 'core') || hasPerm(ctx, 'admin'))) raise('ليس لديك صلاحية النسخ الاحتياطي');
  return writeBackup('manual', ctx);
};

RPC.erp_backup_list = (ctx) => {
  if (!(hasPerm(ctx, 'core') || hasPerm(ctx, 'admin'))) raise('ليس لديك صلاحية النسخ الاحتياطي');
  let files = [];
  try {
    files = fs.readdirSync(BACKUP_DIR).filter((f) => /\.db$/.test(f)).map((f) => {
      const st = fs.statSync(path.join(BACKUP_DIR, f));
      return { name: f, size: st.size, at: st.mtime.toISOString() };
    }).sort((a, b) => (a.at < b.at ? 1 : -1));
  } catch (e) { files = []; }
  return { dir: BACKUP_DIR, files };
};
/* Read a backup and say what is in it before anyone trusts it. Only files inside the backup folder are
   opened: a path from a request must never be able to point the server at an arbitrary file. */
RPC.erp_backup_verify = (ctx, p) => {
  if (!(hasPerm(ctx, 'core') || hasPerm(ctx, 'admin'))) raise('ليس لديك صلاحية النسخ الاحتياطي');
  const name = String(nn(p.name) || '');
  if (!/^[A-Za-z0-9._-]+\.db$/.test(name)) raise('FILE: اسم ملف غير صحيح');
  const file = path.join(BACKUP_DIR, name);
  if (!fs.existsSync(file)) raise('FILE: ملف النسخة غير موجود');
  let out = { name, ok: false };
  try {
    const check = new DatabaseSync(file, { readOnly: true });
    try {
      const integrity = check.prepare('pragma integrity_check').get().integrity_check;
      const counts = {
        invoices: check.prepare("select count(*) c from core_sales_docs where kind='invoice'").get().c,
        payments: check.prepare('select count(*) c from core_payments').get().c,
        stock_moves: check.prepare('select count(*) c from core_stock_moves').get().c,
        journal_entries: check.prepare('select count(*) c from journal_entries').get().c,
        users: check.prepare('select count(*) c from users').get().c
      };
      const bad = check.prepare('select count(*) c from journal_entries e where abs(e.total_debit - e.total_credit) > 0.005').get().c;
      out = { name, ok: integrity === 'ok' && Number(bad) === 0, integrity, counts, unbalanced_entries: Number(bad), size: fs.statSync(file).size };
      try {
        db.prepare('insert into backup_checks(name,at,ok,invoices,entries) values(?,?,?,?,?) on conflict(name) do update set at=excluded.at, ok=excluded.ok, invoices=excluded.invoices, entries=excluded.entries')
          .run(name, new Date().toISOString(), out.ok ? 1 : 0, counts.invoices, counts.journal_entries);
      } catch (e) {}
    } finally { check.close(); }
  } catch (e) { out = { name, ok: false, error: String(e && e.message || e).slice(0, 160) }; }
  return out;
};

RPC.pos_settings_get = (ctx) => {
  if (!hasPerm(ctx, 'pos')) raise('غير مصرح');
  const r = db.prepare('select max_disc_pct, return_window_days from core_pos_settings where company_id=?').get(COMPANY) || {};
  return { max_disc_pct: r.max_disc_pct != null ? r.max_disc_pct : 10, return_window_days: r.return_window_days != null ? r.return_window_days : 14 };
};
/* M4 request: reprint counter. Any POS user may reprint; every reprint is counted + audited. */
RPC.doc_reprint = (ctx, body) => tx(() => {
  if (!hasPerm(ctx, 'pos')) raise('ليس لديك صلاحية');
  const d = db.prepare('update core_sales_docs set reprint_count=reprint_count+1 where id=? returning id,number,reprint_count').get(nn(body.id) || nn(body.p_id));
  if (!d) raise('الفاتورة غير موجودة');
  audit(ctx, 'doc_reprint', 'sales_doc', d.number, { reprint_count: d.reprint_count });
  return d;
});
/* ---------- PostgREST subset ---------- */
const REST_TABLES = new Set(['categories', 'products', 'core_branches', 'core_partners', 'core_shifts',
  'core_sales_docs', 'core_sales_lines', 'core_payments', 'core_cash_moves', 'core_hold_carts',
  'core_returns', 'core_return_lines', 'core_stock_levels', 'admin_roles', 'currency_rates',
  'currency_settings', 'receipt_footer', 'core_item_settings']);
const shopFullView = (c) => [...c.perms].some((p) => p === 'core' || p === 'pos.manager' || p === 'pos_report' || /^(accounting|receivables|report)\./.test(p));
const OWN_SHIFTS = "select id from core_shifts where opened_by=?";
const SCOPE_OWN = {
  core_shifts: 'opened_by=?',
  core_sales_docs: 'shift_id in (' + OWN_SHIFTS + ')',
  core_sales_lines: 'doc_id in (select id from core_sales_docs where shift_id in (' + OWN_SHIFTS + '))',
  core_payments: 'created_by=? or shift_id in (' + OWN_SHIFTS + ')',
  core_cash_moves: 'user_id=? or shift_id in (' + OWN_SHIFTS + ')',
  core_hold_carts: 'user_id=?',
  core_returns: 'user_id=? or shift_id in (' + OWN_SHIFTS + ')',
  core_return_lines: 'return_id in (select id from core_returns where user_id=? or shift_id in (' + OWN_SHIFTS + '))'
};
const REST_OPEN = new Set(['categories', 'products', 'core_branches', 'currency_rates', 'currency_settings', 'receipt_footer']);
function restGet(table, query, ctx) {
  if (!REST_TABLES.has(table)) raise('table not allowed', 'NO_TABLE');
  /* The table reader used to answer every signed-in role. A technician or any account with no shop permission now gets only the
     catalogue and settings tables, and cost columns only go to a role with report.view_cost or core, exactly like the RPCs. */
  const shopRole = [...ctx.perms].some((p) => /^(pos|core|inventory|purchases|receivables|accounting|treasury|report)/.test(p));
  if (!shopRole && !REST_OPEN.has(table)) raise('غير مصرح', 'FORBIDDEN');
  if (table === 'admin_roles' && !hasPerm(ctx, 'core')) {
    if (query.get('user_id') !== 'eq.' + ctx.uid) raise('غير مصرح', 'FORBIDDEN');
  }
  if (table === 'core_item_settings' && !costView(ctx) && /(^|[^a-z_])cost([^a-z_]|$)/i.test(decodeURIComponent(query.toString()))) raise('غير مصرح', 'FORBIDDEN');
  const cols = new Set(db.prepare('select name from pragma_table_info(?)').all(table).map((r) => r.name));
  let select = '*', order = '', limit = 1000;
  const where = [], args = [];
  for (const [k, raw] of query.entries()) {
    const v = decodeURIComponent(raw);
    if (k === 'select') { if (v !== '*') v.split(',').forEach((c) => { if (!cols.has(c)) raise('bad column', 'NO_COL'); }); select = v; continue; }
    if (k === 'order') { order = v.split(',').map((o) => { const [c, dir] = o.split('.'); if (!cols.has(c)) raise('bad order col', 'NO_COL'); return c + (dir === 'desc' ? ' DESC' : ' ASC'); }).join(','); continue; }
    if (k === 'limit') { limit = Math.min(parseInt(v, 10) || 1000, 1000); continue; }
    if (!cols.has(k)) raise('bad filter col', 'NO_COL');
    const dot = v.indexOf('.');
    const op = v.slice(0, dot), val = v.slice(dot + 1);
    if (op === 'ilike') {
      /* PostgREST: col=ilike.*text* -> case-insensitive contains */
      const pat = val.replace(/^\*/, '%').replace(/\*$/, '%');
      where.push('lower(' + k + ') like lower(?)'); args.push(pat);
    }
    else if (op === 'not' && val === 'is.null') where.push(k + ' is not null');
    else if (op === 'eq') { where.push(k + '=?'); args.push(val === 'true' ? 1 : val === 'false' ? 0 : isNaN(Number(val)) || val === '' ? val : Number(val)); }
    else if (op === 'is' && val === 'null') where.push(k + ' is null');
    else if (op === 'in') {
      const list = val.replace(/^\(|\)$/g, '').split(',').filter((x) => x !== '');
      where.push(k + ' in (' + list.map(() => '?').join(',') + ')');
      list.forEach((x) => args.push(isNaN(Number(x)) ? x : Number(x)));
    }
    else if (['gte', 'lte', 'gt', 'lt', 'neq'].includes(op)) {
      const sym = { gte: '>=', lte: '<=', gt: '>', lt: '<', neq: '<>' }[op];
      where.push(k + sym + '?'); args.push(isNaN(Number(val)) ? val : Number(val));
    } else raise('bad operator', 'NO_OP');
  }
  /* A till operator reads only their own drawer: shifts they opened and what happened in them. Managers, admins and anyone with
     a report or accounting view keep the whole shop. Same screens, narrower rows. */
  if (!shopFullView(ctx) && SCOPE_OWN[table]) { where.push('(' + SCOPE_OWN[table] + ')'); for (let i = 0; i < SCOPE_OWN[table].split('?').length - 1; i++) args.push(ctx.uid); }
  const sql = 'select ' + select + ' from ' + table
    + (where.length ? ' where ' + where.join(' and ') : '')
    + (order ? ' order by ' + order : '') + ' limit ' + limit;
  const rows = db.prepare(sql).all(...args);
  if (table === 'core_item_settings' && !costView(ctx)) for (const r of rows) delete r.cost;
  /* JSONB-ish columns: hand back objects like PostgREST does, not strings */
  if (table === 'core_hold_carts') for (const r of rows) if (typeof r.payload === 'string') { try { r.payload = JSON.parse(r.payload); } catch (e) {} }
  return rows;
}

/* ---------- HTTP ---------- */
function send(res, status, obj) {
  const b = JSON.stringify(obj);
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'apikey,authorization,content-type,prefer', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' },
    hardening.headersFor(res.req, res)));
  res.end(b);
}
function readBody(req) {
  return new Promise((res) => { let d = ''; req.on('data', (c) => (d += c)); req.on('end', () => { try { res(d ? JSON.parse(d) : {}); } catch (e) { res({}); } }); });
}
/* accounting, purchasing and treasury modules (ports of 0112-0123) */
const accounting = require('./accounting')({ db, r2, uuid, nn, num, raise, hasPerm, nextSeq, audit, COMPANY, tx, stockMove });
const purchMod = require('./accounting-rpc')({ db, r2, uuid, nn, num, raise, hasPerm, audit, tx, nextSeq, nextDocNumber, stockMove, asDay }, accounting);
/* Cash from operations sitting outside core_treasuries, i.e. in drawers. The opening float is excluded:
   it is handed to the till from existing cash and never posted as a movement, so it is not in the GL
   either. Open drawers count at their expected, closed drawers at what was counted. */
const drawerCash = () => r2(db.prepare('select id,status,opening_cash,counted_cash,expected_cash from core_shifts').all()
  .reduce((s, x) => {
    const held = x.status === 'closed' ? (x.counted_cash != null ? x.counted_cash : (x.expected_cash || 0)) : posExpected(x.id);
    return s + held - (x.opening_cash || 0);
  }, 0));
const repMod = require('./accounting-reports')({ db, r2, uuid, nn, num, raise, hasPerm, audit, tx, nextSeq, drawerCash, asDay }, accounting, purchMod);
const recvMod = require('./receivables')({ db, r2, uuid, nn, num, raise, hasPerm, audit, tx, nextSeq, asDay }, accounting, purchMod);
/* staff app RPCs (M6): ports of 0136/0139/0142/0144/0145 plus the local staff-page helpers */
const staffMod = require('./staff')({ db, r2, uuid, nn, num, raise, hasPerm, nextSeq, audit, COMPANY, tx, stockMove, acc: accounting });
Object.assign(RPC, purchMod.R, repMod.R, recvMod.R, staffMod.R);
/* storefront orders: the shopper-facing create/track run anonymously (allowlisted in the dispatcher),
   the admin list/cancel stay behind inventory perms */
const storeMod = require('./store')({ db, r2, uuid, nn, raise, hasPerm, audit, tx, nextDocNumber, stockMove, COMPANY, rateHit });
Object.assign(RPC, storeMod.R);
/* the flat local shipping rate lives on the POS settings row; NULL keeps checkout closed until set */
{
  const have = new Set(db.prepare('pragma table_info(core_pos_settings)').all().map((c) => c.name));
  if (!have.has('store_flat_shipping')) db.exec('alter table core_pos_settings add column store_flat_shipping REAL');
  if (!have.has('store_flat_shipping_demo')) { db.exec('alter table core_pos_settings add column store_flat_shipping_demo INTEGER DEFAULT 0'); db.prepare('update core_pos_settings set store_flat_shipping_demo=1 where store_flat_shipping=50').run(); }
  /* demo mode (the default): a flat 50 EGP home-delivery rate, marked as a demo seed, so checkout works locally.
     UNO_STORE_MODE=live: no seed, and a rate that was only ever the seed is removed, so an order is refused until the shop sets its own. */
  if (process.env.UNO_STORE_MODE === 'live') {
    db.prepare('update core_pos_settings set store_flat_shipping=NULL, store_flat_shipping_demo=0 where company_id=? and store_flat_shipping_demo=1').run(COMPANY);
  } else {
    db.prepare('update core_pos_settings set store_flat_shipping=50, store_flat_shipping_demo=1 where company_id=? and store_flat_shipping is null').run(COMPANY);
  }
}
/* the admin sub-assistant (assist.html): products with their opening stock, price edits, and
   quote/invoice drafts. It reuses the same numbering, VAT and stock rules as the till by calling
   issueDoc, so an invoice the assistant drafts is issued exactly like one from the cashier screen. */
const assistMod = require('./assist')({ db, r2, uuid, nn, num, raise, hasPerm, audit, COMPANY, tx, stockMove, issueDoc, shopDay });
Object.assign(RPC, assistMod.R);
const hardening = require('./hardening').install({ db, r2, uuid, nn, num, raise, hasPerm, audit, COMPANY, tx });
Object.assign(RPC, hardening.rpcs);
/* The staff home strip (sales today, invoices, drawer cash) and the manager overview read two reports the local
   server did not have, so the strip stayed hidden and the onboarding promised it anyway. They are thin views over
   the same numbers the end-of-day and shift screens already use, with the same permission: a role that cannot see
   sales gets a refusal and the strip stays hidden, as the page expects. */
/* Offline sales review. The till reports each queued sale (pending) and its outcome (synced, failed). A report is
   an upsert by the sale's idempotency key, and a sale that already synced is never moved back to pending by a late
   or replayed report. The manager's list joins the document number from the real sale. */
RPC.pos_offline_report = (ctx, body) => {
  if (!(hasPerm(ctx, 'pos') || hasPerm(ctx, 'pos_sell'))) raise('ليس لديك صلاحية');
  const p = (body && body.p) || body || {};
  const idem = nn(p.idem); if (!idem) raise('CODE:BAD_INPUT: معرّف العملية ناقص');
  const st = ['pending', 'synced', 'failed'].includes(p.status) ? p.status : 'pending';
  const cur = db.prepare('select status from core_offline_log where idem=?').get(idem);
  if (!cur) db.prepare('insert into core_offline_log(idem,offline_no,queued_at,total,device_id,status,error,reported_by) values(?,?,?,?,?,?,?,?)')
    .run(idem, nn(p.offline_no), nn(p.queued_at), Number(p.total) || 0, nn(p.device_id), st, nn(p.error) ? String(p.error).slice(0, 300) : null, ctx.uid);
  else if (!(cur.status === 'synced' && st !== 'synced'))
    db.prepare('update core_offline_log set status=?, error=? where idem=?').run(st, st === 'failed' && nn(p.error) ? String(p.error).slice(0, 300) : null, idem);
  return { ok: true };
};
RPC.pos_offline_review = (ctx) => {
  if (!(hasPerm(ctx, 'pos.manager') || hasPerm(ctx, 'pos_report') || hasPerm(ctx, 'core'))) raise('ليس لديك صلاحية مراجعة مبيعات الأوفلاين');
  return db.prepare(`select l.idem, l.offline_no, l.queued_at, l.total, l.device_id, l.status, l.error,
      (select number from core_sales_docs d where d.idem_key=l.idem limit 1) doc_number
    from core_offline_log l order by case l.status when 'failed' then 0 when 'pending' then 1 else 2 end, l.queued_at desc limit 200`).all();
};
RPC.rpt_overview = (ctx, body) => {
  const p = (body && body.p) || body || {};
  const d = RPC.erp_sales_daily(ctx, { from: nn(p.from), to: nn(p.to) });
  const t = d.totals, rows = d.rows.slice().reverse();
  const cashIn = r2(rows.reduce((a, x) => a + x.cash, 0)), coll = r2(rows.reduce((a, x) => a + x.cash + x.card + x.other, 0));
  const open = db.prepare("select count(*) v from core_shifts where closed_at is null").get().v;
  return { from: d.from, to: d.to, net_sales: t.net_sales, sales_total: t.total, invoices: t.invoices, avg_ticket: t.basket,
    returns_total: t.returns, returns_count: rows.reduce((a, x) => a + x.returns_count, 0), collected_total: coll, cash_collected: cashIn,
    open_shifts: open, series: rows.map((x) => ({ date: x.day, sales: x.total, returns: x.returns })) };
};
RPC.rpt_pos_cash = (ctx, body) => {
  if (!(hasPerm(ctx, 'pos_report') || hasPerm(ctx, 'accounting.view') || hasPerm(ctx, 'core'))) raise('ليس لديك صلاحية عرض ورديات الكاشير');
  const p = (body && body.p) || body || {};
  const from = nn(p.from) || shopDay(), to = nn(p.to) || from;
  const g = (id, q) => db.prepare(q).get(id).v || 0;
  /* a shift belongs to the shop's days (Cairo), not to the UTC date its timestamp starts with */
  const dayOf = (ts) => shopDay(new Date(String(ts).replace(' ', 'T').replace(/(\d)$/, '$1') + (/[Zz]|[+-]\d\d:?\d\d$/.test(String(ts)) ? '' : 'Z')));
  const shifts = db.prepare("select * from core_shifts order by opened_at desc").all().filter((r) => dayOf(r.opened_at) <= to && (!r.closed_at || dayOf(r.closed_at) >= from)).map((r) => {
    const closed = !!r.closed_at;
    return { id: r.id, opened_by: r.opened_by, opened_at: r.opened_at, closed_at: r.closed_at || null, opening: r.opening_cash,
      cash_sales: g(r.id, "select coalesce(sum(amount),0) v from core_payments where shift_id=? and method='cash'"),
      other_sales: g(r.id, "select coalesce(sum(amount),0) v from core_payments where shift_id=? and method<>'cash'"),
      sales_count: g(r.id, "select count(*) v from core_sales_docs where shift_id=? and status in ('issued','paid')"),
      pay_in: g(r.id, "select coalesce(sum(amount),0) v from core_cash_moves where shift_id=? and type='pay_in'"),
      pay_out: g(r.id, "select coalesce(sum(amount),0) v from core_cash_moves where shift_id=? and type<>'pay_in'"),
      cash_refunds: g(r.id, "select coalesce(sum(refund_cash),0) v from core_returns where shift_id=?"),
      expected: closed ? r.expected_cash : posExpected(r.id), counted: r.counted_cash, diff: r.diff };
  });
  const sum = (k) => r2(shifts.reduce((a, x) => a + Number(x[k] || 0), 0));
  return { from, to, shifts, totals: { shifts: shifts.length, open: shifts.filter((x) => !x.closed_at).length, cash_sales: sum('cash_sales'),
    other_sales: sum('other_sales'), sales_count: sum('sales_count'), pay_in: sum('pay_in'), pay_out: sum('pay_out'), cash_refunds: sum('cash_refunds'), diff: sum('diff') } };
};


/* the person's name travels with the session (user_metadata.full_name) so screens greet by name, not by the e-mail's first part */
const authUser = (u) => Object.assign({ id: u.id, email: u.email, role: 'authenticated', aud: 'authenticated' }, u.name ? { user_metadata: { full_name: u.name } } : {});
const server = http.createServer(async (req, res) => {
  try {
    const sc = hardening.onRequest(req);
    if (sc) { res.writeHead(sc.status, Object.assign({ 'Content-Type': 'application/json' }, sc.headers)); return res.end(JSON.stringify(sc.body)); }
    if (req.method === 'OPTIONS') return send(res, 200, {});
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/auth/v1/token' && req.method === 'POST') {
      const body = await readBody(req);
      const grant = u.searchParams.get('grant_type');
      if (grant === 'password') {
        const email = String(body.email || '').toLowerCase();
        const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local';
        const lk = 'login:' + email + '|' + ip;
        /* coarse brute-force backstop only: the UX lockout (5 tries, escalation) lives client-side in cloud.js (M3).
           Threshold deliberately high so it never interferes with the client contract. */
        const rec = (loginAttempts.get(lk) || []).filter((t) => Date.now() - t < 300000);
        if (rec.length >= 25) { loginAttempts.set(lk, rec); return send(res, 429, { error: 'too_many_requests', error_description: 'محاولات كثيرة، انتظر 5 دقائق' }); }
        const usr = db.prepare('select * from users where email=?').get(email);
        if (!usr || !scryptVerify(body.password, usr.pw_hash)) {
          rec.push(Date.now()); loginAttempts.set(lk, rec);
          return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
        }
        if (stopped(usr.id)) return send(res, 403, { error: 'account_disabled', error_description: 'الحساب موقوف، راجع المدير' });
        loginAttempts.delete(lk);
        const rt = uuid();
        db.prepare('delete from sessions where user_id=? and refresh_token not in (select refresh_token from sessions where user_id=? order by expires_at desc limit 9)').run(usr.id, usr.id);
        db.prepare('insert into sessions(refresh_token,user_id,expires_at) values(?,?,?)')
          .run(rt, usr.id, new Date(Date.now() + 30 * 86400000).toISOString());
        return send(res, 200, { access_token: signTok(usr), token_type: 'bearer', expires_in: 3600,
          refresh_token: rt, user: authUser(usr) });
      }
      if (grant === 'refresh_token') {
        const s = db.prepare('select * from sessions where refresh_token=? and expires_at>?').get(nn(body.refresh_token), now());
        const usr = s && db.prepare('select * from users where id=?').get(s.user_id);
        if (!usr) return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid refresh token' });
        if (stopped(usr.id)) {
          db.prepare('delete from sessions where user_id=?').run(usr.id);
          return send(res, 403, { error: 'account_disabled', error_description: 'الحساب موقوف، راجع المدير' });
        }
        /* rotation: the old refresh token dies with this exchange */
        const rt = uuid();
        db.prepare('delete from sessions where refresh_token=?').run(s.refresh_token);
        db.prepare('insert into sessions(refresh_token,user_id,expires_at) values(?,?,?)')
          .run(rt, usr.id, new Date(Date.now() + 30 * 86400000).toISOString());
        return send(res, 200, { access_token: signTok(usr), token_type: 'bearer', expires_in: 3600,
          refresh_token: rt, user: authUser(usr) });
      }
      return send(res, 400, { error: 'invalid_request', error_description: 'unknown grant_type' });
    }
    if (u.pathname === '/auth/v1/logout' && req.method === 'POST') {
      const body = await readBody(req);
      if (nn(body.refresh_token)) db.prepare('delete from sessions where refresh_token=?').run(nn(body.refresh_token));
      /* the access token goes with it: it stays signed and valid for up to an hour otherwise */
      const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
      const p = m && verifyTok(m[1]);
      if (p && p.jti) {
        db.prepare('insert or replace into auth_revoked(jti,user_id,expires_at) values(?,?,?)').run(p.jti, p.sub, (p.exp || 0) * 1000);
        db.prepare('delete from auth_revoked where expires_at < ?').run(Date.now());
      }
      return send(res, 200, {});
    }
    if (u.pathname === '/auth/v1/user' && req.method === 'GET') {
      const ctx = ctxOf(req);
      if (!ctx) return send(res, 401, { message: 'invalid token' });
      return send(res, 200, authUser(db.prepare('select * from users where id=?').get(ctx.uid) || { id: ctx.uid, email: ctx.email }));
    }
    if (u.pathname.startsWith('/rest/v1/rpc/') && req.method === 'POST') {
      const name = u.pathname.slice('/rest/v1/rpc/'.length);
      /* anon-granted upstream (0189): staff sign-in email domain, public-readable via function only */
      if (name === 'auth_email_domain_get') return send(res, 200, 'uno.local');
      /* the storefront's shopper is anonymous: only the store read/order functions run without a
         session, each still rate-limited and validated inside; everything else wants a token */
      const ANON_STORE = { store_search: 1, store_shipping_rates: 1, store_coupon_check: 1, store_order_create: 1, store_order_track: 1, store_variants_get: 1 };
      let ctx = ctxOf(req);
      if (!ctx && !Object.prototype.hasOwnProperty.call(ANON_STORE, name)) return send(res, 401, { message: 'invalid token' });
      if (!ctx) ctx = { uid: null, email: null, role: 'anon', perms: new Set() };
      const fn = Object.prototype.hasOwnProperty.call(RPC, name) ? RPC[name] : null;
      if (typeof fn !== 'function') return send(res, 404, { message: 'unknown function' });
      const body = await readBody(req);
      const arg = (body && typeof body.p === 'object' && body.p !== null) ? body.p : body;
      return send(res, 200, fn(ctx, arg || {}));
    }
    if (u.pathname.startsWith('/rest/v1/') && req.method === 'GET') {
      const ctx = ctxOf(req);
      if (!ctx) return send(res, 401, { message: 'invalid token' });
      return send(res, 200, restGet(u.pathname.slice('/rest/v1/'.length), u.searchParams, ctx));
    }
    return send(res, 404, { message: 'not found' });
  } catch (e) {
    if (e instanceof RE) return send(res, 400, { code: 'P0001', message: (e.code ? e.code + ': ' : '') + e.message, details: null, hint: null });
    /* a file that stayed locked past the wait is a retry, not a crash: say so in the shop's words so the
       cashier presses the button again instead of wondering whether the sale went through */
    /* a full disk is not a crash either: the sale was refused whole and the shopkeeper has to free space,
       so say that instead of "internal error" */
    if (/database or disk is full|SQLITE_FULL/i.test(String(e && e.message))) {
      console.error(e);
      return send(res, 507, { code: 'DISK_FULL', message: 'DISK_FULL: مساحة الجهاز ممتلئة، فرّغ مساحة ثم اضغط حفظ مرة أخرى' });
    }
    if (/database is locked|SQLITE_BUSY/i.test(String(e && e.message))) {
      console.error(e);
      return send(res, 409, { code: 'BUSY', message: 'BUSY: الشاشة مشغولة بلحظة، اضغط حفظ مرة أخرى' });
    }
    console.error(e);
    return send(res, 500, { message: 'internal error' });
  }
});
server.listen(PORT, '127.0.0.1', () => console.log('uno-pos-local listening on 127.0.0.1:' + PORT + ' db=' + DB_PATH));
/* the shop should never depend on someone remembering: take the first backup shortly after start if the
   newest one is already older than the cadence, then keep checking */
if (BACKUP_AUTO) {
  setTimeout(backupTick, 3000);
  const timer = setInterval(backupTick, Math.min(BACKUP_EVERY_MS, 60000));
  if (timer.unref) timer.unref();
}
