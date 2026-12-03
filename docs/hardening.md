# Rollout hardening (local build)

Module: `local/hardening.js`. Tests: `node tests/hardening.test.js` (44 assertions, both flag states).
Everything is gated by `UNO_HARDEN=1`. Unset (or any other value): `install()` returns inert no-ops, creates no tables, adds no headers or RPCs.

## Env vars
| Var | Effect |
|---|---|
| `UNO_HARDEN=1` | Turns all of the below on. |
| `UNO_ALLOW_ORIGINS` | Comma list of allowed origins (`https://app.example,http://127.0.0.1:3000`). Unset: `Access-Control-Allow-Origin: *` as today. |

## Integrator lines for `local/server.js` (3 edits)
1. After `Object.assign(RPC, purchMod.R, repMod.R);` add:
```js
const hardening = require('./hardening').install({ db, r2, uuid, nn, num, raise, hasPerm, audit, COMPANY, tx });
Object.assign(RPC, hardening.rpcs);
```
2. In `send()`, wrap the header object so extras win over the base `*` CORS:
```js
res.writeHead(status, Object.assign({ /* existing headers object, unchanged */ }, hardening.headersFor(res.req, res)));
```
3. In the request handler, replace `if (req.method === 'OPTIONS') return send(res, 200, {});` with:
```js
const sc = hardening.onRequest(req);
if (sc) { res.writeHead(sc.status, Object.assign({ 'Content-Type': 'application/json' }, sc.headers)); return res.end(JSON.stringify(sc.body)); }
if (req.method === 'OPTIONS') return send(res, 200, {});
```
`tests/hardening.test.js` applies exactly these edits to a temp copy of server.js, so they are proven to apply.

## Header changes (flag on)
Every response (JSON API and short-circuits): `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
`Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`, `Cache-Control: no-store`,
`Strict-Transport-Security` only when `X-Forwarded-Proto: https`.
CORS with an allowlist: allowed `Origin` is echoed in `Access-Control-Allow-Origin` with `Vary: Origin`. A browser origin not in the list (and not equal to the request Host) gets `403 {message:"المصدر غير مسموح به"}` on preflight and on real requests. Requests without `Origin` (curl, till app, server to server) are served. Preflight adds `Access-Control-Max-Age: 600`.

## Endpoint changes (flag on)
- Any request carrying a revoked bearer token: `401 {message:"تم إلغاء هذه الجلسة، سجّل الدخول من جديد"}` (audited `revoked_token_used`).
- New RPCs (`/rest/v1/rpc/<name>`, body is the params object):
  - `session_revoke {access_token?, refresh_token?}`: revokes the caller's own tokens. Refresh token is deleted from `sessions`. Others' tokens: Arabic error.
  - `session_revoke_all {user_id?}`: own account, or any account with `core`. Deletes all refresh tokens and invalidates every access token issued up to now (`iat <= not_before`).
  - `session_revocations_list {}`: `core` only; hashes and timestamps, never tokens.
- Token refresh: the existing `grant_type=refresh_token` already rotates and kills the old token; no new endpoint, because minting tokens needs `signTok`, which is not in the contract. Revoked refresh tokens are gone from `sessions`, so that grant rejects them.
- New tables (created only when flag on): `hardening_revoked(kind,key_hash,user_id,exp)` (SHA-256 of tokens), `hardening_user_nb(user_id,not_before)`. Persisted in the same SQLite file, so revocations survive restart (tested). Expired access entries are purged at startup.
- Permission-denial audit: any 400/403 response whose message is a denial (`ليس لديك صلاحية`, `غير مصرح`, `FORBIDDEN`) writes `audit_log` action `perm_denied` (actor, role, path, status, message), after the request transaction has closed. Audit failures never break the response.

## Known limits
- Local access tokens are deterministic per second (HMAC over payload with `iat`): two logins in the same second yield the same token string, so revoking one revokes both. Real JWTs with `jti` avoid this.
- `session_revoke_all` rejects tokens with `iat` in the same second as the revoke; a re-login in that same second is also rejected until the next second.
- Denial audit relies on message text matching; a new denial string needs adding to `DENY_RE`.

## Remains for the real environment (not done here)
TLS and HSTS at the edge; real JWTs (`jti`, key rotation, short access TTL) and Supabase auth revocation (`auth.admin.signOut`, session tables) instead of this local list; CORS allowlist set at the gateway; rate limiting beyond in-memory; central log shipping and alerting on `perm_denied` bursts; CSP for the HTML pages (this module only covers API JSON); secrets management (the local HMAC secret is hardcoded); penetration test.

## Backlog: catalog 400 fallback matches on PostgREST wording (QA delta note, Dec 2)

The products.image fallback retries when the error status is 400 and the message names
products.image; the e.code === '42703' branch is effectively dead today because the HTTP layer
drops the PostgREST body code when it builds the error. If PostgREST changes the missing-column
message wording, the retry stops firing and a till without the column fails loud instead of
degrading. Hardening option: carry the response body's code field through on the error object so
the retry can key on 42703 itself. Non-blocking; noted in the QA delta review 46a94c6..d01db68.
