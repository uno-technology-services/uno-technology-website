'use strict';
/* UNO local rollout hardening. Everything is gated by UNO_HARDEN=1; with the flag unset install() returns inert
   no-ops and touches nothing (no tables, no headers, no RPCs). LOCAL ONLY, see docs/hardening.md. */
const crypto = require('crypto');

const DENY_RE = /ليس لديك صلاحية|غير مصرح|FORBIDDEN/;
const AR = {
  origin: 'المصدر غير مسموح به',
  revoked: 'تم إلغاء هذه الجلسة، سجّل الدخول من جديد',
  noToken: 'لا يوجد رمز لإلغائه',
  notYours: 'هذا الرمز لا يخص حسابك',
  perm: 'ليس لديك صلاحية'
};
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const enabled = (env) => (env || process.env).UNO_HARDEN === '1';

function jwtPayload(t) {
  try { const p = String(t).split('.')[1]; return p ? JSON.parse(Buffer.from(p, 'base64url').toString()) : null; } catch (e) { return null; }
}
function bearer(req) { const m = /^Bearer (.+)$/.exec((req.headers && req.headers.authorization) || ''); return m ? m[1] : null; }

function install(deps) {
  const env = (deps && deps.env) || process.env;
  if (!enabled(env)) return { enabled: false, onRequest: () => null, headersFor: () => ({}), rpcs: {} };
  const { db, uuid, nn, raise, hasPerm, audit } = deps;
  const origins = String(env.UNO_ALLOW_ORIGINS || '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
  const nowS = () => Math.floor(Date.now() / 1000);

  db.exec(`CREATE TABLE IF NOT EXISTS hardening_revoked(
    kind TEXT NOT NULL, key_hash TEXT NOT NULL, user_id TEXT, exp INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), PRIMARY KEY(kind,key_hash));
    CREATE TABLE IF NOT EXISTS hardening_user_nb(user_id TEXT PRIMARY KEY, not_before INTEGER NOT NULL);`);
  const purge = () => db.prepare("delete from hardening_revoked where kind='access' and exp<?").run(nowS());
  purge();

  const originOk = (req) => {
    const o = req.headers && req.headers.origin;
    if (!o) return true;
    if (!origins.length) return true;
    const clean = o.replace(/\/$/, '');
    if (origins.includes(clean)) return true;
    try { return new URL(o).host === req.headers.host; } catch (e) { return false; }
  };
  const corsHeaders = (req) => {
    const o = req.headers && req.headers.origin;
    if (!origins.length) return { 'Access-Control-Allow-Origin': '*' };
    if (!o) return {};
    return { 'Access-Control-Allow-Origin': o.replace(/\/$/, ''), Vary: 'Origin' };
  };
  const secHeaders = (req) => {
    const h = {
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      'Cache-Control': 'no-store'
    };
    if (String((req.headers && req.headers['x-forwarded-proto']) || '') === 'https')
      h['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
    return h;
  };

  function isRevoked(tok) {
    const p = jwtPayload(tok);
    if (db.prepare("select 1 from hardening_revoked where kind='access' and key_hash=?").get(sha(tok))) return true;
    if (p && p.sub) {
      const nb = db.prepare('select not_before from hardening_user_nb where user_id=?').get(p.sub);
      if (nb && Number(p.iat || 0) <= nb.not_before) return true;
    }
    return false;
  }
  function ctxFromReq(req) {
    const p = jwtPayload(bearer(req));
    if (!p || !p.sub) return null;
    const role = (db.prepare('select role from admin_roles where user_id=?').get(p.sub) || {}).role || null;
    return { uid: p.sub, role };
  }

  function onRequest(req) {
    const base = Object.assign({}, secHeaders(req));
    if (!originOk(req)) {
      return { status: 403, body: { message: AR.origin }, headers: base };
    }
    if (req.method === 'OPTIONS') {
      return { status: 200, body: {}, headers: Object.assign(base, corsHeaders(req), {
        'Access-Control-Allow-Headers': 'apikey,authorization,content-type,prefer',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Max-Age': '600' }) };
    }
    const tok = bearer(req);
    if (tok && isRevoked(tok)) {
      try { audit(ctxFromReq(req), 'revoked_token_used', 'request', (req.url || '').split('?')[0], {}); } catch (e) {}
      return { status: 401, body: { message: AR.revoked }, headers: Object.assign(base, corsHeaders(req)) };
    }
    return null;
  }

  /* Wraps res.end once so a permission-denied response is audited after the request's transaction is closed. */
  function headersFor(req, res) {
    res = res || {}; req = req || res.req || { headers: {} };
    if (res && typeof res.end === 'function' && !res.__unoHard) {
      res.__unoHard = true;
      const end = res.end.bind(res);
      res.end = function (chunk, ...rest) {
        try {
          const st = res.statusCode;
          if ((st === 400 || st === 403) && chunk) {
            const m = JSON.parse(String(chunk)).message || '';
            if (st === 403 || DENY_RE.test(m)) {
              audit(ctxFromReq(req), 'perm_denied', 'request', (req.url || '').split('?')[0], { status: st, message: String(m).slice(0, 200), method: req.method });
            }
          }
        } catch (e) { /* auditing must never break a response */ }
        return end(chunk, ...rest);
      };
    }
    return Object.assign({}, secHeaders(req), corsHeaders(req));
  }

  const rpcs = {
    /* p: { access_token?, refresh_token? } revoke own tokens */
    session_revoke(ctx, p) {
      p = p || {}; let n = 0;
      const at = nn(p.access_token), rt = nn(p.refresh_token);
      if (!at && !rt) raise(AR.noToken);
      if (at) {
        const pl = jwtPayload(at);
        if (!pl || pl.sub !== ctx.uid) raise(AR.notYours);
        db.prepare("insert or ignore into hardening_revoked(kind,key_hash,user_id,exp) values('access',?,?,?)").run(sha(at), ctx.uid, Number(pl.exp) || nowS() + 3600); n++;
      }
      if (rt) {
        const s = db.prepare('select user_id from sessions where refresh_token=?').get(rt);
        if (s && s.user_id !== ctx.uid) raise(AR.notYours);
        db.prepare("insert or ignore into hardening_revoked(kind,key_hash,user_id,exp) values('refresh',?,?,?)").run(sha(rt), ctx.uid, 0);
        db.prepare('delete from sessions where refresh_token=?').run(rt); n++;
      }
      audit(ctx, 'session_revoke', 'user', ctx.uid, { count: n });
      return { revoked: n };
    },
    /* p: { user_id? } own account, or any account with core perm. Kills all refresh tokens and every access token issued so far. */
    session_revoke_all(ctx, p) {
      p = p || {};
      const uid = nn(p.user_id) || ctx.uid;
      if (uid !== ctx.uid && !hasPerm(ctx, 'core')) raise(AR.perm);
      db.prepare('delete from sessions where user_id=?').run(uid);
      db.prepare('insert into hardening_user_nb(user_id,not_before) values(?,?) on conflict(user_id) do update set not_before=excluded.not_before').run(uid, nowS());
      audit(ctx, 'session_revoke_all', 'user', uid, {});
      return { revoked_all: true, user_id: uid };
    },
    /* core only: list revocation entries (hashes only, never tokens) */
    session_revocations_list(ctx) {
      if (!hasPerm(ctx, 'core')) raise(AR.perm);
      return {
        tokens: db.prepare('select kind,user_id,exp,created_at from hardening_revoked order by created_at desc limit 200').all(),
        users: db.prepare('select user_id,not_before from hardening_user_nb').all()
      };
    }
  };

  return { enabled: true, onRequest, headersFor, rpcs, _isRevoked: isRevoked };
}

module.exports = install;
module.exports.install = install;
