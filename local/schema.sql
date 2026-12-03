-- UNO POS local schema (SQLite), faithful translation of the reviewed Postgres
-- shapes (sales.sql, pay.sql, shifts.sql, migrations 0102/0103/0128/0130/0141/0166/0168).
-- UUIDs are TEXT (hex), timestamps ISO strings, money REAL in EGP pounds
-- (the front-end converts to/from piastres at the wire). company scoping kept
-- as a column for shape fidelity; the local server runs a single company.
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS users(
  id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, pw_hash TEXT NOT NULL,
  name TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS sessions(
  refresh_token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS admin_roles(user_id TEXT PRIMARY KEY REFERENCES users(id), role TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS perm_registry(role TEXT NOT NULL, perm TEXT NOT NULL, PRIMARY KEY(role,perm));

CREATE TABLE IF NOT EXISTS core_company(
  id INTEGER PRIMARY KEY CHECK(id=1), name_ar TEXT, name_en TEXT, phone TEXT, address TEXT,
  tax_id TEXT, commercial_reg TEXT, is_placeholder INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS core_tax_settings(
  id INTEGER PRIMARY KEY CHECK(id=1), vat_rate REAL NOT NULL DEFAULT 14,
  vat_enabled INTEGER NOT NULL DEFAULT 1, prices_include_vat INTEGER NOT NULL DEFAULT 1);

CREATE TABLE IF NOT EXISTS core_branches(
  id TEXT PRIMARY KEY, company_id TEXT, kind TEXT NOT NULL DEFAULT 'branch',
  name_ar TEXT, name_en TEXT, code TEXT,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS categories(
  id TEXT PRIMARY KEY, name_ar TEXT NOT NULL, name_en TEXT, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS products(
  id TEXT PRIMARY KEY, name_ar TEXT NOT NULL, name_en TEXT, price REAL NOT NULL DEFAULT 0,
  barcode TEXT, scale_code TEXT, category_id TEXT REFERENCES categories(id), image TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS core_item_settings(
  product_id TEXT PRIMARY KEY REFERENCES products(id),
  sold_by TEXT NOT NULL DEFAULT 'unit' CHECK(sold_by IN ('unit','weight','length','volume')),
  unit_code TEXT,
  qty_step REAL NOT NULL DEFAULT 1 CHECK(qty_step>0 AND qty_step<=1000),
  sku TEXT, min_qty REAL NOT NULL DEFAULT 0, max_qty REAL NOT NULL DEFAULT 0, cost REAL NOT NULL DEFAULT 0,
  vat_rate REAL NOT NULL DEFAULT 0, allow_negative INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT);

CREATE TABLE IF NOT EXISTS core_partners(
  id TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'customer' CHECK(kind IN ('customer','supplier','both')),
  name TEXT NOT NULL, phone TEXT, credit_limit REAL NOT NULL DEFAULT 0,
  balance REAL NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);

CREATE TABLE IF NOT EXISTS core_shifts(
  id TEXT PRIMARY KEY, opened_by TEXT NOT NULL REFERENCES users(id),
  opened_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  opening_cash REAL NOT NULL DEFAULT 0 CHECK(opening_cash>=0),
  closed_at TEXT, expected_cash REAL, counted_cash REAL, diff REAL,
  sales_total REAL, sales_count INTEGER, note TEXT,
  status TEXT NOT NULL DEFAULT 'open', idem_key TEXT, company_id TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS core_shifts_one_open ON core_shifts(opened_by) WHERE closed_at IS NULL;

CREATE TABLE IF NOT EXISTS core_sales_docs(
  id TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'invoice' CHECK(kind IN ('quote','invoice')),
  number TEXT UNIQUE, partner_id TEXT REFERENCES core_partners(id),
  customer_name TEXT, customer_phone TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','issued','paid','cancelled')),
  doc_date TEXT NOT NULL DEFAULT (date('now')), vat_mode TEXT NOT NULL DEFAULT 'inherit' CHECK(vat_mode IN ('inherit','on','off')),
  discount REAL NOT NULL DEFAULT 0 CHECK(discount>=0), notes TEXT,
  subtotal REAL, tax REAL, total REAL, is_official INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  paid_total REAL NOT NULL DEFAULT 0, change_due REAL NOT NULL DEFAULT 0,
  returned_total REAL NOT NULL DEFAULT 0, reprint_count INTEGER NOT NULL DEFAULT 0, shift_id TEXT REFERENCES core_shifts(id),
  device_id TEXT, idem_key TEXT, company_id TEXT);
CREATE INDEX IF NOT EXISTS core_sales_docs_shift ON core_sales_docs(shift_id);
CREATE INDEX IF NOT EXISTS core_sales_docs_idem ON core_sales_docs(idem_key);
CREATE INDEX IF NOT EXISTS core_sales_docs_partner ON core_sales_docs(partner_id, doc_date);

CREATE TABLE IF NOT EXISTS core_sales_lines(
  id TEXT PRIMARY KEY, doc_id TEXT NOT NULL REFERENCES core_sales_docs(id) ON DELETE CASCADE,
  product_id TEXT, warehouse_id TEXT, description TEXT NOT NULL,
  qty REAL NOT NULL CHECK(qty>0), unit_price REAL NOT NULL CHECK(unit_price>=0),
  vat_mode TEXT NOT NULL DEFAULT 'inherit', sort INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS core_sales_lines_doc ON core_sales_lines(doc_id);

CREATE TABLE IF NOT EXISTS core_payments(
  id TEXT PRIMARY KEY, doc_id TEXT NOT NULL REFERENCES core_sales_docs(id),
  amount REAL NOT NULL CHECK(amount>0),
  method TEXT NOT NULL DEFAULT 'cash' CHECK(method IN ('cash','card','transfer','wallet','other')),
  paid_at TEXT NOT NULL DEFAULT (date('now')), ref TEXT, note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  created_by TEXT, shift_id TEXT);
CREATE INDEX IF NOT EXISTS core_payments_doc ON core_payments(doc_id);
CREATE INDEX IF NOT EXISTS core_payments_shift ON core_payments(shift_id);

CREATE TABLE IF NOT EXISTS core_cash_moves(
  id TEXT PRIMARY KEY, company_id TEXT, branch_id TEXT,
  shift_id TEXT NOT NULL REFERENCES core_shifts(id),
  type TEXT NOT NULL CHECK(type IN ('pay_in','pay_out','expense','safe_drop')),
  amount REAL NOT NULL CHECK(amount>0), reason TEXT NOT NULL, voucher_no TEXT NOT NULL,
  user_id TEXT NOT NULL, idem_key TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE UNIQUE INDEX IF NOT EXISTS core_cash_moves_idem ON core_cash_moves(company_id, idem_key) WHERE idem_key IS NOT NULL;
CREATE TABLE IF NOT EXISTS core_expenses(
  id TEXT PRIMARY KEY, category TEXT NOT NULL DEFAULT 'other', description TEXT NOT NULL,
  amount REAL NOT NULL CHECK(amount>0), spent_at TEXT NOT NULL DEFAULT (date('now')),
  method TEXT NOT NULL DEFAULT 'cash',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE INDEX IF NOT EXISTS core_cash_moves_shift ON core_cash_moves(shift_id);

CREATE TABLE IF NOT EXISTS core_returns(
  id TEXT PRIMARY KEY, number TEXT UNIQUE, doc_id TEXT NOT NULL REFERENCES core_sales_docs(id),
  shift_id TEXT, partner_id TEXT, reason TEXT NOT NULL, refund_method TEXT,
  total REAL NOT NULL DEFAULT 0, user_id TEXT, idem_key TEXT,
  due_reduced REAL NOT NULL DEFAULT 0, credit_note REAL NOT NULL DEFAULT 0,
  refund_paid REAL NOT NULL DEFAULT 0, refund_cash REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), company_id TEXT);
CREATE INDEX IF NOT EXISTS core_returns_doc ON core_returns(doc_id);
CREATE TABLE IF NOT EXISTS core_return_lines(
  id TEXT PRIMARY KEY, return_id TEXT NOT NULL REFERENCES core_returns(id) ON DELETE CASCADE,
  line_id TEXT NOT NULL REFERENCES core_sales_lines(id), product_id TEXT, warehouse_id TEXT,
  qty REAL NOT NULL CHECK(qty>0), amount REAL NOT NULL, restock TEXT NOT NULL DEFAULT 'stock' CHECK(restock IN ('stock','damaged')));
CREATE INDEX IF NOT EXISTS core_return_lines_line ON core_return_lines(line_id);

CREATE TABLE IF NOT EXISTS core_stock_levels(
  product_id TEXT NOT NULL, warehouse_id TEXT NOT NULL, qty REAL NOT NULL DEFAULT 0,
  PRIMARY KEY(product_id,warehouse_id));
CREATE TABLE IF NOT EXISTS core_stock_moves(
  id TEXT PRIMARY KEY, company_id TEXT, product_id TEXT NOT NULL, warehouse_id TEXT NOT NULL,
  kind TEXT NOT NULL, qty REAL NOT NULL, ref TEXT, note TEXT, created_by TEXT,
  seq INTEGER, unit_cost REAL, source_type TEXT, source_id TEXT, doc TEXT, reason_code TEXT,
  client_ref TEXT, balance_after REAL, avg_after REAL, move_date TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE UNIQUE INDEX IF NOT EXISTS core_stock_moves_cref ON core_stock_moves(company_id, client_ref) WHERE client_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS core_stock_moves_pw ON core_stock_moves(product_id, warehouse_id, seq);
CREATE INDEX IF NOT EXISTS core_stock_moves_wh_date ON core_stock_moves(warehouse_id, move_date, seq);

CREATE TABLE IF NOT EXISTS core_hold_carts(
  id TEXT PRIMARY KEY, company_id TEXT, branch_id TEXT, name TEXT,
  customer_id TEXT, payload TEXT NOT NULL, total REAL NOT NULL DEFAULT 0,
  user_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));

CREATE TABLE IF NOT EXISTS core_pos_settings(
  company_id TEXT PRIMARY KEY, return_window_days INTEGER NOT NULL DEFAULT 14,
  max_disc_pct REAL NOT NULL DEFAULT 10, pin_hash TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS core_manager_tokens(
  token TEXT PRIMARY KEY, company_id TEXT, issued_to TEXT NOT NULL,
  expires_at TEXT NOT NULL, used_at TEXT, used_xid INTEGER);

CREATE TABLE IF NOT EXISTS core_doc_settings(company_id TEXT PRIMARY KEY, cfg TEXT NOT NULL DEFAULT '{}');
CREATE TABLE IF NOT EXISTS core_print_defaults(company_id TEXT PRIMARY KEY, cfg TEXT NOT NULL DEFAULT '{}');
CREATE TABLE IF NOT EXISTS receipt_footer(id INTEGER PRIMARY KEY CHECK(id=1), data TEXT);
CREATE TABLE IF NOT EXISTS currency_settings(
  id INTEGER PRIMARY KEY CHECK(id=1), second_currency TEXT, show_second INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS currency_rates(code TEXT NOT NULL, units_per_base REAL NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));

CREATE TABLE IF NOT EXISTS audit_log(
  id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT, actor_role TEXT, action TEXT,
  target_type TEXT, target_ref TEXT, details TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));

CREATE TABLE IF NOT EXISTS rate_limits(
  key TEXT PRIMARY KEY, attempts TEXT NOT NULL DEFAULT '[]');

-- replaces Postgres sequences core_inv_seq / core_quo_seq / core_ret_seq
CREATE TABLE IF NOT EXISTS seq(name TEXT PRIMARY KEY, value INTEGER NOT NULL DEFAULT 0);
INSERT OR IGNORE INTO seq(name,value) VALUES ('core_inv_seq',0),('core_quo_seq',0),('core_ret_seq',0),('core_voucher_seq',0),('core_stock_seq',0);

/* the till reports each offline sale as it queues and again when it syncs or fails; the manager reviews this list */
CREATE TABLE IF NOT EXISTS core_offline_log(
  idem TEXT PRIMARY KEY, offline_no TEXT, queued_at TEXT, total REAL, device_id TEXT, status TEXT NOT NULL DEFAULT 'pending',
  error TEXT, reported_by TEXT, reported_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));

/* the public storefront's orders: anonymous shoppers, server-priced lines, one order per client key */
CREATE TABLE IF NOT EXISTS store_orders(
  id TEXT PRIMARY KEY, number TEXT UNIQUE, status TEXT NOT NULL DEFAULT 'new',
  customer_name TEXT, customer_phone TEXT, governorate TEXT, city TEXT, address TEXT,
  ship_method TEXT, pay_method TEXT, coupon TEXT,
  subtotal REAL NOT NULL, shipping REAL NOT NULL DEFAULT 0, discount REAL NOT NULL DEFAULT 0, total REAL NOT NULL,
  idem_key TEXT UNIQUE, company_id TEXT NOT NULL, user_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS store_order_lines(
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES store_orders(id),
  product_id TEXT, name TEXT, qty REAL NOT NULL, unit_price REAL NOT NULL, amount REAL NOT NULL);
