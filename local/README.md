# UNO POS local backend (M1)

Run:  `node local/server.js`            (listens 127.0.0.1:8787, creates/uses local/uno.db)
Test: `node local/server.js &` then `node local/test.js`   (27-assertion smoke; delete local/uno.db* first for a clean run)
Port/db overrides: `UNO_PORT=9000 UNO_DB=/tmp/x.db node local/server.js`

Point the till at it: `assets/config.js` -> `window.UNO_CFG={url:"http://127.0.0.1:8787",key:"local"}` (LOCAL ONLY, never commit this change to a shared branch).

Seed users (runtime-hashed): admin@uno.local/Admin123! (core), manager@uno.local/Manager123! (full POS perms),
cashier@uno.local/Cashier123! (sell, cash moves, close shift). Manager PIN: 1234. All seed products is_demo=1.

Fidelity notes:
- Business logic ports reviewed plpgsql: 0102 (shifts, cash moves), 0103 (sale/return/void/hold/PIN), 0128 (hold take),
  0130 (item units), 0149/0174 (doc/print settings), sales.sql core_issue_doc (VAT 14%, prices-include-VAT, INV-%05d).
- Wire shape matches Supabase: /auth/v1/token (password|refresh_token), /auth/v1/user, /rest/v1/<table> PostgREST subset
  (select, eq., in., is.null, gte/lte/gt/lt/neq, order, limit), /rest/v1/rpc/<fn> with errors as {message:"CODE: نص عربي"}.
- Weighted items: qty in kg on the wire (front-end converts from grams), price per kg, stock in kg.
- Local simplifications (documented, not upstream): perms via role->perm_registry only (no per-user grants); rate limit
  in-memory (PIN flow only); stock levels maintained as a table on move insert (upstream appears view/trigger-based);
  HMAC tokens instead of real Supabase JWTs; loyalty_earn_for_sale is a no-op {points:0} (switch off upstream).

## File-ownership map (parallel engineers)
- M2 cashier screen: pos.html, assets/pos.js, assets/pos.css, assets/pos-fix.* — owns cashier UI logic against local backend.
- M3 auth/roles: assets/pos-live.js, assets/auth2-auth.*, assets/uno-auth-domain.js, assets/uno-staff-email.js, local/server.js auth section (propose changes via review, integrator applies).
- M4 sale cycle + printing: assets/receipt-templates.js, print flow in assets/pos.js (coordinate with M2 via integrator), local print/doc settings usage.
- M5 pos2 wiring: pos2-*.html, assets/pos2-*.js/css (shift, pay, held, returns, eod, price, login, till).
- Integrator (this agent): local/*, POS_MASTER_MATRIX.md, merges, cross-review.
Conflict rule: own your files exclusively; cross-file needs go through the integrator.
