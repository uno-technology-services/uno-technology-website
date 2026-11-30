-- accounting + purchasing + treasury (local port of 0112/0105/0106). Generated from the reviewed migrations.
CREATE TABLE IF NOT EXISTS accounts(
  id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name_ar TEXT NOT NULL, name_en TEXT,
  type TEXT NOT NULL CHECK(type IN ('asset','liability','equity','revenue','expense')),
  nature TEXT NOT NULL CHECK(nature IN ('debit','credit')),
  parent_id TEXT REFERENCES accounts(id), path TEXT NOT NULL DEFAULT '', level INTEGER NOT NULL DEFAULT 1,
  is_postable INTEGER NOT NULL DEFAULT 1, is_active INTEGER NOT NULL DEFAULT 1,
  is_system INTEGER NOT NULL DEFAULT 0, is_favourite INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS accounts_path_idx ON accounts(path);
CREATE TABLE IF NOT EXISTS account_roles(
  role_key TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id));
CREATE TABLE IF NOT EXISTS accounting_settings(
  id INTEGER PRIMARY KEY CHECK(id=1), auto_post_enabled INTEGER NOT NULL DEFAULT 1,
  price_includes_vat INTEGER NOT NULL DEFAULT 1, cogs_in_sale_entry INTEGER NOT NULL DEFAULT 1,
  require_approval_manual_entry INTEGER NOT NULL DEFAULT 1, is_default_placeholder INTEGER NOT NULL DEFAULT 1,
  fiscal_year_start_month INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS fiscal_years(
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, start_date TEXT NOT NULL, end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')));
CREATE TABLE IF NOT EXISTS periods(
  id TEXT PRIMARY KEY, fiscal_year_id TEXT NOT NULL REFERENCES fiscal_years(id), seq INTEGER NOT NULL,
  start_date TEXT NOT NULL, end_date TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
  UNIQUE(fiscal_year_id,seq));
CREATE TABLE IF NOT EXISTS entry_sequences(
  doc_type TEXT NOT NULL, year INTEGER NOT NULL, next_no INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(doc_type,year));
CREATE TABLE IF NOT EXISTS journal_entries(
  id TEXT PRIMARY KEY, no TEXT NOT NULL UNIQUE, entry_date TEXT NOT NULL, period_id TEXT REFERENCES periods(id),
  entry_kind TEXT NOT NULL, source_type TEXT, source_id TEXT, memo_ar TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','posted')),
  total_debit REAL NOT NULL DEFAULT 0, total_credit REAL NOT NULL DEFAULT 0,
  reverses_id TEXT REFERENCES journal_entries(id), posted_at TEXT, posted_by TEXT, created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE UNIQUE INDEX IF NOT EXISTS je_src ON journal_entries(source_type,source_id,entry_kind) WHERE source_type IS NOT NULL;
CREATE INDEX IF NOT EXISTS je_date ON journal_entries(entry_date);
CREATE TABLE IF NOT EXISTS journal_lines(
  id TEXT PRIMARY KEY, entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL, account_id TEXT NOT NULL REFERENCES accounts(id),
  debit REAL NOT NULL DEFAULT 0, credit REAL NOT NULL DEFAULT 0, description_ar TEXT,
  party_type TEXT, party_id TEXT, doc_ref TEXT,
  CHECK(debit>=0 AND credit>=0 AND (debit=0 OR credit=0) AND debit+credit>0),
  UNIQUE(entry_id,line_no));
CREATE INDEX IF NOT EXISTS jl_acc ON journal_lines(account_id,entry_id);
CREATE TABLE IF NOT EXISTS core_suppliers(
  id TEXT PRIMARY KEY, code TEXT, name TEXT NOT NULL, phone TEXT, email TEXT, address TEXT, tax_no TEXT, note TEXT,
  terms_days INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS core_purchases(
  id TEXT PRIMARY KEY, number TEXT UNIQUE, supplier_id TEXT NOT NULL REFERENCES core_suppliers(id),
  warehouse_id TEXT, bill_date TEXT NOT NULL DEFAULT (date('now')), due_date TEXT, expected_date TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','awaiting_receipt','partially_received','received','approved','partially_paid','paid','cancelled')),
  total REAL NOT NULL DEFAULT 0, vat REAL NOT NULL DEFAULT 0, discount REAL NOT NULL DEFAULT 0,
  paid REAL NOT NULL DEFAULT 0, received_value REAL NOT NULL DEFAULT 0, paper_no TEXT, note TEXT,
  client_ref TEXT UNIQUE, created_by TEXT, approved_by TEXT, approved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS core_purchase_lines(
  id TEXT PRIMARY KEY, purchase_id TEXT NOT NULL REFERENCES core_purchases(id) ON DELETE CASCADE,
  product_id TEXT, description TEXT NOT NULL, qty REAL NOT NULL CHECK(qty>0), cost REAL NOT NULL CHECK(cost>=0),
  discount_pct REAL NOT NULL DEFAULT 0, received_qty REAL NOT NULL DEFAULT 0, line_note TEXT);
CREATE INDEX IF NOT EXISTS cpl_p ON core_purchase_lines(purchase_id);
CREATE TABLE IF NOT EXISTS core_supplier_payments(
  id TEXT PRIMARY KEY, purchase_id TEXT NOT NULL REFERENCES core_purchases(id), amount REAL NOT NULL CHECK(amount>0),
  method TEXT NOT NULL DEFAULT 'cash' CHECK(method IN ('cash','card','transfer','wallet','other')),
  paid_at TEXT NOT NULL DEFAULT (date('now')), ref TEXT, treasury_id TEXT, client_ref TEXT UNIQUE, created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS core_treasuries(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'cash' CHECK(kind IN ('cash','bank','wallet')),
  opening REAL NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS core_treasury_moves(
  id TEXT PRIMARY KEY, seq INTEGER NOT NULL, treasury_id TEXT NOT NULL REFERENCES core_treasuries(id),
  kind TEXT NOT NULL CHECK(kind IN ('opening','receipt','payment','transfer_in','transfer_out','supplier_payment')),
  amount REAL NOT NULL CHECK(amount<>0), party TEXT, doc TEXT, no TEXT, note TEXT, client_ref TEXT UNIQUE,
  move_date TEXT NOT NULL DEFAULT (date('now')), balance_after REAL NOT NULL, created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE INDEX IF NOT EXISTS core_tmoves_t ON core_treasury_moves(treasury_id,seq);

CREATE TABLE IF NOT EXISTS core_customer_receipts(
  id TEXT PRIMARY KEY, partner_id TEXT NOT NULL REFERENCES core_partners(id), treasury_id TEXT NOT NULL REFERENCES core_treasuries(id),
  amount REAL NOT NULL CHECK(amount>0), voucher_no TEXT NOT NULL, note TEXT, client_ref TEXT UNIQUE,
  receipt_date TEXT NOT NULL DEFAULT (date('now')), created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE INDEX IF NOT EXISTS core_cust_rc_p ON core_customer_receipts(partner_id,receipt_date);
