/* ==========================================================================
   UNO ERP — erp2-reports-depth.js
   Two reports the shop asks for daily, on the local backend:
     reports.daily — sales per day: invoices, gross, VAT, returns, net, basket
     reports.items — profitability per item: revenue, cost, margin
   Data comes from erp_sales_daily and erp_item_profit. This module adds its
   own screens, so it touches nothing another module owns.
   ========================================================================== */
(function () {
  'use strict';
  var U = window.UnoERP;
  if (!U || !U.__kernel) return;

  var esc = U.esc;
  function ar() { return U.state.lang === 'ar'; }
  function T(a, e) { return ar() ? a : e; }
  function money(v) { return (U.fmt && U.fmt.money) ? U.fmt.money(v) : Number(v || 0).toFixed(2); }
  function num(v) { return (U.fmt && U.fmt.num) ? U.fmt.num(v) : String(v == null ? 0 : v); }

  var CSS = [
    '.rp2{padding:18px 20px 40px;display:flex;flex-direction:column;gap:14px}',
    '.rp2-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}',
    '.rp2-h1{font-size:20px;font-weight:700;color:#1b1b1b;margin:0}',
    '.rp2-sub{font-size:12.5px;color:#7a7a7a}',
    '.rp2-chips{display:flex;gap:6px;flex-wrap:wrap}',
    '.rp2-chip{border:1px solid #eadfd5;background:#fff;color:#4a4a4a;border-radius:999px;padding:6px 12px;font-size:12.5px;cursor:pointer}',
    '.rp2-chip.on{background:#F65A00;border-color:#F65A00;color:#fff;font-weight:600}',
    '.rp2-card{background:#fff;border:1px solid #f0e7df;border-radius:14px;overflow:hidden}',
    '.rp2-tot{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:1px;background:#f0e7df}',
    '.rp2-tot>div{background:#fffdfb;padding:12px 14px}',
    '.rp2-k{font-size:11.5px;color:#8a8a8a;margin-bottom:4px}',
    '.rp2-v{font-size:17px;font-weight:700;color:#1b1b1b}',
    '.rp2-v.accent{color:#F65A00}',
    '.rp2-tbl{width:100%;border-collapse:collapse;font-size:13px}',
    '.rp2-tbl th{background:#fdf7f2;color:#8a6a52;font-weight:600;font-size:11.5px;text-align:right;padding:10px 12px;white-space:nowrap}',
    '.rp2-tbl td{padding:10px 12px;border-top:1px solid #f4ece5;text-align:right;white-space:nowrap;color:#2a2a2a}',
    '.rp2-tbl tr:hover td{background:#fffaf6}',
    '.rp2-tbl .neg{color:#b3261e}',
    '.rp2-tbl tfoot td{background:#fdf7f2;font-weight:700;border-top:2px solid #f0e0d2}',
    '.rp2-empty{padding:36px;text-align:center;color:#8a8a8a;font-size:13px}',
    '.rp2-bar{height:6px;border-radius:99px;background:#f1e6dc;overflow:hidden;min-width:64px}',
    '.rp2-bar>i{display:block;height:100%;background:#F65A00}'
  ].join('');

  function style() {
    if (document.getElementById('rp2css')) return;
    var s = document.createElement('style'); s.id = 'rp2css'; s.textContent = CSS; document.head.appendChild(s);
  }

  function chips(ctx, key, opts) {
    return '<div class="rp2-chips">' + opts.map(function (o) {
      return '<button class="rp2-chip' + (String(ctx.filters[key] || opts[0].v) === String(o.v) ? ' on' : '') +
        '" data-rp2="' + key + ':' + o.v + '">' + esc(o.t) + '</button>';
    }).join('') + '</div>';
  }

  function afterChips(ctx, page) {
    Array.prototype.forEach.call(page.querySelectorAll('[data-rp2]'), function (b) {
      b.addEventListener('click', function () {
        var kv = b.getAttribute('data-rp2').split(':');
        ctx.setFilter(kv[0], kv[1]); ctx.reload();
      });
    });
  }

  /* ---------------- daily sales ---------------- */
  function loadDaily(ctx) {
    var days = String(ctx.filters.days || '14');
    return U.api.call('erp_sales_daily', { days: Number(days) }).then(function (d) {
      return { rows: d.rows || [], totals: d.totals || {}, from: d.from, to: d.to, days: days };
    });
  }
  function viewDaily(ctx, d) {
    style();
    var t = d.totals || {};
    var body = d.rows.length ? d.rows.map(function (r) {
      return '<tr><td>' + esc(r.day) + '</td><td>' + num(r.invoices) + '</td><td>' + money(r.total) + '</td><td>' + money(r.vat) +
        '</td><td>' + (r.returns ? money(r.returns) : '—') + '</td><td>' + money(r.net_sales) + '</td><td>' + money(r.cash) +
        '</td><td>' + money(r.card + r.other) + '</td><td>' + money(r.basket) + '</td></tr>';
    }).join('') : '<tr><td colspan="9" class="rp2-empty">' + T('لا مبيعات في هذه الفترة', 'No sales in this period') + '</td></tr>';
    return '<div class="rp2">' +
      '<div class="rp2-head"><div><h1 class="rp2-h1">' + T('تقرير البيع اليومي', 'Daily sales') + '</h1>' +
      '<div class="rp2-sub">' + esc(d.from) + ' — ' + esc(d.to) + '</div></div>' +
      chips(ctx, 'days', [{ v: '7', t: T('٧ أيام', '7 days') }, { v: '14', t: T('١٤ يومًا', '14 days') }, { v: '30', t: T('٣٠ يومًا', '30 days') }]) + '</div>' +
      '<div class="rp2-card"><div class="rp2-tot">' +
      '<div><div class="rp2-k">' + T('عدد الفواتير', 'Invoices') + '</div><div class="rp2-v">' + num(t.invoices) + '</div></div>' +
      '<div><div class="rp2-k">' + T('إجمالي البيع', 'Gross') + '</div><div class="rp2-v">' + money(t.total) + '</div></div>' +
      '<div><div class="rp2-k">' + T('ضريبة', 'VAT') + '</div><div class="rp2-v">' + money(t.vat) + '</div></div>' +
      '<div><div class="rp2-k">' + T('مرتجعات', 'Returns') + '</div><div class="rp2-v neg">' + money(t.returns) + '</div></div>' +
      '<div><div class="rp2-k">' + T('صافي البيع', 'Net sales') + '</div><div class="rp2-v accent">' + money(t.net_sales) + '</div></div>' +
      '<div><div class="rp2-k">' + T('متوسط الفاتورة', 'Basket') + '</div><div class="rp2-v">' + money(t.basket) + '</div></div>' +
      '</div></div>' +
      '<div class="rp2-card"><table class="rp2-tbl"><thead><tr><th>' + T('اليوم', 'Day') + '</th><th>' + T('فواتير', 'Invoices') + '</th><th>' +
      T('إجمالي', 'Gross') + '</th><th>' + T('ضريبة', 'VAT') + '</th><th>' + T('مرتجعات', 'Returns') + '</th><th>' + T('صافي', 'Net') + '</th><th>' +
      T('نقدي', 'Cash') + '</th><th>' + T('كارت/أخرى', 'Card/other') + '</th><th>' + T('متوسط', 'Basket') + '</th></tr></thead><tbody>' + body + '</tbody>' +
      '<tfoot><tr><td>' + T('الإجمالي', 'Total') + '</td><td>' + num(t.invoices) + '</td><td>' + money(t.total) + '</td><td>' + money(t.vat) +
      '</td><td>' + money(t.returns) + '</td><td>' + money(t.net_sales) + '</td><td>' + money(t.cash) + '</td><td>' + money(t.card + t.other) +
      '</td><td>' + money(t.basket) + '</td></tr></tfoot></table></div></div>';
  }

  /* ---------------- item profitability ---------------- */
  function loadItems(ctx) {
    var days = String(ctx.filters.days || '30');
    return U.api.call('erp_item_profit', { days: Number(days) }).then(function (d) {
      return { rows: d.items || [], totals: d.totals || {}, from: d.from, to: d.to };
    });
  }
  function viewItems(ctx, d) {
    style();
    var t = d.totals || {}, best = Math.max.apply(null, d.rows.map(function (r) { return Math.abs(r.margin) || 0; }).concat([1]));
    var body = d.rows.length ? d.rows.map(function (r) {
      var w = Math.max(2, Math.round(Math.abs(r.margin) / best * 100));
      return '<tr><td>' + esc(r.name) + '</td><td>' + num(r.qty) + '</td><td>' + money(r.revenue) + '</td><td>' + money(r.cogs) +
        '</td><td class="' + (r.margin < 0 ? 'neg' : '') + '">' + money(r.margin) + '</td><td>' + num(r.margin_pct) + '%</td>' +
        '<td><div class="rp2-bar"><i style="width:' + w + '%' + (r.margin < 0 ? ';background:#b3261e' : '') + '"></i></div></td></tr>';
    }).join('') : '<tr><td colspan="7" class="rp2-empty">' + T('لا حركة في هذه الفترة', 'No movement in this period') + '</td></tr>';
    return '<div class="rp2">' +
      '<div class="rp2-head"><div><h1 class="rp2-h1">' + T('ربحية الأصناف', 'Item profitability') + '</h1>' +
      '<div class="rp2-sub">' + esc(d.from) + ' — ' + esc(d.to) + ' · ' + T('الربح بعد الضريبة والتكلفة', 'Margin after VAT and cost') + '</div></div>' +
      chips(ctx, 'days', [{ v: '7', t: T('٧ أيام', '7 days') }, { v: '30', t: T('٣٠ يومًا', '30 days') }, { v: '90', t: T('٩٠ يومًا', '90 days') }]) + '</div>' +
      '<div class="rp2-card"><div class="rp2-tot">' +
      '<div><div class="rp2-k">' + T('كمية مباعة', 'Quantity') + '</div><div class="rp2-v">' + num(t.qty) + '</div></div>' +
      '<div><div class="rp2-k">' + T('إيراد صافي', 'Net revenue') + '</div><div class="rp2-v">' + money(t.revenue) + '</div></div>' +
      '<div><div class="rp2-k">' + T('تكلفة البضاعة', 'Cost of goods') + '</div><div class="rp2-v">' + money(t.cogs) + '</div></div>' +
      '<div><div class="rp2-k">' + T('الربح', 'Margin') + '</div><div class="rp2-v accent">' + money(t.margin) + '</div></div>' +
      '<div><div class="rp2-k">' + T('نسبة الربح', 'Margin %') + '</div><div class="rp2-v">' + num(t.margin_pct) + '%</div></div>' +
      '</div></div>' +
      '<div class="rp2-card"><table class="rp2-tbl"><thead><tr><th>' + T('الصنف', 'Item') + '</th><th>' + T('كمية', 'Qty') + '</th><th>' +
      T('إيراد صافي', 'Net revenue') + '</th><th>' + T('تكلفة', 'Cost') + '</th><th>' + T('ربح', 'Margin') + '</th><th>' + T('نسبة', '%') +
      '</th><th></th></tr></thead><tbody>' + body + '</tbody><tfoot><tr><td>' + T('الإجمالي', 'Total') + '</td><td>' + num(t.qty) + '</td><td>' +
      money(t.revenue) + '</td><td>' + money(t.cogs) + '</td><td>' + money(t.margin) + '</td><td>' + num(t.margin_pct) + '%</td><td></td></tr></tfoot></table></div></div>';
  }

  U.registerModule({
    id: 'reports2',
    group: 'accounting',
    nav: [
      { label: { ar: 'تقرير البيع اليومي', en: 'Daily sales' }, icon: 'book', screen: 'reports.daily', order: 60 },
      { label: { ar: 'ربحية الأصناف', en: 'Item profitability' }, icon: 'box', screen: 'reports.items', order: 61 }
    ],
    screens: [
      { id: 'reports.daily', title: { ar: 'تقرير البيع اليومي', en: 'Daily sales' }, load: loadDaily, view: viewDaily, after: afterChips },
      { id: 'reports.items', title: { ar: 'ربحية الأصناف', en: 'Item profitability' }, load: loadItems, view: viewItems, after: afterChips }
    ]
  });
})();
