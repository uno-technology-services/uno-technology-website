/* ==========================================================================
   UNO POS — pos2-held.js  (M5)
   Held carts: the real list from core_hold_carts, the real resume
   (pos_hold_take removes it and hands the payload to the pay screen) and the
   real cancel (pos_hold_delete). Filters and search run over the rows the
   server returned; nothing is invented for an empty list.
   ========================================================================== */
(function (G) {
  'use strict';
  var P = G.Pos2, U = G.Pos2UI;

  var I18N = {
    brand: ['أونو تكنولوجي', 'Uno Technology'],
    branch: ['الفرع الرئيسي', 'Main branch'],
    demo: ['محلي', 'Local'],
    screen: ['الطلبات المعلّقة', 'Held orders'],
    listTitle: ['الطلبات المعلّقة', 'Held orders'],
    searchPh: ['ابحث برقم الطلب أو اسم العميل', 'Search by order number or customer'],
    searchCta: ['بحث', 'Search'],
    fToday: ['اليوم', 'Today'],
    fYest: ['أمس', 'Yesterday'],
    fAll: ['الكل', 'All'],
    resume: ['استئناف', 'Resume'],
    void: ['إلغاء', 'Cancel'],
    cur: ['ج.م', 'EGP'],
    cashierName: ['—', '—'],
    empty: ['لا توجد طلبات معلّقة في هذا الفلتر', 'No held orders in this filter'],
    sumTitle: ['ملخص المعلّقة', 'Held summary'],
    draftChip: ['محلي', 'Local'],
    sumCount: ['عدد الطلبات', 'Orders'],
    sumItems: ['إجمالي الأصناف', 'Items'],
    sumValue: ['قيمة المعلّقة', 'Held value'],
    sumFine: ['القيم محسوبة من الطلبات المعروضة في الفلتر الحالي.', 'Figures come from the orders shown in the current filter.'],
    whyTitle: ['متى تُعلّق الفاتورة', 'When an order is held'],
    whyBody: ['تُعلّق الفاتورة لما العميل يسيب الكاشير ويرجع، أو لما يحتاج صنف إضافي. الطلب المعلّق يظهر لكل الكاشيرين بنفس الفرع.', 'An order is held when the customer steps away or needs another item. A held order is visible to every cashier in the branch.'],
    botName: ['مساعد أونو', 'Uno assistant'],
    botTip: ['الطلبات المعلّقة بتتحول لفاتورة لما تستأنفها. لو العميل مشي، الغِ الطلب عشان ما يفضلش معلّق.', 'A held order becomes an invoice when you resume it. If the customer left, cancel it so nothing stays open.'],
    dockLabel: ['قيمة المعلّقة', 'Held value'],
    resumeNewest: ['استئناف أحدث طلب', 'Resume newest'],
    /* wired */
    heldBy: ['علّقها', 'held by'],
    you: ['أنت', 'you'],
    itemsWord: ['صنف', 'items'],
    resumeTitle: ['استئناف الطلب', 'Resume order'],
    resumeBody: ['هيتحول للدفع بكل أصنافه. الطلب يتشال من القائمة بعد الاستئناف.', 'It opens on the payment screen with all its items. The order leaves this list once resumed.'],
    cancelTitle: ['إلغاء الطلب المعلّق', 'Cancel the held order'],
    cancelBody: ['الطلب هيتشال نهائيًا من القائمة. العملية مسجلة باسمك.', 'The order is removed from the list for good. The action is recorded under your name.'],
    resumed: ['جارٍ فتح الطلب في شاشة الدفع…', 'Opening the order on the payment screen…'],
    cancelled: ['تم إلغاء الطلب المعلّق', 'Held order cancelled'],
    gone: ['الطلب مش موجود — حد تاني استأنفه أو ألغاه', 'The order is gone: someone else resumed or cancelled it'],
    serverDown: ['تعذر الوصول للخادم. تحقق من الشبكة وأعد المحاولة.', 'Could not reach the server. Check the network and try again.'],
    retry: ['إعادة المحاولة', 'Retry'],
    noHolds: ['لا توجد طلبات معلّقة على الخادم', 'No held orders on the server'],
    itemsCol: ['أصناف', 'items'],
    none: ['—', '—']
  };
  function t(k) { var p = I18N[k]; return p ? p[lang === 'ar' ? 0 : 1] : k; }
  var lang = 'ar';
  function $(id) { return document.getElementById(id); }

  var S = { rows: [], filter: 'today', q: '', ctx: null, catalog: null };

  function dayKey(iso) {
    var d = new Date(iso);
    var n = new Date();
    var key = function (x) { return x.getFullYear() + '-' + (x.getMonth() + 1) + '-' + x.getDate(); };
    var y = new Date(n.getTime() - 86400000);
    if (key(d) === key(n)) return 'today';
    if (key(d) === key(y)) return 'yesterday';
    return 'older';
  }

  function load() {
    return Promise.all([
      P.holds.list(),
      P.catalog().catch(function () { return null; })
    ]).then(function (r) {
      S.rows = (r[0] || []).map(function (h) { h.when = dayKey(h.created_at); return h; });
      S.catalog = r[1];
      render();
    });
  }

  function render() {
    var host = $('list');
    var q = String(S.q || '').trim().toLowerCase();
    var visible = S.rows.filter(function (h) {
      var okF = S.filter === 'all' || h.when === S.filter;
      var hay = (h.label + ' ' + (h.customer_name || '') + ' ' + (h.name || '')).toLowerCase();
      return okF && (!q || hay.indexOf(q) >= 0);
    });
    var count = visible.length;
    var items = visible.reduce(function (s, h) { return s + h.items; }, 0);
    var value = visible.reduce(function (s, h) { return s + h.total; }, 0);
    setText('countChip', String(count));
    setText('sumCount', String(count));
    setText('sumItems', String(Math.round(items)));
    setText('sumValue', U.money(value));
    var dock = $('dockAmt'); if (dock) dock.innerHTML = U.esc(U.money(value)) + ' <i>' + U.esc(t('cur')) + '</i>';
    if (!host) return;
    if (!count) {
      host.innerHTML = '<p class="hd-empty is-on" id="empty">' + U.esc(S.rows.length ? t('empty') : t('noHolds')) + '</p>';
      return;
    }
    host.innerHTML = visible.map(function (h) {
      var mine = S.ctx && h.user_id === S.ctx.uid;
      var who = mine ? t('you') : String(h.user_id || '').slice(0, 6);
      return '<div class="hd-row" data-id="' + U.esc(h.id) + '" data-when="' + h.when + '">' +
        '<span class="hd-av num" title="' + U.esc(t('itemsCol')) + '">' + Math.round(h.items) + '</span>' +
        '<div class="hd-t"><b><span class="num">' + U.esc(h.label) + '</span>' + (h.customer_name || h.name ? ' · ' + U.esc(h.customer_name || h.name) : '') + '</b>' +
        '<span><span class="num">' + U.time(h.created_at) + '</span> · ' + U.esc(t('heldBy')) + ' ' + U.esc(who) + '</span></div>' +
        '<span class="hd-amt num">' + U.money(h.total) + ' <i>' + U.esc(t('cur')) + '</i></span>' +
        '<div class="hd-acts">' +
        '<button type="button" class="hd-b hd-b-p" data-act="resume" data-id="' + U.esc(h.id) + '">' + U.esc(t('resume')) + '</button>' +
        '<button type="button" class="hd-b hd-b-d" data-act="drop" data-id="' + U.esc(h.id) + '">' + U.esc(t('void')) + '</button>' +
        '</div></div>';
    }).join('');
  }
  function setText(id, v) { var el = $(id); if (el) el.textContent = v; }

  function resume(id) {
    var row = S.rows.filter(function (h) { return h.id === id; })[0];
    if (!row) { U.toast(t('gone'), 'bad'); return load(); }
    U.modal({
      title: t('resumeTitle') + ' · ' + row.label,
      body: '<p class="p2-modal-p">' + U.esc(t('resumeBody')) + '</p>' +
        row.lines.slice(0, 6).map(function (l) {
          return '<div class="p-t"><span>' + U.esc(l.description || l.nameAr || '') + ' × ' + U.esc(U.qty(l.qty, l.measured)) + '</span><b class="num">' + U.money((Number(l.qty) || 0) * (Number(l.unit_price != null ? l.unit_price : (Number(l.unitPrice) || 0) / 100) || 0)) + '</b></div>';
        }).join(''),
      ok: t('resume')
    }).then(function (v) {
      if (!v) return;
      return P.holds.take(id).then(function (r) {
        if (!r || !r.ok) { U.toast(t('gone'), 'bad'); return load(); }
        var cart = P.cart.normalize(r.payload, S.catalog ? S.catalog.items : []);
        if (!cart || !cart.lines.length) { U.toast(t('gone'), 'bad'); return load(); }
        cart.hold_id = id;
        if (r.customer_id && !cart.customer_id) cart.customer_id = r.customer_id;
        P.cart.write(cart);
        U.toast(t('resumed'), 'ok');
        G.location.href = 'pos2-pay.html';
      });
    }).catch(function (e) {
      U.toast((e && (e.ar || e.message)) || t('serverDown'), 'bad');
    });
  }

  function drop(id) {
    var row = S.rows.filter(function (h) { return h.id === id; })[0];
    U.modal({ title: t('cancelTitle') + (row ? ' · ' + row.label : ''), body: '<p class="p2-modal-p">' + U.esc(t('cancelBody')) + '</p>',
      ok: t('void'), danger: true }).then(function (v) {
      if (!v) return;
      return P.holds.drop(id).then(function () { U.toast(t('cancelled'), 'ok'); return load(); });
    }).catch(function (e) { U.toast((e && (e.ar || e.message)) || t('serverDown'), 'bad'); });
  }

  function bind() {
    document.addEventListener('click', function (e) {
      var f = e.target.closest('.hd-f');
      if (f) {
        S.filter = f.getAttribute('data-f');
        Array.prototype.forEach.call(document.querySelectorAll('.hd-f'), function (x) { x.classList.toggle('is-on', x === f); });
        render(); return;
      }
      var act = e.target.closest('[data-act]');
      if (act) {
        var a = act.getAttribute('data-act');
        if (a === 'lang') { lang = lang === 'ar' ? 'en' : 'ar'; U.applyDict(I18N, lang); render(); return; }
        if (a === 'theme') { var r = document.documentElement; r.setAttribute('data-theme', r.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); return; }
        if (a === 'back') { G.location.href = 'pos.html'; return; }
        if (a === 'resume') { resume(act.getAttribute('data-id')); return; }
        if (a === 'drop') { drop(act.getAttribute('data-id')); return; }
        if (a === 'search') { S.q = ($('hdSearch') || {}).value || ''; render(); return; }
        if (a === 'newest') {
          var first = S.rows.filter(function (h) { return S.filter === 'all' || h.when === S.filter; })[0];
          if (first) resume(first.id); else U.toast(t('empty'), 'warn');
          return;
        }
        return;
      }
    });
    var q = $('hdSearch');
    if (q) q.addEventListener('input', function () { S.q = q.value; render(); });
  }

  function start() {
    U.applyDict(I18N, 'ar');
    bind();
    U.gate().then(function (c) { S.ctx = c; return load(); }).catch(function (e) {
      if (e && e.code === 'NO_SESSION') return;
      U.banner($('list') && $('list').closest('.sh-card'), '<b>' + U.esc(e && e.code === 'NETWORK' ? t('serverDown') : (e.ar || e.message)) + '</b>' +
        '<span class="p2-banner-a"><button type="button" class="p2-btn p2-btn-sm" data-act="reload">' + U.esc(t('retry')) + '</button></span>', 'bad');
    });
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-act="reload"]')) load().catch(function () {});
    });
    if (G.UnoBot) { var s = $('botHeld'); if (s) G.UnoBot.mount(s, { state: 'happy' }); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  G.Pos2Held = { state: S, reload: load };
})(window);
