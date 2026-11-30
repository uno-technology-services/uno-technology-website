-- UNO staff app (jobs, parts, photos, HR basics, chats). Local SQLite port of upstream migrations
-- 0136 (jobs), 0139 (hr basic), 0142 (job parts and stock), 0144 (job photos), 0145 (manager overview).
-- Idempotent: safe to exec on every start. Rows flagged is_demo=1 are demo data and the UI says so.
CREATE TABLE IF NOT EXISTS staff_jobs(
  id TEXT PRIMARY KEY, job_no TEXT UNIQUE NOT NULL, title TEXT NOT NULL, details TEXT,
  site_address TEXT, contact_phone TEXT, partner_name TEXT,
  priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent')),
  status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','assigned','on_the_way','in_progress','waiting_parts','pending_approval','approved','closed','cancelled')),
  assigned_to TEXT, created_by TEXT, scheduled_at TEXT, started_at TEXT, completed_at TEXT, approved_at TEXT, approved_by TEXT,
  client_ref TEXT UNIQUE, is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE INDEX IF NOT EXISTS staff_jobs_assignee ON staff_jobs(assigned_to, status);
CREATE TABLE IF NOT EXISTS staff_job_items(
  id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES staff_jobs(id), label TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0,
  done INTEGER NOT NULL DEFAULT 0, done_at TEXT, done_by TEXT);
CREATE TABLE IF NOT EXISTS staff_job_history(
  id INTEGER PRIMARY KEY AUTOINCREMENT, job_id TEXT NOT NULL REFERENCES staff_jobs(id),
  from_status TEXT, to_status TEXT NOT NULL, note TEXT, by_user TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS staff_job_parts(
  id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES staff_jobs(id), name TEXT NOT NULL, qty REAL NOT NULL CHECK(qty>0),
  item_id TEXT, warehouse_id TEXT, consumed_at TEXT, created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS staff_job_photos(
  id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES staff_jobs(id), path TEXT UNIQUE NOT NULL, caption TEXT,
  data TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS staff_attendance(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, day TEXT NOT NULL, check_in TEXT, check_out TEXT, UNIQUE(user_id, day));
CREATE TABLE IF NOT EXISTS staff_leave(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('annual','sick','unpaid','other')),
  from_day TEXT NOT NULL, to_day TEXT NOT NULL, reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','cancelled')),
  decided_by TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS staff_tasks(
  id TEXT PRIMARY KEY, title TEXT NOT NULL, user_id TEXT NOT NULL, due_day TEXT, status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','done')),
  created_by TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS staff_chats(
  id TEXT PRIMARY KEY, customer_name TEXT NOT NULL, channel TEXT NOT NULL DEFAULT 'web',
  status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','open','wait','done')),
  assigned_to TEXT, is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS staff_chat_msgs(
  id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id TEXT NOT NULL REFERENCES staff_chats(id),
  side TEXT NOT NULL CHECK(side IN ('customer','staff')), body TEXT NOT NULL, by_user TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), read_at TEXT);
