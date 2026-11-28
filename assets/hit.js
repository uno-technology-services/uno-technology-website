/* Internal page-load counter. No cookie, no IP, no user id. Respects Do Not Track. Not loaded on admin, till or blog. */
(function () {
  try {
    if (navigator.doNotTrack === '1' || window.doNotTrack === '1') return;
    var c = window.UNO_CFG, p = location.pathname;
    if (!c || !c.url || /(admin|pos|app|staff)[^/]*\.html/i.test(p)) return;
    var ref = document.referrer || '';
    try { if (ref && new URL(ref).host === location.host) ref = ''; } catch (e) { ref = ''; }
    fetch(c.url + '/rest/v1/rpc/track_hit', { method: 'POST', keepalive: true, headers: { apikey: c.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_path: p, p_ref: ref || null, p_w: window.innerWidth || 1024 }) }).catch(function () {});
  } catch (e) {}
})();
