/* Uno Staff: home extras. Date pill, today stat strip (existing report functions, read only) and the notifications screen behind the bell (existing overview data, read only). */
/* the shop's calendar day (Africa/Cairo, UNO_TZ override): a UTC date shows yesterday's figures
   and dates a document to the day before after midnight. Business dates use this; timestamps stay UTC. */
(function(g){ if (g.SHOPDAY) return; g.SHOPDAY = function (v) { return new Date(v === undefined ? Date.now() : v)
  .toLocaleDateString('en-CA', { timeZone: g.UNO_TZ || 'Africa/Cairo' }); }; })(typeof window !== 'undefined' ? window : globalThis);
(function () {
  'use strict';
  var S = window.UNO_SA; if (!S) return;
  var T = S.T, esc = S.esc;
  function n(v) { return Number(v || 0).toLocaleString(S.lang() === 'en' ? 'en-US' : 'ar-EG-u-nu-latn', { maximumFractionDigits: 0 }); }
  function today() { try { return new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }); } catch (e) { return SHOPDAY(new Date()); } }
  function dateLabel() { try { return new Date().toLocaleDateString(S.lang() === 'en' ? 'en-GB' : 'ar-EG', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' }); } catch (e) { return today(); } }
  var CUR = function () { return T(['ج.م', 'EGP']); };

  /* ---- notification items from mgr_overview (existing data) ---- */
  function items(o) {
    var a = [];
    if (o.stock) {
      if (o.stock.out > 0) a.push({ k: 'stock-out', sev: 'bad', c: o.stock.out, t: T(['أصناف نافدة', 'Items out of stock']), d: (o.stock.items || []).filter(function (i) { return Number(i.qty) <= 0; }).slice(0, 3).map(function (i) { return i.name; }).join('، '), h: 'erp.html' });
      if (o.stock.low > 0) a.push({ k: 'stock-low', sev: 'warn', c: o.stock.low, t: T(['مخزون منخفض', 'Low stock']), d: (o.stock.items || []).filter(function (i) { return Number(i.qty) > 0; }).slice(0, 3).map(function (i) { return i.name; }).join('، '), h: 'erp.html' });
    }
    if (o.offline) {
      if (o.offline.failed > 0) a.push({ k: 'off-failed', sev: 'bad', c: o.offline.failed, t: T(['مبيعات أوفلاين فشلت', 'Offline sales failed']), d: '', h: '#offline' });
      if (o.offline.pending > 0) a.push({ k: 'off-pend', sev: 'warn', c: o.offline.pending, t: T(['مبيعات أوفلاين بانتظار المزامنة', 'Offline sales waiting to sync']), d: '', h: '#offline' });
    }
    if (o.jobs) {
      if (o.jobs.unassigned > 0) a.push({ k: 'job-un', sev: 'warn', c: o.jobs.unassigned, t: T(['مهام غير معيّنة', 'Unassigned jobs']), d: '', h: '#jobs' });
      if (o.jobs.pending_approval > 0) a.push({ k: 'job-ap', sev: 'warn', c: o.jobs.pending_approval, t: T(['مهام بانتظار الاعتماد', 'Jobs waiting for approval']), d: '', h: '#jobs' });
      (o.jobs.urgent || []).slice(0, 3).forEach(function (j) { a.push({ k: 'job-' + j.job_no, sev: 'bad', c: 0, t: T(['مهمة عالية الأولوية', 'High priority job']), d: (j.job_no || '') + ' ' + (j.title || ''), h: '#jobs' }); });
    }
    if (o.leads && o.leads.follow_due > 0) a.push({ k: 'lead-due', sev: 'info', c: o.leads.follow_due, t: T(['متابعات عملاء مستحقة', 'Customer follow-ups due']), d: '', h: '#crm' });
    return a;
  }
  function sig(it) { return it.k + ':' + it.c + ':' + it.d; }
  function seen() { try { return JSON.parse(localStorage.getItem('uno_sa_seen') || '[]'); } catch (e) { return []; } }
  function split(list) { var s = seen(); return { fresh: list.filter(function (i) { return s.indexOf(sig(i)) < 0; }), old: list.filter(function (i) { return s.indexOf(sig(i)) >= 0; }) }; }
  function row(i) {
    return '<a class="nrow ' + i.sev + '" href="' + i.h + '"><i class="nd"></i><div><b>' + i.t + (i.c ? ' · ' + n(i.c) : '') + '</b>' + (i.d ? '<small>' + esc(i.d) + '</small>' : '') + '</div><span class="chev" aria-hidden="true">›</span></a>';
  }

  S.notif = function () {
    S.applyTheme();
    S.app.innerHTML = '<div class="wrap">' + S.shellTop() + '<div class="bar"><button class="sm" id="bk">' + T(['رجوع', 'Back']) + '</button><h1>' + T(['الإشعارات', 'Notifications']) + '</h1></div><div class="empty">' + T(['جارٍ التحميل...', 'Loading...']) + '</div></div>';
    S.wire(); document.getElementById('bk').onclick = S.home;
    S.api('POST', 'rpc/mgr_overview', {}).then(function (o) {
      var all = items(o), g = split(all), h = '';
      if (!all.length) h = '<div class="empty">' + T(['لا توجد إشعارات الآن.', 'Nothing to report right now.']) + '</div>';
      else {
        if (g.fresh.length) h += '<h2 class="sec">' + T(['جديد', 'New']) + '</h2><div class="panel nl">' + g.fresh.map(row).join('') + '</div>';
        if (g.old.length) h += '<h2 class="sec">' + T(['سابقًا', 'Earlier']) + '</h2><div class="panel nl">' + g.old.map(row).join('') + '</div>';
        h += '<p class="note">' + T(['الإشعارات تُحسب من بيانات المخزون والمهام والمبيعات الحالية. "جديد" يعني لم تشاهده في زيارتك السابقة.', 'Notifications come from current stock, job and sales data. "New" means you have not seen it on your last visit.']) + '</p>';
      }
      document.querySelector('.wrap .empty').outerHTML = h;
      try { localStorage.setItem('uno_sa_seen', JSON.stringify(all.map(sig))); } catch (e) {}
    }).catch(function (e) {
      /* QA 1: a role that is not allowed to read the overview (support, for example) gets an empty state, not an error. A real failure keeps the error text. */
      var el = document.querySelector('.wrap .empty');
      /* permission refusal = HTTP 401/403, SQL code 42501, or the database's own refusal message of mgr_overview (raised as a plain exception, so it has no special code) */
      var denied = e && (e.status === 401 || e.status === 403 || e.code === '42501' || String(e.message || '').trim() === 'غير مصرح');
      if (denied) el.textContent = T(['لا توجد إشعارات لدورك.', 'No notifications for your role.']);
      else el.textContent = T(['تعذر التحميل', 'Could not load']);
    });
  };

  /* ---- home: bell badge and stat strip ---- */
  S.homeExtras = function (can) {
    var dp = document.getElementById('hdate'); if (dp) dp.textContent = dateLabel();
    var bell = document.getElementById('hbell');
    if (bell) {
      S.api('POST', 'rpc/mgr_overview', {}).then(function (o) {
        var f = split(items(o)).fresh.length; if (f > 0) { var b = document.createElement('i'); b.className = 'bdg'; b.textContent = f > 9 ? '9+' : f; bell.appendChild(b); }
      }).catch(function () {});
    }
    var box = document.getElementById('hstrip'); if (!box) return;
    var d = today();
    Promise.all([
      S.api('POST', 'rpc/rpt_overview', { p: { from: d, to: d } }),
      S.api('POST', 'rpc/rpt_pos_cash', { p: { from: d, to: d } }).catch(function () { return null; })
    ]).then(function (r) {
      var o = r[0], c = r[1], cash = null;
      if (c && c.shifts) { var open = c.shifts.filter(function (s) { return !s.closed_at; }); if (open.length) cash = open.reduce(function (a, s) { return a + Number(s.expected || 0); }, 0); }
      box.innerHTML = '<div><small>' + T(['مبيعات اليوم', 'Sales today']) + '</small><b dir="ltr">' + n(o.net_sales != null ? o.net_sales : o.sales_total) + '</b><em>' + CUR() + '</em></div>' +
        '<div><small>' + T(['الفواتير', 'Orders']) + '</small><b>' + n(o.invoices) + '</b></div>' +
        '<div><small>' + T(['نقدية الدرج', 'Drawer cash']) + '</small><b dir="ltr">' + (cash == null ? '—' : n(cash)) + '</b><em>' + (cash == null ? T(['لا وردية مفتوحة', 'No open shift']) : CUR()) + '</em></div>';
      box.hidden = false;
    }).catch(function () { /* role without analytics: strip stays hidden */ });
  };

  /* ---- first-run onboarding carousel (once per device) ---- */
  var SL = [
    { ic: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M8 15h2M12 15h2"/>', t: ['ابدأ البيع بسرعة', 'Start a sale fast'], d: ['الزر البرتقالي في المنتصف يفتح الكاشير مباشرة.', 'The orange button in the middle opens the till.'] },
    { ic: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>', t: ['يومك في نظرة', 'Your day at a glance'], d: ['مبيعات اليوم والفواتير ونقدية الدرج أعلى الشاشة الرئيسية.', 'Sales, orders and drawer cash sit at the top of Home.'] },
    { ic: '<path d="M6 9a6 6 0 1112 0c0 5 2 6 2 6H4s2-1 2-6z"/><path d="M10 19a2 2 0 004 0"/>', t: ['الإشعارات', 'Alerts'], d: ['الجرس يوضح المخزون المنخفض والمهام التي تحتاج انتباهك.', 'The bell shows low stock and jobs that need attention.'] }
  ];
  S.onboard = function () {
    try { if (localStorage.getItem('uno_sa_onb')) return; } catch (e) { return; }
    var i = 0, o = document.createElement('div'); document.body.appendChild(o); o.className = 'onb'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true');
    function done() { try { localStorage.setItem('uno_sa_onb', '1'); } catch (e) {} o.remove(); }
    function draw() {
      var s = SL[i], last = i === SL.length - 1;
      o.innerHTML = '<button class="onb-skip" id="onb-s">' + T(['تخطي', 'Skip']) + '</button><div class="onb-b"><div class="onb-ic">' + (i === 0 ? '<img class="onb-robot" src="assets/robot-uno-3d.webp" alt="" width="120" height="120">' : '<svg viewBox="0 0 24 24">' + s.ic + '</svg>') + '</div><h2>' + T(s.t) + '</h2><p>' + T(s.d) + '</p></div>' +
        '<div class="onb-f"><div class="onb-dots">' + SL.map(function (_, k) { return '<i' + (k === i ? ' class="on"' : '') + '></i>'; }).join('') + '</div><button class="btn" id="onb-n">' + T(last ? ['ابدأ', 'Get started'] : ['التالي', 'Next']) + '</button></div>';
      document.getElementById('onb-s').onclick = done;
      document.getElementById('onb-n').onclick = function () { if (last) done(); else { i++; draw(); } };
    }
    draw();
  };
  var hx = S.homeExtras; S.homeExtras = function (can) { try { hx(can); } catch (e) {} try { S.onboard(); } catch (e) {} };
})();
