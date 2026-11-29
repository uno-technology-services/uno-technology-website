/* core2-session.js: session adapter. The role and perms come from the SERVER after sign-in
   (rpc/role_of and rpc/my_perms with the user's token). Nothing is read from the JWT or storage except the
   access token itself, which is only used as the bearer for those two calls. aal is read from the token
   payload as a DISPLAY HINT only; the RPCs enforce 2-step on their own.
   UnoCoreSession.load({ cfg:{url,key}, getToken:()=>string|null, getEmail:()=>string }) -> Promise
     { state:'ok', role, perms, aal, name } | { state:'signed_out' } | { state:'norole' } | { state:'error', reason }
   Fails closed: any non-200, malformed body, unknown role, or non-array perms is 'error' (the shell shows Home only). */
(function (G) {
  'use strict';
  function rpc(cfg, tok, name) {
    return G.fetch(String(cfg.url).replace(/\/+$/, '') + '/rest/v1/rpc/' + name, {
      method: 'POST', cache: 'no-store', credentials: 'omit',
      headers: { apikey: cfg.key, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: '{}'
    }).then(function (r) { if (r.status === 401 || r.status === 403) { var e = new Error('auth'); e.auth = true; throw e; } if (!r.ok) throw new Error('http ' + r.status); return r.json(); });
  }
  function aalHint(tok) {
    try { var p = JSON.parse(G.atob(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return p.aal === 'aal2' ? 2 : 1; } catch (e) { return 1; }
  }
  function load(o) {
    var tok = null;
    try { tok = o.getToken && o.getToken(); } catch (e) {}
    if (!tok || !o.cfg || !o.cfg.url || !o.cfg.key) return Promise.resolve({ state: 'signed_out' });
    return Promise.all([rpc(o.cfg, tok, 'role_of'), rpc(o.cfg, tok, 'my_perms')]).then(function (a) {
      var role = a[0], perms = a[1];
      if (role == null) return { state: 'norole' };
      var R = G.UnoCoreRegistry;
      if (typeof role !== 'string' || R.ALL.indexOf(role) < 0) return { state: 'error', reason: 'unknown role' };
      if (role !== 'owner' && !Array.isArray(perms)) return { state: 'error', reason: 'perms' };
      var nm = ''; try { nm = String((o.getEmail && o.getEmail()) || '').slice(0, 80); } catch (e) {}
      return { state: 'ok', role: role, perms: Array.isArray(perms) ? perms : null, aal: aalHint(tok), name: nm };
    }).catch(function (e) { return e && e.auth ? { state: 'signed_out' } : { state: 'error', reason: 'network' }; });
  }
  G.UnoCoreSession = { load: load, _aalHint: aalHint };
})(typeof window !== 'undefined' ? window : globalThis);
