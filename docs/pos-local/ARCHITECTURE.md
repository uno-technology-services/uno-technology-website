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

## Running the shop: the knobs that matter on a real machine

The server is one process on one SQLite file. These environment variables are the ones a shop machine is
actually configured with; everything has a safe default, so an unconfigured install still works.

| Variable | Default | What it does |
| --- | --- | --- |
| `UNO_PORT` | 8787 | the port the till talks to (127.0.0.1 only) |
| `UNO_DB` | `local/uno.db` | the database file; everything the shop owns lives here |
| `UNO_TZ` | `Africa/Cairo` | the shop's calendar day, used to date sales, payments, journal entries and stock moves |
| `UNO_MAX_PAGES` | unset | caps how large the database may grow, so a small disk fills a file instead of the system drive |
| `UNO_BACKUP_EVERY_MINUTES` | 360 | the server takes its own backup on this cadence (`0` turns the automatic run off) |
| `UNO_BACKUP_KEEP` | 14 | how many of the newest backups are kept; older ones are deleted so they cannot fill the disk |
| `UNO_BACKUP_MIRROR` | unset | a second folder every backup is also copied to. Protection against a bad database, not against a dead disk unless it is really another disk, a synced folder reaching another machine, or a network share |
| `UNO_ALLOW_SECOND_WRITER` | unset | advanced and unsafe: `1` lets a second process open the same database on purpose. Not supported concurrency - two servers keep separate shifts, offline queues and sequence caches, and nothing reconciles them. Without it the second refuses to start |

`erp_backup_status` (owner/admin) answers with the newest backup's age, whether the shop is stale (no backup, or
older than two cadences), the retention setting, and the mirror path with whether the newest backup actually
reached it (`in_sync`) and the last mirror error. A failed mirror copy or a backup that is not whole stops the
pruning, so the older good copies stay. `erp_backup` takes one immediately;
`erp_backup_list` and `erp_backup_verify` list and check the copies before anyone relies on one.
