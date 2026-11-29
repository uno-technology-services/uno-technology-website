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
    receipt:      { ar: 'قبض', en: 'Receipt', tone: 'ok' },
    payment:      { ar: 'صرف', en: 'Payment', tone: 'warn' },
    expense:      { ar: 'مصروف', en: 'Expense', tone: 'warn' },
    transfer_in:  { ar: 'تحويل وارد', en: 'Transfer in', tone: 'info' },
    transfer_out: { ar: 'تحويل صادر', en: 'Transfer out', tone: 'info' }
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
  function installAll() { var a = install(); var b = installTreasuries(); return a && b; }
  if (!installAll()) {
    var tries = 0;
    var t = setInterval(function () {
      if (installAll() || ++tries > 40) clearInterval(t);
    }, 50);
  }
})();
