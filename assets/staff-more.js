/* Uno Staff: "More" screen. Every admin module the role may open, searchable. Modules that run inside this app are marked "In app"; the rest open their admin page. Read only: no data calls. */
(function () {
  'use strict';
  var S = window.UNO_SA; if (!S) return;
  var T = S.T, esc = S.esc;
  /* [admin screen id, group [ar,en], permission, name [ar,en]] copied from the admin menu */
  var REG = [["dash", ["نظرة عامة", "Overview"], "dashv", ["لوحة القيادة", "Dashboard"]], ["prod", ["المتجر", "Store"], "store", ["المنتجات", "Products"]], ["cat", ["المتجر", "Store"], "store", ["التصنيفات", "Categories"]], ["ord", ["المتجر", "Store"], "orders", ["الطلبات", "Orders"]], ["rv", ["المتجر", "Store"], "orders", ["التقييمات", "Reviews"]], ["vari", ["المتجر", "Store"], "store", ["خيارات المنتجات", "Variants"]], ["attr", ["المتجر", "Store"], "store", ["مواصفات المنتجات", "Attributes"]], ["ship", ["المتجر", "Store"], "store", ["أسعار الشحن", "Shipping rates"]], ["paym", ["المتجر", "Store"], "store", ["طرق الدفع", "Payment methods"]], ["cpn", ["المتجر", "Store"], "store", ["كوبونات الخصم", "Coupons"]], ["promo", ["المتجر", "Store"], "store", ["العروض", "Promotions"]], ["pol", ["المتجر", "Store"], "store", ["سياسات المتجر", "Policies"]], ["sset", ["المتجر", "Store"], "store", ["إعدادات المتجر", "Store settings"]], ["ret", ["المتجر", "Store"], "orders", ["طلبات الاسترجاع", "Returns"]], ["content", ["المحتوى", "Content"], "content", ["محتوى الموقع", "Site content"]], ["ptn", ["المحتوى", "Content"], "content", ["البراندات والشركاء", "Brands & partners"]], ["ads", ["المحتوى", "Content"], "content", ["الإعلانات", "Ads"]], ["ads2", ["المحتوى", "Content"], "content", ["أماكن الإعلانات", "Ad slots"]], ["kb", ["المحتوى", "Content"], "content", ["المعرفة", "Knowledge"]], ["sup", ["العملاء", "Customers"], "chat", ["الدعم المباشر", "Live support"]], ["req", ["العملاء", "Customers"], "requests", ["الطلبات والمحادثات", "Requests and chats"]], ["users", ["الفريق", "Team"], "users", ["المستخدمون والصلاحيات", "Users and roles"]], ["rmx", ["الفريق", "Team"], "users", ["مصفوفة الأدوار", "Role matrix"]], ["bk", ["الفريق", "Team"], "users", ["نسخة احتياطية", "Backup"]], ["log", ["الفريق", "Team"], "log", ["سجل النشاط", "Activity log"]], ["aud", ["الفريق", "Team"], "audit", ["سجل التدقيق", "Audit trail"]], ["cset", ["النظام الداخلي", "UNO Core"], "core", ["إعدادات النظام", "System settings"]], ["cco", ["النظام الداخلي", "UNO Core"], "core", ["بيانات الشركة", "Company"]], ["cdoc", ["النظام الداخلي", "UNO Core"], "core", ["الإيصالات والفواتير", "Receipts and invoices"]], ["cbr", ["النظام الداخلي", "UNO Core"], "core", ["الفروع والمخازن", "Branches and warehouses"]], ["cun", ["النظام الداخلي", "UNO Core"], "core", ["وحدات القياس", "Units"]], ["cpa", ["النظام الداخلي", "UNO Core"], "core", ["العملاء والموردون", "Partners"]], ["inst", ["النظام الداخلي", "UNO Core"], "installments", ["التقسيط", "Installments"]], ["pos", ["النظام الداخلي", "UNO Core"], "pos", ["نقطة البيع", "POS"]], ["pur", ["النظام الداخلي", "UNO Core"], "core", ["المشتريات والموردين", "Purchases and suppliers"]], ["ins", ["النظام الداخلي", "UNO Core"], "core", ["التحليلات والمتابعة", "Insights and follow-up"]], ["sal", ["النظام الداخلي", "UNO Core"], "core", ["المبيعات والفواتير", "Sales and invoices"]], ["pay", ["النظام الداخلي", "UNO Core"], "core", ["المدفوعات والمالية", "Payments and finance"]], ["inv", ["النظام الداخلي", "UNO Core"], "core", ["تصميمات الفاتورة", "Invoice designs"]], ["tax", ["النظام الداخلي", "UNO Core"], "core", ["الضريبة والفاتورة الإلكترونية", "Tax and e-invoice"]], ["cin", ["النظام الداخلي", "UNO Core"], "core", ["المخزون", "Inventory"]], ["an_ov", ["التحليلات", "Analytics"], "analytics", ["نظرة عامة", "Overview"]], ["an_sl", ["التحليلات", "Analytics"], "analytics", ["المبيعات", "Sales"]], ["an_pc", ["التحليلات", "Analytics"], "analytics", ["نقطة البيع والنقدية", "POS and cash"]], ["an_iv", ["التحليلات", "Analytics"], "analytics", ["المخزون", "Inventory"]], ["an_br", ["التحليلات", "Analytics"], "analytics", ["مقارنة الفروع", "Branch comparison"]], ["trf", ["التحليلات", "Analytics"], "analytics", ["الزيارات", "Traffic"]], ["sw", ["الإعدادات", "Settings"], "core", ["الخيارات المدفوعة", "Paid options"]], ["inbox", ["العملاء", "Customers"], "chat", ["صندوق الوارد الموحد", "Unified inbox"]], ["acc_chart", ["الحسابات", "Accounting"], "accounting.view", ["دليل الحسابات", "Chart of accounts"]], ["acc_jrn", ["الحسابات", "Accounting"], "accounting.view", ["القيود اليومية", "Journal"]], ["acc_gl", ["الحسابات", "Accounting"], "accounting.view", ["دفتر الأستاذ", "General ledger"]], ["acc_tb", ["الحسابات", "Accounting"], "accounting.view", ["ميزان المراجعة", "Trial balance"]], ["trs", ["الحسابات", "Accounting"], "accounting.view", ["الخزائن", "Treasuries"]], ["stmt", ["النظام الداخلي", "UNO Core"], "accounting.view", ["كشوف حساب العملاء", "Customer statements"]], ["loy", ["النظام الداخلي", "UNO Core"], "loyalty", ["نقاط الولاء", "Loyalty points"]], ["rcf", ["النظام الداخلي", "UNO Core"], "accounting.view", ["ذيل الإيصال", "Receipt footer"]], ["pl", ["النظام الداخلي", "UNO Core"], "price_lists", ["قوائم الأسعار", "Price lists"]], ["chq", ["الحسابات", "Accounting"], "cheques", ["الشيكات", "Cheques"]], ["rec", ["النظام الداخلي", "UNO Core"], "recurring", ["فواتير دورية", "Recurring invoices"]], ["rem", ["النظام الداخلي", "UNO Core"], "reminders", ["تذكيرات الدفع", "Payment reminders"]], ["exb", ["النظام الداخلي", "UNO Core"], "accounting.view", ["المصروفات حسب النوع", "Expenses by category"]], ["cur", ["النظام الداخلي", "UNO Core"], "accounting.view", ["العملات", "Currencies"]], ["lbl", ["النظام الداخلي", "UNO Core"], "inventory.view", ["ملصقات ميزان الباركود", "Scale labels"]]];
  /* native screens in this app */
  var NATIVE = [
    { h: '#overview', p: ['core', 'jobs.approve', 'jobs.assign', 'pos.manager', 'hr.manage'], g: ['شغلي', 'My work'], n: ['نظرة عامة', 'Overview'] },
    { h: '#jobs', p: ['jobs.view', 'jobs.work', 'jobs.assign'], g: ['شغلي', 'My work'], n: ['أعمال الفنيين', 'Technician jobs'] },
    { h: '#crm', p: ['crm.view', 'crm.edit'], g: ['شغلي', 'My work'], n: ['المبيعات والعملاء', 'Sales and CRM'] },
    { h: '#hr', p: ['hr.self', 'hr.manage'], g: ['شغلي', 'My work'], n: ['حضوري وإجازاتي', 'Attendance and leave'] },
    { h: '#offline', p: ['core', 'pos.manager'], g: ['شغلي', 'My work'], n: ['مبيعات أوفلاين', 'Offline sales'] },
    { h: '#notif', p: null, g: ['شغلي', 'My work'], n: ['الإشعارات', 'Notifications'] },
    { h: 'pos.html', p: ['pos', 'pos_sell'], g: ['شغلي', 'My work'], n: ['نقطة البيع (الكاشير)', 'Point of sale (till)'], page: true },
    { h: 'erp.html', p: ['core', 'inventory.view', 'accounting.view', 'purchases.view'], g: ['شغلي', 'My work'], n: ['نظام ERP', 'ERP'], page: true }
  ];
  function can(ctx, arr) { if (!arr) return true; return ctx.role === 'owner' || arr.some(function (p) { return (ctx.perms || []).indexOf(p) >= 0; }); }
  function all(ctx) {
    var out = [];
    NATIVE.forEach(function (x) { if (can(ctx, x.p)) out.push({ h: x.h, g: x.g, n: x.n, inapp: !x.page }); });
    REG.forEach(function (r) { if (can(ctx, [r[2]])) out.push({ h: 'admin.html#' + r[0], g: r[1], n: r[3], inapp: false }); });
    return out;
  }
  S.more = function () {
    S.applyTheme();
    var ctx = S.ctx || {}, list = all(ctx);
    S.app.innerHTML = '<div class="wrap">' + S.shellTop() + '<div class="bar"><button class="sm" id="bk">' + T(['رجوع', 'Back']) + '</button><h1>' + T(['كل الأقسام', 'All sections']) + '</h1></div>' +
      '<input class="msearch" id="ms" type="text" inputmode="search" autocomplete="off" placeholder="' + T(['ابحث عن قسم…', 'Search sections…']) + '" aria-label="' + T(['بحث', 'Search']) + '"><div id="ml"></div>' +
      '<p class="note">' + T(['"في التطبيق" يعني يعمل داخل التطبيق. الباقي يفتح صفحة الإدارة بصلاحياتك.', '"In app" runs inside this app. The rest open the admin page with your permissions.']) + '</p></div>';
    S.wire(); document.getElementById('bk').onclick = S.home;
    function draw() {
      var q = (document.getElementById('ms').value || '').trim().toLowerCase(), groups = {}, order = [];
      list.forEach(function (x) {
        if (q && (x.n.join(' ') + ' ' + x.g.join(' ')).toLowerCase().indexOf(q) < 0) return;
        var k = T(x.g); if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(x);
      });
      document.getElementById('ml').innerHTML = order.length ? order.map(function (k) {
        return '<h2 class="sec">' + esc(k) + '</h2><div class="mgrid">' + groups[k].map(function (x) {
          return '<a class="mtile" href="' + esc(x.h) + '"><b>' + esc(T(x.n)) + '</b><small class="' + (x.inapp ? 'in' : '') + '">' + (x.inapp ? T(['في التطبيق', 'In app']) : T(['يفتح صفحة الإدارة', 'Opens admin page'])) + '</small></a>';
        }).join('') + '</div>';
      }).join('') : '<div class="empty">' + T(['لا توجد نتائج', 'No results']) + '</div>';
    }
    document.getElementById('ms').oninput = draw; draw();
  };
})();
