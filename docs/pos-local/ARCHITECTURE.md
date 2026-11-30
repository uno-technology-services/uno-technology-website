# UNO POS local build architecture (2026-11-30)
Decision: keep the production front-end untouched in behavior; run it against a LOCAL backend that speaks the same wire protocol as Supabase. The browser code path (pos-live.js fetch/RPC, cloud.js auth) is the real one; only window.UNO_CFG.url/key change for local runs.

## Local backend (M1)
- Node 22 built-in `node:sqlite` (DatabaseSync) — zero install, file-backed real DB at local/uno.db.
- HTTP server on 127.0.0.1 implementing:
  - Auth: POST /auth/v1/token?grant_type=password|refresh_token, GET /auth/v1/user (local users table, hashed passwords, role claim).
  - REST: GET /rest/v1/<table> with the PostgREST subset the front-end uses (select=, eq., in., order=, limit=).
  - RPC: POST /rest/v1/rpc/<fn> for the 14 POS functions (full list in matrix).
- Schema adapted from the reviewed migrations (0102_pos_batch0, 0103_pos_server, 0128_pos_hold_take, 0130_weighted_items, 0134_erp_item_sale_mode, 0141_pos_offline_log, 0150_pos_policy_settings, 0163, 0168, 0174, 0127_staff_roles...), translated Postgres→SQLite, with the same invariants: server-computed totals, idempotency keys (no double-book), drawer expected from movements (never stored), RLS-equivalent checks enforced in the RPC layer by role.
- Seed: branches/warehouse, demo catalog (incl. weighted items), customers, users (manager + cashier), shift policy.

## Front-end (M2-M5)
- pos.js keeps `window.unoRpc` contract; CFG.demo=false; UNO_CFG points at the local server.
- UI-only actions become real RPC calls; pos2-* pages wire to the same local server.

## Why this shape
- Same code runs against production Supabase later (after approval) by config only.
- Real network + real persistence + real concurrency/edge behavior testable offline (server kill = internet cut; IndexedDB queue replay verified against the same RPCs).
