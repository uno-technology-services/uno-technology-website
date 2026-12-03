# Migration analysis: products.image (item 6, Dec 2)

Status: ANALYSIS ONLY. Nothing here has been applied to production, and this document is not
approval to apply it. The production database stays untouched until Hossam approves this exact
change.

## Current state

- The local/offline schema carries the column: `products.image TEXT` (local/schema.sql), and
  existing local database files get it through a pragma-guarded `ALTER TABLE products ADD COLUMN
  image TEXT` on server start (local/server.js), so the migration is automatic and idempotent
  locally.
- The production database behind the hosted PostgREST does NOT have the column.
- The till already lives with both worlds: the catalog request asks for `image`, and on a
  PostgREST 400 with code 42703 (or a message naming `products.image`) it retries the same query
  without the column (assets/pos-live.js). Against today's production the till loads fine; tiles
  simply paint their fallback monogram instead of a photo. The retry branch keys on PostgREST's
  message wording today, which is a known hardening note (docs/hardening.md).

## What the migration is

One nullable, defaultless text column holding a photo path or URL per product:

```sql
alter table products add column if not exists image text;
```

- Metadata-only change in Postgres: no table rewrite, no backfill, no data change to existing
  rows. The lock is a brief ACCESS EXCLUSIVE on the table's metadata; on a table this size it is
  effectively instant, but run it in a quiet window anyway.
- `if not exists` makes the statement idempotent and safe to re-run.

## Required operational step after the ALTER

PostgREST caches the schema. Until the cache is reloaded it keeps answering 42703 and the till
keeps using its fallback retry. Reload with either:

```sql
notify pgrst, 'reload schema';
```

or a PostgREST restart, depending on how the host runs it.

## Impact

- Application code: none. The till already handles the column being present or absent, so the
  order of app deploy vs database change does not matter.
- Existing rows: `image` is NULL; tiles keep the painted fallback until a photo path is set.
- Downstream consumers of `products` (reports, exports) see one extra nullable column; none of
  them select it explicitly today.
- Backfill is a separate, later step: set `image` per product as photo assets are produced.
  No bulk backfill is part of this migration.

## Rollback

```sql
alter table products drop column if exists image;
```

Safe only while every row still carries NULL. Once photos are backfilled the drop loses that
data, so the practical rollback once data exists is to leave the column in place (a nullable
unused column costs nothing) and stop populating it.

## Verification after applying

1. `select column_name from information_schema.columns where table_name='products' and column_name='image';` returns one row.
2. PostgREST: `GET /products?select=id,image&limit=1` answers 200 (not 400/42703).
3. The till loads the catalog with `image` in the select and no fallback retry fires.
4. A product with a test photo path shows its photo on the tile; products without one keep the monogram fallback.

## Recommended rollout order

1. Snapshot/backup the production database.
2. Quiet window: apply the ALTER, then reload the PostgREST schema cache.
3. Run the verification steps above.
4. Backfill photo paths per product as assets are produced (separate change, separate approval).
5. Watch for the fallback retry in the next days; it should stop firing. If it still fires, the
   schema cache was not reloaded.

## Explicitly out of scope

Applying this to production, any backfill, and any change to the app code. All need Hossam's
approval of the exact change.
