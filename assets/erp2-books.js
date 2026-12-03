/* ==========================================================================
   UNO ERP — erp2-books.js
   The accounting screens I own, rebuilt one at a time so each one fits its
   job instead of sharing a template:
     accounting.customers  — a debt board: who owes what, by age, against limit
   Each screen replaces only U.screens[...].def, so the kernel keeps the
   module, the nav entry, the router and the voucher sheets. The original
   def's actions are carried over, which is what keeps "collect" working.
   No demo data: everything comes from erp_customer_list.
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
  function initial(name) {
    var s = String(name || '').trim();
    return s ? s.charAt(0) : '—';
  }
  function plural(count, one, many) { return Number(count) === 1 ? one : many; }

  /* ======================================================================
     CUSTOMERS — the debt board
     ====================================================================== */

  var BUCKETS = [
    { k: 'cur', cls: 'a1', label: { ar: 'حتى ٣٠ يومًا', en: 'Up to 30 days' } },
    { k: 'b1',  cls: 'a2', label: { ar: '٣١ إلى ٦٠', en: '31 to 60 days' } },
    { k: 'b2',  cls: 'a3', label: { ar: '٦١ إلى ٩٠', en: '61 to 90 days' } },
    { k: 'b3',  cls: 'a4', label: { ar: 'أكثر من ٩٠', en: 'Over 90 days' } }
  ];

  function agingSum(b) {
    return Number(b.cur || 0) + Number(b.b1 || 0) + Number(b.b2 || 0) + Number(b.b3 || 0);
  }

  /* one bar, four segments, widths from the values */
  function agingBar(b, thin) {
    var tot = agingSum(b) || 1;
    var segs = BUCKETS.map(function (x) {
      var v = Number(b[x.k] || 0);
      if (v <= 0) return '';
      return '<i class="u2c-seg ' + x.cls + '" style="width:' + (v / tot * 100).toFixed(2) + '%"></i>';
    }).join('');
    return '<div class="u2c-aging' + (thin ? ' is-thin' : '') + '" role="img" aria-label="' +
      esc(T('أعمار الدين', 'Debt aging')) + '">' + segs + '</div>';
  }

  function agingLegend(b) {
    return '<div class="u2c-legend">' + BUCKETS.map(function (x) {
      var v = Number(b[x.k] || 0);
      return '<span class="u2c-lg' + (v <= 0 ? ' is-zero' : '') + '"><i class="u2c-dot ' + x.cls + '"></i>' +
        esc(U.L(x.label)) + '<b class="num">' + esc(m(v)) + '</b></span>';
    }).join('') + '</div>';
  }

  function headHTML() {
    return '<header class="u2d-head">' +
      '<div class="u2d-head-txt">' +
        '<div class="u2d-crumb">' + esc(T('المالية', 'Accounting')) + '</div>' +
        '<h1 class="u2d-h1">' + esc(T('العملاء والمديونيات', 'Customers and receivables')) + '</h1>' +
        '<p class="u2d-sub">' + esc(T('كل عميل ببطاقة: اللي عليه، عمر الدين، وموقعه من حد الائتمان. التحصيل يدخل خزينة ويظهر في كشفه.',
          'One card per customer: what they owe, how old it is, and where they stand against their limit. A collection lands in a treasury and shows on their statement.')) + '</p>' +
      '</div>' +
      '<div class="u2d-head-act">' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2c-export">' +
          U.icon('download', 16) + '<span>' + esc(T('تصدير', 'Export')) + '</span></button>' +
      '</div>' +
    '</header>';
  }

  function tipHTML(d) {
    var rows = (d && d.rows) || [];
    var tt = (d && d.totals) || {};
    var over = rows.filter(function (r) { return r.over_limit; })[0];
    var late = rows.filter(function (r) { return Number(r.overdue) > 0; })
      .sort(function (x, y) { return Number(y.overdue) - Number(x.overdue); })[0];
    var tip, act, actLabel;
    if (over) {
      tip = T('«' + over.name + '» تجاوز حد الائتمان: عليه ' + m(over.balance) + ' والحد ' + m(over.limit) + '. الأفضل توقف البيع بالأجل لحد ما يسدد.',
              over.name + ' is over its credit limit: ' + m(over.balance) + ' owed against a ' + m(over.limit) + ' limit. Worth holding credit sales until it pays.');
      act = 'u2c-filter'; actLabel = T('اعرض المتجاوزين', 'Show over limit');
    } else if (late) {
      tip = T('«' + late.name + '» عليه ' + m(late.overdue) + ' متأخر أكثر من ٣٠ يومًا، وأقدم مبلغ ' + n(late.oldest) + ' يوم.',
              late.name + ' has ' + m(late.overdue) + ' past 30 days, oldest ' + n(late.oldest) + ' days.');
      act = 'u2c-filter'; actLabel = T('اعرض المتأخر', 'Show overdue');
    } else {
      tip = T('مفيش مديونية متأخرة ولا حد اتجاوز. مجموع اللي على العملاء ' + m(tt.balance || 0) + ' ومطابق للأستاذ.',
              'Nothing is overdue and no limit is breached. Customers owe ' + m(tt.balance || 0) + ', and it ties to the ledger.');
      act = 'u2c-export'; actLabel = T('صدّر الكشف', 'Export the list');
    }
    return '<section class="u2d-tip">' +
      '<span class="u2d-tip-bot" data-bot aria-hidden="true"></span>' +
      '<div class="u2d-tip-txt"><b>' + esc(T('مساعد أونو', 'Uno assistant')) + '</b><p>' + esc(tip) + '</p></div>' +
      '<button type="button" class="u2d-tip-act" data-act="' + esc(act) + '" data-id="' + (over ? 'limit' : 'overdue') + '">' + esc(actLabel) + '</button>' +
    '</section>';
  }

  function heroHTML(d) {
    var tt = d.totals || {};
    var b = tt.b || {};
    var people = Number(tt.with_balance || 0);
    return '<section class="u2c-hero">' +
      '<div class="u2c-hero-l">' +
        '<span class="u2c-hero-lb">' + esc(T('إجمالي المستحق على العملاء', 'Total owed by customers')) + '</span>' +
        '<div class="u2c-hero-v num">' + esc(m(tt.balance || 0)) + '<span>' + esc(cur()) + '</span></div>' +
        '<div class="u2c-hero-meta">' +
          '<span>' + esc(n(people) + ' ' + plural(people, T('عميل عليه مبلغ', 'customer with a balance'), T('عملاء عليهم مبالغ', 'customers with a balance'))) + '</span>' +
          (Number(tt.over_limit) > 0 ? '<span class="u2c-meta-bad">' + esc(n(tt.over_limit) + ' ' + T('تجاوز حد الائتمان', 'over limit')) + '</span>' : '') +
        '</div>' +
      '</div>' +
      '<div class="u2c-hero-r">' +
        '<div class="u2c-hero-rt"><span>' + esc(T('توزيع الأعمار', 'Aging split')) + '</span>' +
          '<b class="num">' + esc(Number(tt.overdue) > 0 ? m(tt.overdue) + ' ' + T('متأخر', 'overdue') : T('لا متأخر', 'nothing overdue')) + '</b></div>' +
        agingBar(b) +
        agingLegend(b) +
      '</div>' +
      '<div class="u2c-tie' + (tt.ties_gl ? ' is-ok' : ' is-bad') + '">' +
        U.icon(tt.ties_gl ? 'check' : 'alert', 14) +
        '<span>' + esc(tt.ties_gl
          ? T('مطابق لحساب العملاء في الأستاذ: ', 'Ties to the receivables account: ') + m(tt.gl_balance)
          : T('مجموع البطاقات لا يطابق الأستاذ — راجع القيود', 'The cards do not tie to the ledger — check the entries')) + '</span>' +
      '</div>' +
    '</section>';
  }

  function toolbarHTML(d) {
    var f = (d && d.params) || {};
    var tt = d.totals || {};
    var chips = [
      { id: 'all', label: T('الكل', 'All'), count: tt.with_balance },
      { id: 'overdue', label: T('متأخر', 'Overdue'), count: null },
      { id: 'limit', label: T('تجاوز الحد', 'Over limit'), count: tt.over_limit }
    ].map(function (c) {
      var on = (f.filter || 'all') === c.id;
      return '<button type="button" class="u2c-chip' + (on ? ' is-on' : '') + '" data-act="u2c-filter" data-id="' + esc(c.id) + '">' +
        '<span>' + esc(c.label) + '</span>' +
        (c.count !== null && c.count !== undefined && Number(c.count) > 0 ? '<b class="num">' + esc(n(c.count)) + '</b>' : '') +
      '</button>';
    }).join('');
    return '<section class="u2c-bar">' +
      '<div class="u2c-chips" role="tablist">' + chips + '</div>' +
      '<label class="u2c-search">' + U.icon('search', 16) +
        '<input type="search" inputmode="search" data-u2c-search value="' + esc(f.q || '') + '" ' +
          'placeholder="' + esc(T('اسم العميل أو التليفون…', 'Customer or phone…')) + '" aria-label="' + esc(T('بحث', 'Search')) + '">' +
      '</label>' +
    '</section>';
  }

  function limitBlock(r) {
    if (!Number(r.limit)) {
      return '<div class="u2c-lim is-cash"><span>' + esc(T('بيع نقدي — بدون حد ائتمان', 'Cash sales — no credit limit')) + '</span></div>';
    }
    var pct = Number(r.balance) / Number(r.limit) * 100;
    var w = Math.max(0, Math.min(100, pct));
    var tone = r.over_limit ? ' is-over' : pct > 80 ? ' is-near' : '';
    return '<div class="u2c-lim">' +
      '<div class="u2c-track"><i class="u2c-fill' + tone + '" style="width:' + w.toFixed(1) + '%"></i></div>' +
      '<div class="u2c-lim-txt">' +
        '<span>' + esc(T('من حد ', 'of limit ') + m(r.limit)) + '</span>' +
        '<b class="num' + (r.over_limit ? ' is-over' : '') + '">' + esc(fmt.pct(pct, 0)) + '</b>' +
      '</div>' +
    '</div>';
  }

  function cardHTML(r) {
    var tags = [];
    if (r.over_limit) tags.push('<span class="u2d-chip is-bad">' + esc(T('تجاوز الحد', 'Over limit')) + '</span>');
    else if (Number(r.overdue) > 0) tags.push('<span class="u2d-chip is-warn">' + esc(T('متأخر', 'Overdue')) + '</span>');
    else if (Number(r.balance) <= 0) tags.push('<span class="u2d-chip is-ok">' + esc(T('مسدد', 'Settled')) + '</span>');
    var terms = Number(r.terms) ? T('سداد ' + n(r.terms) + ' يوم', 'Terms ' + n(r.terms) + ' days') : T('بيع نقدي', 'Cash sale');
    return '<button type="button" class="u2c-card" data-act="u2c-open" data-id="' + esc(r.id) + '">' +
      '<div class="u2c-top">' +
        '<span class="u2c-av" aria-hidden="true">' + esc(initial(r.name)) + '</span>' +
        '<span class="u2c-nm">' +
          '<b>' + esc(r.name) + '</b>' +
          '<span class="u2c-ph num" dir="ltr">' + esc(r.phone || '—') + '</span>' +
        '</span>' +
        '<span class="u2c-tags">' + tags.join('') + '</span>' +
      '</div>' +
      '<div class="u2c-bal">' +
        '<b class="num">' + esc(m(r.balance)) + '</b><span>' + esc(cur()) + '</span>' +
      '</div>' +
      limitBlock(r) +
      (Number(r.overdue) > 0 ? agingBar(r.buckets, true) : '') +
      '<div class="u2c-foot">' +
        '<span>' + U.icon('clock', 13) + esc(T('أقدم مبلغ ', 'Oldest ') + n(r.oldest) + T(' يوم', ' days')) + '</span>' +
        '<span>' + U.icon('doc', 13) + esc(terms) + '</span>' +
        (r.last ? '<span>' + esc(T('آخر حركة ', 'Last ') + fmt.date(r.last)) + '</span>' : '') +
      '</div>' +
    '</button>';
  }

  function listHTML(d) {
    var rows = (d && d.rows) || [];
    if (!d) {
      return '<section class="u2d-card"><p class="u2d-miss">' + esc(T('تعذر تحميل العملاء الآن.', 'Customers are unavailable right now.')) +
        ' <button type="button" class="u2d-link" data-act="reload">' + esc(T('إعادة المحاولة', 'Try again')) + '</button></p></section>';
    }
    if (!rows.length) {
      return '<section class="u2d-card u2i-empty">' + U.icon('users', 24) +
        '<p>' + esc(T('مفيش عميل في هذا الاختيار.', 'No customers in this selection.')) + '</p>' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2c-reset">' + esc(T('إزالة الفلاتر', 'Clear filters')) + '</button></section>';
    }
    return '<section class="u2c-grid">' + rows.map(cardHTML).join('') + '</section>';
  }

  function loadCustomers(ctx) {
    var f = ctx.filters;
    f.filter = f.filter || 'all';
    return U.api.call('erp_customer_list', { filter: f.filter, q: f.q || '' }).then(function (d) {
      return { rows: d.rows, totals: d.totals, params: { filter: f.filter, q: f.q || '' } };
    });
  }

  function viewCustomers(ctx, d) {
    return '<div class="u2d u2c">' + headHTML() + tipHTML(d) + heroHTML(d) + toolbarHTML(d) + listHTML(d) + '</div>';
  }

  var focusSearch = false, searchTimer = null;

  function afterCustomers(ctx, page) {
    var slot = page.querySelector('.u2d-tip-bot');
    if (slot && window.UnoBot && !slot.__mounted) {
      try { slot.__mounted = window.UnoBot.mount(slot, { state: 'happy' }); } catch (e) { console.warn(e); }
    }
    var input = page.querySelector('[data-u2c-search]');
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
          ctx.setFilter('q', val);
          ctx.reload();
        }, 420);
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          clearTimeout(searchTimer);
          focusSearch = true;
          ctx.setFilter('q', input.value);
          ctx.reload();
        }
      });
    }
  }

  function origActions(id) {
    var s = U.screens[id];
    return (s && s.def && s.def.actions) || {};
  }
  function origAfter(id) {
    var s = U.screens[id];
    return (s && s.def && s.def.after) || null;
  }

  var custActions = {
    'u2c-filter': function (ctx, el) {
      ctx.setFilter('filter', el.getAttribute('data-id'));
      ctx.reload();
    },
    'u2c-reset': function (ctx) {
      ctx.setFilter('filter', 'all');
      ctx.setFilter('q', '');
      ctx.reload();
    },
    'u2c-open': function (ctx, el) {
      var id = el.getAttribute('data-id');
      if (id) U.go('accounting.customer', { id: id });
    },
    'u2c-export': function (ctx) {
      var rows = (ctx && ctx.data && ctx.data.rows) || [];
      if (!rows.length) { U.toast(T('لا بيانات للتصدير', 'Nothing to export'), 'warn'); return; }
      var out = [[T('العميل', 'Customer'), T('التليفون', 'Phone'), T('الرصيد', 'Balance'),
        T('حد الائتمان', 'Credit limit'), T('متأخر', 'Overdue'), T('أقدم مبلغ (يوم)', 'Oldest (days)')]];
      rows.forEach(function (r) {
        out.push([r.name, r.phone || '', r.balance, r.limit || 0, r.overdue || 0, r.oldest || 0]);
      });
      U.util.download('uno-customers-' + U.util.todayISO() + '.csv', U.util.csv(out));
      U.toast(T('تم تصدير العملاء', 'Customers exported'));
    }
  };


  /* ======================================================================
     TREASURIES — the cash room
     ====================================================================== */
  var KINDS = {
    receipt:         { ar: 'قبض', en: 'Receipt', tone: 'ok' },
    payment:         { ar: 'صرف', en: 'Payment', tone: 'warn' },
    expense:         { ar: 'مصروف', en: 'Expense', tone: 'warn' },
    transfer_in:     { ar: 'تحويل وارد', en: 'Transfer in', tone: 'info' },
    transfer_out:    { ar: 'تحويل صادر', en: 'Transfer out', tone: 'info' },
    opening:         { ar: 'رصيد افتتاحي', en: 'Opening', tone: 'neutral' },
    supplier_payment:{ ar: 'سداد مورد', en: 'Supplier payment', tone: 'warn' }
  };
  function kindOf(k) { return KINDS[k] || { ar: k || '—', en: k || '—', tone: 'neutral' }; }
  function tName(id) {
    var t = (U.state.meta.treasuries || []).filter(function (x) { return x.id === id; })[0];
    return t ? U.L(t) : (id || '—');
  }

  function tHead() {
    return '<header class="u2d-head">' +
      '<div class="u2d-head-txt">' +
        '<div class="u2d-crumb">' + esc(T('المالية', 'Accounting')) + '</div>' +
        '<h1 class="u2d-h1">' + esc(T('الخزائن والبنوك', 'Treasuries and banks')) + '</h1>' +
        '<p class="u2d-sub">' + esc(T('كل مبلغ داخل أو خارج يمر بسند. الرصيد = الافتتاحي + الحركات، وده اللي بيتطابق كل يوم.',
          'Every amount in or out goes through a voucher. Balance = opening + movements, and that is what reconciles each day.')) + '</p>' +
      '</div>' +
      '<div class="u2d-head-act">' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="a-transfer">' + U.icon('swap', 16) + '<span>' + esc(T('تحويل', 'Transfer')) + '</span></button>' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="a-pay">' + U.icon('arrowUp', 16) + '<span>' + esc(T('سند صرف', 'Payment')) + '</span></button>' +
        '<button type="button" class="u2d-btn u2d-btn-primary" data-act="a-receive">' + U.icon('plus', 16) + '<span>' + esc(T('سند قبض', 'Receipt')) + '</span></button>' +
      '</div>' +
    '</header>';
  }

  function tTip(d) {
    var rows = (d && d.list && d.list.rows) || [];
    var tot = (d && d.list && d.list.totals) || {};
    var bad = rows.filter(function (r) { return !r.reconciles; })[0];
    var top = rows.slice().sort(function (x, y) { return Number(y.balance) - Number(x.balance); })[0];
    var low = rows.filter(function (r) { return r.kind === 'cash'; }).sort(function (x, y) { return Number(x.balance) - Number(y.balance); })[0];
    var tip, act, actLabel;
    if (bad) {
      tip = T('رصيد «' + U.L(bad) + '» مش مطابق لحركاته. راجع السندات قبل ما تسجل أي صرف جديد.',
              U.L(bad) + ' does not reconcile with its movements. Check the vouchers before posting anything new.');
      act = 'u2t-recon'; actLabel = T('افتح الحركات', 'Open the movements');
    } else if (low && Number(low.balance) < 60000) {
      tip = T('«' + U.L(low) + '» فيها ' + m(low.balance) + ' بس. لو عليها مصروف كبير النهاردة، حوّل من البنك قبلها.',
              U.L(low) + ' holds only ' + m(low.balance) + '. If a large expense is due today, transfer from the bank first.');
      act = 'u2t-low'; actLabel = T('اعرض حركاتها', 'Show its movements');
    } else {
      tip = T('السيولة كلها ' + m(tot.balance || 0) + '، منها ' + m(tot.bank || 0) + ' في البنوك و' + m(tot.cash || 0) + ' نقدية. كل الأرصدة مطابقة.',
              'Liquidity is ' + m(tot.balance || 0) + ': ' + m(tot.bank || 0) + ' in banks and ' + m(tot.cash || 0) + ' in cash. Every balance reconciles.');
      act = 'a-receive'; actLabel = T('سند قبض', 'New receipt');
    }
    return '<section class="u2d-tip">' +
      '<span class="u2d-tip-bot" data-bot aria-hidden="true"></span>' +
      '<div class="u2d-tip-txt"><b>' + esc(T('مساعد أونو', 'Uno assistant')) + '</b><p>' + esc(tip) + '</p></div>' +
      '<button type="button" class="u2d-tip-act" data-act="' + esc(act) + '">' + esc(actLabel) + '</button>' +
    '</section>';
  }

  function tHero(d) {
    var tot = (d.list && d.list.totals) || {};
    var rows = (d.list && d.list.rows) || [];
    var cash = Number(tot.cash || 0), bank = Number(tot.bank || 0), all = Number(tot.balance || 0) || 1;
    return '<section class="u2t-hero">' +
      '<div class="u2t-hero-l">' +
        '<span class="u2t-hero-lb">' + esc(T('إجمالي السيولة', 'Total liquidity')) + '</span>' +
        '<div class="u2t-hero-v num">' + esc(m(tot.balance || 0)) + '<span>' + esc(cur()) + '</span></div>' +
        '<div class="u2t-split">' +
          '<i class="u2t-s-cash" style="width:' + (cash / all * 100).toFixed(1) + '%"></i>' +
          '<i class="u2t-s-bank" style="width:' + (bank / all * 100).toFixed(1) + '%"></i>' +
        '</div>' +
        '<div class="u2t-split-lg">' +
          '<span><i class="u2t-dot is-cash"></i>' + esc(T('نقدية', 'Cash')) + '<b class="num">' + esc(m(cash)) + '</b></span>' +
          '<span><i class="u2t-dot is-bank"></i>' + esc(T('بنوك', 'Banks')) + '<b class="num">' + esc(m(bank)) + '</b></span>' +
        '</div>' +
      '</div>' +
      '<div class="u2t-hero-r">' +
        '<div class="u2t-hero-stat"><span>' + esc(T('الخزائن', 'Cash boxes')) + '</span><b class="num">' + esc(n(rows.filter(function (r) { return r.kind === 'cash'; }).length)) + '</b></div>' +
        '<div class="u2t-hero-stat"><span>' + esc(T('الحسابات البنكية', 'Bank accounts')) + '</span><b class="num">' + esc(n(rows.filter(function (r) { return r.kind === 'bank'; }).length)) + '</b></div>' +
        '<div class="u2t-hero-stat"><span>' + esc(T('مطابقة الأرصدة', 'Balances check')) + '</span><b class="' + (rows.every(function (r) { return r.reconciles; }) ? 'is-ok' : 'is-bad') + '">' +
          esc(rows.every(function (r) { return r.reconciles; }) ? T('سليمة', 'All reconcile') : T('فيها فرق', 'Mismatch')) + '</b></div>' +
      '</div>' +
    '</section>';
  }

  function tTiles(d) {
    var rows = (d.list && d.list.rows) || [];
    var sel = (d.params && d.params.treasury) || '';
    return '<section class="u2t-tiles">' + rows.map(function (r) {
      var on = sel === r.id;
      return '<button type="button" class="u2t-tile' + (on ? ' is-on' : '') + '" data-act="a-select" data-id="' + esc(r.id) + '">' +
        '<span class="u2t-ico">' + U.icon(r.kind === 'bank' ? 'building' : 'cash', 17) + '</span>' +
        '<span class="u2t-tn">' + esc(U.L(r)) + '<em>' + esc(r.kind === 'bank' ? T('حساب بنكي', 'Bank account') : T('خزينة نقدية', 'Cash box')) + '</em></span>' +
        '<b class="u2t-tb num">' + esc(m(r.balance)) + '</b>' +
        '<span class="u2t-tm">' +
          '<span>' + esc(T('وارد ', 'In ')) + '<b class="num">' + esc(m(r.in_total)) + '</b></span>' +
          '<span>' + esc(T('صادر ', 'Out ')) + '<b class="num">' + esc(m(r.out_total)) + '</b></span>' +
        '</span>' +
        (r.reconciles ? '' : '<span class="u2d-chip is-bad u2t-tbad">' + esc(T('غير مطابق', 'Mismatch')) + '</span>') +
      '</button>';
    }).join('') + '</section>';
  }

  function tBar(d) {
    var p = d.params || {};
    var kinds = [
      { id: 'all', label: T('الكل', 'All') },
      { id: 'receipt', label: T('قبض', 'Receipts') },
      { id: 'payment', label: T('صرف', 'Payments') },
      { id: 'transfer', label: T('تحويلات', 'Transfers') }
    ].map(function (k) {
      var on = (p.kind || 'all') === k.id;
      return '<button type="button" class="u2c-chip' + (on ? ' is-on' : '') + '" data-act="u2t-kind" data-id="' + esc(k.id) + '">' + esc(k.label) + '</button>';
    }).join('');
    return '<section class="u2c-bar">' +
      '<div class="u2c-chips">' + kinds + '</div>' +
      (p.treasury ? '<button type="button" class="u2c-chip is-on" data-act="u2t-clear">' + esc(tName(p.treasury)) + ' ✕</button>'
        : '<span class="u2t-hint">' + esc(T('اضغط خزينة لتصفية الحركات', 'Pick a treasury to filter its movements')) + '</span>') +
      '<label class="u2c-search">' + U.icon('search', 16) +
        '<input type="search" inputmode="search" data-u2t-search value="' + esc(p.q || '') + '" placeholder="' + esc(T('رقم السند أو الطرف…', 'Voucher or party…')) + '">' +
      '</label>' +
    '</section>';
  }

  function tStatement(d) {
    var rows = (d.moves && d.moves.rows) || [];
    var tot = (d.moves && d.moves.totals) || {};
    if (!d.moves) return '<section class="u2d-card"><p class="u2d-miss">' + esc(T('تعذر تحميل الحركات.', 'Movements are unavailable.')) + '</p></section>';
    if (!rows.length) {
      return '<section class="u2d-card u2i-empty">' + U.icon('wallet', 24) +
        '<p>' + esc(T('مفيش حركات في هذا الاختيار.', 'No movements in this selection.')) + '</p></section>';
    }
    /* group by day, newest first: a statement reads as days, not as rows */
    var groups = [], byDate = {};
    rows.forEach(function (r) {
      if (!byDate[r.date]) { byDate[r.date] = { date: r.date, rows: [], net: 0 }; groups.push(byDate[r.date]); }
      byDate[r.date].rows.push(r);
      byDate[r.date].net += Number(r.amount || 0);
    });
    var body = groups.map(function (g) {
      var lines = g.rows.map(function (r) {
        var k = kindOf(r.kind);
        var inbound = Number(r.amount) > 0;
        return '<div class="u2t-row">' +
          '<span class="u2t-r-doc"><b class="num">' + esc(r.no || '—') + '</b>' +
            '<span class="u2d-chip is-' + esc(k.tone) + '">' + esc(U.L(k)) + '</span></span>' +
          '<span class="u2t-r-party">' + esc(r.party || '—') + '<em>' + esc(tName(r.treasury_id)) + '</em></span>' +
          '<span class="u2t-r-amt num ' + (inbound ? 'is-in' : 'is-out') + '">' + esc((inbound ? '+' : '−') + m(Math.abs(Number(r.amount)))) + '</span>' +
          '<span class="u2t-r-bal num">' + esc(m(r.balance_after)) + '</span>' +
        '</div>';
      }).join('');
      return '<div class="u2t-day">' +
        '<div class="u2t-day-h"><span class="num">' + esc(fmt.date(g.date)) + '</span>' +
          '<b class="num ' + (g.net >= 0 ? 'is-in' : 'is-out') + '">' + esc((g.net >= 0 ? '+' : '−') + m(Math.abs(g.net))) + '</b></div>' +
        lines +
      '</div>';
    }).join('');
    return '<section class="u2t-state">' +
      '<div class="u2t-state-h">' +
        '<span>' + esc(T('المستند', 'Document')) + '</span>' +
        '<span>' + esc(T('الطرف', 'Party')) + '</span>' +
        '<span>' + esc(T('المبلغ', 'Amount')) + '</span>' +
        '<span>' + esc(T('الرصيد بعد', 'Balance after')) + '</span>' +
      '</div>' + body +
      '<div class="u2t-state-f">' +
        '<span>' + esc(n(tot.count || 0) + ' ' + T('حركة', 'movements')) + '</span>' +
        '<span>' + esc(T('وارد ', 'In ') + m(tot.in || 0)) + '</span>' +
        '<span>' + esc(T('صادر ', 'Out ') + m(tot.out || 0)) + '</span>' +
      '</div>' +
    '</section>';
  }

  function loadTreasuries(ctx) {
    var f = ctx.filters;
    f.kind = f.kind || 'all';
    return Promise.all([
      U.api.call('erp_treasury_list', {}),
      U.api.call('erp_treasury_moves', { treasury_id: f.treasury || null, kind: f.kind, q: f.q || '' })
    ]).then(function (r) {
      return { list: r[0], moves: r[1], params: { kind: f.kind, treasury: f.treasury || '', q: f.q || '' } };
    });
  }

  function viewTreasuries(ctx, d) {
    return '<div class="u2d u2t">' + tHead() + tTip(d) + tHero(d) + tTiles(d) + tBar(d) + tStatement(d) + '</div>';
  }

  var tFocus = false, tTimer = null;
  function afterTreasuries(ctx, page) {
    var slot = page.querySelector('.u2d-tip-bot');
    if (slot && window.UnoBot && !slot.__mounted) {
      try { slot.__mounted = window.UnoBot.mount(slot, { state: 'happy' }); } catch (e) { console.warn(e); }
    }
    var input = page.querySelector('[data-u2t-search]');
    if (input) {
      if (tFocus) { input.focus(); try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {} tFocus = false; }
      input.addEventListener('input', function () {
        var v = input.value;
        clearTimeout(tTimer);
        tTimer = setTimeout(function () { tFocus = true; ctx.setFilter('q', v); ctx.reload(); }, 420);
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); clearTimeout(tTimer); tFocus = true; ctx.setFilter('q', input.value); ctx.reload(); }
      });
    }
  }

  var tActions = {
    'u2t-kind': function (ctx, el) { ctx.setFilter('kind', el.getAttribute('data-id')); ctx.reload(); },
    'u2t-clear': function (ctx) { ctx.setFilter('treasury', ''); ctx.reload(); },
    'u2t-recon': function (ctx) { ctx.setFilter('kind', 'all'); ctx.reload(); },
    'u2t-low': function (ctx) {
      var rows = (ctx.data && ctx.data.list && ctx.data.list.rows) || [];
      var low = rows.filter(function (r) { return r.kind === 'cash'; }).sort(function (x, y) { return Number(x.balance) - Number(y.balance); })[0];
      ctx.setFilter('treasury', low ? low.id : '');
      ctx.reload();
    }
  };


  /* ======================================================================
     EXPENSES — where the money goes
     ====================================================================== */
  var CATS = {
    rent:      { ar: 'إيجار', en: 'Rent' },
    salaries:  { ar: 'رواتب', en: 'Salaries' },
    utilities: { ar: 'كهرباء وإنترنت', en: 'Utilities' },
    transport: { ar: 'نقل وتوصيل', en: 'Transport' },
    other:     { ar: 'أخرى', en: 'Other' }
  };
  function catName(c) { return CATS[c] ? U.L(CATS[c]) : (c || '—'); }
  function catKeys() { return Object.keys(CATS); }
  var CAT_COLOR = { rent: '#8A63D2', salaries: '#2E9E6B', utilities: '#3D7BB8', transport: '#E0A100', other: '#8A847C' };

  function xHead() {
    return '<header class="u2d-head">' +
      '<div class="u2d-head-txt">' +
        '<div class="u2d-crumb">' + esc(T('المالية', 'Accounting')) + '</div>' +
        '<h1 class="u2d-h1">' + esc(T('المصروفات', 'Expenses')) + '</h1>' +
        '<p class="u2d-sub">' + esc(T('كل مصروف يخرج من خزينة ويتسجل على بند. المصروف مايتحذفش — بيتعالج بقيد عكسي.',
          'Every expense leaves a treasury and is posted to a category. Nothing is deleted; a wrong one is reversed by an opposite entry.')) + '</p>' +
      '</div>' +
      '<div class="u2d-head-act">' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2x-export">' + U.icon('download', 16) + '<span>' + esc(T('تصدير', 'Export')) + '</span></button>' +
        '<button type="button" class="u2d-btn u2d-btn-primary" data-act="x-new">' + U.icon('plus', 16) + '<span>' + esc(T('مصروف جديد', 'New expense')) + '</span></button>' +
      '</div>' +
    '</header>';
  }

  function xTip(d) {
    var by = (d && d.by_category) || {};
    var keys = Object.keys(by).sort(function (a, b) { return Number(by[b]) - Number(by[a]); });
    var top = keys[0];
    var total = Number(d && d.total_net) || 0;
    var vat = Number(d && d.total_vat) || 0;
    var tip, act, actLabel;
    if (vat > 0) {
      tip = T('من المصروفات دي فيه ' + m(vat) + ' ضريبة مدخلات قابلة للخصم. متسيبها من غير ما تتحسب في الإقرار.',
              m(vat) + ' of input VAT here is recoverable. Do not leave it out of the return.');
      act = 'u2x-vat'; actLabel = T('افتح الضريبة', 'Open VAT');
    } else if (top) {
      tip = T('أكبر بند هو «' + catName(top) + '» بـ' + m(by[top]) + ' من أصل ' + m(total) + '.',
              'The largest category is ' + catName(top) + ' at ' + m(by[top]) + ' of ' + m(total) + '.');
      act = 'x-cat'; actLabel = T('اعرض البند', 'Show it');
    } else {
      tip = T('مفيش مصروفات في الفترة دي.', 'No expenses in this period.');
      act = 'x-new'; actLabel = T('مصروف جديد', 'New expense');
    }
    return '<section class="u2d-tip">' +
      '<span class="u2d-tip-bot" data-bot aria-hidden="true"></span>' +
      '<div class="u2d-tip-txt"><b>' + esc(T('مساعد أونو', 'Uno assistant')) + '</b><p>' + esc(tip) + '</p></div>' +
      '<button type="button" class="u2d-tip-act" data-act="' + esc(act) + '" data-id="' + esc(top || '') + '">' + esc(actLabel) + '</button>' +
    '</section>';
  }

  function xHero(d) {
    var total = Number(d.total_net || 0), vat = Number(d.total_vat || 0), paid = Number(d.total_paid || 0);
    var rows = (d.rows || []).length;
    return '<section class="u2x-hero">' +
      '<div class="u2x-hero-l">' +
        '<span class="u2x-lb">' + esc(T('إجمالي المصروفات قبل الضريبة', 'Total expenses before VAT')) + '</span>' +
        '<div class="u2x-v num">' + esc(m(total)) + '<span>' + esc(cur()) + '</span></div>' +
        '<div class="u2x-sub">' + esc(n(rows) + ' ' + plural(rows, T('مصروف', 'expense'), T('مصروف', 'expenses'))) +
          (rows ? ' · ' + esc(T('متوسط ', 'avg ') + m(total / rows)) : '') + '</div>' +
      '</div>' +
      '<div class="u2x-hero-r">' +
        '<div class="u2x-st"><span>' + esc(T('ضريبة مدخلات', 'Input VAT')) + '</span><b class="num">' + esc(m(vat)) + '</b><em>' + esc(T('قابلة للخصم', 'recoverable')) + '</em></div>' +
        '<div class="u2x-st"><span>' + esc(T('المدفوع من الخزائن', 'Paid out')) + '</span><b class="num">' + esc(m(paid)) + '</b><em>' + esc(T('الصافي + الضريبة', 'net plus VAT')) + '</em></div>' +
      '</div>' +
    '</section>';
  }

  function xCats(d) {
    var by = (d && d.by_category) || {};
    var keys = Object.keys(by).sort(function (a, b) { return Number(by[b]) - Number(by[a]); });
    var max = keys.length ? Number(by[keys[0]]) : 1;
    var total = Number(d && d.total_net) || 0;
    if (!keys.length) {
      return '<section class="u2d-card u2i-empty">' + U.icon('wallet', 24) + '<p>' + esc(T('مفيش بنود في هذه الفترة.', 'No categories in this period.')) + '</p></section>';
    }
    return '<section class="u2x-cats">' +
      '<div class="u2x-cats-h"><b>' + esc(T('التوزيع على البنود', 'Split by category')) + '</b>' +
        '<span>' + esc(T('النسبة من إجمالي المصروف', 'Share of total spend')) + '</span></div>' +
      keys.map(function (k) {
        var v = Number(by[k]) || 0;
        var share = total ? v / total * 100 : 0;
        return '<div class="u2x-cat">' +
          '<span class="u2x-cat-n">' + esc(catName(k)) + '</span>' +
          '<span class="u2x-cat-bar"><i style="width:' + Math.max(2, v / max * 100).toFixed(1) + '%;background:' + (CAT_COLOR[k] || '#8A847C') + '"></i></span>' +
          '<b class="num">' + esc(m(v)) + '</b>' +
          '<em class="num">' + esc(fmt.pct(share, 0)) + '</em>' +
        '</div>';
      }).join('') +
    '</section>';
  }

  function xBar(d) {
    var p = d.params || {};
    var ranges = [
      { id: 'month', label: T('هذا الشهر', 'This month') },
      { id: '30d', label: T('٣٠ يومًا', '30 days') },
      { id: 'all', label: T('الكل', 'All time') }
    ].map(function (r) {
      var on = (p.range || 'all') === r.id;
      return '<button type="button" class="u2x-rg' + (on ? ' is-on' : '') + '" data-act="x-range" data-id="' + esc(r.id) + '">' + esc(r.label) + '</button>';
    }).join('');
    var chips = [{ id: 'all', label: T('كل البنود', 'All categories') }].concat(catKeys().map(function (k) {
      return { id: k, label: catName(k) };
    })).map(function (c) {
      var on = (p.category || 'all') === c.id;
      return '<button type="button" class="u2c-chip' + (on ? ' is-on' : '') + '" data-act="x-cat" data-id="' + esc(c.id) + '">' + esc(c.label) + '</button>';
    }).join('');
    return '<section class="u2x-bar">' +
      '<div class="u2x-rgs">' + ranges + '</div>' +
      '<div class="u2c-chips">' + chips + '</div>' +
    '</section>';
  }

  function xTable(d) {
    var rows = d.rows || [];
    if (!d) return '';
    if (!rows.length) {
      return '<section class="u2d-card u2i-empty">' + U.icon('doc', 24) +
        '<p>' + esc(T('مفيش مصروفات في هذا الاختيار.', 'No expenses in this selection.')) + '</p>' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2x-reset">' + esc(T('إزالة الفلاتر', 'Clear filters')) + '</button></section>';
    }
    var total = Number(d.total_net) || 0;
    var max = rows.reduce(function (s, r) { return Math.max(s, Number(r.net || -r.amount) || 0); }, 1);
    var body = rows.map(function (r) {
      var net = Number(r.net || -r.amount) || 0;
      var share = total ? net / total * 100 : 0;
      return '<tr>' +
        '<td class="c-doc"><b class="num">' + esc(r.no || '—') + '</b><span class="u2i-sub num">' + esc(fmt.date(r.date)) + '</span></td>' +
        '<td class="c-desc">' + esc(r.party || '—') +
          '<span class="u2i-sub">' + esc(tName(r.treasury_id)) + '</span></td>' +
        '<td class="c-cat"><span class="u2x-tag" style="--cc:' + (CAT_COLOR[r.category] || '#8A847C') + '">' + esc(catName(r.category)) + '</span></td>' +
        '<td class="c-net num">' + esc(m(net)) + '</td>' +
        '<td class="c-vat num">' + esc(Number(r.vat) ? m(r.vat) : '—') + '</td>' +
        '<td class="c-paid num">' + esc(m(-Number(r.amount || 0))) + '</td>' +
        '<td class="c-share"><span class="u2x-mini"><i style="width:' + Math.max(2, net / max * 100).toFixed(1) + '%;background:' + (CAT_COLOR[r.category] || '#8A847C') + '"></i></span>' +
          '<em class="num">' + esc(fmt.pct(share, 0)) + '</em></td>' +
      '</tr>';
    }).join('');
    return '<section class="u2x-tbl-wrap">' +
      '<table class="u2x-tbl"><colgroup>' +
        '<col class="w-doc"><col class="w-desc"><col class="w-cat"><col class="w-net"><col class="w-vat"><col class="w-paid"><col class="w-share">' +
      '</colgroup><thead><tr>' +
        '<th class="c-doc">' + esc(T('المستند', 'Document')) + '</th>' +
        '<th class="c-desc">' + esc(T('البيان', 'Description')) + '</th>' +
        '<th class="c-cat">' + esc(T('البند', 'Category')) + '</th>' +
        '<th class="c-net">' + esc(T('الصافي', 'Net')) + '</th>' +
        '<th class="c-vat">' + esc(T('الضريبة', 'VAT')) + '</th>' +
        '<th class="c-paid">' + esc(T('المدفوع', 'Paid')) + '</th>' +
        '<th class="c-share">' + esc(T('من الإجمالي', 'Of total')) + '</th>' +
      '</tr></thead><tbody>' + body + '</tbody></table>' +
    '</section>';
  }

  function loadExpenses(ctx) {
    var f = ctx.filters;
    f.range = f.range || 'all';
    f.category = f.category || 'all';
    return U.api.call('erp_expense_list', { range: f.range, category: f.category }).then(function (d) {
      return { rows: d.rows || [], by_category: d.by_category || {}, total_net: d.total_net || 0,
        total_vat: d.total_vat || 0, total_paid: d.total_paid || 0, params: { range: f.range, category: f.category } };
    });
  }

  function viewExpenses(ctx, d) {
    return '<div class="u2d u2x">' + xHead() + xTip(d) + xHero(d) + xCats(d) + xBar(d) + xTable(d) + '</div>';
  }

  function afterExpenses(ctx, page) {
    var slot = page.querySelector('.u2d-tip-bot');
    if (slot && window.UnoBot && !slot.__mounted) {
      try { slot.__mounted = window.UnoBot.mount(slot, { state: 'happy' }); } catch (e) { console.warn(e); }
    }
  }

  var xActions = {
    'u2x-export': function (ctx) {
      var rows = (ctx && ctx.data && ctx.data.rows) || [];
      if (!rows.length) { U.toast(T('لا بيانات للتصدير', 'Nothing to export'), 'warn'); return; }
      var out = [[T('المستند', 'Document'), T('التاريخ', 'Date'), T('البيان', 'Description'), T('البند', 'Category'),
        T('الخزينة', 'Treasury'), T('الصافي', 'Net'), T('الضريبة', 'VAT'), T('المدفوع', 'Paid')]];
      rows.forEach(function (r) {
        out.push([r.no || '', r.date || '', r.party || '', catName(r.category), tName(r.treasury_id),
          Number(r.net || -r.amount) || 0, r.vat || 0, -Number(r.amount || 0)]);
      });
      U.util.download('uno-expenses-' + U.util.todayISO() + '.csv', U.util.csv(out));
      U.toast(T('تم تصدير المصروفات', 'Expenses exported'));
    },
    'u2x-reset': function (ctx) { ctx.setFilter('category', 'all'); ctx.setFilter('range', 'all'); ctx.reload(); },
    'u2x-vat': function () { U.go('accounting.vat'); }
  };


  /* ======================================================================
     JOURNAL — the ledger
     ====================================================================== */
  var SRC = {
    opening:  { ar: 'افتتاحي', en: 'Opening', tone: 'neutral' },
    stock:    { ar: 'مخزون', en: 'Stock', tone: 'info' },
    sales:    { ar: 'مبيعات', en: 'Sales', tone: 'ok' },
    purchase: { ar: 'مشتريات', en: 'Purchases', tone: 'warn' },
    treasury: { ar: 'خزينة', en: 'Treasury', tone: 'info' },
    manual:   { ar: 'يدوي', en: 'Manual', tone: 'neutral' },
    expense:  { ar: 'مصروف', en: 'Expense', tone: 'warn' }
  };
  function srcOf(k) { return SRC[k] || { ar: k || '—', en: k || '—', tone: 'neutral' }; }

  function jHead() {
    return '<header class="u2d-head">' +
      '<div class="u2d-head-txt">' +
        '<div class="u2d-crumb">' + esc(T('المالية', 'Accounting')) + '</div>' +
        '<h1 class="u2d-h1">' + esc(T('دفتر اليومية', 'Journal')) + '</h1>' +
        '<p class="u2d-sub">' + esc(T('كل قيد بسطوره. اضغط القيد يفتح ويوريك الحسابات المدينة والدائنة — ومجموع المدين لازم يساوي الدائن.',
          'Every entry with its lines. Open one to see the accounts it debits and credits; total debits must equal total credits.')) + '</p>' +
      '</div>' +
      '<div class="u2d-head-act">' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2j-export">' + U.icon('download', 16) + '<span>' + esc(T('تصدير', 'Export')) + '</span></button>' +
      '</div>' +
    '</header>';
  }

  function jTip(d) {
    var rows = (d && d.rows) || [];
    var dr = 0, cr = 0, bySrc = {};
    rows.forEach(function (e) {
      (e.lines || []).forEach(function (l) { dr += Number(l.dr || 0); cr += Number(l.cr || 0); });
      bySrc[e.source] = (bySrc[e.source] || 0) + 1;
    });
    var balanced = Math.abs(dr - cr) < 0.01;
    var topSrc = Object.keys(bySrc).sort(function (a, b) { return bySrc[b] - bySrc[a]; })[0];
    var tip, act, actLabel;
    if (!balanced) {
      tip = T('مجموع المدين ' + m(dr) + ' ومجموع الدائن ' + m(cr) + ' — في فرق. القيود لازم تتوازن قبل الإقفال.',
              'Debits total ' + m(dr) + ' and credits ' + m(cr) + '. Entries must balance before closing.');
      act = 'u2j-export'; actLabel = T('صدّر وراجع', 'Export and check');
    } else if (topSrc) {
      tip = T('الدفتر متوازن: ' + n(rows.length) + ' قيد، وأكترها من ' + U.L(srcOf(topSrc)) + ' (' + n(bySrc[topSrc]) + ').',
              'The ledger balances: ' + n(rows.length) + ' entries, mostly ' + U.L(srcOf(topSrc)) + ' (' + n(bySrc[topSrc]) + ').');
      act = 'u2j-src'; actLabel = T('اعرض ' + U.L(srcOf(topSrc)), 'Show ' + U.L(srcOf(topSrc)));
    } else {
      tip = T('مفيش قيود في هذا الاختيار.', 'No entries in this selection.');
      act = 'u2j-reset'; actLabel = T('إزالة الفلاتر', 'Clear filters');
    }
    return '<section class="u2d-tip">' +
      '<span class="u2d-tip-bot" data-bot aria-hidden="true"></span>' +
      '<div class="u2d-tip-txt"><b>' + esc(T('مساعد أونو', 'Uno assistant')) + '</b><p>' + esc(tip) + '</p></div>' +
      '<button type="button" class="u2d-tip-act" data-act="' + esc(act) + '" data-id="' + esc(topSrc || '') + '">' + esc(actLabel) + '</button>' +
    '</section>';
  }

  function jStrip(d) {
    var rows = (d && d.rows) || [];
    var dr = 0, cr = 0;
    rows.forEach(function (e) { (e.lines || []).forEach(function (l) { dr += Number(l.dr || 0); cr += Number(l.cr || 0); }); });
    var balanced = Math.abs(dr - cr) < 0.01;
    return '<section class="u2j-strip">' +
      '<div class="u2j-cell"><span>' + esc(T('قيود', 'Entries')) + '</span><b class="num">' + esc(n(rows.length)) + '</b></div>' +
      '<div class="u2j-cell"><span>' + esc(T('مدين', 'Debit')) + '</span><b class="num">' + esc(m(dr)) + '</b></div>' +
      '<div class="u2j-cell"><span>' + esc(T('دائن', 'Credit')) + '</span><b class="num">' + esc(m(cr)) + '</b></div>' +
      '<div class="u2j-cell u2j-bal ' + (balanced ? 'is-ok' : 'is-bad') + '"><span>' + esc(T('التوازن', 'Balance')) + '</span>' +
        '<b>' + U.icon(balanced ? 'check' : 'alert', 15) + esc(balanced ? T('متوازن', 'Balanced') : T('فرق', 'Mismatch')) + '</b></div>' +
    '</section>';
  }

  function jBar(d) {
    var p = d.params || {};
    var ranges = [
      { id: 'month', label: T('هذا الشهر', 'This month') },
      { id: '30d', label: T('٣٠ يومًا', '30 days') },
      { id: 'all', label: T('الكل', 'All time') }
    ].map(function (r) {
      var on = (p.range || 'all') === r.id;
      return '<button type="button" class="u2x-rg' + (on ? ' is-on' : '') + '" data-act="j-range" data-id="' + esc(r.id) + '">' + esc(r.label) + '</button>';
    }).join('');
    var chips = [{ id: 'all', label: T('كل المصادر', 'All sources') }].concat(Object.keys(SRC).map(function (k) {
      return { id: k, label: U.L(SRC[k]) };
    })).map(function (c) {
      var on = (p.source || 'all') === c.id;
      return '<button type="button" class="u2c-chip' + (on ? ' is-on' : '') + '" data-act="j-src" data-id="' + esc(c.id) + '">' + esc(c.label) + '</button>';
    }).join('');
    return '<section class="u2x-bar">' +
      '<div class="u2x-rgs">' + ranges + '</div>' +
      '<div class="u2c-chips">' + chips + '</div>' +
      '<label class="u2c-search">' + U.icon('search', 16) +
        '<input type="search" inputmode="search" data-u2j-search value="' + esc(p.q || '') + '" placeholder="' + esc(T('رقم القيد أو البيان…', 'Entry no. or memo…')) + '">' +
      '</label>' +
    '</section>';
  }

  var jAll = [], jShown = 0, J_PAGE = 50;
  function jList(d) {
    var rows = (d && d.rows) || [];
    var names = (d && d.names) || {};
    if (!d) return '';
    if (!rows.length) {
      return '<section class="u2d-card u2i-empty">' + U.icon('book', 24) +
        '<p>' + esc(T('مفيش قيود في هذا الاختيار.', 'No entries in this selection.')) + '</p>' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2j-reset">' + esc(T('إزالة الفلاتر', 'Clear filters')) + '</button></section>';
    }
    function acctName(code) {
      var n2 = names[code];
      if (!n2) return code;
      return code + ' · ' + (U.state.lang === 'ar' ? n2.ar : (n2.en || n2.ar));
    }
    jAll = rows.map(function (e, i) {
      var src = srcOf(e.source);
      var memo = U.state.lang === 'ar' ? e.memo_ar : (e.memo_en || e.memo_ar);
      var lines = (e.lines || []).map(function (l) {
        return '<div class="u2j-l">' +
          '<span class="u2j-acct">' + esc(acctName(l.acct)) + '</span>' +
          '<span class="num u2j-dr">' + esc(Number(l.dr) ? m(l.dr) : '—') + '</span>' +
          '<span class="num u2j-cr">' + esc(Number(l.cr) ? m(l.cr) : '—') + '</span>' +
        '</div>';
      }).join('');
      return '<li class="u2j-e" data-u2j-id="' + esc(e.id) + '">' +
        '<button type="button" class="u2j-h" data-act="u2j-open" aria-expanded="false" id="u2j-h-' + i + '">' +
          '<span class="u2j-no"><b class="num">' + esc(e.no || '—') + '</b><em class="num">' + esc(fmt.date(e.date)) + '</em></span>' +
          '<span class="u2j-memo">' + esc(memo || '—') +
            (e.doc ? '<em>· ' + esc(e.doc) + '</em>' : '') + '</span>' +
          '<span class="u2d-chip is-' + esc(src.tone) + '">' + esc(U.L(src)) + '</span>' +
          '<b class="u2j-tot num">' + esc(m(e.total || 0)) + '</b>' +
          '<span class="u2j-chev" aria-hidden="true">' + U.icon('chevDown', 15) + '</span>' +
        '</button>' +
        '<div class="u2j-lines"><div class="u2j-lh"><span>' + esc(T('الحساب', 'Account')) + '</span>' +
          '<span>' + esc(T('مدين', 'Debit')) + '</span><span>' + esc(T('دائن', 'Credit')) + '</span></div>' + lines + '</div>' +
      '</li>';
    });
    jShown = Math.min(J_PAGE, jAll.length);
    var body = jAll.slice(0, jShown).join('');
    var rest = jAll.length - jShown;
    return '<section class="u2j-wrap">' +
      '<div class="u2j-head"><span>' + esc(T('القيد', 'Entry')) + '</span><span>' + esc(T('البيان', 'Memo')) + '</span>' +
        '<span>' + esc(T('المصدر', 'Source')) + '</span><span class="u2j-r">' + esc(T('المبلغ', 'Amount')) + '</span><span></span></div>' +
      '<ul class="u2j-list">' + body + '</ul>' +
      (rest > 0 || jAll.length > J_PAGE
        ? '<div class="u2j-foot"><span class="num" id="u2j-count">' + esc(T('عرض ', 'Showing ') + n(jShown) + T(' من ', ' of ') + n(jAll.length)) + '</span>' +
          '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2j-more"' + (rest > 0 ? '' : ' hidden') + '>' +
            esc(T('عرض ' + n(Math.min(J_PAGE, rest)) + ' أكثر', 'Show ' + n(Math.min(J_PAGE, rest)) + ' more')) + '</button></div>'
        : '') +
    '</section>';
  }

  function loadJournal(ctx) {
    var f = ctx.filters;
    f.range = f.range || 'all';
    f.source = f.source || 'all';
    return Promise.all([
      U.api.call('erp_journal_list', { range: f.range, source: f.source, q: f.q || '' }),
      U.api.call('erp_trial_balance', {}).catch(function () { return null; })
    ]).then(function (res) {
      var d = res[0] || {};
      var names = {};
      ((res[1] && res[1].rows) || []).forEach(function (r) { names[r.code] = { ar: r.ar, en: r.en || r.ar }; });
      return { rows: d.rows || [], count: d.count || 0, names: names, params: { range: f.range, source: f.source, q: f.q || '' } };
    });
  }

  function viewJournal(ctx, d) {
    return '<div class="u2d u2j">' + jHead() + jTip(d) + jStrip(d) + jBar(d) + jList(d) + '</div>';
  }

  var jFocus = false, jTimer = null;
  function afterJournal(ctx, page) {
    var slot = page.querySelector('.u2d-tip-bot');
    if (slot && window.UnoBot && !slot.__mounted) {
      try { slot.__mounted = window.UnoBot.mount(slot, { state: 'happy' }); } catch (e) { console.warn(e); }
    }
    var input = page.querySelector('[data-u2j-search]');
    if (input) {
      if (jFocus) { input.focus(); try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {} jFocus = false; }
      input.addEventListener('input', function () {
        var v = input.value;
        clearTimeout(jTimer);
        jTimer = setTimeout(function () { jFocus = true; ctx.setFilter('q', v); ctx.reload(); }, 420);
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); clearTimeout(jTimer); jFocus = true; ctx.setFilter('q', input.value); ctx.reload(); }
      });
    }
  }

  var jActions = {
    'u2j-open': function (ctx, el) {
      var li = el.closest ? el.closest('.u2j-e') : null;
      if (!li) return;
      var open = li.classList.toggle('is-open');
      el.setAttribute('aria-expanded', open ? 'true' : 'false');
    },
    'u2j-more': function (ctx, el) {
      var ul = document.querySelector('.u2j-list');
      if (!ul) return;
      var next = jAll.slice(jShown, jShown + J_PAGE);
      if (!next.length) return;
      ul.insertAdjacentHTML('beforeend', next.join(''));
      jShown += next.length;
      var count = document.getElementById('u2j-count');
      if (count) count.textContent = T('عرض ', 'Showing ') + n(jShown) + T(' من ', ' of ') + n(jAll.length);
      var rest = jAll.length - jShown;
      if (el) {
        if (rest <= 0) { el.hidden = true; }
        else { el.textContent = T('عرض ' + n(Math.min(J_PAGE, rest)) + ' أكثر', 'Show ' + n(Math.min(J_PAGE, rest)) + ' more'); }
      }
    },
    'u2j-src': function (ctx, el) { ctx.setFilter('source', el.getAttribute('data-id')); ctx.reload(); },
    'u2j-reset': function (ctx) { ctx.setFilter('source', 'all'); ctx.setFilter('range', 'all'); ctx.setFilter('q', ''); ctx.reload(); },
    'u2j-export': function (ctx) {
      var rows = (ctx && ctx.data && ctx.data.rows) || [];
      if (!rows.length) { U.toast(T('لا بيانات للتصدير', 'Nothing to export'), 'warn'); return; }
      var out = [[T('القيد', 'Entry'), T('التاريخ', 'Date'), T('المستند', 'Document'), T('البيان', 'Memo'),
        T('المصدر', 'Source'), T('الحساب', 'Account'), T('مدين', 'Debit'), T('دائن', 'Credit')]];
      rows.forEach(function (e) {
        (e.lines || []).forEach(function (l) {
          out.push([e.no || '', e.date || '', e.doc || '', U.state.lang === 'ar' ? e.memo_ar : (e.memo_en || e.memo_ar),
            U.L(srcOf(e.source)), l.acct, Number(l.dr) || 0, Number(l.cr) || 0]);
        });
      });
      U.util.download('uno-journal-' + U.util.todayISO() + '.csv', U.util.csv(out));
      U.toast(T('تم تصدير الدفتر', 'Journal exported'));
    }
  };


  /* ======================================================================
     VAT — the return
     ====================================================================== */
  function vHead() {
    return '<header class="u2d-head">' +
      '<div class="u2d-head-txt">' +
        '<div class="u2d-crumb">' + esc(T('المالية', 'Accounting')) + '</div>' +
        '<h1 class="u2d-h1">' + esc(T('ضريبة القيمة المضافة', 'VAT')) + '</h1>' +
        '<p class="u2d-sub">' + esc(T('ضريبة المخرجات ناقص ضريبة المدخلات القابلة للخصم، على فترة الإقرار. الأرقام من القيود نفسها، مش محسوبة هنا.',
          'Output VAT less recoverable input VAT, over the return period. The figures come from the ledger itself, not from arithmetic on this page.')) + '</p>' +
      '</div>' +
      '<div class="u2d-head-act">' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2v-export">' + U.icon('download', 16) + '<span>' + esc(T('تصدير', 'Export')) + '</span></button>' +
      '</div>' +
    '</header>';
  }

  function vTip(d) {
    var net = Number(d && d.net) || 0;
    var out = Number(d && d.output) || 0;
    var inn = Number(d && d.input) || 0;
    var tip, act, actLabel;
    if (net > 0) {
      tip = T('المستحق عن الفترة ' + m(net) + ' ج.م. ده مخرجات ' + m(out) + ' ناقص مدخلات ' + m(inn) + '. راجعه قبل ما يتقدّم.',
              m(net) + ' EGP is due for the period: output ' + m(out) + ' less input ' + m(inn) + '. Check it before it is filed.');
      act = 'u2v-open'; actLabel = T('افتح الأستاذ', 'Open the ledger');
    } else if (net < 0) {
      tip = T('الفترة دي ليك ' + m(Math.abs(net)) + ' رصيد ضريبة مدخلات، يترحّل على الفترة الجاية.',
              'This period carries ' + m(Math.abs(net)) + ' of input VAT credit into the next one.');
      act = 'u2v-open'; actLabel = T('افتح الأستاذ', 'Open the ledger');
    } else {
      tip = T('مفيش ضريبة مستحقة في الفترة دي.', 'Nothing is due in this period.');
      act = 'u2x-vat-range'; actLabel = T('غيّر الفترة', 'Change period');
    }
    return '<section class="u2d-tip">' +
      '<span class="u2d-tip-bot" data-bot aria-hidden="true"></span>' +
      '<div class="u2d-tip-txt"><b>' + esc(T('مساعد أونو', 'Uno assistant')) + '</b><p>' + esc(tip) + '</p></div>' +
      '<button type="button" class="u2d-tip-act" data-act="' + esc(act) + '">' + esc(actLabel) + '</button>' +
    '</section>';
  }

  function vPeriod(d) {
    var p = d.params || {};
    var ranges = [
      { id: 'month', label: T('هذا الشهر', 'This month') },
      { id: '30d', label: T('٣٠ يومًا', '30 days') },
      { id: 'all', label: T('الكل', 'All time') }
    ].map(function (r) {
      var on = (p.range || 'month') === r.id;
      return '<button type="button" class="u2x-rg' + (on ? ' is-on' : '') + '" data-act="u2v-range" data-id="' + esc(r.id) + '">' + esc(r.label) + '</button>';
    }).join('');
    return '<section class="u2v-per">' +
      '<div class="u2x-rgs">' + ranges + '</div>' +
      '<span class="u2v-span">' + esc(T('الفترة ', 'Period ') + fmt.date(d.from) + ' → ' + fmt.date(d.to)) + '</span>' +
    '</section>';
  }

  function vDoc(d) {
    var out = Number(d.output || 0), inn = Number(d.input || 0), base = Number(d.sales_base || 0), net = Number(d.net || 0);
    var effRate = base > 0 ? out / base * 100 : 0;
    function line(n2, label, note, value, cls) {
      return '<div class="u2v-l' + (cls ? ' ' + cls : '') + '">' +
        '<span class="u2v-n">' + esc(n2) + '</span>' +
        '<span class="u2v-lb">' + esc(label) + (note ? '<em>' + esc(note) + '</em>' : '') + '</span>' +
        '<b class="num">' + esc(value) + '</b>' +
      '</div>';
    }
    return '<section class="u2v-doc">' +
      '<div class="u2v-doc-h">' +
        '<span class="u2v-doc-t">' + esc(T('إقرار ضريبة القيمة المضافة', 'Value added tax return')) + '</span>' +
        '<span class="u2v-doc-p num">' + esc(fmt.date(d.from) + ' → ' + fmt.date(d.to)) + '</span>' +
      '</div>' +
      line('1', T('المبيعات الخاضعة للضريبة', 'Taxable sales'), T('الوعاء', 'the base'), m(base)) +
      line('2', T('ضريبة المخرجات', 'Output VAT'), fmt.pct(effRate, 1), m(out)) +
      line('3', T('ضريبة المدخلات القابلة للخصم', 'Recoverable input VAT'), T('مشتريات ومصروفات بفاتورة', 'purchases and expenses with a tax invoice'), '−' + m(inn)) +
      '<div class="u2v-l is-total">' +
        '<span class="u2v-n"></span>' +
        '<span class="u2v-lb">' + esc(net >= 0 ? T('الصافي المستحق', 'Net due') : T('رصيد ليك', 'Credit carried')) + '</span>' +
        '<b class="num">' + esc(m(Math.abs(net))) + '</b>' +
      '</div>' +
    '</section>';
  }

  function vSide(d) {
    var out = Number(d.output || 0), inn = Number(d.input || 0), net = Number(d.net || 0);
    var base = Number(d.sales_base || 0);
    return '<aside class="u2v-side">' +
      '<span class="u2v-side-lb">' + esc(net >= 0 ? T('المستحق للفترة', 'Due for the period') : T('رصيد ضريبة ليك', 'Your VAT credit')) + '</span>' +
      '<div class="u2v-big num">' + esc(m(Math.abs(net))) + '<span>' + esc(cur()) + '</span></div>' +
      '<div class="u2v-eq" dir="ltr"><span class="num">' + esc(m(out)) + '</span><i>−</i><span class="num">' + esc(m(inn)) + '</span><i>=</i><span class="num">' + esc(m(net)) + '</span></div>' +
      '<div class="u2v-side-row"><span>' + esc(T('ضريبة على المبيعات', 'Effective rate on sales')) + '</span><b class="num">' + esc(base > 0 ? fmt.pct(out / base * 100, 1) : '—') + '</b></div>' +
      '<div class="u2v-side-row"><span>' + esc(T('وعاء المبيعات', 'Sales base')) + '</span><b class="num">' + esc(m(base)) + '</b></div>' +
      '<p class="u2v-note">' + esc(T('الإقرار بيتقدّم على أساس القيود المرحّلة. لو في فاتورة مشاء مرحّلة، الرقم هنا مش هتشوفها.',
        'The return is built from posted entries. An invoice that was never posted will not appear here.')) + '</p>' +
    '</aside>';
  }

  function loadVat(ctx) {
    var f = ctx.filters;
    f.range = f.range || 'month';
    return U.api.call('erp_vat_report', { range: f.range }).then(function (d) {
      d.params = { range: f.range };
      return d;
    });
  }

  function viewVat(ctx, d) {
    return '<div class="u2d u2v">' + vHead() + vTip(d) + vPeriod(d) +
      '<div class="u2v-grid">' + vDoc(d) + vSide(d) + '</div>' +
    '</div>';
  }

  function afterVat(ctx, page) {
    var slot = page.querySelector('.u2d-tip-bot');
    if (slot && window.UnoBot && !slot.__mounted) {
      try { slot.__mounted = window.UnoBot.mount(slot, { state: 'happy' }); } catch (e) { console.warn(e); }
    }
  }

  var vActions = {
    'u2v-range': function (ctx, el) { ctx.setFilter('range', el.getAttribute('data-id')); ctx.reload(); },
    'u2x-vat-range': function (ctx) { ctx.setFilter('range', 'all'); ctx.reload(); },
    'u2v-open': function () { U.go('accounting.journal', { source: 'all' }); },
    'u2v-export': function (ctx) {
      var d = (ctx && ctx.data) || null;
      if (!d) { U.toast(T('لا بيانات للتصدير', 'Nothing to export'), 'warn'); return; }
      var out = [[T('البند', 'Line'), T('المبلغ', 'Amount')],
        [T('الفترة', 'Period'), (d.from || '') + ' → ' + (d.to || '')],
        [T('المبيعات الخاضعة للضريبة', 'Taxable sales'), d.sales_base || 0],
        [T('ضريبة المخرجات', 'Output VAT'), d.output || 0],
        [T('ضريبة المدخلات', 'Input VAT'), d.input || 0],
        [T('الصافي', 'Net'), d.net || 0]];
      U.util.download('uno-vat-' + U.util.todayISO() + '.csv', U.util.csv(out));
      U.toast(T('تم تصدير الإقرار', 'VAT return exported'));
    }
  };


  /* ======================================================================
     SUPPLIERS — the payables runway
     ====================================================================== */
  function supHead() {
    return '<header class="u2d-head">' +
      '<div class="u2d-head-txt">' +
        '<div class="u2d-crumb">' + esc(T('المشتريات', 'Purchasing')) + '</div>' +
        '<h1 class="u2d-h1">' + esc(T('الموردون', 'Suppliers')) + '</h1>' +
        '<p class="u2d-sub">' + esc(T('اللي علينا لكل مورد ومتى يستحق. الشريط بيوريك فين المورد من مدة السداد: أخضر لسه في المدة، أحمر عدّى.',
          'What we owe each supplier and when it falls due. The bar shows where each supplier stands against its terms: green inside the terms, red past them.')) + '</p>' +
      '</div>' +
      '<div class="u2d-head-act">' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2s-export">' + U.icon('download', 16) + '<span>' + esc(T('تصدير', 'Export')) + '</span></button>' +
      '</div>' +
    '</header>';
  }

  function supTip(d) {
    var rows = (d && d.rows) || [];
    var late = rows.filter(function (r) { return Number(r.overdue_days) > 0; })
      .sort(function (a, b) { return Number(b.overdue_days) - Number(a.overdue_days); })[0];
    var big = rows.slice().sort(function (a, b) { return Number(b.balance) - Number(a.balance); })[0];
    var tip, act, actLabel;
    if (late) {
      tip = T('«' + U.L(late) + '» متأخر ' + n(late.overdue_days) + ' يوم ورصيده ' + m(late.balance) + '. دفعه دلوقتي أرخص من إنك تستنى.',
              U.L(late) + ' is ' + n(late.overdue_days) + ' days late on ' + m(late.balance) + '. Paying it now is cheaper than waiting.');
      act = 'u2s-late'; actLabel = T('اعرض المتأخرين', 'Show late ones');
    } else if (big) {
      tip = T('أكبر رصيد عند «' + U.L(big) + '» بـ' + m(big.balance) + ' من أصل ' + m((d.totals || {}).balance || 0) + '.',
              'The largest balance is ' + U.L(big) + ' at ' + m(big.balance) + ' of ' + m((d.totals || {}).balance || 0) + '.');
      act = 'u2s-big'; actLabel = T('افتح الأكبر', 'Open the largest');
    } else {
      tip = T('مفيش مستحقات لموردين في الوقت ده.', 'No supplier balances right now.');
      act = 'u2s-export'; actLabel = T('صدّر القائمة', 'Export the list');
    }
    return '<section class="u2d-tip">' +
      '<span class="u2d-tip-bot" data-bot aria-hidden="true"></span>' +
      '<div class="u2d-tip-txt"><b>' + esc(T('مساعد أونو', 'Uno assistant')) + '</b><p>' + esc(tip) + '</p></div>' +
      '<button type="button" class="u2d-tip-act" data-act="' + esc(act) + '" data-id="' + esc(big ? big.id : '') + '">' + esc(actLabel) + '</button>' +
    '</section>';
  }

  function supStrip(d) {
    var rows = (d && d.rows) || [];
    var tot = (d && d.totals) || {};
    var late = rows.filter(function (r) { return Number(r.overdue_days) > 0; });
    var big = rows.slice().sort(function (a, b) { return Number(b.balance) - Number(a.balance); })[0];
    return '<section class="u2s-strip">' +
      '<div class="u2s-cell u2s-main"><span>' + esc(T('إجمالي المستحق للموردين', 'Total owed to suppliers')) + '</span>' +
        '<b class="num">' + esc(m(tot.balance || 0)) + '<em>' + esc(cur()) + '</em></b></div>' +
      '<div class="u2s-cell"><span>' + esc(T('موردون', 'Suppliers')) + '</span><b class="num">' + esc(n(rows.length)) + '</b></div>' +
      '<div class="u2s-cell' + (late.length ? ' is-bad' : '') + '"><span>' + esc(T('متأخرون', 'Late')) + '</span><b class="num">' + esc(n(late.length)) + '</b></div>' +
      '<div class="u2s-cell"><span>' + esc(T('أكبر رصيد', 'Largest')) + '</span><b class="num">' + esc(big ? m(big.balance) : '—') + '</b>' +
        (big ? '<em>' + esc(U.L(big)) + '</em>' : '') + '</div>' +
    '</section>';
  }

  /* where the supplier sits between "fresh" and "past terms" */
  function runway(r) {
    var terms = Number(r.terms) || 0;
    var late = Number(r.overdue_days) || 0;
    /* late outranks the terms: a cash supplier can still be past its due date */
    if (!terms && !late) {
      return '<div class="u2s-run"><span class="u2s-run-t is-cash">' + esc(T('بيع نقدي — بدون أجل', 'Cash — no terms')) + '</span></div>';
    }
    var pct, label, cls;
    if (late > 0) {
      pct = 100;
      cls = 'is-late';
      label = T('متأخر ' + n(late) + ' يوم', n(late) + ' days late');
    } else {
      /* the bar fills as the term is used up, so a longer bar means less time left */
      var since = r.last_date ? U.util.daysBetween(r.last_date, U.util.todayISO()) : 0;
      var left = Math.max(0, terms - since);
      pct = Math.max(4, Math.min(100, since / terms * 100));
      cls = left <= 5 ? 'is-soon' : 'is-ok';
      label = T('مستحق خلال ' + n(left) + ' يوم', 'due in ' + n(left) + ' days');
    }
    return '<div class="u2s-run">' +
      '<span class="u2s-track"><i class="' + cls + '" style="width:' + pct.toFixed(1) + '%"></i></span>' +
      '<span class="u2s-run-t ' + cls + '">' + esc(label) + '</span>' +
    '</div>';
  }

  function supList(d) {
    var rows = (d && d.rows) || [];
    if (!d) return '';
    if (!rows.length) {
      return '<section class="u2d-card u2i-empty">' + U.icon('users', 24) +
        '<p>' + esc(T('مفيش موردين في هذا الاختيار.', 'No suppliers in this selection.')) + '</p></section>';
    }
    return '<section class="u2s-wrap">' +
      '<div class="u2s-head"><span class="u2s-hnm">' + esc(T('المورد', 'Supplier')) + '</span>' +
        '<span class="u2s-hp">' + esc(T('الهاتف', 'Phone')) + '</span>' +
        '<span>' + esc(T('السداد', 'Terms')) + '</span>' +
        '<span class="u2s-ho">' + esc(T('فواتير مفتوحة', 'Open')) + '</span>' +
        '<span class="u2s-r">' + esc(T('الرصيد', 'Balance')) + '</span>' +
        '<span class="u2s-hrun">' + esc(T('الموقف من الأجل', 'Against terms')) + '</span></div>' +
      '<ul class="u2s-list">' + rows.map(function (r) {
        var late = Number(r.overdue_days) > 0;
        return '<li class="u2s-row">' +
          '<button type="button" class="u2s-b" data-act="u2s-open" data-id="' + esc(r.id) + '">' +
            '<span class="u2s-nm"><span class="u2s-av" aria-hidden="true">' + esc(initial(U.L(r))) + '</span>' +
              '<span class="u2s-nmt"><b>' + esc(U.L(r)) + '</b><em class="num">' + esc(r.code || '') + '</em></span></span>' +
            '<span class="u2s-ph num" dir="ltr">' + esc(r.phone || '—') + '</span>' +
            '<span class="u2s-terms num">' + esc(Number(r.terms) ? n(r.terms) + ' ' + T('يوم', 'days') : T('نقدي', 'Cash')) + '</span>' +
            '<span class="u2s-open num">' + esc(n(r.open_invoices || 0)) + '</span>' +
            '<span class="u2s-bal num' + (late ? ' is-late' : '') + '">' + esc(m(r.balance || 0)) + '</span>' +
            runway(r) +
          '</button>' +
        '</li>';
      }).join('') + '</ul>' +
    '</section>';
  }

  function loadSuppliers(ctx) {
    var f = ctx.filters;
    return U.api.call('erp_supplier_list', { q: f.q || '' }).then(function (d) {
      return { rows: d.rows || [], totals: d.totals || {}, params: { q: f.q || '' } };
    });
  }

  function viewSuppliers(ctx, d) {
    return '<div class="u2d u2s">' + supHead() + supTip(d) + supStrip(d) +
      '<section class="u2c-bar"><span class="u2t-hint">' + esc(T('اضغط أي مورد لملفه وكشف حسابه', 'Open a supplier for its file and statement')) + '</span>' +
        '<label class="u2c-search">' + U.icon('search', 16) +
          '<input type="search" inputmode="search" data-u2s-search value="' + esc((d.params || {}).q || '') + '" placeholder="' + esc(T('اسم المورد أو الكود…', 'Supplier or code…')) + '">' +
        '</label></section>' +
      supList(d) +
    '</div>';
  }

  var sFocus = false, sTimer = null;
  function afterSuppliers(ctx, page) {
    var slot = page.querySelector('.u2d-tip-bot');
    if (slot && window.UnoBot && !slot.__mounted) {
      try { slot.__mounted = window.UnoBot.mount(slot, { state: 'happy' }); } catch (e) { console.warn(e); }
    }
    var input = page.querySelector('[data-u2s-search]');
    if (input) {
      if (sFocus) { input.focus(); try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {} sFocus = false; }
      input.addEventListener('input', function () {
        var v = input.value;
        clearTimeout(sTimer);
        sTimer = setTimeout(function () { sFocus = true; ctx.setFilter('q', v); ctx.reload(); }, 420);
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); clearTimeout(sTimer); sFocus = true; ctx.setFilter('q', input.value); ctx.reload(); }
      });
    }
  }

  var supActions = {
    'u2s-open': function (ctx, el) {
      var id = el.getAttribute('data-id');
      if (id) U.go('purchasing.supplier', { id: id });
    },
    'u2s-late': function (ctx) {
      var rows = (ctx.data && ctx.data.rows) || [];
      var late = rows.filter(function (r) { return Number(r.overdue_days) > 0; })
        .sort(function (a, b) { return Number(b.overdue_days) - Number(a.overdue_days); })[0];
      if (late) U.go('purchasing.supplier', { id: late.id });
    },
    'u2s-big': function (ctx, el) {
      var id = el.getAttribute('data-id');
      if (id) U.go('purchasing.supplier', { id: id });
    },
    'u2s-export': function (ctx) {
      var rows = (ctx && ctx.data && ctx.data.rows) || [];
      if (!rows.length) { U.toast(T('لا بيانات للتصدير', 'Nothing to export'), 'warn'); return; }
      var out = [[T('المورد', 'Supplier'), T('الكود', 'Code'), T('الهاتف', 'Phone'), T('الأجل', 'Terms'),
        T('فواتير مفتوحة', 'Open invoices'), T('الرصيد', 'Balance'), T('متأخر (يوم)', 'Late (days)')]];
      rows.forEach(function (r) {
        out.push([U.L(r), r.code || '', r.phone || '', r.terms || 0, r.open_invoices || 0, r.balance || 0, r.overdue_days || 0]);
      });
      U.util.download('uno-suppliers-' + U.util.todayISO() + '.csv', U.util.csv(out));
      U.toast(T('تم تصدير الموردين', 'Suppliers exported'));
    }
  };


  /* ======================================================================
     STOCK LEDGER — the movement stream
     The question here is not "how much" but "what changed, and does the
     balance still add up". So the screen is a dated stream, and the check
     that the movements equal the stored balances sits right above it.
     ====================================================================== */
  var L_PAGE = 25;

  var L_SRC = {
    opening: { ar: 'رصيد افتتاحي', en: 'Opening', tone: 'neutral' },
    purchase: { ar: 'شراء', en: 'Purchase', tone: 'info' },
    purchase_return: { ar: 'مرتجع شراء', en: 'Purchase return', tone: 'warn' },
    sale: { ar: 'بيع', en: 'Sale', tone: 'ok' },
    sale_return: { ar: 'مرتجع بيع', en: 'Sale return', tone: 'warn' },
    transfer_in: { ar: 'تحويل وارد', en: 'Transfer in', tone: 'info' },
    transfer_out: { ar: 'تحويل صادر', en: 'Transfer out', tone: 'info' },
    count_adjust: { ar: 'تسوية جرد', en: 'Count adjustment', tone: 'neutral' },
    waste: { ar: 'هالك', en: 'Waste', tone: 'bad' },
    repair_part: { ar: 'قطعة صيانة', en: 'Repair part', tone: 'neutral' }
  };
  function lSrc(t) { return L_SRC[t] || { ar: t || '—', en: t || '—', tone: 'neutral' }; }
  function q(v) { return fmt.qty ? fmt.qty(v) : n(v); }

  function lRange(f) {
    var today = U.util.todayISO();
    var r = f.range || 'month';
    if (r === 'today') return { from: today, to: today };
    if (r === 'week') return { from: U.util.addDays(today, -6), to: today };
    if (r === 'year') return { from: today.slice(0, 4) + '-01-01', to: today };
    return { from: today.slice(0, 7) + '-01', to: today };
  }
  function lMeta() {
    var meta = (U.state && U.state.meta) || {};
    var whs = {}, prods = {};
    (meta.warehouses || []).forEach(function (w) { whs[w.id] = w; });
    (meta.products || []).forEach(function (p) { prods[p.id] = p; });
    return { whs: whs, prods: prods };
  }
  function lWhName(id) {
    var w = lMeta().whs[id];
    return w ? U.L(w) : (id || '—');
  }
  function lProd(id) { return lMeta().prods[id] || {}; }

  function lHead() {
    return '<header class="u2d-head">' +
      '<div class="u2d-head-txt">' +
        '<div class="u2d-crumb">' + esc(T('المخزون', 'Inventory')) + '</div>' +
        '<h1 class="u2d-h1">' + esc(T('حركات المخزون', 'Stock ledger')) + '</h1>' +
        '<p class="u2d-sub">' + esc(T('كل تغيير في الكمية بيتسجل هنا، والرصيد بيتحسب من الحركات ومش بيتعدل بإيد. الشاشة دي هي الدليل.',
          'Every quantity change is recorded here. Balances are derived from movements, never edited by hand. This screen is the proof.')) + '</p>' +
      '</div>' +
      '<div class="u2d-head-act">' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2l-export">' + U.icon('download', 16) +
          '<span>' + esc(T('تصدير الصفحة', 'Export page')) + '</span></button>' +
        '<button type="button" class="u2d-btn u2d-btn-primary" data-act="open-move">' + U.icon('plus', 16) +
          '<span>' + esc(T('تسوية يدوية', 'Manual adjustment')) + '</span></button>' +
      '</div>' +
    '</header>';
  }

  function lTip(d) {
    var rec = d && d.rec;
    var tip, act, label;
    if (rec && rec.ok) {
      tip = T('مجموع الحركات طابق الأرصدة المحفوظة في ' + n(rec.checked) + ' رصيد (صنف × مستودع). مفيش فرق يستاهل وقفة.',
              'The movements add up to the stored balances across ' + n(rec.checked) + ' item/warehouse balances. No difference to chase.');
      act = 'u2l-bal'; label = T('افتح الأرصدة', 'Open balances');
    } else if (rec && (rec.mismatches || []).length) {
      var k = (rec.mismatches || []).length;
      tip = T('فيه ' + n(k) + ' رصيد مش مطابق للحركات. ده بيتشاف قبل أي تقفيل شهر.',
              n(k) + ' balances do not match their movements. Worth a look before any month close.');
      act = 'u2l-bal'; label = T('راجع الأرصدة', 'Review balances');
    } else {
      var tot = (d && d.totals) || {};
      tip = T('في الفترة دي ' + n(tot.count || 0) + ' حركة: داخل ' + q(tot.in_qty || 0) + ' وحدة وخارج ' + q(tot.out_qty || 0) + '.',
              n(tot.count || 0) + ' movements in this range: ' + q(tot.in_qty || 0) + ' units in, ' + q(tot.out_qty || 0) + ' out.');
      act = 'u2l-export'; label = T('صدّر الحركات', 'Export the movements');
    }
    return '<section class="u2d-tip">' +
      '<span class="u2d-tip-bot" data-bot aria-hidden="true"></span>' +
      '<div class="u2d-tip-txt"><b>' + esc(T('مساعد أونو', 'Uno assistant')) + '</b><p>' + esc(tip) + '</p></div>' +
      '<button type="button" class="u2d-tip-act" data-act="' + esc(act) + '">' + esc(label) + '</button>' +
    '</section>';
  }

  function lStrip(d) {
    var s = (d && d.summary) || {};
    var wh = ((d && d.params) || {}).warehouse;
    return '<section class="u2l-strip">' +
      '<div class="u2l-cell u2l-main"><span>' + esc(T('قيمة المخزون بالتكلفة', 'Stock value at cost')) + '</span>' +
        '<b class="num">' + esc(m(s.stock_value || 0)) + '<em>' + esc(cur()) + '</em></b>' +
        /* the figure is the value the movements posted, summed and rounded once - the same basis the inventory
           account is tied against. The old note still said "moving average", which this number is not. */
        '<em>' + esc(T('بقيمة الحركات المرحّلة', 'Posted value of the movements')) + '</em></div>' +
      '<div class="u2l-cell"><span>' + esc(T('حركات الفترة', 'Movements')) + '</span>' +
        '<b class="num">' + esc(n(s.movement_count || 0)) + '</b>' +
        '<em>' + esc(lRangeLabel(d)) + '</em></div>' +
      '<div class="u2l-cell is-ok"><span>' + esc(T('الوارد', 'In')) + '</span>' +
        '<b class="num">' + esc(m(s.in_value || 0)) + '</b>' +
        '<em>' + esc(T('مشتريات وتحويلات وتسويات', 'Purchases, transfers, counts')) + '</em></div>' +
      '<div class="u2l-cell is-bad"><span>' + esc(T('الصادر', 'Out')) + '</span>' +
        '<b class="num">' + esc(m(s.out_value || 0)) + '</b>' +
        '<em>' + esc(T('مبيعات وتحويلات وهالك', 'Sales, transfers, waste')) + '</em></div>' +
    '</section>' +
    (wh ? '<p class="u2l-scope">' + esc(T('أرقام الشريط فوق على مستوى الشركة كلها؛ فلتر المخزن بيضيّق الحركات اللي تحت بس.',
      'The strip above is company-wide; the warehouse filter only narrows the movements below.')) + '</p>' : '');
  }

  function lRangeLabel(d) {
    var p = (d && d.params) || {};
    var r = p.range || 'month';
    if (r === 'today') return T('النهاردة', 'Today');
    if (r === 'week') return T('آخر ٧ أيام', 'Last 7 days');
    if (r === 'year') return T('السنة دي', 'This year');
    return T('الشهر ده', 'This month');
  }

  function lCheck(d) {
    var rec = d && d.rec;
    if (!rec) return '';
    var bad = (rec.mismatches || []).length;
    if (rec.ok) {
      return '<section class="u2l-ok"><span class="u2l-ok-i">' + U.icon('check', 15) + '</span>' +
        '<span>' + esc(T('تحقق آلي: مجموع الحركات = الأرصدة المحفوظة في ' + n(rec.checked) + ' رصيد.',
          'Automatic check: movement sum equals the cached balance across ' + n(rec.checked) + ' balances.')) + '</span></section>';
    }
    return '<section class="u2l-ok is-bad"><span class="u2l-ok-i">' + U.icon('alert', 15) + '</span>' +
      '<span>' + esc(T(n(bad) + ' رصيد فيه فرق بين الحركات والرصيد المحفوظ.', n(bad) + ' balances disagree with their movements.')) + '</span></section>';
  }

  var L_GROUPS = [
    { k: 'all', ar: 'الكل', en: 'All' },
    { k: 'in', ar: 'وارد', en: 'In' },
    { k: 'out', ar: 'صادر', en: 'Out' },
    { k: 'purchase', ar: 'مشتريات', en: 'Purchases' },
    { k: 'sale', ar: 'مبيعات', en: 'Sales' },
    { k: 'transfer', ar: 'تحويلات', en: 'Transfers' },
    { k: 'adjust', ar: 'تسويات وهالك', en: 'Adjustments' }
  ];

  function lBar(d) {
    var p = (d && d.params) || {};
    var meta = lMeta();
    var opts = '<option value="">' + esc(T('كل المخازن', 'All warehouses')) + '</option>' +
      Object.keys(meta.whs).map(function (id) {
        var w = meta.whs[id];
        return '<option value="' + esc(id) + '"' + (p.warehouse === id ? ' selected' : '') + '>' + esc(U.L(w)) + '</option>';
      }).join('');
    var ranges = [['today', 'النهاردة', 'Today'], ['week', 'أسبوع', 'Week'], ['month', 'شهر', 'Month'], ['year', 'سنة', 'Year']];
    return '<section class="u2l-bar">' +
      '<div class="u2l-search">' + U.icon('search', 16) +
        '<input type="search" inputmode="search" data-u2l-search value="' + esc(p.q || '') + '" placeholder="' +
        esc(T('رقم المستند أو الصنف…', 'Document or item…')) + '"></div>' +
      '<select class="u2l-sel" data-u2l-wh aria-label="' + esc(T('المخزن', 'Warehouse')) + '">' + opts + '</select>' +
      '<div class="u2l-seg">' + ranges.map(function (r) {
        return '<button type="button" class="u2l-sg' + ((p.range || 'month') === r[0] ? ' is-on' : '') +
          '" data-act="u2l-range" data-id="' + r[0] + '">' + esc(ar() ? r[1] : r[2]) + '</button>';
      }).join('') + '</div>' +
      '<span class="grow"></span>' +
      '<div class="u2l-chips">' + L_GROUPS.map(function (g) {
        return '<button type="button" class="u2l-chip' + ((p.group || 'all') === g.k ? ' is-on' : '') +
          '" data-act="u2l-group" data-id="' + g.k + '">' + esc(ar() ? g.ar : g.en) + '</button>';
      }).join('') + '</div>' +
    '</section>';
  }

  function lDayIndex(sum) {
    var idx = {};
    ((sum && sum.series) || []).forEach(function (x) { idx[x.date] = x; });
    return idx;
  }

  function lList(d) {
    var rows = (d && d.rows) || [];
    if (!rows.length) {
      return '<section class="u2d-card u2i-empty">' + U.icon('layers', 24) +
        '<p>' + esc(T('مفيش حركات في الاختيار ده.', 'No movements in this selection.')) + '</p></section>';
    }
    var p0 = (d && d.params) || {};
    /* the per-day figures come from a whole-range, all-warehouse summary, so they
       are only shown while the list is unfiltered; otherwise they would describe
       a wider set than the rows underneath them */
    var clean = (p0.group || 'all') === 'all' && !p0.q && !p0.warehouse;
    var idx = clean ? lDayIndex(d.summary) : {};
    var meta = lMeta();
    var out = [], last = null;
    rows.forEach(function (r) {
      if (!last || last.date !== r.date) {
        var day = idx[r.date];
        out.push('<li class="u2l-day" data-day="' + esc(r.date) + '"><b>' + esc(fmt.date(r.date)) + '</b>' +
          (day ? '<span class="u2l-di">' + esc(T('داخل ', 'in ')) + '<i class="num">' + esc(m(day.in || 0)) + '</i></span>' +
                 '<span class="u2l-do">' + esc(T('خارج ', 'out ')) + '<i class="num">' + esc(m(day.out || 0)) + '</i></span>' : '') +
          '</li>');
        last = { date: r.date };
      }
      var p = meta.prods[r.product_id] || {};
      var src = lSrc(r.source_type);
      var neg = Number(r.qty) < 0;
      out.push('<li class="u2l-r">' +
        '<span class="u2l-doc"><b class="num">' + esc(r.doc || '—') + '</b>' +
          '<span class="u2l-pill is-' + esc(src.tone) + '">' + esc(U.L(src)) + '</span></span>' +
        '<span class="u2l-item"><b>' + esc(U.L(p) || r.product_id) + '</b><em class="num">' + esc(p.sku || '') + '</em></span>' +
        '<span class="u2l-wh">' + esc(lWhName(r.warehouse_id)) + '</span>' +
        '<span class="u2l-qty num"><i>' + esc(T('كمية', 'Qty')) + '</i><b class="' + (neg ? 'is-out' : 'is-in') + '">' +
          esc((neg ? '−' : '+') + q(Math.abs(Number(r.qty) || 0))) + '</b></span>' +
        '<span class="u2l-bal num"><i>' + esc(T('الرصيد', 'Balance')) + '</i><b>' + esc(q(r.balance_after)) + '</b>' +
          (window.UnoStock ? window.UnoStock.bar(r.balance_after, p.min, p.max, 'u2l-ssb') : '') + '</span>' +
        '<span class="u2l-val num"><i>' + esc(T('قيمة', 'Value')) + '</i><b>' + esc(m(r.value || 0)) + '</b></span>' +
      '</li>');
    });
    var count = Number(d.count) || rows.length;
    var size = Number(d.size) || L_PAGE;
    var page = Number(d.page) || 1;
    var first = (page - 1) * size + 1;
    var lastN = first + rows.length - 1;
    var pages = Math.max(1, Math.ceil(count / size));
    return '<section class="u2l-wrap">' +
      '<div class="u2l-head"><span>' + esc(T('المستند', 'Document')) + '</span><span>' + esc(T('الصنف', 'Item')) + '</span>' +
        '<span class="u2l-hw">' + esc(T('المخزن', 'Warehouse')) + '</span>' +
        '<span class="u2l-r2">' + esc(T('الكمية', 'Qty')) + '</span>' +
        '<span class="u2l-r2">' + esc(T('الرصيد بعد', 'Balance after')) + '</span>' +
        '<span class="u2l-r2">' + esc(T('القيمة', 'Value')) + '</span></div>' +
      '<ul class="u2l-list">' + out.join('') + '</ul>' +
      '<div class="u2l-foot"><span class="num">' +
        esc(T('عرض ' + n(first) + '–' + n(lastN) + ' من ' + n(count), 'Showing ' + n(first) + '–' + n(lastN) + ' of ' + n(count))) +
      '</span>' +
        '<span class="grow"></span>' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2l-page" data-id="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + '>' +
          esc(T('السابق', 'Previous')) + '</button>' +
        '<span class="u2l-pgn num">' + esc(n(page) + ' / ' + n(pages)) + '</span>' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2l-page" data-id="' + (page + 1) + '"' + (page >= pages ? ' disabled' : '') + '>' +
          esc(T('التالي', 'Next')) + '</button>' +
      '</div>' +
    '</section>';
  }

  function loadLedger(ctx) {
    var f = ctx.filters;
    f.range = f.range || 'month';
    f.group = f.group || 'all';
    f.page = Number(f.page) || 1;
    var r = lRange(f);
    var base = { from: r.from, to: r.to, warehouse_id: f.warehouse || null, q: f.q || '', page: f.page, page_size: L_PAGE };
    return Promise.all([
      U.api.call('erp_stock_ledger', Object.assign({}, base, { source_group: f.group })),
      U.api.call('erp_stock_summary', { from: r.from, to: r.to }).catch(function () { return null; }),
      U.api.call('erp_stock_reconcile', {}).catch(function () { return null; })
    ]).then(function (res) {
      var d = res[0] || {};
      return {
        rows: d.rows || [], count: d.count || 0, page: d.page || f.page, size: d.page_size || L_PAGE,
        totals: d.totals || {}, summary: res[1] || {}, rec: res[2] || null,
        params: { range: f.range, group: f.group, q: f.q || '', warehouse: f.warehouse || '' }
      };
    });
  }

  function viewLedger(ctx, d) {
    return '<div class="u2d u2l">' + lHead() + lTip(d) + lStrip(d) + lCheck(d) + lBar(d) + lList(d) + '</div>';
  }

  var lFocus = false, lTimer = null;
  function afterLedger(ctx, page) {
    var slot = page.querySelector('.u2d-tip-bot');
    if (slot && window.UnoBot && !slot.__mounted) {
      try { slot.__mounted = window.UnoBot.mount(slot, { state: 'happy' }); } catch (e) { console.warn(e); }
    }
    var input = page.querySelector('[data-u2l-search]');
    if (input) {
      if (lFocus) { input.focus(); try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {} lFocus = false; }
      input.addEventListener('input', function () {
        var v = input.value;
        clearTimeout(lTimer);
        lTimer = setTimeout(function () { lFocus = true; ctx.setFilter('page', 1); ctx.setFilter('q', v); ctx.reload(); }, 420);
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); clearTimeout(lTimer); lFocus = true; ctx.setFilter('page', 1); ctx.setFilter('q', input.value); ctx.reload(); }
      });
    }
    var sel = page.querySelector('[data-u2l-wh]');
    if (sel) {
      sel.addEventListener('change', function () {
        ctx.setFilter('page', 1); ctx.setFilter('warehouse', sel.value); ctx.reload();
      });
    }
  }

  var ledActions = {
    'u2l-range': function (ctx, el) { ctx.setFilter('page', 1); ctx.setFilter('range', el.getAttribute('data-id')); ctx.reload(); },
    'u2l-group': function (ctx, el) { ctx.setFilter('page', 1); ctx.setFilter('group', el.getAttribute('data-id')); ctx.reload(); },
    'u2l-page': function (ctx, el) {
      var p = Number(el.getAttribute('data-id'));
      if (!p || p < 1) return;
      ctx.setFilter('page', p); ctx.reload();
    },
    'u2l-bal': function () { U.go('inventory.balances'); },
    'u2l-export': function (ctx) {
      var d = (ctx && ctx.data) || {};
      var rows = d.rows || [];
      if (!rows.length) { U.toast(T('لا بيانات للتصدير', 'Nothing to export'), 'warn'); return; }
      var out = [[T('التاريخ', 'Date'), T('المستند', 'Document'), T('النوع', 'Type'), T('الصنف', 'Item'), 'SKU',
        T('المخزن', 'Warehouse'), T('الكمية', 'Qty'), T('الرصيد بعد', 'Balance after'), T('تكلفة الوحدة', 'Unit cost'), T('القيمة', 'Value')]];
      rows.forEach(function (r) {
        var p = lProd(r.product_id);
        out.push([r.date || '', r.doc || '', U.L(lSrc(r.source_type)), U.L(p) || r.product_id, p.sku || '',
          lWhName(r.warehouse_id), r.qty, r.balance_after, r.unit_cost, r.value]);
      });
      U.util.download('uno-stock-ledger-' + U.util.todayISO() + '.csv', U.util.csv(out));
      U.toast(T('تم تصدير الصفحة', 'Page exported'));
    }
  };


  /* ======================================================================
     BALANCES — where the stock actually is
     One row per item per warehouse, with the quantity set against its own
     minimum, because the only question a balance asks is "is this enough".
     ====================================================================== */
  function bHead() {
    return '<header class="u2d-head">' +
      '<div class="u2d-head-txt">' +
        '<div class="u2d-crumb">' + esc(T('المخزون', 'Inventory')) + '</div>' +
        '<h1 class="u2d-h1">' + esc(T('أرصدة المخزون', 'Stock balances')) + '</h1>' +
        '<p class="u2d-sub">' + esc(T('كل صنف في كل مخزن، بالتكلفة والبيع. الشريط بيمتلئ لما الرصيد يوصل ضعف الحد الأدنى — يعني هامش آمن. العلامة في نصه هي الحد الأدنى نفسه، فأي رصيد بيقف قبلها محتاج طلب.',
          'Every item in every warehouse, at cost and retail. The bar fills as the balance reaches twice its minimum, so a full bar means a safe margin. The tick at its middle is the minimum itself: a fill that stops short of it needs reordering.')) + '</p>' +
      '</div>' +
      '<div class="u2d-head-act">' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2b-export">' + U.icon('download', 16) +
          '<span>' + esc(T('تصدير', 'Export')) + '</span></button>' +
      '</div>' +
    '</header>';
  }

  function bTip(d) {
    var rows = (d && d.rows) || [];
    var low = rows.filter(function (r) { return r.status !== 'ok'; });
    var worst = low.slice().sort(function (a, b) {
      var ra = Number(a.min_qty) ? Number(a.qty) / Number(a.min_qty) : 0;
      var rb = Number(b.min_qty) ? Number(b.qty) / Number(b.min_qty) : 0;
      return ra - rb;
    })[0];
    var tip, act, label;
    if (worst) {
      var prod = lProd(worst.product_id);
      tip = T('«' + U.L(prod) + '» في ' + lWhName(worst.warehouse_id) + ' عند ' + q(worst.qty) + ' والحد الأدنى ' + q(worst.min_qty) +
        '. ' + n(low.length) + ' رصيد تحت الحد أو نافد.',
        U.L(prod) + ' in ' + lWhName(worst.warehouse_id) + ' sits at ' + q(worst.qty) + ' against a minimum of ' + q(worst.min_qty) +
        '. ' + n(low.length) + ' balances are low or out.');
      act = 'u2b-low'; label = T('اعرض اللي تحت الحد', 'Show the low ones');
    } else {
      tip = T('كل الأرصدة فوق الحد الأدنى. مفيش حاجة محتاجة إعادة طلب دلوقتي.',
              'Every balance is above its minimum. Nothing needs reordering right now.');
      act = 'u2b-export'; label = T('صدّر الأرصدة', 'Export the balances');
    }
    return '<section class="u2d-tip">' +
      '<span class="u2d-tip-bot" data-bot aria-hidden="true"></span>' +
      '<div class="u2d-tip-txt"><b>' + esc(T('مساعد أونو', 'Uno assistant')) + '</b><p>' + esc(tip) + '</p></div>' +
      '<button type="button" class="u2d-tip-act" data-act="' + esc(act) + '">' + esc(label) + '</button>' +
    '</section>';
  }

  function bStrip(d) {
    var t = (d && d.totals) || {};
    var marginPct = t.retail_value ? (t.margin / t.retail_value) * 100 : 0;
    return '<section class="u2b-strip">' +
      '<div class="u2b-cell u2b-main"><span>' + esc(T('قيمة المخزون بالتكلفة', 'Stock value at cost')) + '</span>' +
        '<b class="num">' + esc(m(t.cost_value || 0)) + '<em>' + esc(cur()) + '</em></b>' +
        '<em>' + esc(T('اللي دفعناه فيه', 'What we paid for it')) + '</em></div>' +
      '<div class="u2b-cell"><span>' + esc(T('قيمته لو اتباع', 'At retail')) + '</span>' +
        '<b class="num">' + esc(m(t.retail_value || 0)) + '</b>' +
        '<em>' + esc(T('بسعر القائمة', 'At list price')) + '</em></div>' +
      '<div class="u2b-cell"><span>' + esc(T('الهامش المتوقع', 'Expected margin')) + '</span>' +
        '<b class="num">' + esc(fmt.pct ? fmt.pct(marginPct, 1) : n(marginPct) + '%') + '</b>' +
        '<em class="num">' + esc(m(t.margin || 0)) + '</em></div>' +
      '<div class="u2b-cell' + (Number(t.low) ? ' is-bad' : '') + '"><span>' + esc(T('تحت الحد الأدنى', 'Below minimum')) + '</span>' +
        '<b class="num">' + esc(n(t.low || 0)) + '</b>' +
        '<em>' + esc(T('محتاجة إعادة طلب', 'Need reordering')) + '</em></div>' +
    '</section>';
  }

  function bBar(d) {
    var p = (d && d.params) || {};
    var meta = lMeta();
    var whs = Object.keys(meta.whs);
    return '<section class="u2b-bar">' +
      '<div class="u2b-search">' + U.icon('search', 16) +
        '<input type="search" inputmode="search" data-u2b-search value="' + esc(p.q || '') + '" placeholder="' +
        esc(T('اسم الصنف أو الكود…', 'Item or SKU…')) + '"></div>' +
      '<span class="grow"></span>' +
      '<div class="u2b-chips">' +
        '<button type="button" class="u2b-chip' + (!p.warehouse ? ' is-on' : '') + '" data-act="u2b-wh" data-id="">' +
          esc(T('كل المخازن', 'All warehouses')) + '</button>' +
        whs.map(function (id) {
          return '<button type="button" class="u2b-chip' + (p.warehouse === id ? ' is-on' : '') + '" data-act="u2b-wh" data-id="' + esc(id) + '">' +
            esc(U.L(meta.whs[id])) + '</button>';
        }).join('') +
        '<button type="button" class="u2b-chip is-flag' + (p.low ? ' is-on' : '') + '" data-act="u2b-toggle-low">' +
          U.icon('alert', 14) + '<span>' + esc(T('تحت الحد', 'Below minimum')) + '</span></button>' +
      '</div>' +
    '</section>';
  }

  /* Smart Stock Bar: the balance reads against the item's own reorder point, through the same
     assets/uno-stock.js the till uses. The fill spans 0..max (max = twice the minimum when the
     catalogue has no top level) and the tick is the reorder point, so the colour and the fill answer
     to the product rather than to a constant. Opening the row gives the numbers and the reorder
     quantity; an item with no reorder point says so instead of drawing a plausible bar. */
  function bGauge(r) {
    var ar = U.state.lang === 'ar', S = window.UnoStock;
    var min = Number(r.min_qty) || 0, qty = Number(r.qty) || 0;
    if (!S) {
      var st0 = qty <= 0 ? 'out' : (min && qty < min ? 'low' : 'ok');
      return '<div class="u2b-g"><span class="u2b-qty num is-' + esc(st0) + '">' + esc(q(qty)) + '</span></div>';
    }
    var st = S.of(qty, min, r.max_qty);
    var word = S.word(st.state, !ar);
    var line = function (k, v) { return '<div class="ssb-line"><span>' + esc(k) + '</span><b class="num">' + esc(v) + '</b></div>'; };
    var panel = '<div class="ssb-panel">'
      + line(ar ? 'الرصيد الحالي' : 'On hand', q(qty))
      + line(ar ? 'حد إعادة الطلب' : 'Reorder point', st.hasBounds ? q(st.min) : (ar ? 'غير محدد' : 'Not set'))
      + line(ar ? 'سقف المخزون' : 'Shelf top', st.hasMax ? q(st.max) : (ar ? 'غير محدد' : 'Not set'))
      + line(ar ? 'الحالة' : 'State', word)
      + (st.hasMax
        ? '<div class="ssb-sug">' + (ar ? 'اطلب ' : 'Order ') + '<b class="num">' + esc(q(st.reorder)) + '</b> ' + (ar ? 'للرجوع للسقف' : 'to refill the shelf') + '</div>'
        : st.hasMin
          ? '<div class="ssb-sug is-none">' + (ar ? 'فيه حد أدنى بس مفيش سقف مخزون، فمفيش نسبة ولا اقتراح كمية. حدّد السقف من إعدادات الصنف.' : 'There is a reorder point but no shelf top, so there is no percentage and no refill quantity. Set the shelf top in the item settings.') + '</div>'
          : '<div class="ssb-sug is-none">' + (ar ? 'الصنف ده مفيش له حد أدنى متعرّف، فمفيش اقتراح طلب. حدّده من إعدادات الصنف.' : 'This item has no reorder point set, so there is no reorder suggestion. Set one in the item settings.') + '</div>')
      + '</div>';
    return '<details class="u2b-g u2b-gd"><summary class="u2b-gsum">'
      + '<span class="u2b-qty num is-' + esc(st.state) + '">' + esc(q(qty)) + '</span>'
      + '<span class="u2b-track' + (st.hasBounds ? '' : (st.hasMin ? ' is-minonly' : ' is-none')) + '"><i class="is-' + esc(st.state) + '" style="width:' + (st.hasBounds ? st.pct.toFixed(1) : '0') + '%"></i>'
      + (st.hasBounds ? '<b style="inset-inline-start:' + st.minPct.toFixed(1) + '%"></b>' : '') + '</span>'
      + '<span class="ssb-word" data-state="' + esc(st.state) + '">' + esc(word) + '</span>'
      + '</summary>' + panel + '</details>';
  }

  function bList(d) {
    var rows = (d && d.rows) || [];
    if (!rows.length) {
      return '<section class="u2d-card u2i-empty">' + U.icon('box', 24) +
        '<p>' + esc(T('مفيش أرصدة في الاختيار ده.', 'No balances in this selection.')) + '</p></section>';
    }
    var meta = lMeta();
    var groups = {}, order = [];
    rows.forEach(function (r) {
      if (!groups[r.warehouse_id]) { groups[r.warehouse_id] = []; order.push(r.warehouse_id); }
      groups[r.warehouse_id].push(r);
    });
    var body = order.map(function (wid) {
      var list = groups[wid];
      var val = 0, low = 0, gmax = 0;
      list.forEach(function (r) {
        val += Number(r.cost_value) || 0;
        if (r.status && r.status !== 'ok') low++;
        gmax = Math.max(gmax, Number(r.qty) || 0);
      });
      return '<li class="u2b-grp">' +
        '<div class="u2b-ghead"><b>' + esc(lWhName(wid)) + '</b>' +
          '<span class="num">' + esc(n(list.length)) + ' ' + esc(T('صنف', 'items')) + '</span>' +
          (low ? '<span class="u2b-glow">' + esc(n(low) + ' ' + T('تحت الحد', 'low')) + '</span>' : '') +
          '<span class="grow"></span>' +
          '<span class="u2b-gval num">' + esc(m(val)) + '</span></div>' +
        '<ul class="u2b-rows">' + list.map(function (r) {
          var prod = meta.prods[r.product_id] || {};
          return '<li class="u2b-r">' +
            '<span class="u2b-item"><b>' + esc(U.L(prod) || r.product_id) + '</b><em class="num">' + esc(prod.sku || '') + '</em></span>' +
            bGauge(r) +
            '<span class="u2b-min num"><i>' + esc(T('الحد', 'Min')) + '</i>' + esc(q(r.min_qty)) + '</span>' +
            '<span class="u2b-avg num"><i>' + esc(T('متوسط', 'Avg')) + '</i>' + esc(m(r.avg_cost)) + '</span>' +
            '<span class="u2b-cv num"><i>' + esc(T('قيمة', 'Value')) + '</i>' + esc(m(r.cost_value)) + '</span>' +
          '</li>';
        }).join('') + '</ul>' +
      '</li>';
    }).join('');
    return '<section class="u2b-wrap">' +
      '<div class="u2b-head"><span>' + esc(T('الصنف', 'Item')) + '</span><span>' + esc(T('الرصيد', 'On hand')) + '</span>' +
        '<span class="u2b-r2">' + esc(T('الحد الأدنى', 'Minimum')) + '</span>' +
        '<span class="u2b-r2">' + esc(T('متوسط التكلفة', 'Avg cost')) + '</span>' +
        '<span class="u2b-r2">' + esc(T('قيمة التكلفة', 'Cost value')) + '</span></div>' +
      '<ul class="u2b-list">' + body + '</ul>' +
    '</section>';
  }

  function loadBalances(ctx) {
    var f = ctx.filters;
    return U.api.call('erp_stock_balances', { warehouse_id: f.warehouse || null, q: f.q || '', low_only: !!f.low, as_of: f.as_of || null })
      .then(function (res) {
        return { rows: res.rows || [], totals: res.totals || {}, params: { q: f.q || '', warehouse: f.warehouse || '', low: !!f.low } };
      });
  }

  function viewBalances(ctx, d) {
    return '<div class="u2d u2b">' + bHead() + bTip(d) + bStrip(d) + bBar(d) + bList(d) + '</div>';
  }

  var bFocus = false, bTimer = null;
  function afterBalances(ctx, page) {
    var slot = page.querySelector('.u2d-tip-bot');
    if (slot && window.UnoBot && !slot.__mounted) {
      try { slot.__mounted = window.UnoBot.mount(slot, { state: 'happy' }); } catch (e) { console.warn(e); }
    }
    var input = page.querySelector('[data-u2b-search]');
    if (input) {
      if (bFocus) { input.focus(); try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {} bFocus = false; }
      input.addEventListener('input', function () {
        var v = input.value;
        clearTimeout(bTimer);
        bTimer = setTimeout(function () { bFocus = true; ctx.setFilter('q', v); ctx.reload(); }, 420);
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); clearTimeout(bTimer); bFocus = true; ctx.setFilter('q', input.value); ctx.reload(); }
      });
    }
  }

  var balActions = {
    'u2b-wh': function (ctx, el) { ctx.setFilter('warehouse', el.getAttribute('data-id')); ctx.reload(); },
    'u2b-toggle-low': function (ctx) {
      var on = !!(ctx.data && ctx.data.params && ctx.data.params.low);
      ctx.setFilter('low', on ? '' : '1'); ctx.reload();
    },
    'u2b-low': function (ctx) { ctx.setFilter('low', '1'); ctx.reload(); },
    'u2b-export': function (ctx) {
      var rows = (ctx && ctx.data && ctx.data.rows) || [];
      if (!rows.length) { U.toast(T('لا بيانات للتصدير', 'Nothing to export'), 'warn'); return; }
      var out = [[T('الصنف', 'Item'), 'SKU', T('المخزن', 'Warehouse'), T('الرصيد', 'On hand'), T('الحد الأدنى', 'Minimum'),
        T('متوسط التكلفة', 'Avg cost'), T('قيمة التكلفة', 'Cost value'), T('قيمة البيع', 'Retail value'), T('الحالة', 'Status')]];
      rows.forEach(function (r) {
        var p = lProd(r.product_id);
        out.push([U.L(p) || r.product_id, p.sku || '', lWhName(r.warehouse_id), r.qty, r.min_qty, r.avg_cost, r.cost_value, r.retail_value, r.status]);
      });
      U.util.download('uno-stock-balances-' + U.util.todayISO() + '.csv', U.util.csv(out));
      U.toast(T('تم تصدير الأرصدة', 'Balances exported'));
    }
  };


  /* ======================================================================
     STOCK COUNT — the sheet you fill while standing in the warehouse
     Book quantity on one side, what you actually counted on the other, and
     the difference in money right next to it. Only the difference posts.
     ====================================================================== */
  function cWhDefault(f) {
    if (!f.warehouse) {
      var whs = (U.state.meta && U.state.meta.warehouses) || [];
      f.warehouse = whs[0] ? whs[0].id : 'w1';
    }
    if (!f.counted) f.counted = {};
    return f;
  }
  function cCounted(r, f) {
    var c = (f && f.counted) ? f.counted[r.product_id] : undefined;
    return (c === undefined || c === '') ? null : Number(c);
  }
  function cStats(rows, f) {
    var counted = 0, diffs = 0, val = 0;
    (rows || []).forEach(function (r) {
      var c = cCounted(r, f);
      if (c === null || isNaN(c)) return;
      counted++;
      var d = c - Number(r.qty || 0);
      if (Math.abs(d) > 0.0005) { diffs++; val += d * (Number(r.avg_cost) || 0); }
    });
    return { counted: counted, diffs: diffs, val: val, lines: (rows || []).length };
  }

  function cHead() {
    return '<header class="u2d-head">' +
      '<div class="u2d-head-txt">' +
        '<div class="u2d-crumb">' + esc(T('المخزون', 'Inventory')) + '</div>' +
        '<h1 class="u2d-h1">' + esc(T('ورقة الجرد', 'Count sheet')) + '</h1>' +
        '<p class="u2d-sub">' + esc(T('اكتب العدد اللي عدّيته بإيدك جنب رصيد الدفاتر. الفرق بس هو اللي بيترحّل كتسوية، والرصيد نفسه مش بيتعدل.',
          'Write what you actually counted next to the book quantity. Only the difference posts as an adjustment; the balance itself is never edited.')) + '</p>' +
      '</div>' +
      '<div class="u2d-head-act">' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2n-export">' + U.icon('download', 16) +
          '<span>' + esc(T('تصدير الورقة', 'Export sheet')) + '</span></button>' +
        '<button type="button" class="u2d-btn u2d-btn-primary" data-act="post-count">' + U.icon('check', 16) +
          '<span>' + esc(T('ترحيل الفروق', 'Post differences')) + '</span></button>' +
      '</div>' +
    '</header>';
  }

  function cTip(d) {
    var st = cStats((d && d.rows) || [], (d && d.params) || {});
    var tip, act, label;
    if (!st.lines) {
      tip = T('مفيش أصناف لها رصيد في المخزن ده. غيّر المخزن من فوق.',
              'No items hold stock in this warehouse. Switch warehouse above.');
      act = 'u2n-wh'; label = T('المخزن اللي بعده', 'Next warehouse');
    } else if (st.counted === 0) {
      tip = T('الورقة فيها ' + n(st.lines) + ' سطر ومحدش اتعدّ لسه. ابدأ من أول صنف وامشي.',
              'The sheet has ' + n(st.lines) + ' lines and nothing counted yet. Start at the first item.');
      act = 'u2n-first'; label = T('روح لأول سطر', 'Jump to the first line');
    } else if (st.diffs) {
      tip = T('عدّيت ' + n(st.counted) + ' من ' + n(st.lines) + '، وفيه ' + n(st.diffs) + ' سطر بفرق صافي قيمته ' + m(st.val) + '.',
              n(st.counted) + ' of ' + n(st.lines) + ' counted, and ' + n(st.diffs) + ' lines differ by a net ' + m(st.val) + '.');
      act = 'u2n-diffs'; label = T('اعرض الفروق', 'Show the differences');
    } else {
      tip = T('عدّيت ' + n(st.counted) + ' من ' + n(st.lines) + ' ومفيش فرق لحد دلوقتي. كمّل الباقي.',
              n(st.counted) + ' of ' + n(st.lines) + ' counted with no differences so far. Keep going.');
      act = 'u2n-export'; label = T('صدّر الورقة', 'Export the sheet');
    }
    return '<section class="u2d-tip">' +
      '<span class="u2d-tip-bot" data-bot aria-hidden="true"></span>' +
      '<div class="u2d-tip-txt"><b>' + esc(T('مساعد أونو', 'Uno assistant')) + '</b><p data-u2n-tip>' + esc(tip) + '</p></div>' +
      '<button type="button" class="u2d-tip-act" data-act="' + esc(act) + '">' + esc(label) + '</button>' +
    '</section>';
  }

  function cStrip(d) {
    var st = cStats((d && d.rows) || [], (d && d.params) || {});
    return '<section class="u2n-strip">' +
      '<div class="u2n-cell u2n-main"><span>' + esc(T('أسطر الورقة', 'Lines on the sheet')) + '</span>' +
        '<b class="num" data-u2n-lines>' + esc(n(st.lines)) + '</b>' +
        '<em>' + esc(lWhName(((d && d.params) || {}).warehouse)) + '</em></div>' +
      '<div class="u2n-cell"><span>' + esc(T('تم عدّها', 'Counted')) + '</span>' +
        '<b class="num" data-u2n-counted>' + esc(n(st.counted)) + '</b>' +
        '<em data-u2n-left>' + esc(T('فاضل ' + n(Math.max(0, st.lines - st.counted)), n(Math.max(0, st.lines - st.counted)) + ' left')) + '</em></div>' +
      '<div class="u2n-cell' + (st.diffs ? ' is-warn' : '') + '"><span>' + esc(T('أسطر بفرق', 'Lines with a difference')) + '</span>' +
        '<b class="num" data-u2n-diffs>' + esc(n(st.diffs)) + '</b>' +
        '<em>' + esc(T('هي بس اللي بتترحّل', 'Only these post')) + '</em></div>' +
      '<div class="u2n-cell ' + (st.val > 0 ? 'is-ok' : st.val < 0 ? 'is-bad' : '') + '"><span>' + esc(T('صافي قيمة الفرق', 'Net difference')) + '</span>' +
        '<b class="num" data-u2n-val>' + esc(m(st.val)) + '</b>' +
        '<em>' + esc(T('موجب = زيادة في المخزون', 'Positive = stock increase')) + '</em></div>' +
    '</section>';
  }

  function cBar(d) {
    var p = (d && d.params) || {};
    var meta = lMeta();
    return '<section class="u2n-bar">' +
      '<div class="u2n-search">' + U.icon('search', 16) +
        '<input type="search" inputmode="search" data-u2n-search value="' + esc(p.q || '') + '" placeholder="' +
        esc(T('اسم الصنف أو الكود…', 'Item or SKU…')) + '"></div>' +
      '<span class="grow"></span>' +
      '<div class="u2n-chips">' + Object.keys(meta.whs).map(function (id) {
        return '<button type="button" class="u2n-chip' + (p.warehouse === id ? ' is-on' : '') + '" data-act="u2n-wh" data-id="' + esc(id) + '">' +
          esc(U.L(meta.whs[id])) + '</button>';
      }).join('') + '</div>' +
    '</section>';
  }

  function cList(d) {
    var p = (d && d.params) || {};
    var rows = (d && d.rows) || [];
    if (!rows.length) {
      return '<section class="u2d-card u2i-empty">' + U.icon('scale', 24) +
        '<p>' + esc(T('مفيش أصناف لها رصيد في المخزن ده.', 'No items hold stock in this warehouse.')) + '</p></section>';
    }
    var meta = lMeta();
    return '<section class="u2n-wrap">' +
      '<div class="u2n-head"><span>' + esc(T('الصنف', 'Item')) + '</span>' +
        '<span class="u2n-r2">' + esc(T('رصيد الدفاتر', 'On hand')) + '</span>' +
        '<span class="u2n-r2">' + esc(T('العدد الفعلي', 'Counted')) + '</span>' +
        '<span class="u2n-r2">' + esc(T('الفرق', 'Difference')) + '</span>' +
        '<span class="u2n-r2">' + esc(T('قيمة الفرق', 'Difference value')) + '</span></div>' +
      '<ul class="u2n-list">' + rows.map(function (r) {
        var prod = meta.prods[r.product_id] || {};
        var c = cCounted(r, p);
        var diff = (c === null || isNaN(c)) ? null : c - Number(r.qty || 0);
        var has = diff !== null && Math.abs(diff) > 0.0005;
        return '<li class="u2n-r" data-u2n-row="' + esc(r.product_id) + '">' +
          '<span class="u2n-item"><b>' + esc(U.L(prod) || r.product_id) + '</b><em class="num">' + esc(prod.sku || '') + '</em></span>' +
          '<span class="u2n-book num"><i>' + esc(T('الدفاتر', 'Book')) + '</i>' + esc(q(r.qty)) + '</span>' +
          '<span class="u2n-in"><input type="number" step="0.01" inputmode="decimal" data-u2n-in data-pid="' + esc(r.product_id) + '"' +
            ' value="' + (c === null || isNaN(c) ? '' : esc(String(c))) + '" placeholder="—" aria-label="' + esc(T('العدد الفعلي', 'Counted')) + '"></span>' +
          '<span class="u2n-diff num' + (has ? (diff > 0 ? ' is-up' : ' is-down') : '') + '" data-u2n-diff>' +
            '<i>' + esc(T('الفرق', 'Diff')) + '</i><b>' +
            (diff === null ? '—' : (has ? (diff > 0 ? '+' : '−') + q(Math.abs(diff)) : '0')) + '</b></span>' +
          '<span class="u2n-val num" data-u2n-dval><i>' + esc(T('قيمة الفرق', 'Value')) + '</i><b>' +
            (has ? m(Math.abs(diff * (Number(r.avg_cost) || 0))) : '—') + '</b></span>' +
        '</li>';
      }).join('') + '</ul>' +
    '</section>';
  }

  function loadCount(ctx) {
    var f = cWhDefault(ctx.filters);
    return U.api.call('erp_stock_balances', { warehouse_id: f.warehouse, q: f.q || '' }).then(function (res) {
      var rows = (res.rows || []).map(function (r) {
        var c = f.counted[r.product_id];
        var counted = (c === undefined || c === '') ? null : Number(c);
        return {
          product_id: r.product_id, qty: r.qty, avg_cost: r.avg_cost, min_qty: r.min_qty,
          counted: counted,
          diff: (counted === null || isNaN(counted)) ? null : U.util.round(counted - Number(r.qty || 0), 3)
        };
      });
      return { rows: rows, totals: res.totals || {}, params: { q: f.q || '', warehouse: f.warehouse, counted: f.counted } };
    });
  }

  function viewCount(ctx, d) {
    return '<div class="u2d u2n">' + cHead() + cTip(d) + cStrip(d) + cBar(d) + cList(d) + '</div>';
  }

  /* live: type a count, the row's difference and the strip update without a reload */
  function cRefresh(page, ctx) {
    var rows = (ctx.data && ctx.data.rows) || [];
    var f = ctx.filters;
    rows.forEach(function (r) {
      var li = page.querySelector('[data-u2n-row="' + r.product_id + '"]');
      if (!li) return;
      var c = cCounted(r, f);
      var diff = (c === null || isNaN(c)) ? null : c - Number(r.qty || 0);
      var has = diff !== null && Math.abs(diff) > 0.0005;
      var dEl = li.querySelector('[data-u2n-diff]');
      var vEl = li.querySelector('[data-u2n-dval]');
      if (dEl) {
        dEl.innerHTML = '<i>' + esc(T('الفرق', 'Diff')) + '</i><b>' +
          (diff === null ? '—' : (has ? (diff > 0 ? '+' : '−') + q(Math.abs(diff)) : '0')) + '</b>';
        dEl.className = 'u2n-diff num' + (has ? (diff > 0 ? ' is-up' : ' is-down') : '');
      }
      if (vEl) vEl.innerHTML = '<i>' + esc(T('قيمة الفرق', 'Value')) + '</i><b>' +
        (has ? m(Math.abs(diff * (Number(r.avg_cost) || 0))) : '—') + '</b>';
    });
    var st = cStats(rows, f);
    var set = function (sel, val) { var el = page.querySelector(sel); if (el) el.textContent = val; };
    set('[data-u2n-counted]', n(st.counted));
    set('[data-u2n-diffs]', n(st.diffs));
    set('[data-u2n-val]', m(st.val));
    set('[data-u2n-left]', T('فاضل ' + n(Math.max(0, st.lines - st.counted)), n(Math.max(0, st.lines - st.counted)) + ' left'));
    var cell = page.querySelector('.u2n-cell.is-warn') || page.querySelectorAll('.u2n-cell')[2];
    if (cell) { if (st.diffs) cell.classList.add('is-warn'); else cell.classList.remove('is-warn'); }
  }

  var nFocus = false, nTimer = null;
  function afterCount(ctx, page) {
    var slot = page.querySelector('.u2d-tip-bot');
    if (slot && window.UnoBot && !slot.__mounted) {
      try { slot.__mounted = window.UnoBot.mount(slot, { state: 'happy' }); } catch (e) { console.warn(e); }
    }
    page.querySelectorAll('[data-u2n-in]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        var pid = inp.getAttribute('data-pid');
        var v = inp.value;
        if (v === '') delete ctx.filters.counted[pid];
        else ctx.filters.counted[pid] = v;
        cRefresh(page, ctx);
      });
      inp.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        var all = Array.prototype.slice.call(page.querySelectorAll('[data-u2n-in]'));
        var i = all.indexOf(inp);
        var next = all[i + 1];
        if (next) next.focus();
      });
    });
    var input = page.querySelector('[data-u2n-search]');
    if (input) {
      if (nFocus) { input.focus(); try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {} nFocus = false; }
      input.addEventListener('input', function () {
        var v = input.value;
        clearTimeout(nTimer);
        nTimer = setTimeout(function () { nFocus = true; ctx.setFilter('q', v); ctx.reload(); }, 420);
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); clearTimeout(nTimer); nFocus = true; ctx.setFilter('q', input.value); ctx.reload(); }
      });
    }
  }

  var countActions = {
    'u2n-wh': function (ctx, el) {
      var id = el.getAttribute('data-id');
      if (id) { ctx.setFilter('warehouse', id); ctx.reload(); }
      else {
        var whs = Object.keys(lMeta().whs);
        var cur = (ctx.filters.warehouse || '');
        var i = whs.indexOf(cur);
        ctx.setFilter('warehouse', whs[(i + 1) % whs.length] || 'w1'); ctx.reload();
      }
    },
    'u2n-first': function () {
      var el = document.querySelector('[data-u2n-in]');
      if (el) { el.focus(); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    },
    'u2n-diffs': function () {
      var el = document.querySelector('.u2n-diff.is-up, .u2n-diff.is-down');
      if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      else U.toast(T('مفيش فروق لحد دلوقتي', 'No differences yet'), 'ok');
    },
    'u2n-export': function (ctx) {
      var rows = (ctx && ctx.data && ctx.data.rows) || [];
      if (!rows.length) { U.toast(T('لا بيانات للتصدير', 'Nothing to export'), 'warn'); return; }
      var out = [[T('الصنف', 'Item'), 'SKU', T('رصيد الدفاتر', 'On hand'), T('العدد الفعلي', 'Counted'),
        T('الفرق', 'Difference'), T('قيمة الفرق', 'Difference value')]];
      rows.forEach(function (r) {
        var p = lProd(r.product_id);
        out.push([U.L(p) || r.product_id, p.sku || '', r.qty, r.counted === null ? '' : r.counted,
          r.diff === null ? '' : r.diff, r.diff === null ? '' : Math.abs(r.diff * (Number(r.avg_cost) || 0))]);
      });
      U.util.download('uno-count-sheet-' + U.util.todayISO() + '.csv', U.util.csv(out));
      U.toast(T('تم تصدير الورقة', 'Count sheet exported'));
    }
  };

  /* ======================================================================
     install
     ====================================================================== */
  function install() {
    var ok = false;
    var entry = U.screens && U.screens['accounting.customers'];
    if (entry) {
      var oa = origActions('accounting.customers');
      var oAfter = origAfter('accounting.customers');
      entry.def = {
        id: 'accounting.customers',
        title: { ar: 'العملاء والمديونيات', en: 'Customers' },
        load: loadCustomers,
        view: viewCustomers,
        after: function (ctx, page) {
          afterCustomers(ctx, page);
          if (oAfter) { try { oAfter(ctx, page); } catch (e) { console.warn(e); } }
        },
        actions: Object.assign({}, oa, custActions)
      };
      ok = true;
    }
    return ok;
  }
  function installTreasuries() {
    var entry = U.screens && U.screens['accounting.treasuries'];
    if (!entry) return false;
    var oa = origActions('accounting.treasuries');
    entry.def = {
      id: 'accounting.treasuries',
      title: { ar: 'الخزائن والبنوك', en: 'Treasuries and banks' },
      load: loadTreasuries,
      view: viewTreasuries,
      after: afterTreasuries,
      actions: Object.assign({}, oa, tActions)
    };
    return true;
  }
  function installExpenses() {
    var entry = U.screens && U.screens['accounting.expenses'];
    if (!entry) return false;
    var oa = origActions('accounting.expenses');
    entry.def = {
      id: 'accounting.expenses',
      title: { ar: 'المصروفات', en: 'Expenses' },
      load: loadExpenses,
      view: viewExpenses,
      after: afterExpenses,
      actions: Object.assign({}, oa, xActions)
    };
    return true;
  }
  function installJournal() {
    var entry = U.screens && U.screens['accounting.journal'];
    if (!entry) return false;
    var oa = origActions('accounting.journal');
    entry.def = {
      id: 'accounting.journal',
      title: { ar: 'دفتر اليومية', en: 'Journal' },
      load: loadJournal,
      view: viewJournal,
      after: afterJournal,
      actions: Object.assign({}, oa, jActions)
    };
    return true;
  }
  function installVat() {
    var entry = U.screens && U.screens['accounting.vat'];
    if (!entry) return false;
    var oa = origActions('accounting.vat');
    entry.def = {
      id: 'accounting.vat',
      title: { ar: 'ضريبة القيمة المضافة', en: 'VAT' },
      load: loadVat,
      view: viewVat,
      after: afterVat,
      actions: Object.assign({}, oa, vActions)
    };
    return true;
  }
  function installSuppliers() {
    var entry = U.screens && U.screens['purchasing.suppliers'];
    if (!entry) return false;
    var oa = origActions('purchasing.suppliers');
    entry.def = {
      id: 'purchasing.suppliers',
      title: { ar: 'الموردون', en: 'Suppliers' },
      load: loadSuppliers,
      view: viewSuppliers,
      after: afterSuppliers,
      actions: Object.assign({}, oa, supActions)
    };
    return true;
  }
  function installLedger() {
    var entry = U.screens && U.screens['inventory.ledger'];
    if (!entry) return false;
    var oa = origActions('inventory.ledger');
    entry.def = {
      id: 'inventory.ledger',
      title: { ar: 'حركات المخزون', en: 'Stock ledger' },
      load: loadLedger,
      view: viewLedger,
      after: afterLedger,
      actions: Object.assign({}, oa, ledActions)
    };
    return true;
  }
  function installBalances() {
    var entry = U.screens && U.screens['inventory.balances'];
    if (!entry) return false;
    var oa = origActions('inventory.balances');
    entry.def = {
      id: 'inventory.balances',
      title: { ar: 'أرصدة المخزون', en: 'Stock balances' },
      load: loadBalances,
      view: viewBalances,
      after: afterBalances,
      actions: Object.assign({}, oa, balActions)
    };
    return true;
  }
  /* ===== trial balance ===== */
  var TB = { d: null, st: { q: '', type: 'all' } };
  var TB_TYPE = { asset: ['أصول', 'Assets'], liability: ['التزامات', 'Liabilities'], equity: ['حقوق ملكية', 'Equity'], income: ['إيرادات', 'Income'], cogs: ['تكلفة المبيعات', 'Cost of sales'], expense: ['مصروفات', 'Expenses'] };

  function tbName(r) { return ar() ? (r.ar || r.en || r.code) : (r.en || r.ar || r.code); }
  function tbTypeLabel(t) { var x = TB_TYPE[t]; return x ? T(x[0], x[1]) : String(t || ''); }
  function tbDate(v) { var s = String(v || ''); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '—'; }
  function dateUnit(v) { return (U.fmt && U.fmt.dateUnit) ? U.fmt.dateUnit(v) : tbDate(v); }
  function tbEcho(v) {
    var s = tbDate(v);
    if (s === '—') return '—';
    try {
      return new Intl.DateTimeFormat(T('ar', 'en') === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
        { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(s + 'T12:00:00'));
    } catch (e) { return s; }
  }

  function loadTrial(ctx) {
    return U.api.call('erp_trial_balance', { as_of: ctx.filters.as_of || '' }).then(function (d) {
      TB.d = d || {}; TB.st.q = ''; TB.st.type = 'all';
      return TB.d;
    });
  }

  function tbFiltered() {
    var rows = ((TB.d && TB.d.rows) || []).slice();
    if (TB.st.type !== 'all') rows = rows.filter(function (r) { return r.type === TB.st.type; });
    var q = String(TB.st.q || '').trim().toLowerCase();
    if (q) rows = rows.filter(function (r) { return (r.code + ' ' + (r.ar || '') + ' ' + (r.en || '')).toLowerCase().indexOf(q) >= 0; });
    return rows;
  }

  function tbHead(d) {
    return '<header class="u2d-head">' +
      '<div class="u2d-head-txt">' +
        '<div class="u2d-crumb">' + esc(T('المالية', 'Accounting')) + '</div>' +
        '<h1 class="u2d-h1">' + esc(T('ميزان المراجعة', 'Trial balance')) + '</h1>' +
        '<p class="u2d-sub">' + esc(T('أرصدة كل الحسابات من أول اليوم لآخر تاريخ تختاره. الحساب اللي رصيده مدين يظهر في عمود المدين، والدائن في عمود الدائن، ومجموع العمودين لازم يتساوى.',
          'Every account balance from the start of the books to the date you pick. A debit balance sits in the debit column, a credit balance in the credit column, and the two columns must agree.')) + '</p>' +
      '</div>' +
      '<div class="u2d-head-act">' +
        /* the picker shows the date in whatever order the device's locale uses (12/01/2026 on an en-US
           phone), which reads as either 12 January or 1 December. The date the report is actually built on is
           printed beside it with its month named, so there is nothing left to guess. */
        '<label class="u2tb-date"><span>' + esc(T('حتى تاريخ', 'As of')) + '</span>' +
          '<input type="date" class="num" data-u2tb-date value="' + esc(tbDate(d.as_of)) + '">' +
          '<b class="u2tb-echo num" data-u2tb-echo>' + ((U.fmt && U.fmt.dateUnitHTML) ? U.fmt.dateUnitHTML(d.as_of) : esc(dateUnit(d.as_of))) + '</b></label>' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2tb-export">' + U.icon('download', 16) +
          '<span>' + esc(T('تصدير', 'Export')) + '</span></button>' +
      '</div>' +
    '</header>';
  }

  function tbChecks(d) {
    var items = [
      [!!d.balanced, T('المدين يساوي الدائن', 'Debit equals credit')],
      /* the honest cash check: the books against the treasuries AND what the drawers hold. The treasury-only
         flag reads red the moment a cash sale lands in a drawer, which is every trading day.
         A red chip has to say what is wrong: "matches" next to a warning icon reads as a contradiction, and the
         balance on its own does not say how far off it is. Green quotes the balance, red quotes the gap. */
      [!!d.cash_ties, d.cash_ties
        ? T('النقد مطابق للخزائن والدرج · ' + m(d.cash_gl), 'Cash matches treasuries and drawers · ' + m(d.cash_gl))
        : T('النقد مش مطابق للخزائن والدرج · فرق ' + m(Math.abs(U.util.round(Number(d.cash_gl || 0) - (Number(d.treasury_cash || 0) + Number(d.drawer_cash || 0)), 2))),
            'Cash does not match treasuries and drawers · off by ' + m(Math.abs(U.util.round(Number(d.cash_gl || 0) - (Number(d.treasury_cash || 0) + Number(d.drawer_cash || 0)), 2))))],
      [!!d.ties_inventory, d.ties_inventory
        ? T('حساب المخزون مطابق لحركات المخزن · ' + m(d.stock_value), 'Inventory account matches the stock ledger · ' + m(d.stock_value))
        : T('حساب المخزون مش مطابق لحركات المخزن · فرق ' + m(Math.abs(U.util.round(Number(d.inventory_gl || 0) - Number(d.stock_value || 0), 2))),
            'Inventory account does not match the stock ledger · off by ' + m(Math.abs(U.util.round(Number(d.inventory_gl || 0) - Number(d.stock_value || 0), 2))))]
    ];
    return '<section class="u2tb-checks">' + items.map(function (it) {
      return '<span class="u2tb-check' + (it[0] ? ' is-ok' : ' is-bad') + '">' + U.icon(it[0] ? 'check' : 'alert', 14) +
        '<b>' + esc(it[1]) + '</b></span>';
    }).join('') + '</section>';
  }

  function tbTip(d) {
    var diff = U.util.round(Number(d.total_dr || 0) - Number(d.total_cr || 0), 2);
    var ok = Math.abs(diff) < 0.01 && d.balanced !== false;
    return '<section class="u2d-tip">' +
      '<span class="u2d-tip-bot" data-bot aria-hidden="true"></span>' +
      '<div class="u2d-tip-txt"><b>' + esc(T('مساعد أونو', 'Uno assistant')) + '</b><p>' + esc(tipText(d, ok, diff)) + '</p></div>' +
      '<button type="button" class="u2d-tip-act" data-act="u2tb-export">' + esc(T('صدّر الميزان', 'Export the sheet')) + '</button>' +
    '</section>';
  }

  /* the tip has to speak about the check that is failing, not only about the two columns adding up: a balanced
     sheet with cash missing from a drawer is still a day that needs someone to look. */
  function tipText(d, ok, diff) {
    if (!ok) return T('في فرق ' + m(Math.abs(diff)) + ' بين المدين والدائن. راجع قيد قبل ما تعتمد الميزان.',
      'There is a ' + m(Math.abs(diff)) + ' gap between debit and credit. Check the entry before you sign this off.');
    if (d.cash_ties === false) {
      var gap = U.util.round(Number(d.cash_gl || 0) - (Number(d.treasury_cash || 0) + Number(d.drawer_cash || 0)), 2);
      return T('الميزان متوازن، لكن النقد مش مطابق: في فرق ' + m(Math.abs(gap)) + ' بين الحساب والخزائن والدرج. راجع حركة نقد بلا مستند.',
        'The sheet balances, but cash does not: a ' + m(Math.abs(gap)) + ' gap between the account, the treasuries and the drawers. Look for a cash movement with no document.');
    }
    if (d.ties_inventory === false) {
      return T('الميزان متوازن، لكن حساب المخزون مش مطابق لحركات المخزن (' + m(d.stock_value) + '). راجع حركة مخزون لم تُرحّل.',
        'The sheet balances, but the inventory account does not match the stock ledger (' + m(d.stock_value) + '). Look for a stock movement that was never posted.');
    }
    return T('الميزان متوازن والنقد والمخزون مطابقين: المدين والدائن ' + m(d.total_dr) + ' على ' + dateUnit(d.as_of) + '.',
      'The sheet balances and cash and stock agree: debit and credit are both ' + m(d.total_dr) + ' as of ' + dateUnit(d.as_of) + '.');
  }

  function tbStrip(d) {
    var diff = U.util.round(Number(d.total_dr || 0) - Number(d.total_cr || 0), 2);
    var bad = Math.abs(diff) > 0.004;
    return '<section class="u2tb-strip">' +
      '<div class="u2tb-cell u2tb-main"><span>' + esc(T('إجمالي المدين', 'Total debit')) + '</span>' +
        '<b class="num">' + esc(m(d.total_dr)) + '</b><em>' + esc(cur()) + '</em></div>' +
      '<div class="u2tb-cell"><span>' + esc(T('إجمالي الدائن', 'Total credit')) + '</span>' +
        '<b class="num">' + esc(m(d.total_cr)) + '</b><em>' + esc(cur()) + '</em></div>' +
      '<div class="u2tb-cell' + (bad ? ' is-bad' : '') + '"><span>' + esc(T('الفرق', 'Difference')) + '</span>' +
        '<b class="num">' + esc(m(Math.abs(diff))) + '</b><em>' + esc(bad ? T('الميزان مش متوازن', 'Out of balance') : T('متوازن', 'Balanced')) + '</em></div>' +
      '<div class="u2tb-cell"><span>' + esc(T('الحسابات', 'Accounts')) + '</span>' +
        '<b class="num">' + esc(n(((d.rows) || []).length)) + '</b><em>' + esc(T('حتى ', 'as of ') + dateUnit(d.as_of)) + '</em></div>' +
    '</section>';
  }

  function tbBar() {
    var types = ['all', 'asset', 'liability', 'equity', 'income', 'cogs', 'expense'];
    return '<section class="u2tb-bar">' +
      '<div class="u2tb-search">' + U.icon('search', 16) +
        '<input type="search" inputmode="search" data-u2tb-search value="' + esc(TB.st.q || '') + '" placeholder="' +
          esc(T('اسم الحساب أو الكود...', 'Account name or code...')) + '" aria-label="' + esc(T('بحث', 'Search')) + '"></div>' +
      '<div class="u2tb-chips">' + types.map(function (k) {
        return '<button type="button" class="u2tb-chip' + (TB.st.type === k ? ' is-on' : '') + '" data-act="u2tb-type" data-id="' + esc(k) + '">' +
          esc(k === 'all' ? T('الكل', 'All') : tbTypeLabel(k)) + '</button>';
      }).join('') + '</div>' +
    '</section>';
  }

  function tbRows() {
    var rows = tbFiltered();
    if (!rows.length) {
      return '<li class="u2tb-empty">' + U.icon('doc', 22) + '<p>' +
        esc(T('مفيش حسابات مطابقة للفلتر ده.', 'No accounts match this filter.')) + '</p></li>';
    }
    return rows.map(function (r) {
      return '<li class="u2tb-r" data-code="' + esc(r.code) + '">' +
        '<span class="u2tb-acct"><b>' + esc(tbName(r)) + '</b><em class="num">' + esc(r.code) + '</em></span>' +
        '<span class="u2tb-type">' + esc(tbTypeLabel(r.type)) + '</span>' +
        '<span class="u2tb-dr num"><i>' + esc(T('مدين', 'Debit')) + '</i>' + (Number(r.dr) ? esc(m(r.dr)) : '<u>—</u>') + '</span>' +
        '<span class="u2tb-cr num"><i>' + esc(T('دائن', 'Credit')) + '</i>' + (Number(r.cr) ? esc(m(r.cr)) : '<u>—</u>') + '</span>' +
      '</li>';
    }).join('');
  }

  function tbFoot() {
    var rows = tbFiltered();
    var dr = U.util.round(rows.reduce(function (s, r) { return s + Number(r.dr || 0); }, 0), 2);
    var cr = U.util.round(rows.reduce(function (s, r) { return s + Number(r.cr || 0); }, 0), 2);
    return '<b>' + esc(T('إجمالي', 'Total')) + '</b><span class="u2tb-type">' + esc(n(rows.length) + ' ' + T('حساب', 'accounts')) + '</span>' +
      '<span class="u2tb-dr num"><i>' + esc(T('مدين', 'Debit')) + '</i>' + esc(m(dr)) + '</span>' +
      '<span class="u2tb-cr num"><i>' + esc(T('دائن', 'Credit')) + '</i>' + esc(m(cr)) + '</span>';
  }

  function tbList() {
    return '<section class="u2tb-wrap">' +
      '<div class="u2tb-head"><span>' + esc(T('الحساب', 'Account')) + '</span>' +
        '<span>' + esc(T('النوع', 'Type')) + '</span>' +
        '<span class="u2tb-r2">' + esc(T('مدين', 'Debit')) + '</span>' +
        '<span class="u2tb-r2">' + esc(T('دائن', 'Credit')) + '</span></div>' +
      '<ul class="u2tb-list" data-u2tb-list>' + tbRows() + '</ul>' +
      '<div class="u2tb-foot" data-u2tb-foot>' + tbFoot() + '</div>' +
    '</section>';
  }

  function viewTrial(ctx, d) {
    TB.d = d || TB.d || {};
    return '<div class="u2d u2tb">' + tbHead(TB.d) + tbChecks(TB.d) + tbTip(TB.d) + tbStrip(TB.d) + tbBar() + tbList() + '</div>';
  }

  function tbPaint(page) {
    var list = page.querySelector('[data-u2tb-list]');
    if (list) list.innerHTML = tbRows();
    var foot = page.querySelector('[data-u2tb-foot]');
    if (foot) foot.innerHTML = tbFoot();
  }

  function afterTrial(ctx, page) {
    var slot = page.querySelector('.u2d-tip-bot');
    if (slot && window.UnoBot && window.UnoBot.mount) { try { window.UnoBot.mount(slot, { state: 'happy' }); } catch (e) {} }
    var search = page.querySelector('[data-u2tb-search]');
    if (search) search.addEventListener('input', function () { TB.st.q = search.value || ''; tbPaint(page); });
    var date = page.querySelector('[data-u2tb-date]');
    if (date) date.addEventListener('change', function () { ctx.setFilter('as_of', date.value || ''); ctx.reload(); });
  }

  var trialActions = {
    'u2tb-type': function (ctx, el) {
      TB.st.type = el.getAttribute('data-id') || 'all';
      var page = ctx.page || document.querySelector('#erp-host');
      var chips = page.querySelectorAll('[data-act="u2tb-type"]');
      for (var i = 0; i < chips.length; i++) chips[i].classList.toggle('is-on', chips[i].getAttribute('data-id') === TB.st.type);
      tbPaint(page);
    },
    'u2tb-export': function (ctx) {
      var rows = tbFiltered();
      var head = [T('الكود', 'Code'), T('الحساب', 'Account'), T('النوع', 'Type'), T('مدين', 'Debit'), T('دائن', 'Credit')];
      var body = rows.map(function (r) { return [r.code, tbName(r), tbTypeLabel(r.type), Number(r.dr || 0), Number(r.cr || 0)]; });
      var tot = rows.reduce(function (a, r) { return [a[0] + Number(r.dr || 0), a[1] + Number(r.cr || 0)]; }, [0, 0]);
      body.push([T('الإجمالي', 'Total'), '', '', U.util.round(tot[0], 2), U.util.round(tot[1], 2)]);
      U.util.download('uno-trial-balance-' + tbDate(TB.d && TB.d.as_of) + '.csv', U.util.csv([head].concat(body)));
      if (U.toast) U.toast(T('اتصدّر الميزان', 'Trial balance exported'));
    }
  };

  function installCount() {
    var entry = U.screens && U.screens['inventory.count'];
    if (!entry) return false;
    var oa = origActions('inventory.count');
    entry.def = {
      id: 'inventory.count',
      title: { ar: 'ورقة الجرد', en: 'Count sheet' },
      load: loadCount,
      view: viewCount,
      after: afterCount,
      actions: Object.assign({}, oa, countActions)
    };
    return true;
  }
  /* ===== profit and loss ===== */
  var PL = { d: null };
  var PL_RANGES = [['month', 'هذا الشهر', 'This month'], ['30d', 'آخر 30 يوم', 'Last 30 days'], ['all', 'كل الفترة', 'All time']];

  function plName(r) { return ar() ? (r.ar || r.en || r.code) : (r.en || r.ar || r.code); }
  function plPct(v, base) { return base ? U.util.round(Number(v || 0) / Number(base) * 100, 1) : 0; }

  function loadPnl(ctx) {
    var f = ctx.filters;
    f.range = f.range || 'month';
    return U.api.call('erp_pnl', { range: f.range }).then(function (d) { PL.d = d || {}; return PL.d; });
  }

  function plHead(d) {
    return '<header class="u2d-head">' +
      '<div class="u2d-head-txt">' +
        '<div class="u2d-crumb">' + esc(T('المالية', 'Accounting')) + '</div>' +
        '<h1 class="u2d-h1">' + esc(T('الأرباح والخسائر', 'Profit and loss')) + '</h1>' +
        '<p class="u2d-sub">' + esc(T('قائمة الدخل من ' + tbDate(d.from) + ' إلى ' + tbDate(d.to) + ' على أساس الاستحقاق. المبيعات ناقص تكلفة المبيعات تساوي مجمل الربح، وناقص المصروفات تساوي صافي الربح.',
          'Income statement from ' + tbDate(d.from) + ' to ' + tbDate(d.to) + ', accrual basis. Sales minus cost of sales is gross profit, minus expenses is net profit.')) + '</p>' +
      '</div>' +
      '<div class="u2d-head-act">' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2pl-export">' + U.icon('download', 16) +
          '<span>' + esc(T('تصدير', 'Export')) + '</span></button>' +
      '</div>' +
    '</header>';
  }

  function plBar(ctx) {
    var rk = (ctx && ctx.filters && ctx.filters.range) || 'month';
    return '<section class="u2pl-bar">' +
      '<div class="u2pl-chips">' + PL_RANGES.map(function (r) {
        return '<button type="button" class="u2pl-chip' + (rk === r[0] ? ' is-on' : '') + '" data-act="u2pl-range" data-id="' + esc(r[0]) + '">' +
          esc(T(r[1], r[2])) + '</button>';
      }).join('') + '</div>' +
      '<span class="u2pl-basis">' + esc(T('أساس الاستحقاق', 'Accrual basis') + ' · ' + cur()) + '</span>' +
    '</section>';
  }

  function plTip(d) {
    var net = Number(d.net || 0), pct = Number(d.net_pct || 0);
    var big = (d.expenses || []).slice().sort(function (a, b) { return Math.abs(Number(b.amount || 0)) - Math.abs(Number(a.amount || 0)); })[0];
    var tip = net >= 0
      ? T('صافي الربح ' + m(net) + ' بهامش ' + n(pct) + '٪ من المبيعات. أعلى بند مصروف هو ' + (big ? plName(big) : '—') + '.',
          'Net profit is ' + m(net) + ', a ' + n(pct) + '% margin on sales. The biggest expense line is ' + (big ? plName(big) : '—') + '.')
      : T('الفترة خسرانة ' + m(Math.abs(net)) + '. أكبر بند مصروف ' + (big ? plName(big) : '—') + ' بياخد ' + n(Math.abs(pct)) + '٪ من المبيعات.',
          'The period is at a loss of ' + m(Math.abs(net)) + '. The biggest expense line, ' + (big ? plName(big) : '—') + ', takes ' + n(Math.abs(pct)) + '% of sales.');
    return '<section class="u2d-tip">' +
      '<span class="u2d-tip-bot" data-bot aria-hidden="true"></span>' +
      '<div class="u2d-tip-txt"><b>' + esc(T('مساعد أونو', 'Uno assistant')) + '</b><p>' + esc(tip) + '</p></div>' +
      '<button type="button" class="u2d-tip-act" data-act="u2pl-export">' + esc(T('صدّر القائمة', 'Export the statement')) + '</button>' +
    '</section>';
  }

  function plStrip(d) {
    var net = Number(d.net || 0);
    return '<section class="u2pl-strip">' +
      '<div class="u2pl-cell u2pl-main"><span>' + esc(T('المبيعات', 'Sales')) + '</span>' +
        '<b class="num">' + esc(m(d.sales)) + '</b><em>' + esc(cur()) + '</em></div>' +
      '<div class="u2pl-cell"><span>' + esc(T('مجمل الربح', 'Gross profit')) + '</span>' +
        '<b class="num">' + esc(m(d.gross)) + '</b><em>' + esc(n(d.gross_pct) + '٪ ' + T('من المبيعات', 'of sales')) + '</em></div>' +
      '<div class="u2pl-cell"><span>' + esc(T('المصروفات', 'Expenses')) + '</span>' +
        '<b class="num">' + esc(m(d.total_expenses)) + '</b><em>' + esc(n(plPct(d.total_expenses, d.sales)) + '٪ ' + T('من المبيعات', 'of sales')) + '</em></div>' +
      '<div class="u2pl-cell ' + (net >= 0 ? 'is-good' : 'is-bad') + '"><span>' + esc(T('صافي الربح', 'Net profit')) + '</span>' +
        '<b class="num">' + esc(m(net)) + '</b><em>' + esc(n(d.net_pct) + '٪ ' + T('من المبيعات', 'of sales')) + '</em></div>' +
    '</section>';
  }

  function plLine(cls, name, code, amount, pct, barPct, neg) {
    return '<li class="u2pl-r ' + cls + '">' +
      '<span class="u2pl-name"><b>' + esc(name) + '</b>' + (code ? '<em class="num">' + esc(code) + '</em>' : '') + '</span>' +
      '<span class="u2pl-track"><i style="width:' + Math.max(0, Math.min(100, barPct)).toFixed(1) + '%"></i></span>' +
      '<span class="u2pl-amt num"><i>' + esc(T('المبلغ', 'Amount')) + '</i><b>' + esc((neg ? '−' : '') + m(Math.abs(Number(amount || 0)))) + '</b></span>' +
      '<span class="u2pl-pct num"><i>' + esc(T('النسبة', '%')) + '</i><b>' + esc(n(pct) + '٪') + '</b></span>' +
    '</li>';
  }

  function plBody(d) {
    var sales = Number(d.sales || 0), cogs = Number(d.cogs || 0);
    var exp = (d.expenses || []).slice().sort(function (a, b) { return Math.abs(Number(b.amount || 0)) - Math.abs(Number(a.amount || 0)); });
    var maxExp = exp.reduce(function (m2, r) { return Math.max(m2, Math.abs(Number(r.amount || 0))); }, 0) || 1;
    var out = '';
    out += plLine('is-top', T('المبيعات', 'Sales'), '4000', sales, 100, 100, false);
    out += plLine('is-sub', T('تكلفة المبيعات', 'Cost of sales'), '5000', cogs, plPct(cogs, sales), plPct(cogs, sales), true);
    out += plLine('is-total', T('مجمل الربح', 'Gross profit'), '', d.gross, d.gross_pct, Number(d.gross_pct || 0), Number(d.gross || 0) < 0);
    out += '<li class="u2pl-sec"><span>' + esc(T('المصروفات التشغيلية', 'Operating expenses')) + '</span>' +
      '<span class="u2pl-sec-n num">' + esc(m(d.total_expenses)) + '</span></li>';
    out += exp.map(function (r) {
      var a = Math.abs(Number(r.amount || 0));
      return plLine('', plName(r), r.code, a, plPct(a, sales), a / maxExp * 100, true);
    }).join('') || '<li class="u2pl-empty">' + esc(T('مفيش مصروفات مسجلة في الفترة دي.', 'No expenses booked in this period.')) + '</li>';
    out += plLine('is-total', T('إجمالي المصروفات', 'Total expenses'), '', d.total_expenses, plPct(d.total_expenses, sales), plPct(d.total_expenses, sales), true);
    out += plLine('is-final ' + (Number(d.net || 0) >= 0 ? 'is-good' : 'is-bad'), T('صافي الربح', 'Net profit'), '', d.net, d.net_pct, Math.abs(Number(d.net_pct || 0)), Number(d.net || 0) < 0);
    return out;
  }

  function viewPnl(ctx, d) {
    PL.d = d || PL.d || {};
    var dd = PL.d;
    return '<div class="u2d u2pl">' + plHead(dd) + plBar(ctx) + plTip(dd) + plStrip(dd) +
      '<section class="u2pl-wrap">' +
        '<div class="u2pl-head"><span>' + esc(T('البند', 'Line')) + '</span><span></span>' +
          '<span class="u2pl-r2">' + esc(T('المبلغ', 'Amount')) + '</span>' +
          '<span class="u2pl-r2">' + esc(T('النسبة', '%')) + '</span></div>' +
        '<ul class="u2pl-list">' + plBody(dd) + '</ul>' +
      '</section>' +
    '</div>';
  }

  function afterPnl(ctx, page) {
    var slot = page.querySelector('.u2d-tip-bot');
    if (slot && window.UnoBot && window.UnoBot.mount) { try { window.UnoBot.mount(slot, { state: Number((PL.d || {}).net || 0) >= 0 ? 'happy' : 'think' }); } catch (e) {} }
  }

  var pnlActions = {
    'u2pl-range': function (ctx, el) { ctx.setFilter('range', el.getAttribute('data-id') || 'month'); ctx.reload(); },
    'u2pl-export': function (ctx) {
      var d = (ctx && ctx.data) || PL.d || {};
      var out = [[T('البند', 'Line'), T('الكود', 'Code'), T('المبلغ', 'Amount'), T('النسبة من المبيعات', '% of sales')]];
      out.push([T('المبيعات', 'Sales'), '4000', Number(d.sales || 0), 100]);
      out.push([T('تكلفة المبيعات', 'Cost of sales'), '5000', -Number(d.cogs || 0), plPct(d.cogs, d.sales)]);
      out.push([T('مجمل الربح', 'Gross profit'), '', Number(d.gross || 0), Number(d.gross_pct || 0)]);
      (d.expenses || []).forEach(function (r) { out.push([plName(r), r.code, -Math.abs(Number(r.amount || 0)), plPct(Math.abs(Number(r.amount || 0)), d.sales)]); });
      out.push([T('إجمالي المصروفات', 'Total expenses'), '', -Number(d.total_expenses || 0), plPct(d.total_expenses, d.sales)]);
      out.push([T('صافي الربح', 'Net profit'), '', Number(d.net || 0), Number(d.net_pct || 0)]);
      U.util.download('uno-profit-loss-' + tbDate(d.from) + '_' + tbDate(d.to) + '.csv', U.util.csv(out));
      U.toast(T('اتصدّرت القائمة', 'Statement exported'));
    }
  };

  function installTrial() {
    var entry = U.screens && U.screens['accounting.trial'];
    if (!entry) return false;
    var oa = origActions('accounting.trial');
    entry.def = {
      id: 'accounting.trial',
      title: { ar: 'ميزان المراجعة', en: 'Trial balance' },
      load: loadTrial,
      view: viewTrial,
      after: afterTrial,
      actions: Object.assign({}, oa, trialActions)
    };
    return true;
  }

  /* ===== chart of accounts ===== */
  var CH = { d: null, st: { q: '', type: 'all', postable: false } };

  function chName(r) { return ar() ? (r.ar || r.en || r.code) : (r.en || r.ar || r.code); }
  function chRows() {
    var rows = ((CH.d && CH.d.rows) || []).slice();
    if (CH.st.type !== 'all') rows = rows.filter(function (r) { return r.type === CH.st.type; });
    if (CH.st.postable) rows = rows.filter(function (r) { return !!r.postable; });
    var q = String(CH.st.q || '').trim().toLowerCase();
    if (q) rows = rows.filter(function (r) { return (r.code + ' ' + (r.ar || '') + ' ' + (r.en || '')).toLowerCase().indexOf(q) >= 0; });
    return rows;
  }

  function loadChart2(ctx) {
    return U.api.call('erp_chart_list', {}).then(function (d) { CH.d = d || {}; CH.st.q = ''; CH.st.type = 'all'; CH.st.postable = false; return CH.d; });
  }

  function chHead(d) {
    return '<header class="u2d-head">' +
      '<div class="u2d-head-txt">' +
        '<div class="u2d-crumb">' + esc(T('المالية', 'Accounting')) + '</div>' +
        '<h1 class="u2d-h1">' + esc(T('دليل الحسابات', 'Chart of accounts')) + '</h1>' +
        '<p class="u2d-sub">' + esc(T('كل الحسابات اللي الدفاتر بتترحّل عليها. الحساب التجميعي بيتجمّع منه أبناؤه ومينفعش ياخد قيد بنفسه. الشاشة عرض فقط، مفيش تعديل ولا ترحيل من هنا.',
          'Every account the books post to. A group account only gathers its children and cannot take an entry itself. This screen is view only: no editing and no posting from here.')) + '</p>' +
      '</div>' +
      '<div class="u2d-head-act">' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2ch-export">' + U.icon('download', 16) +
          '<span>' + esc(T('تصدير', 'Export')) + '</span></button>' +
      '</div>' +
    '</header>';
  }

  function chTip(d) {
    var rows = (d && d.rows) || [];
    var post = rows.filter(function (r) { return r.postable; }).length;
    var grp = rows.length - post;
    var off = rows.filter(function (r) { return r.active === false; }).length;
    return '<section class="u2d-tip">' +
      '<span class="u2d-tip-bot" data-bot aria-hidden="true"></span>' +
      '<div class="u2d-tip-txt"><b>' + esc(T('مساعد أونو', 'Uno assistant')) + '</b><p>' + esc(
        T('الدليل فيه ' + n(rows.length) + ' حساب: ' + n(post) + ' بياخدوا قيود و' + n(grp) + ' تجميعيين' + (off ? '، و' + (off === 1 ? 'واحد موقوف' : n(off) + ' موقوف') : '') + '. مفيش حساب موقوف شغال عليه قيد.',
          'The chart has ' + n(rows.length) + ' accounts: ' + n(post) + ' can take entries and ' + n(grp) + ' are groups' + (off ? ', with ' + n(off) + ' inactive' : '') + '. No inactive account is taking entries.')) + '</p></div>' +
      '<button type="button" class="u2d-tip-act" data-act="u2ch-export">' + esc(T('صدّر الدليل', 'Export the chart')) + '</button>' +
    '</section>';
  }

  function chStrip(d) {
    var rows = (d && d.rows) || [];
    var post = rows.filter(function (r) { return r.postable; }).length;
    var off = rows.filter(function (r) { return r.active === false; }).length;
    return '<section class="u2ch-strip">' +
      '<div class="u2ch-cell u2ch-main"><span>' + esc(T('الحسابات', 'Accounts')) + '</span>' +
        '<b class="num">' + esc(n(rows.length)) + '</b><em>' + esc(T('في الدليل', 'in the chart')) + '</em></div>' +
      '<div class="u2ch-cell"><span>' + esc(T('يقبل قيود', 'Postable')) + '</span>' +
        '<b class="num">' + esc(n(post)) + '</b><em>' + esc(T('حساب حركة', 'movement accounts')) + '</em></div>' +
      '<div class="u2ch-cell"><span>' + esc(T('تجميعي', 'Groups')) + '</span>' +
        '<b class="num">' + esc(n(rows.length - post)) + '</b><em>' + esc(T('بيجمّع أبناءه', 'gathers children')) + '</em></div>' +
      '<div class="u2ch-cell' + (off ? ' is-bad' : '') + '"><span>' + esc(T('موقوف', 'Inactive')) + '</span>' +
        '<b class="num">' + esc(n(off)) + '</b><em>' + esc(off ? T('مينفعش ياخد قيد', 'cannot take entries') : T('مفيش ولا واحد', 'none')) + '</em></div>' +
    '</section>';
  }

  function chBar() {
    var types = ['all', 'asset', 'liability', 'equity', 'income', 'cogs', 'expense'];
    return '<section class="u2ch-bar">' +
      '<div class="u2ch-search">' + U.icon('search', 16) +
        '<input type="search" inputmode="search" data-u2ch-search value="' + esc(CH.st.q || '') + '" placeholder="' +
          esc(T('اسم الحساب أو الكود...', 'Account name or code...')) + '" aria-label="' + esc(T('بحث', 'Search')) + '"></div>' +
      '<div class="u2ch-chips">' + types.map(function (k) {
        return '<button type="button" class="u2ch-chip' + (CH.st.type === k ? ' is-on' : '') + '" data-act="u2ch-type" data-id="' + esc(k) + '">' +
          esc(k === 'all' ? T('الكل', 'All') : tbTypeLabel(k)) + '</button>';
      }).join('') +
        '<button type="button" class="u2ch-chip is-flag' + (CH.st.postable ? ' is-on' : '') + '" data-act="u2ch-postable">' +
          esc(T('اللي بياخد قيود', 'Postable only')) + '</button>' +
      '</div>' +
    '</section>';
  }

  function chList() {
    var rows = chRows();
    if (!rows.length) {
      return '<li class="u2ch-empty">' + U.icon('doc', 22) + '<p>' + esc(T('مفيش حسابات مطابقة للفلتر ده.', 'No accounts match this filter.')) + '</p></li>';
    }
    return rows.map(function (r) {
      var lvl = Math.max(0, Number(r.level || 1) - 1);
      return '<li class="u2ch-r' + (r.postable ? '' : ' is-grp') + (r.active === false ? ' is-off' : '') + '" data-code="' + esc(r.code) + '">' +
        '<span class="u2ch-acct" style="padding-inline-start:' + (lvl * 16) + 'px">' +
          '<b class="num">' + esc(r.code) + '</b><span>' + esc(chName(r)) + '</span></span>' +
        '<span class="u2ch-type">' + esc(tbTypeLabel(r.type)) + '</span>' +
        '<span class="u2ch-po">' + (r.postable
          ? '<span class="u2ch-pill is-ok">' + esc(T('نعم', 'Yes')) + '</span>'
          : '<span class="u2ch-pill">' + esc(T('تجميعي', 'Group')) + '</span>') + '</span>' +
        '<span class="u2ch-st">' + (r.active === false
          ? '<span class="u2ch-pill is-warn">' + esc(T('موقوف', 'Inactive')) + '</span>'
          : '<span class="u2ch-pill is-ok">' + esc(T('نشط', 'Active')) + '</span>') + '</span>' +
      '</li>';
    }).join('');
  }

  function viewChart2(ctx, d) {
    CH.d = d || CH.d || {};
    return '<div class="u2d u2ch">' + chHead(CH.d) + chTip(CH.d) + chStrip(CH.d) + chBar() +
      '<section class="u2ch-wrap">' +
        '<div class="u2ch-head"><span>' + esc(T('الحساب', 'Account')) + '</span>' +
          '<span>' + esc(T('النوع', 'Type')) + '</span>' +
          '<span class="u2ch-r2">' + esc(T('يقبل قيود', 'Postable')) + '</span>' +
          '<span class="u2ch-r2">' + esc(T('الحالة', 'Status')) + '</span></div>' +
        '<ul class="u2ch-list" data-u2ch-list>' + chList() + '</ul>' +
        '<div class="u2ch-foot" data-u2ch-foot><b>' + esc(T('ظاهر', 'Showing')) + '</b><span class="u2ch-type">' +
          esc(n(chRows().length) + ' ' + T('حساب', 'accounts')) + '</span><span></span><span></span></div>' +
      '</section>' +
    '</div>';
  }

  function chPaint(page) {
    var list = page.querySelector('[data-u2ch-list]');
    if (list) list.innerHTML = chList();
    var foot = page.querySelector('[data-u2ch-foot]');
    if (foot) foot.innerHTML = '<b>' + esc(T('ظاهر', 'Showing')) + '</b><span class="u2ch-type">' +
      esc(n(chRows().length) + ' ' + T('حساب', 'accounts')) + '</span><span></span><span></span>';
  }

  function afterChart(ctx, page) {
    var slot = page.querySelector('.u2d-tip-bot');
    if (slot && window.UnoBot && window.UnoBot.mount) { try { window.UnoBot.mount(slot, { state: 'happy' }); } catch (e) {} }
    var search = page.querySelector('[data-u2ch-search]');
    if (search) search.addEventListener('input', function () { CH.st.q = search.value || ''; chPaint(page); });
  }

  var chartActions = {
    'u2ch-type': function (ctx, el) {
      CH.st.type = el.getAttribute('data-id') || 'all';
      var page = ctx.page || document.querySelector('#erp-host');
      var chips = page.querySelectorAll('[data-act="u2ch-type"]');
      for (var i = 0; i < chips.length; i++) chips[i].classList.toggle('is-on', chips[i].getAttribute('data-id') === CH.st.type);
      chPaint(page);
    },
    'u2ch-postable': function (ctx, el) {
      CH.st.postable = !CH.st.postable;
      if (el) el.classList.toggle('is-on', CH.st.postable);
      chPaint(ctx.page || document.querySelector('#erp-host'));
    },
    'u2ch-export': function (ctx) {
      var rows = chRows();
      var out = [[T('الكود', 'Code'), T('الحساب', 'Account'), T('النوع', 'Type'), T('يقبل قيود', 'Postable'), T('الحالة', 'Status')]];
      rows.forEach(function (r) {
        out.push([r.code, chName(r), tbTypeLabel(r.type), r.postable ? T('نعم', 'Yes') : T('تجميعي', 'Group'), r.active === false ? T('موقوف', 'Inactive') : T('نشط', 'Active')]);
      });
      U.util.download('uno-chart-of-accounts-' + U.util.todayISO() + '.csv', U.util.csv(out));
      U.toast(T('اتصدّر الدليل', 'Chart exported'));
    }
  };

  function installPnl() {
    var entry = U.screens && U.screens['accounting.pnl'];
    if (!entry) return false;
    var oa = origActions('accounting.pnl');
    entry.def = {
      id: 'accounting.pnl',
      title: { ar: 'الأرباح والخسائر', en: 'Profit and loss' },
      load: loadPnl,
      view: viewPnl,
      after: afterPnl,
      actions: Object.assign({}, oa, pnlActions)
    };
    return true;
  }

  function installChart() {
    var entry = U.screens && U.screens['accounting.chart'];
    if (!entry) return false;
    var oa = origActions('accounting.chart');
    entry.def = {
      id: 'accounting.chart',
      title: { ar: 'دليل الحسابات', en: 'Chart of accounts' },
      load: loadChart2,
      view: viewChart2,
      after: afterChart,
      actions: Object.assign({}, oa, chartActions)
    };
    return true;
  }

  function installAll() { var a = install(); var b = installTreasuries(); var c = installExpenses(); var d = installJournal(); var e = installVat(); var f = installSuppliers(); var g = installLedger(); var h = installBalances(); var i = installCount(); var j = installTrial(); var k = installPnl(); var l = installChart(); return a && b && c && d && e && f && g && h && i && j && k && l; }
  /* Install as soon as the kernel has registered these screens. When that only happens on a retry the
     app has already painted the old views, so re-render once afterwards: otherwise the module's own
     screens (M7's) would never be what the user sees on a first load. */
  if (!installAll()) {
    var tries = 0;
    var t = setInterval(function () {
      if (installAll()) {
        clearInterval(t);
        if (U.__render) { try { U.__render(); } catch (e) { console.warn(e); } }
      } else if (++tries > 40) clearInterval(t);
    }, 50);
  }
})();
