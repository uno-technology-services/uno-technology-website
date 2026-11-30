/* Held offline sales: manager screen. Uses only the existing 0216 RPCs; the server enforces who may use them (core). */
(function () {
  'use strict';
  var C = window.UNO_CFG, CL = window.CLOUD, $app = document.getElementById('app');
  var LANG = document.documentElement.lang === 'en' ? 'en' : 'ar'; /* from the host shell attribute; the toggle below is in-memory only */
  var THEME = document.documentElement.getAttribute('data-theme') || (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  var ST = { tab: 'held', list: [], dash: null, busy: false };
  var T = {
    title: ['فواتير أوفلاين معلّقة', 'Held offline sales'], sub: ['مراجعة المدير', 'Manager review'], out: ['خروج', 'Sign out'],
    login: ['تسجيل الدخول', 'Sign in'], email: ['البريد الإلكتروني', 'Email'], pw: ['كلمة المرور', 'Password'], go: ['دخول', 'Sign in'],
    held: ['معلّقة', 'Held'], posted: ['تم تسجيلها', 'Posted'], voided: ['ملغاة', 'Voided'],
    k_n: ['عدد المعلّقة', 'Held sales'], k_t: ['إجمالي المبلغ', 'Total amount'], k_o: ['أقدم واحدة', 'Oldest'], k_s: ['ورديات مقفولة بسببها', 'Shifts blocked'],
    none: ['لا توجد فواتير في هذه القائمة', 'Nothing in this list'], load: ['جارٍ التحميل...', 'Loading...'],
    perm: ['هذه الشاشة للمالك أو الأدمن فقط.', 'This screen is for the owner or admin only.'], back: ['رجوع', 'Back'], refresh: ['تحديث', 'Refresh'],
    r_stock: ['المخزون غير كافٍ', 'Not enough stock'], r_price: ['السعر اختلف', 'Price changed'], r_shift: ['لا توجد وردية', 'No open shift'], r_discount: ['خصم فوق الحد', 'Discount over limit'],
    r_serial: ['سيريال', 'Serial'], r_credit: ['حد الائتمان', 'Credit limit'], r_stale: ['قديمة (أكثر من 72 ساعة)', 'Old (over 72 hours)'], r_other: ['سبب آخر', 'Other reason'],
    dev: ['الجهاز', 'Device'], rec: ['وصلت', 'Received'], att: ['محاولات', 'Attempts'], skew: ['فرق ساعة الجهاز', 'Device clock gap'],
    lines: ['الأصناف', 'Items'], qty: ['الكمية', 'Qty'], sent: ['السعر المرسل', 'Price sent'], srv: ['سعر السيستم', 'System price'], dif: ['الفرق', 'Difference'], ld: ['خصم السطر', 'Line discount'],
    inv_d: ['خصم الفاتورة', 'Invoice discount'], cust: ['العميل', 'Customer'], unread: ['لا يمكن قراءة هذه الفاتورة. يمكن إلغاؤها فقط.', 'This sale cannot be read. It can only be voided.'],
    need_shift: ['لإعادة المحاولة لازم تكون عندك وردية مفتوحة.', 'You need your own open shift to retry.'],
    unreadable_line: ['سطر غير مقروء', 'Unreadable line'], retry: ['إعادة المحاولة', 'Retry'], void: ['إلغاء الفاتورة', 'Void'],
    c_t: ['تأكيد التسجيل', 'Confirm posting'], c_b: ['راجع الفروقات والخصم. سيتم تسجيل الفاتورة بهذه البيانات.', 'Check the price differences and discount. The sale will be posted as shown.'], c_go: ['سجّل الفاتورة', 'Post the sale'], mismatch: ['تغيّر المبلغ المتوقع. راجع الفاتورة من جديد.', 'The amount changed. Review the sale again.'], need_login: ['سجّل الدخول من التطبيق أولًا ثم افتح هذه الصفحة.', 'Sign in from the main app first, then open this page.'], c_fin: ['سيُسجَّل بإجمالي', 'Will post as'], c_list: ['إجمالي أسعار القائمة', 'List price total'], c_cash: ['الكاشير', 'Cashier'], cancel: ['إلغاء', 'Cancel'],
    v_t: ['إلغاء الفاتورة المعلّقة', 'Void this held sale'], v_b: ['اختر السبب. لا يمكن التراجع.', 'Choose a reason. This cannot be undone.'], v_c: ['السبب', 'Reason'], v_go: ['ألغِ الفاتورة', 'Void the sale'],
    vc_duplicate: ['مكررة', 'Duplicate'], vc_customer_left: ['العميل مشي', 'Customer left'], vc_test: ['تجربة', 'Test'], vc_recorded_elsewhere: ['اتسجلت في مكان آخر', 'Recorded elsewhere'], vc_manager_decision: ['قرار المدير', 'Manager decision'],
    done: ['تم تسجيل الفاتورة', 'Sale posted'], still: ['ما اتسجلتش. الفاتورة لسه معلّقة', 'Not posted. The sale is still held'], voided_ok: ['تم إلغاء الفاتورة', 'Sale voided'],
    err: ['حدث خطأ. حاول مرة أخرى.', 'Something went wrong. Try again.'], net: ['لا يوجد اتصال بالخادم.', 'No connection to the server.'],
    ui_shift: ['افتح ورديتك أولًا ثم أعد المحاولة', 'Open your own shift first, then retry']
  };
  function t(k) { var v = T[k]; return v ? v[LANG === 'en' ? 1 : 0] : k; }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function num(x) { var n = Number(x); return isFinite(n) ? n : 0; }
  var EMBED = /[?&]embed=1(&|$)/.test(location.search);
  var LRI = '\u2066', PDI = '\u2069';
  function iso(x) { return LRI + x + PDI; }   /* isolates a number/date/money run inside RTL text */
  function fix2(x) { var n = num(x), neg = n < 0; var a = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return (neg ? '-' : '') + a; }   /* Latin digits with thousands grouping, any UI language */
  function money(x) { if (x == null) return '-'; return iso(LANG === 'en' ? 'EGP ' + fix2(x) : fix2(x) + ' \u062c.\u0645'); }   /* the only place the currency is written */
  function cnt(x) { return String(Math.round(num(x))); }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function whenRaw(s) { if (!s) return '-'; var d = new Date(s); if (isNaN(d)) return '-'; return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); }
  function when(s) { var r = whenRaw(s); return r === '-' ? r : iso(r); }
  function numEl(tag, cls, txt) { return el(tag, 'num' + (cls ? ' ' + cls : ''), txt); }
  function hostSync() {   /* embedded: language and theme come from the host UNO shell (same origin); standalone keeps its own in-memory toggles */
    if (!EMBED) return false;
    try { var hd = window.parent.document.documentElement; LANG = hd.lang === 'en' ? 'en' : 'ar'; THEME = hd.getAttribute('data-theme') || THEME; return true; } catch (e) { return false; }
  }
  function apply() {
    var h = document.documentElement; h.lang = LANG; h.dir = LANG === 'en' ? 'ltr' : 'rtl'; h.setAttribute('data-theme', THEME);
    document.querySelectorAll('[data-i]').forEach(function (n) { n.textContent = t(n.getAttribute('data-i')); });
    document.title = t('title'); document.getElementById('bLang').textContent = LANG === 'en' ? 'عربي' : 'EN';
  }
  function toast(m) { var n = document.getElementById('toast'); n.textContent = m; n.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(function () { n.hidden = true; }, 3800); }
  function rpc(name, args) {
    return CL.token().then(function (tok) {
      return fetch(C.url + '/rest/v1/rpc/' + name, { method: 'POST', headers: { apikey: C.key, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) })
        .then(function (r) { return r.text().then(function (x) { var d = null; try { d = x ? JSON.parse(x) : null; } catch (e) { d = x; } if (!r.ok) { var e = new Error((d && (d.message || d.msg)) || ('HTTP ' + r.status)); e.status = r.status; throw e; } return d; }); }, function () { var e = new Error('network'); e.net = true; throw e; });
    });
  }
  function errMsg(e) { if (e && e.net) return t('net'); if (e && /PERM:|permission denied/i.test(e.message || '')) return t('perm'); return t('err'); }
  function clear() { while ($app.firstChild) $app.removeChild($app.firstChild); }
  function closeDlg() { var d = document.getElementById('dlg'); d.hidden = true; var b = document.getElementById('dlgB'); while (b.firstChild) b.removeChild(b.firstChild); if (closeDlg.ret) { try { closeDlg.ret.focus(); } catch (e) {} } }
  function openDlg(build) { var d = document.getElementById('dlg'), b = document.getElementById('dlgB'); closeDlg.ret = document.activeElement; while (b.firstChild) b.removeChild(b.firstChild); build(b); d.hidden = false; var f = b.querySelector('button,select,input'); if (f) f.focus(); }
  document.getElementById('dlg').addEventListener('click', function (e) { if (e.target === this) closeDlg(); });
  document.addEventListener('keydown', function (e) {
    var dl = document.getElementById('dlg'); if (dl.hidden) return;
    if (e.key === 'Escape') { closeDlg(); return; }
    if (e.key === 'Tab') { var f = dl.querySelectorAll('button,select,input,[href]'); if (!f.length) return; var a = f[0], z = f[f.length - 1];
      if (!dl.contains(document.activeElement)) { a.focus(); e.preventDefault(); } else if (e.shiftKey && document.activeElement === a) { z.focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === z) { a.focus(); e.preventDefault(); } }
  });

  function viewLogin(msg) {
    clear(); document.getElementById('bOut').hidden = true;
    var c = el('form', 'card'); c.appendChild(el('h2', '', t('login')));
    if (msg) c.appendChild(el('div', 'msg er', msg));
    var l1 = el('label', 'f', t('email')), i1 = el('input'); i1.type = 'email'; i1.autocomplete = 'username'; i1.required = true; l1.appendChild(i1);
    var l2 = el('label', 'f', t('pw')), i2 = el('input'); i2.type = 'password'; i2.autocomplete = 'current-password'; i2.required = true; l2.appendChild(i2);
    var b = el('button', 'hbtn p', t('go')); b.type = 'submit'; b.className += ' full';
    c.appendChild(l1); c.appendChild(l2); c.appendChild(b);
    c.addEventListener('submit', function (e) { e.preventDefault(); b.disabled = true; CL.login(i1.value.trim(), i2.value).then(function () { start(); }).catch(function () { viewLogin(t('err')); }); });
    $app.appendChild(c); i1.focus();
  }
  function load() {
    clear(); $app.appendChild(el('div', 'empty', t('load')));
    return Promise.all([rpc('pos_offline_dashboard'), rpc('pos_offline_hold_list', { p_status: ST.tab })]).then(function (r) { ST.dash = (r[0] && r[0][0]) || { held_count: 0, held_total: 0, blocked_shifts: 0 }; ST.list = r[1] || []; viewList(); })
      .catch(function (e) { clear(); if (/PERM:/.test(e.message || '')) { $app.appendChild(el('div', 'msg er', t('perm'))); } else if (e.status === 401 || /JWT|not logged/i.test(e.message || '')) { viewLogin(); return; } else { $app.appendChild(el('div', 'msg er', errMsg(e))); } var b = el('button', 'hbtn', t('refresh')); b.type = 'button'; b.addEventListener('click', load); $app.appendChild(b); });
  }
  function viewList() {
    clear(); var d = ST.dash;
    var k = el('div', 'kpis');
    [['k_n', cnt(d.held_count)], ['k_t', money(d.held_total)], ['k_o', d.oldest_received_at ? whenRaw(d.oldest_received_at) : '-'], ['k_s', cnt(d.blocked_shifts)]].forEach(function (x, i) { var q = el('div', 'kpi' + (i === 3 && num(d.blocked_shifts) > 0 ? ' warn' : '')); var sm = el('small', '', (i === 3 && num(d.blocked_shifts) > 0 ? '\u26A0 ' : '') + t(x[0])); q.appendChild(sm); q.appendChild(numEl('b', i === 2 ? 'sm2' : '', String(x[1]))); k.appendChild(q); });
    $app.appendChild(k);
    var tabs = el('div', 'tabs'); tabs.setAttribute('role', 'tablist');
    ['held', 'posted', 'voided'].forEach(function (s) { var b = el('button', 'tab', t(s)); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', s === ST.tab ? 'true' : 'false'); b.addEventListener('click', function () { ST.tab = s; load(); }); tabs.appendChild(b); });
    $app.appendChild(tabs);
    if (!ST.list.length) $app.appendChild(el('div', 'empty', t('none')));
    ST.list.forEach(function (h) {
      var b = el('button', 'row'); b.type = 'button';
      var l = el('span', 'l'); var ch = el('span', 'hchip' + (ST.tab === 'posted' ? ' ok' : ST.tab === 'voided' ? ' er' : ''), ST.tab === 'held' ? t('r_' + h.reason) : t(ST.tab));
      l.appendChild(ch); l.appendChild(el('span', 'm', when(h.received_at) + (h.device_id ? ' · ' + iso(h.device_id) : '')));
      b.appendChild(l); b.appendChild(numEl('span', 't', money(h.total)));
      b.addEventListener('click', function () { viewDetail(h.id); }); $app.appendChild(b);
    });
    var rb = el('button', 'hbtn', t('refresh')); rb.type = 'button'; rb.addEventListener('click', load); $app.appendChild(rb);
  }
  function itemsBox(items) {
    var box = el('div', 'card'); box.appendChild(el('b', '', t('lines')));
    (items || []).forEach(function (x) {
      var r = el('div', 'it');
      if (x.unreadable) { r.appendChild(el('span', 'n', '#' + iso(x.line) + ' ' + t('unreadable_line'))); box.appendChild(r); return; }
      r.appendChild(el('span', 'n', x.name || '-')); r.appendChild(el('span', '', t('qty') + ' ' + iso(num(x.qty))));
      var s = t('sent') + ' ' + money(x.unit_price_sent); if (x.server_price != null) s += ' · ' + t('srv') + ' ' + money(x.server_price);
      var sp = el('span', 's', s);
      if (num(x.difference) !== 0 && x.difference != null) { var d = el('span', 'df', ' · ' + t('dif') + ' ' + money(x.difference)); sp.appendChild(d); }
      if (num(x.line_discount) > 0) { var ld = el('span', 'df', ' · ' + t('ld') + ' ' + money(x.line_discount)); sp.appendChild(ld); }
      r.appendChild(sp); box.appendChild(r);
    });
    return box;
  }
  function viewDetail(id) {
    clear(); $app.appendChild(el('div', 'empty', t('load')));
    rpc('pos_offline_hold_detail', { p_id: id }).then(function (d) {
      clear();
      var bk = el('button', 'hbtn', t('back')); bk.type = 'button'; bk.addEventListener('click', load); bk.className += ' mb'; $app.appendChild(bk);
      var c = el('div', 'card'); c.appendChild(el('span', 'hchip' + (d.status === 'posted' ? ' ok' : d.status === 'voided' ? ' er' : ''), d.status === 'held' ? t('r_' + d.reason) : t(d.status)));
      c.appendChild(numEl('div', 'big', money(d.total))); 
      [['rec', when(d.received_at)], ['att', iso(cnt(d.attempts))], ['skew', d.skew_seconds != null ? iso(Math.round(num(d.skew_seconds) / 60)) + ' min' : '-']].forEach(function (p) { c.appendChild(el('div', 'hsub', t(p[0]) + ': ' + p[1])); });
      if (d.customer_name) c.appendChild(el('div', 'hsub', t('cust') + ': ' + d.customer_name));
      if (num(d.invoice_discount) > 0) c.appendChild(el('div', 'hsub', t('inv_d') + ': ' + money(d.invoice_discount)));
      $app.appendChild(c); $app.appendChild(itemsBox(d.items));
      if (d.void_only) $app.appendChild(el('div', 'msg er', t('unread')));
      if (d.status === 'held') {
        if (!d.void_only) $app.appendChild(el('div', 'msg', t('need_shift')));
        var a = el('div', 'acts');
        if (!d.void_only) { var rb = el('button', 'hbtn p', t('retry')); rb.type = 'button'; rb.addEventListener('click', function () { doRetry(d, rb); }); a.appendChild(rb); }
        var vb = el('button', 'hbtn d', t('void')); vb.type = 'button'; vb.addEventListener('click', function () { doVoid(d); }); a.appendChild(vb);
        $app.appendChild(a);
      }
    }).catch(function (e) { clear(); $app.appendChild(el('div', 'msg er', errMsg(e))); var b = el('button', 'hbtn', t('back')); b.type = 'button'; b.addEventListener('click', load); $app.appendChild(b); });
  }
  function afterRetry(r) {
    if (r && r.ok && r.number) { toast(t('done') + ' ' + r.number); load(); return; }
    var m = t('still'); if (r && r.reason) m += ' (' + t('r_' + r.reason) + ')'; if (r && r.reason === 'shift') m += '. ' + t('ui_shift');
    toast(m); viewDetail(ST.cur);
  }
  function doRetry(d, btn) {
    ST.cur = d.id; btn.disabled = true;
    rpc('pos_offline_hold_retry', { p_id: d.id, p_confirm: false }).then(function (r) {
      btn.disabled = false;
      if (r && r.needs_confirm && r.expected_total == null) { toast(t('err')); return; }   /* an older server without the check: never confirm blind */
      if (r && r.needs_confirm) {
        openDlg(function (b) {
          b.appendChild(el('h3', '', t('c_t'))); b.appendChild(el('p', '', t('c_b')));
          var list = 0, okl = true; (r.items || []).forEach(function (x) { if (x.unreadable || x.server_price == null) okl = false; else list += num(x.qty) * num(x.server_price); });   /* list total is shown for information only */
          var final = r.expected_total;   /* the server's number, sent back verbatim on confirm; the client never computes it */
          var fin = el('div', 'card fin'); fin.appendChild(el('div', '', t('c_fin') + ': ')); fin.lastChild.appendChild(numEl('b', 'big', money(final)));
          if (okl) { fin.appendChild(el('div', 'hsub', t('c_list') + ': ' + money(list))); }
          if (num(d.invoice_discount) > 0) fin.appendChild(el('div', 'hsub', t('inv_d') + ': ' + money(d.invoice_discount)));
          fin.appendChild(el('div', 'hsub', t('c_cash') + ': ' + (d.cashier_name || iso(String(d.cashier_id || '-').slice(0, 8)))));
          b.appendChild(fin); b.appendChild(itemsBox(r.items));
          var a = el('div', 'acts'), go = el('button', 'hbtn p', t('c_go')), no = el('button', 'hbtn', t('cancel')); go.type = no.type = 'button';
          no.addEventListener('click', closeDlg);
          go.addEventListener('click', function () { go.disabled = true; rpc('pos_offline_hold_retry', { p_id: d.id, p_confirm: true, p_expected_total: final }).then(function (r2) { closeDlg(); afterRetry(r2); }).catch(function (e) { closeDlg(); if (/expected_total_mismatch/.test((e && e.message) || '')) { toast(t('mismatch')); viewDetail(d.id); } else toast(errMsg(e)); }); });
          a.appendChild(go); a.appendChild(no); b.appendChild(a);
        });
      } else afterRetry(r);
    }).catch(function (e) { btn.disabled = false; toast(errMsg(e)); });
  }
  function doVoid(d) {
    openDlg(function (b) {
      b.appendChild(el('h3', '', t('v_t'))); b.appendChild(el('p', '', t('v_b')));
      var l = el('label', 'f', t('v_c')), s = el('select');
      ['duplicate', 'customer_left', 'test', 'recorded_elsewhere', 'manager_decision'].forEach(function (c) { var o = el('option', '', t('vc_' + c)); o.value = c; s.appendChild(o); });
      l.appendChild(s); b.appendChild(l);
      var a = el('div', 'acts'), go = el('button', 'hbtn d', t('v_go')), no = el('button', 'hbtn', t('cancel')); go.type = no.type = 'button';
      no.addEventListener('click', closeDlg);
      go.addEventListener('click', function () { go.disabled = true; rpc('pos_offline_hold_void', { p_id: d.id, p_code: s.value }).then(function () { closeDlg(); toast(t('voided_ok')); load(); }).catch(function (e) { closeDlg(); toast(errMsg(e)); }); });
      a.appendChild(go); a.appendChild(no); b.appendChild(a);
    });
  }
  /* Batch 2 embed contract: tell the host our height. Outbound only, to our own origin; no message listener, nothing read from the URL but the embed flag. */
  var hq = 0;
  function postH() {
    if (!EMBED || window.parent === window) return;
    var h = Math.ceil(document.body.getBoundingClientRect().height); if (!document.getElementById('dlg').hidden) h = Math.max(h, 640);   /* an open sheet needs room inside the frame */
    try { window.parent.postMessage({ type: 'uno-embed-height', h: h }, location.origin); } catch (e) {}
  }
  function postHSoon() { if (hq) return; hq = requestAnimationFrame(function () { hq = 0; postH(); }); }
  if (EMBED) {
    window.addEventListener('load', postH); window.addEventListener('resize', postHSoon);
    new MutationObserver(postHSoon).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  }
  if (EMBED) {
    document.documentElement.classList.add('embed'); hostSync();
    try { new MutationObserver(function () { var l = LANG; hostSync(); apply(); if (l !== LANG && CL.loggedIn()) load(); }).observe(window.parent.document.documentElement, { attributes: true, attributeFilter: ['lang', 'data-theme', 'dir'] }); } catch (e) {}
  }
  function start() { apply(); document.getElementById('bOut').hidden = !CL.loggedIn(); if (!CL.loggedIn()) { if (EMBED) { clear(); $app.appendChild(el('div', 'msg', t('need_login'))); } else viewLogin(); } else load(); }
  document.getElementById('bLang').addEventListener('click', function () { LANG = LANG === 'en' ? 'ar' : 'en'; apply(); if (CL.loggedIn()) load(); else viewLogin(); });
  document.getElementById('bTheme').addEventListener('click', function () { THEME = THEME === 'dark' ? 'light' : 'dark'; apply(); });
  document.getElementById('bOut').addEventListener('click', function () { CL.logout(); start(); });
  start();
})();
