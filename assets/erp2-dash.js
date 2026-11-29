/* ==========================================================================
   UNO ERP — erp2-dash.js
   The dashboard screen: home.dashboard. Registers itself into the kernel's
   module registry, so it inherits the shell, the router, the language switch
   and the theme. No demo data: every number comes from an erp_* RPC, and any
   section whose RPC fails is drawn as "not available" instead of a fake zero.
   One focal point by design: the profit panel. Everything else is quiet.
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
  function pct(v) { return fmt.pct(v, 1); }

  /* Status labels for the invoice list. Kept local on purpose: the kernel's
     own label map lives in its demo module and this screen must not depend
     on anything demo-shaped. */
  var STATUS = {
    draft:               { ar: 'مسودة',            en: 'Draft',            tone: 'neutral' },
    awaiting_receipt:    { ar: 'بانتظار الاستلام',  en: 'Awaiting receipt', tone: 'warn' },
    partially_received:  { ar: 'استلام جزئي',       en: 'Part received',    tone: 'info' },
    received:            { ar: 'مستلمة',            en: 'Received',         tone: 'info' },
    financially_approved:{ ar: 'معتمدة ماليًا',     en: 'Approved',         tone: 'ok' },
    paid:                { ar: 'مدفوعة',            en: 'Paid',             tone: 'ok' },
    partially_paid:      { ar: 'مدفوعة جزئيًا',     en: 'Part paid',        tone: 'warn' },
    cancelled:           { ar: 'ملغاة',             en: 'Cancelled',        tone: 'bad' }
  };
  function statusOf(k) { return STATUS[k] || { ar: k || '—', en: k || '—', tone: 'neutral' }; }

  /* ------------------------------------------------------------ 1. load */
  function load(ctx) {
    var api = U.api;
    var range = (ctx && ctx.params && ctx.params.range) || 'month';
    function safe(name, args) {
      return api.call(name, args || {}).then(function (r) { return r; }, function (e) {
        console.warn('[UnoERP dash] ' + name, e && e.message);
        return null;
      });
    }
    return Promise.all([
      safe('erp_pnl', { range: range }),
      safe('erp_stock_summary'),
      safe('erp_purchase_summary'),
      safe('erp_treasury_list'),
      safe('erp_purchase_list', {})
    ]).then(function (r) {
      return { range: range, pnl: r[0], stock: r[1], purchase: r[2], treasuries: r[3], invoices: r[4] };
    });
  }

  /* -------------------------------------------------------- 2. helpers */
  function supplierName(id) {
    var list = (U.state.meta && U.state.meta.suppliers) || [];
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) return U.L(list[i]); }
    return T('مورد', 'Supplier');
  }
  function monthLabel(iso) {
    if (!iso) return '';
    try {
      return new Intl.DateTimeFormat(ar() ? 'ar-EG-u-nu-latn' : 'en-GB', { month: 'long', year: 'numeric' })
        .format(new Date(String(iso).slice(0, 10) + 'T12:00:00'));
    } catch (e) { return String(iso).slice(0, 7); }
  }
  function periodLabel(pnl) {
    if (pnl && pnl.to) return monthLabel(pnl.to);
    var d = new Date();
    return monthLabel(d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-01');
  }
  function sum(list, f) {
    var s = 0;
    (list || []).forEach(function (x) { s += Number(f(x) || 0); });
    return s;
  }

  /* -------------------------------------------------------- 3. sections */
  function headHTML(d) {
    return '<header class="u2d-head">' +
      '<div class="u2d-head-txt">' +
        '<div class="u2d-crumb">' + esc(T('الرئيسية', 'Home')) + '</div>' +
        '<h1 class="u2d-h1">' + esc(T('لوحة القيادة', 'Dashboard')) + '</h1>' +
        '<p class="u2d-sub">' + esc(T('السيولة والربح والمخزون في شاشة واحدة', 'Cash, profit and stock in one view')) +
          '<span class="u2d-dot">·</span>' + esc(periodLabel(d.pnl)) + '</p>' +
      '</div>' +
      '<div class="u2d-head-act">' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2d-export">' +
          U.icon('download', 16) + '<span>' + esc(T('تصدير', 'Export')) + '</span></button>' +
        '<button type="button" class="u2d-btn u2d-btn-primary" data-act="u2d-new">' +
          U.icon('plus', 16) + '<span>' + esc(T('فاتورة مشتريات', 'New purchase invoice')) + '</span></button>' +
      '</div>' +
    '</header>';
  }

  function heroHTML(d) {
    var p = d.pnl;
    if (!p) {
      return '<section class="u2d-hero is-empty">' +
        '<div class="u2d-eyebrow">' + esc(T('صافي الربح', 'Net profit')) + '</div>' +
        '<div class="u2d-hero-missing">' + esc(T('تعذر تحميل الأرباح والخسائر الآن.', 'Profit and loss is unavailable right now.')) + '</div>' +
        '<button type="button" class="u2d-hero-link" data-act="reload">' + esc(T('إعادة المحاولة', 'Try again')) + '</button>' +
      '</section>';
    }
    var sales = Number(p.sales || 0), cogs = Number(p.cogs || 0), exp = Number(p.total_expenses || 0), net = Number(p.net || 0);
    var base = sales > 0 ? sales : Math.abs(cogs) + Math.abs(exp) || 1;
    var loss = net < 0;
    var segs = '';
    if (!loss) {
      var pc = Math.max(0, cogs) / base * 100, pe = Math.max(0, exp) / base * 100, pn = Math.max(0, net) / base * 100;
      segs = '<i class="u2d-seg is-cogs" style="width:' + pc.toFixed(2) + '%"></i>' +
             '<i class="u2d-seg is-exp" style="width:' + pe.toFixed(2) + '%"></i>' +
             '<i class="u2d-seg is-net" style="width:' + pn.toFixed(2) + '%"></i>';
    } else {
      segs = '<i class="u2d-seg is-cogs" style="width:' + (Math.max(0, cogs) / base * 100).toFixed(2) + '%"></i>' +
             '<i class="u2d-seg is-exp" style="width:' + (Math.max(0, exp) / base * 100).toFixed(2) + '%"></i>';
    }
    function leg(cls, label, val, share) {
      return '<li><i class="u2d-lg ' + cls + '"></i>' +
        '<span class="u2d-lg-l">' + esc(label) + '</span>' +
        '<b class="num">' + esc(m(val)) + '</b>' +
        '<span class="u2d-lg-p num">' + esc(pct(share)) + '</span></li>';
    }
    return '<section class="u2d-hero' + (loss ? ' is-loss' : '') + '">' +
      '<div class="u2d-hero-top">' +
        '<span class="u2d-eyebrow">' + esc(T('صافي الربح', 'Net profit')) + '</span>' +
        '<span class="u2d-hero-chip">' + esc(T('هامش ', 'Margin ')) + esc(pct(p.net_pct)) + '</span>' +
      '</div>' +
      '<div class="u2d-hero-body">' +
        '<div class="u2d-hero-main">' +
          '<div class="u2d-net"><b class="num">' + esc(m(net)) + '</b><i>' + esc(cur()) + '</i></div>' +
          '<div class="u2d-net-sub">' + esc(T('من مبيعات ', 'on sales of ')) + '<b class="num">' + esc(m(sales)) + '</b> ' + esc(cur()) + '</div>' +
        '</div>' +
        '<div class="u2d-hero-side">' +
          '<div class="u2d-split" role="img" aria-label="' + esc(T('توزيع المبيعات على التكلفة والمصروفات والصافي', 'Sales split into cost, expenses and profit')) + '">' + segs + '</div>' +
          '<ul class="u2d-legend">' +
            leg('is-cogs', T('تكلفة المبيعات', 'Cost of sales'), cogs, sales ? cogs / sales * 100 : 0) +
            leg('is-exp', T('المصروفات', 'Expenses'), exp, sales ? exp / sales * 100 : 0) +
            leg('is-net', T('الصافي', 'Profit'), net, sales ? net / sales * 100 : 0) +
          '</ul>' +
        '</div>' +
      '</div>' +
      '<div class="u2d-hero-foot">' +
        '<span class="u2d-hero-sales">' + esc(T('الفترة ', 'Period ')) + '<b>' + esc(periodLabel(d.pnl)) + '</b></span>' +
        '<button type="button" class="u2d-hero-link" data-act="u2d-pnl">' + esc(T('الأرباح والخسائر', 'Profit and loss')) + ' ' + U.icon('chevStart', 14) + '</button>' +
      '</div>' +
    '</section>';
  }

  function cashHTML(d) {
    var t = d.treasuries, rows = (t && t.rows) || [];
    if (!t) {
      return '<section class="u2d-card u2d-cash">' + cardHead(T('الخزائن', 'Treasuries'), '') +
        '<p class="u2d-miss">' + esc(T('غير متاح الآن.', 'Not available right now.')) + '</p></section>';
    }
    var total = sum(rows, function (r) { return r.balance; });
    var lastMove = rows.map(function (r) { return r.last_date; }).filter(Boolean).sort().pop() || null;
    var top = rows.slice(0, 3);
    var rest = rows.length - top.length;
    var kind = function (k) {
      return k === 'bank' ? T('بنك', 'Bank') : k === 'wallet' ? T('محفظة', 'Wallet') : T('نقدي', 'Cash');
    };
    return '<section class="u2d-card u2d-cash">' +
      '<div class="u2d-card-head"><h2>' + esc(T('الخزائن', 'Treasuries')) + '</h2>' +
        '<button type="button" class="u2d-link" data-act="u2d-treasuries">' + esc(T('الكل', 'All')) + '</button></div>' +
      '<div class="u2d-cash-total"><span class="u2d-cap">' + esc(T('إجمالي السيولة', 'Total cash')) + '</span>' +
        '<b class="num">' + esc(m(total)) + '</b><i>' + esc(cur()) + '</i></div>' +
      '<ul class="u2d-cash-list">' + top.map(function (r) {
        return '<li><span class="u2d-cash-nm"><b>' + esc(U.L(r)) + '</b><i>' + esc(kind(r.kind)) + '</i></span>' +
          '<span class="u2d-cash-v num">' + esc(m(r.balance)) + '</span></li>';
      }).join('') + '</ul>' +
      (rest > 0 ? '<p class="u2d-cash-rest">' + esc(T('و' + rest + ' خزائن أخرى', rest + ' more')) + '</p>' : '') +
      (lastMove ? '<p class="u2d-card-foot">' + esc(T('آخر حركة ', 'Last movement ')) + '<b class="num">' + esc(fmt.date(lastMove)) + '</b></p>' : '') +
    '</section>';
  }

  function cardHead(title, linkLabel, act) {
    return '<div class="u2d-card-head"><h2>' + esc(title) + '</h2>' +
      (linkLabel ? '<button type="button" class="u2d-link" data-act="' + esc(act) + '">' + esc(linkLabel) + '</button>' : '') + '</div>';
  }

  function attentionHTML(d) {
    var items = [];
    if (d.stock && Number(d.stock.low_count) > 0) {
      items.push({ n: d.stock.low_count, tone: 'warn', act: 'u2d-balances',
        t: T('أصناف تحت الحد الأدنى', 'items below minimum') });
    }
    if (d.invoices && d.invoices.counts && Number(d.invoices.counts.awaiting) > 0) {
      items.push({ n: d.invoices.counts.awaiting, tone: 'info', act: 'u2d-invoices',
        t: T('فواتير بانتظار الاستلام', 'invoices awaiting receipt') });
    }
    if (d.purchase && Number(d.purchase.remaining) > 0) {
      items.push({ money: d.purchase.remaining, tone: 'neutral', act: 'u2d-invoices',
        t: T('مستحق للموردين', 'due to suppliers') });
    }
    if (!items.length) {
      return '<section class="u2d-card u2d-att">' + cardHead(T('يحتاج انتباهك', 'Needs attention'), '') +
        '<p class="u2d-clear">' + esc(T('لا شيء متأخر. المخزون والمستحقات تحت السيطرة.', 'Nothing overdue. Stock and payables are in order.')) + '</p></section>';
    }
    return '<section class="u2d-card u2d-att">' + cardHead(T('يحتاج انتباهك', 'Needs attention'), '') +
      '<ul class="u2d-att-list">' + items.map(function (i) {
        return '<li><button type="button" class="u2d-att-row" data-act="' + esc(i.act) + '">' +
          '<span class="u2d-att-n is-' + esc(i.tone) + ' num">' + esc(i.money !== undefined ? m(i.money) : n(i.n)) + '</span>' +
          '<span class="u2d-att-t">' + esc(i.t) + '</span>' +
          '<span class="u2d-att-go">' + U.icon('chevStart', 16) + '</span>' +
        '</button></li>';
      }).join('') + '</ul>' +
      '<p class="u2d-card-foot">' + esc(T(n(items.length) + ' بنود تحتاج متابعة', n(items.length) + ' items need follow-up')) + '</p>' +
    '</section>';
  }

  function invoicesHTML(d) {
    var inv = d.invoices;
    if (!inv) {
      return '<section class="u2d-card u2d-inv">' + cardHead(T('أحدث فواتير المشتريات', 'Latest purchase invoices'), '') +
        '<p class="u2d-miss">' + esc(T('غير متاح الآن.', 'Not available right now.')) + '</p></section>';
    }
    var rows = (inv.rows || []).slice(0, 5);
    if (!rows.length) {
      return '<section class="u2d-card u2d-inv">' + cardHead(T('أحدث فواتير المشتريات', 'Latest purchase invoices'), '') +
        '<div class="u2d-empty">' + U.icon('doc', 22) + '<p>' + esc(T('لا فواتير بعد. أول فاتورة مشتريات تظهر هنا.', 'No invoices yet. Your first purchase invoice shows here.')) + '</p>' +
        '<button type="button" class="u2d-btn u2d-btn-ghost" data-act="u2d-new">' + esc(T('إنشاء فاتورة', 'Create invoice')) + '</button></div></section>';
    }
    return '<section class="u2d-card u2d-inv">' +
      cardHead(T('أحدث فواتير المشتريات', 'Latest purchase invoices'), T('عرض الكل', 'View all'), 'u2d-invoices') +
      '<div class="u2d-tbl-wrap"><table class="u2d-tbl"><thead><tr>' +
        '<th class="c-no">' + esc(T('المستند', 'Document')) + '</th>' +
        '<th class="c-sup">' + esc(T('المورد', 'Supplier')) + '</th>' +
        '<th class="c-date">' + esc(T('التاريخ', 'Date')) + '</th>' +
        '<th class="c-st">' + esc(T('الحالة', 'Status')) + '</th>' +
        '<th class="c-amt">' + esc(T('الإجمالي', 'Total')) + '</th>' +
        '<th class="c-rem">' + esc(T('المتبقي', 'Remaining')) + '</th>' +
      '</tr></thead><tbody>' + rows.map(function (r) {
        var st = statusOf(r.status);
        return '<tr data-act="u2d-open" data-id="' + esc(r.id) + '" tabindex="0">' +
          '<td class="c-no"><b class="num">' + esc(r.no || '—') + '</b></td>' +
          '<td class="c-sup">' + esc(supplierName(r.supplier_id)) + '</td>' +
          '<td class="c-date num">' + esc(fmt.date(r.date)) + '</td>' +
          '<td class="c-st"><span class="u2d-chip is-' + esc(st.tone) + '">' + esc(U.L(st)) + '</span></td>' +
          '<td class="c-amt num">' + esc(m(Number(r.total || 0) + Number(r.vat || 0))) + '</td>' +
          '<td class="c-rem num' + (Number(r.remaining) > 0 ? ' is-due' : '') + '">' + esc(m(r.remaining)) + '</td>' +
        '</tr>';
      }).join('') + '</tbody></table></div>' +
    '</section>';
  }

  function expensesHTML(d) {
    var p = d.pnl;
    var rows = (p && p.expenses) || [];
    if (!p) return '';
    var top = rows.slice().sort(function (a, b) { return Math.abs(b.amount) - Math.abs(a.amount); }).slice(0, 4);
    var max = top.length ? Math.abs(top[0].amount) || 1 : 1;
    return '<section class="u2d-card u2d-exp">' +
      cardHead(T('أكبر بنود المصروفات', 'Top expense lines'), T('التفاصيل', 'Details'), 'u2d-pnl') +
      (top.length ? '<ul class="u2d-exp-list">' + top.map(function (r) {
        var w = Math.max(2, Math.abs(r.amount) / max * 100);
        return '<li><span class="u2d-exp-l">' + esc(U.L(r)) + '</span>' +
          '<span class="u2d-exp-v num">' + esc(m(r.amount)) + '</span>' +
          '<span class="u2d-exp-bar"><i style="width:' + w.toFixed(1) + '%"></i></span></li>';
      }).join('') + '</ul>' : '<p class="u2d-clear">' + esc(T('لا مصروفات مسجلة هذا الشهر.', 'No expenses recorded this month.')) + '</p>') +
      '<p class="u2d-card-foot">' + esc(T('إجمالي المصروفات', 'Total expenses')) +
        ' <b class="num">' + esc(m(p.total_expenses)) + '</b> ' + esc(cur()) + '</p>' +
    '</section>';
  }

  function tipHTML(d) {
    var tip, act, actLabel;
    if (d.stock && Number(d.stock.low_count) > 0) {
      tip = T('في ' + n(d.stock.low_count) + ' صنف تحت الحد الأدنى. راجع الأرصدة قبل ما تعمل طلب شراء.',
              n(d.stock.low_count) + ' items are below their minimum. Check balances before you raise a purchase order.');
      act = 'u2d-balances'; actLabel = T('افتح الأرصدة', 'Open balances');
    } else if (d.invoices && d.invoices.counts && Number(d.invoices.counts.awaiting) > 0) {
      tip = T('عندك ' + n(d.invoices.counts.awaiting) + ' فاتورة مستنية الاستلام. استلامها بيحدّث المخزون والمستحق.',
              'You have ' + n(d.invoices.counts.awaiting) + ' invoices awaiting receipt. Receiving them updates stock and payables.');
      act = 'u2d-invoices'; actLabel = T('افتح الفواتير', 'Open invoices');
    } else {
      tip = T('كل حاجة متظبطة. تحب أوريك حركة المخزون الأسبوع ده؟',
              'Everything looks tidy. Want to see this week\'s stock movement?');
      act = 'u2d-ledger'; actLabel = T('حركة المخزون', 'Stock movement');
    }
    return '<section class="u2d-tip">' +
      '<span class="u2d-tip-bot" data-bot aria-hidden="true"></span>' +
      '<div class="u2d-tip-txt"><b>' + esc(T('مساعد أونو', 'Uno assistant')) + '</b><p>' + esc(tip) + '</p></div>' +
      '<button type="button" class="u2d-tip-act" data-act="' + esc(act) + '">' + esc(actLabel) + '</button>' +
    '</section>';
  }

  /* ------------------------------------------------------------ 4. view */
  function view(ctx, d) {
    return '<div class="u2d">' +
      headHTML(d) +
      tipHTML(d) +
      '<div class="u2d-grid">' +
        heroHTML(d) +
        cashHTML(d) +
        attentionHTML(d) +
        expensesHTML(d) +
        invoicesHTML(d) +
      '</div>' +
    '</div>';
  }

  /* --------------------------------------------------------- 5. actions */
  function after(ctx, page) {
    var slot = page.querySelector('.u2d-tip-bot');
    if (slot && window.UnoBot && !slot.__mounted) {
      try {
        var bot = window.UnoBot.mount(slot, { state: 'happy' });
        slot.__mounted = bot;
      } catch (e) { console.warn('[UnoERP dash] bot', e); }
    }
  }

  var actions = {
    'u2d-new': function () { U.go('purchasing.new'); },
    'u2d-invoices': function () { U.go('purchasing.invoices'); },
    'u2d-balances': function () { U.go('inventory.balances'); },
    'u2d-ledger': function () { U.go('inventory.ledger'); },
    'u2d-treasuries': function () { U.go('accounting.treasuries'); },
    'u2d-pnl': function () { U.go('accounting.pnl'); },
    'u2d-open': function (ctx, el) {
      var id = el.getAttribute('data-id');
      if (id) U.go('purchasing.invoice', { id: id });
    },
    'u2d-export': function (ctx) {
      var inv = (ctx && ctx.data && ctx.data.invoices) || null;
      var rows = (inv && inv.rows) || [];
      if (!rows.length) { U.toast(T('لا بيانات للتصدير', 'Nothing to export'), 'warn'); return; }
      var out = [[T('المستند', 'Document'), T('التاريخ', 'Date'), T('المورد', 'Supplier'),
                  T('الحالة', 'Status'), T('الإجمالي', 'Total'), T('المدفوع', 'Paid'), T('المتبقي', 'Remaining')]];
      rows.forEach(function (r) {
        out.push([r.no || '', r.date || '', supplierName(r.supplier_id), U.L(statusOf(r.status)),
          Number(r.total || 0) + Number(r.vat || 0), r.paid, r.remaining]);
      });
      U.util.download('uno-purchases-' + U.util.todayISO() + '.csv', U.util.csv(out));
      U.toast(T('تم تصدير الفواتير', 'Invoices exported'));
    }
  };

  /* -------------------------------------------------------- 6. register */
  U.registerModule({
    id: 'home',
    group: 'home',
    nav: [
      { group: 'home', screen: 'home.dashboard', label: { ar: 'لوحة القيادة', en: 'Dashboard' }, icon: 'home', order: 1 }
    ],
    screens: [
      {
        id: 'home.dashboard',
        title: { ar: 'لوحة القيادة', en: 'Dashboard' },
        load: load,
        view: view,
        after: after,
        actions: actions
      }
    ]
  });
})();
