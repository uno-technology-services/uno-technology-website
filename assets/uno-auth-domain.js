/* Uno auth domain v1: loads the owner-controlled staff email domain. Cached in localStorage, safe default if the call fails. */
(function (G) {
  var K = 'uno-auth-domain', OK = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
  try { var c = G.localStorage.getItem(K); if (c && OK.test(c)) G.UNO_AUTH_DOMAIN = c; } catch (e) {}
  var C = G.UNO_CFG; if (!C || !G.fetch) return;
  var ctl = G.AbortController ? new AbortController() : null, t = setTimeout(function () { if (ctl) ctl.abort(); }, 4000);
  fetch(C.url + '/rest/v1/rpc/auth_email_domain_get', { method: 'POST', headers: { apikey: C.key, Authorization: 'Bearer ' + C.key, 'Content-Type': 'application/json' }, body: '{}', signal: ctl ? ctl.signal : undefined })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      clearTimeout(t);
      d = typeof d === 'string' ? d.trim().toLowerCase() : '';
      if (!OK.test(d)) return;
      G.UNO_AUTH_DOMAIN = d;
      try { G.localStorage.setItem(K, d); } catch (e) {}
      try { G.dispatchEvent(new Event('uno-auth-domain')); } catch (e) {}
    }).catch(function () { clearTimeout(t); });
})(window);
