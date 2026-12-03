/* ==========================================================================
   UNO ERP — erp2-invoices.js
   Replaces the purchasing.invoices screen with its own layout: one summary
   strip, a filter toolbar, and a fixed-layout table that fits 1280 without
   sideways scroll. The warehouse and the supplier paper number move into the
   row sub-line so nine columns become six.
   It overrides only the screen definition (U.screens[...].def), so the kernel
   keeps its module, its nav entry and its router. No demo data: everything
   comes from erp_purchase_list / erp_purchase_summary.
   ========================================================================== */
(function () {
  'use strict';
  var U = window.UnoERP;
  if (!U || !U.__kernel) return;

  var esc = U.esc, fmt = U.fmt;

  function ar() { return U.state.lang === 'ar'; }
  function T(a, e) { return ar() ? a : e; }
  function cur() { return T('ج.م', 'EGP'); }
  function m(v) { return fmt.money(v); }
  function n(v) { return fmt.num(v); }

  var STATUS = {
    draft:                { ar: 'مسودة',           en: 'Draft',         tone: 'neutral' },
    awaiting_receipt:     { ar: 'بانتظار الاستلام', en: 'Awaiting receipt', tone: 'warn' },
    partially_received:   { ar: 'استلام جزئي',      en: 'Part received', tone: 'info' },
    /* a received bill is not finished business: it is waiting for the financial approval, which is the tab it
       sits in and the reason it cannot be paid yet, so the row says both */
    received:             { ar: 'مستلمة · بانتظار الاعتماد', en: 'Received · awaiting approval', tone: 'info' },
    financially_approved: { ar: 'معتمدة ماليًا',    en: 'Approved',      tone: 'ok' },
    paid:                 { ar: 'مدفوعة',           en: 'Paid',          tone: 'ok' },
    partially_paid:       { ar: 'مدفوعة جزئيًا',    en: 'Part paid',     tone: 'warn' },
    cancelled:            { ar: 'ملغاة',            en: 'Cancelled',     tone: 'bad' }
  };
  function statusOf(k) { return STATUS[k] || { ar: k || '—', en: k || '—', tone: 'neutral' }; }

  var TABS = [
    { id: 'all',       label: { ar: 'الكل', en: 'All' }, key: 'all' },
    { id: 'awaiting',  label: { ar: 'بانتظار الاستلام', en: 'Awaiting receipt' }, key: 'awaiting' },
    { id: 'approval',  label: { ar: 'بانتظار الاعتماد', en: 'Awaiting approval' }, key: 'approval' },
    { id: 'settling',  label: { ar: 'قيد السداد', en: 'Awaiting settlement' }, key: 'settling' },
    { id: 'paid',      label: { ar: 'مدفوعة', en: 'Paid' }, key: 'paid' },
    { id: 'draft',     label: { ar: 'مسودات', en: 'Drafts' }, key: 'draft' },
    { id: 'cancelled', label: { ar: 'ملغاة', en: 'Cancelled' }, key: 'cancelled' }
  ];
  var RANGES = [
    { id: 'month', label: { ar: 'هذا الشهر', en: 'This month' } },
    { id: 'year',  label: { ar: 'هذه السنة', en: 'This year' } },
    { id: 'all',   label: { ar: 'الكل', en: 'All time' } }
  ];

  /* ------------------------------------------------------------ filters */
  /* the shop's calendar day, not UTC: a UTC date would end the range on yesterday and hide the
     invoice just created after midnight in Cairo */
  function iso(d) { return new Date(d || Date.now()).toLocaleDateString('en-CA', { timeZone: (typeof window !== 'undefined' && window.UNO_TZ) || 'Africa/Cairo' }); }
  function rangeFor(id) {
    var now = new Date();
    if (id === 'year') return { from: now.getFullYear() + '-01-01', to: iso(now) };
    if (id === 'all') return { from: null, to: null };
    var first = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: iso(first), to: iso(now) };
  }

  /* --------------------------------------------------------------- load */
  function load(ctx) {
    var p = (ctx && ctx.params) || {};
    var status = p.status || 'all';
    var range = p.range || 'month';
    var q = p.q || '';
    var r = rangeFor(range);
    return Promise.all([
      U.api.call('erp_purchase_list', { status: status, supplier_id: p.supplier || null, from: r.from, to: r.to, q: q }),
      U.api.call('erp_purchase_summary', {})
    ]).then(function (res) {
      return { params: { status: status, range: range, q: q }, list: res[0] || null, summary: res[1] || null };
    });
  }

  /* ------------------------------------------------------------ helpers */
  function metaList(key) {
    var meta = U.state.meta || {};
    return meta[key] || [];
  }
  function byId(list, id) {
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) return list[i]; }
    return null;
  }
  function supplierName(id) {
    var s = byId(metaList('suppliers'), id);
    return s ? U.L(s) : T('مورد', 'Supplier');
  }
  function supplierCode(id) {
    var s = byId(metaList('suppliers'), id);
    return s && s.code ? s.code : '';
  }
  function whName(id) {
    var w = byId(metaList('warehouses'), id);
    return w ? U.L(w) : '';
  }
  function plural(count, one, many) { return Number(count) === 1 ? one : many; }
  function lateNote(days) {
    if (!days) return '';
    var word = days === 1 ? T('يوم', 'day') : days === 2 ? T('يومان', 'days') : days <= 10 ? T('أيام', 'days') : T('يومًا', 'days');
    return T('متأخر ', 'late ') + n(days) + ' ' + word;
  }
  function goParams(patch) {
    var p = (U.state.route && U.state.route.params) || {};
    var next = { status: p.status || 'all', range: p.range || 'month', q: p.q || '' };
    Object.keys(patch).forEach(function (k) { next[k] = patch[k]; });
    Object.keys(next).forEach(function (k) { if (!next[k] || next[k] === 'all' && k === 'status') return; });
    U.go('purchasing.invoices', next);
  }

  /* --------------------------------------------------------------- view */
  function headHTML(d) {
    return '<header class="u2d-head">' +
      '<div class="u2d-head-txt">' +
        '<div class="u2d-crumb">' + esc(T('المشتريات', 'Purchasing')) + '</div>' +
        '<h1 class="u2d-h1">' + esc(T('فواتير الموردين', 'Supplier invoices')) + '</h1>' +
        '<p class="u2d-sub">' + esc(T('كل فاتورة مربوطة بمخزون ومستحق — الاستلام يزيد المخزون، والاعتماد المالي يثبت المستحق.',
          'Every invoice is tied to stock and to a payable. Receipt moves stock, financial approval fixes the payable.')) + '</p>' +
      '</div>' +
      '<div class="u2d-head-act">' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2i-export">' +
          U.icon('download', 16) + '<span>' + esc(T('تصدير', 'Export')) + '</span></button>' +
        '<button type="button" class="u2d-btn u2d-btn-primary" data-act="u2i-new">' +
          U.icon('plus', 16) + '<span>' + esc(T('فاتورة شراء', 'Purchase invoice')) + '</span></button>' +
      '</div>' +
    '</header>';
  }

  function summaryHTML(d) {
    var s = d.summary;
    if (!s) return '';
    var paidPct = Number(s.total) > 0 ? Number(s.paid) / Number(s.total) * 100 : 0;
    function cell(label, value, sub, cls) {
      return '<div class="u2i-kpi' + (cls ? ' ' + cls : '') + '">' +
        '<span class="u2i-kpi-l">' + esc(label) + '</span>' +
        '<span class="u2i-kpi-v num">' + esc(value) + '</span>' +
        (sub ? '<span class="u2i-kpi-s">' + esc(sub) + '</span>' : '') +
      '</div>';
    }
    return '<section class="u2i-sum">' +
      cell(T('إجمالي المشتريات', 'Total purchases'), m(s.total),
        n(s.count) + ' ' + plural(s.count, T('فاتورة', 'invoice'), T('فاتورة', 'invoices')) +
        ' · ' + T('بدون المسودات والملغاة', 'excl. drafts and cancelled')) +
      cell(T('المدفوع', 'Paid'), m(s.paid), '') +
      /* the figure is what is owed on approved invoices only: a received-but-not-yet-approved bill is not a
         payable yet, and saying so in the tile stops it reading as a missing amount */
      cell(T('متبقي المعتمدة', 'Due (approved)'), m(s.remaining), T('الفواتير المعتمدة فقط', 'approved invoices only'), 'is-due') +
      cell(T('نسبة السداد', 'Settled'), fmt.pct(paidPct, 1), '') +
    '</section>';
  }

  function tipHTML(d) {
    var list = d.list || {};
    var counts = list.counts || {};
    var late = (list.rows || []).filter(function (r) { return Number(r.late_days) > 0; }).length;
    var tip, act, actLabel;
    if (late > 0) {
      tip = late === 1
        ? T('عندك فاتورة واحدة متأخرة عن موعد التسليم. راجعها قبل ما تدفع أي مستحق.',
            'You have 1 invoice past its expected delivery. Check it before paying anything.')
        : T('عندك ' + n(late) + ' فواتير متأخرة عن موعد التسليم. راجعها قبل ما تدفع أي مستحق.',
            'You have ' + n(late) + ' invoices past their expected delivery. Check them before paying anything.');
      act = 'u2i-tab'; actLabel = T('اعرض المتأخرة', 'Show late ones');
    } else if (Number(counts.awaiting) > 0) {
      tip = Number(counts.awaiting) === 1
        ? T('فاتورة واحدة بانتظار استلام البضاعة. الاستلام هو اللي بيحرّك المخزون.',
            '1 invoice is waiting for goods. Receipt is what moves the stock.')
        : T(n(counts.awaiting) + ' فواتير بانتظار استلام البضاعة. الاستلام هو اللي بيحرّك المخزون.',
            n(counts.awaiting) + ' invoices are waiting for goods. Receipt is what moves the stock.');
      act = 'u2i-tab-awaiting'; actLabel = T('اعرضها', 'Show them');
    } else {
      tip = T('مفيش فواتير متأخرة. تحب أوريك حركة المخزون اللي نتجت عن الفواتير المستلمة؟',
              'Nothing is late. Want to see the stock movement these invoices produced?');
      act = 'u2i-ledger'; actLabel = T('حركة المخزون', 'Stock movement');
    }
    return '<section class="u2d-tip">' +
      '<span class="u2d-tip-bot" data-bot aria-hidden="true"></span>' +
      '<div class="u2d-tip-txt"><b>' + esc(T('مساعد أونو', 'Uno assistant')) + '</b><p>' + esc(tip) + '</p></div>' +
      '<button type="button" class="u2d-tip-act" data-act="' + esc(act) + '">' + esc(actLabel) + '</button>' +
    '</section>';
  }

  function toolbarHTML(d) {
    var p = d.params || {};
    var counts = (d.list && d.list.counts) || {};
    var tabs = TABS.map(function (t) {
      var c = counts[t.key];
      var on = (p.status || 'all') === t.id;
      return '<button type="button" class="u2i-tab' + (on ? ' is-on' : '') + '" data-act="u2i-tab" data-id="' + esc(t.id) + '">' +
        '<span>' + esc(U.L(t.label)) + '</span>' +
        (c !== undefined && c !== null ? '<b class="num">' + esc(n(c)) + '</b>' : '') +
      '</button>';
    }).join('');
    var ranges = RANGES.map(function (r) {
      var on = (p.range || 'month') === r.id;
      return '<button type="button" class="u2i-range' + (on ? ' is-on' : '') + '" data-act="u2i-range" data-id="' + esc(r.id) + '">' +
        esc(U.L(r.label)) + '</button>';
    }).join('');
    return '<section class="u2i-bar">' +
      '<div class="u2i-tabs" role="tablist">' + tabs + '</div>' +
      '<div class="u2i-bar-end">' +
        '<div class="u2i-ranges">' + ranges + '</div>' +
        '<label class="u2i-search">' + U.icon('search', 16) +
          '<input type="search" inputmode="search" data-u2i-search value="' + esc(p.q || '') + '" ' +
            'placeholder="' + esc(T('رقم الفاتورة أو المورد…', 'Invoice or supplier…')) + '" aria-label="' + esc(T('بحث', 'Search')) + '">' +
        '</label>' +
      '</div>' +
    '</section>';
  }

  function tableHTML(d) {
    var rows = (d.list && d.list.rows) || [];
    if (!d.list) {
      return '<section class="u2d-card"><p class="u2d-miss">' + esc(T('تعذر تحميل الفواتير الآن.', 'Invoices are unavailable right now.')) +
        ' <button type="button" class="u2d-link" data-act="reload">' + esc(T('إعادة المحاولة', 'Try again')) + '</button></p></section>';
    }
    if (!rows.length) {
      return '<section class="u2d-card u2i-empty">' + U.icon('doc', 24) +
        '<p>' + esc(T('لا فواتير في هذا الاختيار.', 'No invoices in this selection.')) + '</p>' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2i-reset">' + esc(T('إزالة الفلاتر', 'Clear filters')) + '</button></section>';
    }
    var body = rows.map(function (r) {
      var st = statusOf(r.status);
      var sub = [];
      if (r.paper_no) sub.push(T('فاتورة المورد ', 'Supplier no. ') + r.paper_no);
      var wh = whName(r.warehouse_id);
      if (wh) sub.push(wh);
      var cancelled = r.status === 'cancelled';
      var due = !cancelled && Number(r.remaining) > 0;
      return '<tr data-act="u2i-open" data-id="' + esc(r.id) + '" tabindex="0">' +
        '<td class="c-doc">' +
          '<b class="num">' + esc(r.no || '—') + '</b>' +
          '<span class="u2i-sub">' + esc(sub.join(' · ')) +
            '<span class="u2i-sm"> · ' + esc(supplierName(r.supplier_id)) + '</span></span>' +
        '</td>' +
        '<td class="c-sup" title="' + esc(supplierName(r.supplier_id)) + '">' + esc(supplierName(r.supplier_id)) +
          '<span class="u2i-sub">' + esc(supplierCode(r.supplier_id)) + '</span></td>' +
        '<td class="c-date"><span class="num">' + esc(fmt.date(r.date)) + '</span>' +
          (Number(r.late_days) > 0 ? '<span class="u2i-sub is-late">' + esc(lateNote(r.late_days)) + '</span>' : '') +
        '</td>' +
        '<td class="c-st"><span class="u2d-chip is-' + esc(st.tone) + '">' + esc(U.L(st)) + '</span></td>' +
        '<td class="c-amt num">' + esc(m(Number(r.total || 0) + Number(r.vat || 0))) + '</td>' +
        '<td class="c-rem num' + (due ? ' is-due' : '') + '">' + esc(due ? m(r.remaining) : '—') + '</td>' +
      '</tr>';
    }).join('');
    return '<section class="u2i-card">' +
      '<table class="u2i-tbl"><colgroup>' +
        '<col class="w-doc"><col class="w-sup"><col class="w-date"><col class="w-st"><col class="w-amt"><col class="w-rem">' +
      '</colgroup><thead><tr>' +
        '<th class="c-doc">' + esc(T('المستند', 'Document')) + '</th>' +
        '<th class="c-sup">' + esc(T('المورد', 'Supplier')) + '</th>' +
        '<th class="c-date">' + esc(T('التاريخ', 'Date')) + '</th>' +
        '<th class="c-st">' + esc(T('الحالة', 'Status')) + '</th>' +
        '<th class="c-amt">' + esc(T('الإجمالي', 'Total')) + '</th>' +
        '<th class="c-rem">' + esc(T('المتبقي', 'Remaining')) + '</th>' +
      '</tr></thead><tbody>' + body + '</tbody></table>' +
      '<p class="u2i-foot">' + esc(T('عرض ', 'Showing ') + n(rows.length) + T(' فاتورة', ' invoices')) + '</p>' +
    '</section>';
  }

  function view(ctx, d) {
    return '<div class="u2d u2i">' + headHTML(d) + tipHTML(d) + summaryHTML(d) + toolbarHTML(d) + tableHTML(d) + '</div>';
  }

  /* ------------------------------------------------------------- after */
  var focusSearch = false;
  var searchTimer = null;

  function after(ctx, page) {
    var slot = page.querySelector('.u2d-tip-bot');
    if (slot && window.UnoBot && !slot.__mounted) {
      try { slot.__mounted = window.UnoBot.mount(slot, { state: 'happy' }); } catch (e) { console.warn(e); }
    }
    var input = page.querySelector('[data-u2i-search]');
    if (input) {
      if (focusSearch) {
        input.focus();
        var v = input.value;
        try { input.setSelectionRange(v.length, v.length); } catch (e) {}
        focusSearch = false;
      }
      input.addEventListener('input', function () {
        var val = input.value;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () {
          focusSearch = true;
          goParams({ q: val });
        }, 420);
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          clearTimeout(searchTimer);
          focusSearch = true;
          goParams({ q: input.value });
        }
      });
    }
  }

  /* ----------------------------------------------------------- actions */
  var actions = {
    'u2i-tab': function (ctx, el) { goParams({ status: el.getAttribute('data-id') }); },
    'u2i-tab-awaiting': function () { goParams({ status: 'awaiting' }); },
    'u2i-range': function (ctx, el) { goParams({ range: el.getAttribute('data-id') }); },
    'u2i-reset': function () { U.go('purchasing.invoices', { status: 'all', range: 'month', q: '' }); },
    'u2i-new': function () { U.go('purchasing.new'); },
    'u2i-ledger': function () { U.go('inventory.ledger'); },
    'u2i-open': function (ctx, el) {
      var id = el.getAttribute('data-id');
      if (id) U.go('purchasing.invoice', { id: id });
    },
    'u2i-export': function (ctx) {
      var rows = (ctx && ctx.data && ctx.data.list && ctx.data.list.rows) || [];
      if (!rows.length) { U.toast(T('لا بيانات للتصدير', 'Nothing to export'), 'warn'); return; }
      var out = [[T('المستند', 'Document'), T('التاريخ', 'Date'), T('المورد', 'Supplier'), T('المخزن', 'Warehouse'),
        T('الحالة', 'Status'), T('الإجمالي', 'Total'), T('المدفوع', 'Paid'), T('المتبقي', 'Remaining')]];
      rows.forEach(function (r) {
        out.push([r.no || '', r.date || '', supplierName(r.supplier_id), whName(r.warehouse_id),
          U.L(statusOf(r.status)), Number(r.total || 0) + Number(r.vat || 0), r.paid, r.remaining]);
      });
      U.util.download('uno-supplier-invoices-' + U.util.todayISO() + '.csv', U.util.csv(out));
      U.toast(T('تم تصدير الفواتير', 'Invoices exported'));
    }
  };

  /* --------------------------------------------------------- register */
  var def = {
    id: 'purchasing.invoices',
    title: { ar: 'فواتير الموردين', en: 'Supplier invoices' },
    load: load,
    view: view,
    after: after,
    actions: actions
  };

  function install() {
    var entry = U.screens && U.screens['purchasing.invoices'];
    if (entry) { entry.def = def; return true; }
    return false;
  }
  if (!install()) {
    var tries = 0;
    var t = setInterval(function () {
      if (install() || ++tries > 40) clearInterval(t);
    }, 50);
  }
})();
