/* pos-sync-ui: the "syncing… done, the internet is back" moment (Hossam, Nov 30 + Dec 3).
   Presentation only. It observes UNO_OFFLINE.flush and the queue it already keeps; it never retries,
   never writes and never decides anything about money. Everything it draws comes from uno-motion.css. */
(function () {
  'use strict';
  if (!window.UNO_OFFLINE || !window.UnoMotion) return;
  var host = null, tick = null, hideTimer = null;
  function T(ar, en) { return (document.documentElement.lang === 'en') ? en : ar; }

  function build() {
    if (host && document.body.contains(host)) return host;
    host = document.createElement('div');
    host.id = 'umSync';
    host.className = 'um-sync';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    host.innerHTML =
      '<div class="um-sync-card">' +
        '<div class="um-sync-head"><span class="um-sync-title"></span><span class="um-sync-count num"></span></div>' +
        '<div class="um-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>' +
        '<div class="um-sync-note"></div>' +
      '</div>';
    document.body.appendChild(host);
    return host;
  }

  function pending() {
    try { return (window.UNO_OFFLINE.queue() || []).filter(function (r) { return r.status === 'pending'; }).length; }
    catch (e) { return 0; }
  }
  function failed() {
    try { return (window.UNO_OFFLINE.queue() || []).filter(function (r) { return r.status === 'failed'; }).length; }
    catch (e) { return 0; }
  }

  function open(total) {
    clearTimeout(hideTimer);
    var h = build();
    h.dataset.state = 'busy';
    h.querySelector('.um-sync-title').textContent = T('النت رجع، بنزامن الفواتير', 'Back online, syncing');
    h.querySelector('.um-sync-note').textContent = T('سيب الشاشة مفتوحة لحظة…', 'Keep this screen open a moment…');
    paint(0, total);
    requestAnimationFrame(function () { h.classList.add('is-in'); });
  }
  function paint(done, total) {
    var h = build(), p = total ? Math.min(1, done / total) : 0;
    h.querySelector('.um-progress').setAttribute('aria-valuenow', String(Math.round(p * 100)));
    h.querySelector('.um-progress > i').style.setProperty('--um-v', String(p));
    h.querySelector('.um-sync-count').textContent = total ? done + ' / ' + total : '';
  }
  function finish(ok, bad) {
    var h = build();
    h.dataset.state = 'done';
    h.querySelector('.um-sync-title').textContent = bad
      ? T('خلصنا، وفيه فواتير محتاجة مراجعة', 'Done, some invoices need review')
      : T('خلصنا، كل حاجة اتزامنت', 'Done, everything is synced');
    h.querySelector('.um-sync-note').textContent = bad
      ? T(bad + ' فاتورة لم تتسجل — كلّم المدير', bad + ' invoice(s) were not recorded — tell the manager')
      : T(ok + ' فاتورة اتسجلت في النظام', ok + ' invoice(s) recorded');
    paint(ok + bad, ok + bad);
    hideTimer = setTimeout(close, bad ? 6000 : 2600);
  }
  function close() {
    clearInterval(tick);
    var h = host; if (!h) return;
    h.classList.remove('is-in');
    setTimeout(function () { if (h.parentNode) h.parentNode.removeChild(h); host = null; }, 260);
  }

  var orig = window.UNO_OFFLINE.flush;
  window.UNO_OFFLINE.flush = function () {
    var total = pending();
    if (!total) return orig.apply(window.UNO_OFFLINE, arguments);
    open(total);
    tick = setInterval(function () { paint(total - pending(), total); }, 220);
    var p = orig.apply(window.UNO_OFFLINE, arguments);
    if (!p || !p.then) { clearInterval(tick); close(); return p; }
    return p.then(function (v) { clearInterval(tick); finish(total - failed(), failed()); return v; },
      function (e) { clearInterval(tick); close(); throw e; });
  };

  /* QA hook: render the states without touching the queue */
  window.UNO_SYNC_UI = { preview: function (state, total) {
    if (state === 'done') { open(total || 3); paint(total || 3, total || 3); finish(total || 3, 0); }
    else if (state === 'review') { open(3); paint(2, 3); finish(2, 1); }
    else { open(total || 3); paint(1, total || 3); }
  }, close: close };
})();
