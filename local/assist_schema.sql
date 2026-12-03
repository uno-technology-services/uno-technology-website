-- The admin sub-assistant (assist.html): one conversation per manager, the drafts it showed,
-- and the keys that make a double tap return the first answer instead of writing twice.
-- Idempotent: safe on an existing database file.
CREATE TABLE IF NOT EXISTS assist_threads(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS assist_threads_user ON assist_threads(user_id, updated_at);

CREATE TABLE IF NOT EXISTS assist_msgs(
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES assist_threads(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('user','bot')),
  text TEXT, card TEXT,
  created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS assist_msgs_thread ON assist_msgs(thread_id, created_at);

/* one row per confirmed action, keyed by the client's idempotency key: a retry after a cut,
   or a second tap, reads the stored answer instead of creating a second product or invoice */
CREATE TABLE IF NOT EXISTS assist_writes(
  idem TEXT PRIMARY KEY, user_id TEXT, kind TEXT NOT NULL, result TEXT NOT NULL, created_at TEXT NOT NULL);
