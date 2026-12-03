/* ==========================================================================
   UNO POS — pos2-pay.js  (M5)
   Payment for a real cart. The cart comes from the till or from a resumed
   hold through the documented "uno_pos_pay" handoff (see pos2-api.js).
   The server decides the invoice: number, VAT, total, change, stock and the
   credit limit. This screen shows the amount due as an estimate, posts
   pos_sale with an idempotency key, and then shows the server's own receipt.
   Writes: pos_sale (cash / card / wallet / transfer, optional credit part
   for a registered customer), pos_hold_save for "hold order".
   ========================================================================== */
(function (G) {
  'use strict';
  var P = G.Pos2, U = G.Pos2UI;

  var I18N = {
    brand: ['أونو تكنولوجي', 'Uno Technology'],
    branch: ['الفرع الرئيسي', 'Main branch'],
    demo: ['محلي', 'Local'],
    screen: ['الدفع والإيصال', 'Payment & receipt'],
    tabPay: ['الدفع', 'Payment'],
    tabRc: ['الإيصال', 'Receipt'],
    dueLabel: ['المطلوب', 'Amount due'],
    dueSub: ['شامل الضريبة', 'tax included'],
    openShift: ['وردية مفتوحة', 'Shift open'],
    shiftLbl: ['الوردية', 'Shift'],
    shiftOpenTxt: ['مفتوحة', 'Open'],
    cur: ['ج.م', 'EGP'],
    methodLabel: ['طريقة الدفع', 'Payment method'],
    mCash: ['نقدي', 'Cash'],
    mCard: ['شبكة', 'Card'],
    mWallet: ['محفظة', 'Wallet'],
    mTransfer: ['تحويل', 'Transfer'],
    mCredit: ['آجل', 'On account'],
    tenderLabel: ['المبلغ المستلم', 'Amount received'],
    qExact: ['بالضبط', 'Exact'],
    changeLabel: ['الباقي للعميل', 'Change due'],
    shortLabel: ['ناقص', 'Short by'],
    deviceLabel: ['يُحصّل المبلغ على الجهاز', 'Collected on the device'],
    confirmCta: ['تأكيد الدفع', 'Confirm payment'],
    holdCta: ['تعليق الطلب', 'Hold order'],
    paySumTitle: ['ملخص الدفع', 'Payment summary'],
    demoChip: ['محلي', 'Local'],
    draftChip: ['الخادم', 'Server'],
    sumDue: ['المطلوب', 'Amount due'],
    sumMethod: ['الطريقة', 'Method'],
    sumTender: ['المستلم', 'Received'],
    sumChange: ['الباقي', 'Change'],
    taxTitle: ['الضريبة', 'Tax'],
    taxBody: ['الضريبة تُحسب على الخادم من إعدادات الشركة وتظهر على الإيصال بعد الحفظ. الشاشة لا تفترض نسبة.', 'VAT is computed by the server from the company settings and shows on the receipt after saving. This screen does not assume a rate.'],
    botName: ['مساعد أونو', 'Uno assistant'],
    botTip: ['راجع المبلغ المستلم قبل التأكيد — الباقي بيتحسب من الخادم.', 'Check the amount received before confirming: the server computes the change.'],
    rcTitle: ['الإيصال', 'Receipt'],
    rcPreview: ['من الخادم', 'From the server'],
    rcAddr: ['', ''],
    rcNo: ['رقم الفاتورة', 'Invoice'],
    rcWhen: ['التاريخ', 'Date'],
    rcCashier: ['الكاشير', 'Cashier'],
    rcSub: ['الإجمالي قبل الضريبة', 'Subtotal'],
    rcTax: ['الضريبة', 'Tax'],
    rcTotal: ['الإجمالي', 'Total'],
    rcMethod: ['طريقة الدفع', 'Method'],
    rcTender: ['المستلم', 'Received'],
    rcChange: ['الباقي', 'Change'],
    rcThanks: ['شكرًا لزيارتكم', 'Thank you'],
    rcProto: ['', ''],
    printCta: ['طباعة', 'Print'],
    waCta: ['إيصال جديد', 'New sale'],
    backPay: ['رجوع للدفع', 'Back to payment'],
    rcRailTitle: ['ماذا حدث بعد التأكيد', 'What happened after confirming'],
    rcRailBody: ['الفواتير محفوظة على الخادم، المخزون خُصم، والدفع مسجل على الوردية.', 'The invoice is stored on the server, stock was deducted and the payment is recorded against the shift.'],
    botRcTip: ['الإيصال من الخادم بعد الحفظ — ده الرقم اللي العميل يقدر يرجع بيه.', 'This receipt comes from the server after saving; it is the number the customer can return with.'],
    /* wired keys */
    emptyCart: ['لا توجد فاتورة للدفع. ابدأ من شاشة البيع أو استأنف طلبًا معلّقًا.', 'There is no invoice to pay. Start from the sale screen or resume a held order.'],
    goTill: ['شاشة البيع', 'Sale screen'],
    goHeld: ['الطلبات المعلّقة', 'Held orders'],
    noShift: ['لا توجد وردية مفتوحة على حسابك. افتح وردية قبل التحصيل.', 'No shift is open on your account. Open a shift before taking payment.'],
    openShiftCta: ['فتح وردية', 'Open shift'],
    custLabel: ['العميل (للبيع الآجل)', 'Customer (for credit)'],
    custNone: ['— بدون عميل —', '— no customer —'],
    creditRest: ['الباقي على الحساب', 'Remainder on account'],
    creditOnly: ['البيع الآجل يلزمه عميل مسجل وصلاحية آجل.', 'Credit needs a registered customer and the credit permission.'],
    paidOk: ['تم حفظ الفاتورة', 'Invoice saved'],
    pendingWrite: ['لم يتأكد الحفظ. أعد المحاولة بنفس الفاتورة ولن تتكرر.', 'The save is not confirmed. Retry the same invoice and nothing is duplicated.'],
    retry: ['إعادة المحاولة', 'Retry'],
    serverDown: ['تعذر الوصول للخادم. تحقق من الشبكة وأعد المحاولة.', 'Could not reach the server. Check the network and try again.'],
    needTender: ['المبلغ المستلم أقل من المطلوب', 'The amount received is less than the due'],
    holdOk: ['تم تعليق الطلب', 'Order held'],
    holdName: ['اسم الطلب (اختياري)', 'Order name (optional)'],
    pinTitle: ['إذن المدير للخصم', 'Manager approval for the discount'],
    pinSub: ['الخصم أكبر من الحد المسموح — أدخل رمز المدير.', 'The discount is over the allowed cap. Enter the manager PIN.'],
    noPrint: ['الطباعة غير متاحة على هذا الجهاز', 'Printing is not available on this device'],
    itemsWord: ['أصناف', 'items'],
    estNote: ['المبلغ تقديري حتى يؤكده الخادم.', 'The amount is an estimate until the server confirms it.'],
    mismatch: ['إجمالي الخادم يختلف عن التقدير — الرقم المعتمد هو رقم الخادم.', 'The server total differs from the estimate; the server figure is the one that counts.'],
    discLabel: ['خصم على الفاتورة', 'Invoice discount'],
    linesTitle: ['الأصناف', 'Items'],
    qtyCol: ['الكمية', 'Qty'],
    priceCol: ['السعر', 'Price'],
    totalCol: ['الإجمالي', 'Total'],
    emptyLines: ['السلة فارغة', 'The cart is empty']
  };
  function t(k) { var p = I18N[k]; return p ? p[lang === 'ar' ? 0 : 1] : k; }
  var lang = 'ar';
  function $(id) { return document.getElementById(id); }
  function cur() { return t('cur'); }

  var S = { cart: null, ctx: null, shift: null, customers: [], catalog: null, method: 'cash', credit: 0, invoice: null, result: null, idem: null, lastError: null };

  function setText(id, v) { var el = $(id); if (el) el.textContent = v; }
  function setMoney(id, v, withCur) { var el = $(id); if (el) el.innerHTML = U.money(v) + (withCur === false ? '' : ' <i>' + U.esc(cur()) + '</i>'); }

  /* ------------------------------------------------------------------ load */
  function load() {
    return Promise.all([
      P.catalog().catch(function () { return null; }),
      P.shift.current().catch(function () { return null; }),
      P.rest('core_partners?kind=in.(customer,both)&active=eq.true&select=id,name,phone,credit_limit,balance&order=name.asc&limit=500').catch(function () { return []; })
    ]).then(function (r) {
      S.catalog = r[0]; S.shift = r[1]; S.customers = r[2] || [];
      fillCustomers();
      var raw = P.cart.read();
      if (!raw && G.location) {
        var m = /[?&]hold=([^&]+)/.exec(G.location.search || '');
        if (m) return takeHold(decodeURIComponent(m[1]));
      }
      S.cart = P.cart.normalize(raw, S.catalog ? S.catalog.items : []);
      if (S.cart && S.cart.hold_id) { /* resumed hold: cart already carries its id */ }
      render();
    });
  }
  function takeHold(id) {
    return P.holds.take(id).then(function (r) {
      if (!r || !r.ok) { U.toast(t('emptyCart'), 'bad'); S.cart = null; render(); return; }
      S.cart = P.cart.normalize(r.payload, S.catalog ? S.catalog.items : []);
      if (S.cart) { S.cart.hold_id = id; if (r.customer_id && !S.cart.customer_id) S.cart.customer_id = r.customer_id; P.cart.write(S.cart); }
      render();
    });
  }
  function fillCustomers() {
    var sel = $('custSel');
    if (!sel) return;
    var opts = ['<option value="">' + U.esc(t('custNone')) + '</option>'];
    S.customers.forEach(function (c) {
      opts.push('<option value="' + U.esc(c.id) + '">' + U.esc(c.name) + (Number(c.credit_limit) > 0 ? ' · ' + U.money(c.credit_limit) : '') + '</option>');
    });
    sel.innerHTML = opts.join('');
    if (S.cart && S.cart.customer_id) sel.value = S.cart.customer_id;
  }

  /* ---------------------------------------------------------------- render */
  function render() {
    var c = S.cart;
    var has = !!(c && c.lines && c.lines.length);
    var tot = has ? P.cart.totals(c) : { subtotal: 0, discount: 0, estimate: 0, lineDiscount: 0 };
    setMoney('dueVal', tot.estimate);
    setText('dueSub', has ? (c.lines.length + ' ' + t('itemsWord') + ' · ' + t('dueSub')) : t('emptyLines'));
    setMoney('dockAmt', tot.estimate);
    setMoney('sumDue', tot.estimate, false);
    setText('dockLabel', t('dueLabel'));
    var body = $('lineBody');
    if (body) {
      body.innerHTML = has ? c.lines.map(function (l) {
        var amt = Math.round(((Number(l.qty) || 0) * (Number(l.unit_price) || 0) - (Number(l.discount) || 0)) * 100) / 100;
        return '<div class="rc-line"><span>' + U.esc(l.description) + ' × ' + U.esc(U.qty(l.qty, l.measured)) + (l.measured ? ' ' + U.esc(l.unit || 'kg') : '') +
          '</span><b class="num">' + U.money(amt) + '</b></div>';
      }).join('') : '<p class="p2-note">' + U.esc(t('emptyLines')) + '</p>';
    }
    setMoney('sumDisc', tot.discount + tot.lineDiscount, false);
    if (!has) {
      U.banner($('payPane'), '<b>' + U.esc(t('emptyCart')) + '</b><span class="p2-banner-a">' +
        '<a class="p2-btn p2-btn-sm" href="pos.html">' + U.esc(t('goTill')) + '</a>' +
        '<a class="p2-btn p2-btn-sm" href="pos2-held.html">' + U.esc(t('goHeld')) + '</a></span>', 'warn');
    } else if (!S.shift) {
      U.banner($('payPane'), '<b>' + U.esc(t('noShift')) + '</b><span class="p2-banner-a">' +
        '<a class="p2-btn p2-btn-sm" href="pos2-shift.html#open">' + U.esc(t('openShiftCta')) + '</a></span>', 'bad');
    } else {
      U.banner($('payPane'), '');
    }
    setText('shiftState', S.shift ? U.time(S.shift.opened_at) : '—');
    var pending = P.pending.list();
    if (pending.length && pending[0].name === 'pos_sale') {
      U.banner($('payPane'), '<b>' + U.esc(t('pendingWrite')) + '</b><span class="p2-banner-a">' +
        '<button type="button" class="p2-btn p2-btn-sm" data-replay="' + U.esc(pending[0].idem) + '">' + U.esc(t('retry')) + '</button></span>', 'warn');
    }
    creditRow();
    recalc();
    setMethod(S.method);
  }

  function creditAllowed() { return !!(S.ctx && S.ctx.role && S.ctx.role !== 'cashier'); }
  function creditRow() {
    var row = $('creditRow');
    if (!row) return;
    var cust = S.cart && S.cart.customer_id;
    row.hidden = !(creditAllowed() && cust);
    if (row.hidden) S.credit = 0;
  }

  function recalc() {
    var c = S.cart;
    var due = c ? P.cart.totals(c).estimate : 0;
    var tendered = S.method === 'cash' ? U.parseNum(($('tender') || {}).value) : due;
    var diff = Math.round((tendered - due) * 100) / 100;
    var row = $('changeRow');
    if (row) row.classList.toggle('is-short', diff < 0);
    var lbl = $('changeLabel');
    if (lbl) lbl.textContent = diff < 0 ? t('shortLabel') : t('changeLabel');
    setMoney('changeVal', Math.abs(diff));
    setText('sumTender', U.money(tendered));
    setText('sumChange', U.money(diff));
    setText('sumMethod', t(S.method === 'cash' ? 'mCash' : S.method === 'card' ? 'mCard' : S.method === 'wallet' ? 'mWallet' : 'mTransfer'));
    setText('rcMethod', t(S.method === 'cash' ? 'mCash' : S.method === 'card' ? 'mCard' : S.method === 'wallet' ? 'mWallet' : 'mTransfer'));
    setText('rcTender', U.money(tendered));
    setText('rcChange', U.money(Math.max(0, diff)));
    var cb = $('confirmCta');
    if (cb) cb.disabled = !c || !c.lines.length || !S.shift;
    var hb = $('holdCta');
    if (hb) hb.disabled = !c || !c.lines.length;
    return { due: due, tendered: tendered, diff: diff };
  }

  function setMethod(m) {
    S.method = m;
    Array.prototype.forEach.call(document.querySelectorAll('.rt-seg-b'), function (b) {
      var on = b.getAttribute('data-m') === m;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var cashBox = $('cashBox'), deviceBox = $('deviceBox');
    if (cashBox) cashBox.style.display = m === 'cash' ? '' : 'none';
    if (deviceBox) deviceBox.style.display = m === 'cash' ? 'none' : '';
    var tEl = $('tender');
    if (tEl && m !== 'cash' && S.cart) tEl.value = U.money(P.cart.totals(S.cart).estimate);
    recalc();
  }

  /* -------------------------------------------------------------- payments
     cash: the tendered amount (the server keeps the sale and returns change)
     card/wallet/transfer: exactly the due
     credit: the remainder for a registered customer with the permission */
  function buildPayments(due) {
    var pays = [];
    if (S.method === 'credit') {
      if (!(S.cart && S.cart.customer_id)) throw P._internal.perr('NEED_CUSTOMER', t('creditOnly'));
      pays.push({ method: 'credit', amount: due });
      return pays;
    }
    if (S.method === 'cash') {
      var tendered = U.parseNum(($('tender') || {}).value);
      if (tendered + 0.001 < due) throw P._internal.perr('SHORT', t('needTender'));
      pays.push({ method: 'cash', amount: Math.round(tendered * 100) / 100 });
    } else {
      pays.push({ method: S.method, amount: due });
    }
    if (S.credit > 0) {
      if (!(S.cart && S.cart.customer_id)) throw P._internal.perr('NEED_CUSTOMER', t('creditOnly'));
      if (S.credit >= due) throw P._internal.perr('CREDIT_ALL', t('creditOnly'));
      pays.push({ method: 'credit', amount: Math.round(S.credit * 100) / 100 });
      var paid = pays[0].amount - S.credit;
      pays[0].amount = Math.round(paid * 100) / 100;
    }
    return pays;
  }

  function confirmPayment() {
    if (!S.cart || !S.cart.lines.length) { U.toast(t('emptyCart'), 'warn'); return; }
    if (!S.shift) { U.toast(t('noShift'), 'bad'); return; }
    var due = P.cart.totals(S.cart).estimate;
    var pays;
    try { pays = buildPayments(due); } catch (e) { U.toast(e.ar || e.message, 'bad'); return; }
    var items = S.cart.lines.map(function (l) {
      var o = { description: l.description, qty: l.qty, unit_price: l.unit_price };
      if (l.product_id) o.product_id = l.product_id;
      if (l.warehouse_id) o.warehouse_id = l.warehouse_id;
      if (l.discount) o.discount = l.discount;
      return o;
    });
    if (S.catalog && S.catalog.warehouses && S.catalog.warehouses[0]) {
      items.forEach(function (it) { if (!it.warehouse_id) it.warehouse_id = S.catalog.warehouses[0].id; });
    }
    var cust = S.cart.customer_id ? S.customers.filter(function (c) { return c.id === S.cart.customer_id; })[0] : null;
    var payload = { items: items, payments: pays, discount: S.cart.discount, customer_id: S.cart.customer_id || undefined,
      customer_name: cust ? cust.name : (S.cart.customer_name || undefined) };
    var idem = S.idem || ('sl-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
    S.idem = idem;
    payload.idem = idem;

    var submit = function (token) {
      if (token) payload.manager_token = token;
      U.busy($('confirmCta'), true);
      return P.sale(payload).then(function (r) {
        U.busy($('confirmCta'), false);
        S.idem = null; S.result = r;
        P.cart.clear();
        return showReceipt(r);
      }).catch(function (e) {
        U.busy($('confirmCta'), false);
        if (e && e.code === 'DISC_CAP') {
          return U.pin({ title: t('pinTitle'), sub: t('pinSub') }).then(function (tok) {
            if (!tok) throw P._internal.perr('CANCELLED', '');
            return submit(tok);
          });
        }
        if (e && e.pending) {
          U.banner($('payPane'), '<b>' + U.esc(t('pendingWrite')) + '</b><span class="p2-banner-a">' +
            '<button type="button" class="p2-btn p2-btn-sm" data-replay="' + U.esc(e.idem) + '">' + U.esc(t('retry')) + '</button></span>', 'warn');
          return;
        }
        if (e && e.code === 'CANCELLED') return;
        U.toast((e && (e.ar || e.message)) || t('serverDown'), 'bad');
      });
    };
    return submit(null);
  }

  /* --------------------------------------------------------------- receipt */
  function showReceipt(r) {
    setTab('receipt');
    return P.invoices.detail(r.id).then(function (d) {
      S.invoice = d.doc;
      var doc = d.doc, lines = d.lines;
      setText('rcNo', doc.number || '');
      setText('rcWhen', U.date(doc.created_at) + ' · ' + U.time(doc.created_at));
      setText('rcCashier', String((S.ctx || {}).email || '').split('@')[0]);
      var host = $('rcLines');
      if (host) {
        host.innerHTML = lines.map(function (l) {
          return '<div class="rc-line"><span>' + U.esc(l.description) + ' × ' + U.esc(U.qty(l.qty, l.measured !== false && Number(l.qty) % 1 !== 0)) +
            '</span><b class="num">' + U.money(Number(l.unit_price) * Number(l.qty)) + '</b></div>';
        }).join('');
      }
      setText('rcSub', U.money(doc.subtotal));
      setText('rcTax', U.money(doc.tax));
      setText('rcTotal', U.money(doc.total));
      setText('rcTender', U.money(doc.paid_total));
      setText('rcChange', U.money(r.change != null ? r.change : doc.change_due));
      setText('rcMethod', (doc.partner_id ? t('mCredit') + ' / ' : '') + t(S.method === 'cash' ? 'mCash' : S.method === 'card' ? 'mCard' : S.method === 'wallet' ? 'mWallet' : 'mTransfer'));
      var est = Math.round(((S.cart && S.cart.lines.length) ? P.cart.totals(S.cart).estimate : doc.total) * 100) / 100;
      U.toast(t('paidOk') + ' · ' + doc.number, 'ok');
      if (Math.abs(est - Number(doc.total)) > 0.01) U.banner($('receiptPane'), '<b>' + U.esc(t('mismatch')) + '</b>', 'warn');
      else U.banner($('receiptPane'), '');
      return r;
    });
  }

  function printReceipt() {
    var doc = S.invoice;
    if (!doc) { U.toast(t('emptyCart'), 'warn'); return; }
    P.docSettings().then(function (ds) {
      var co = (ds && ds.company) || {};
      var body = '<div class="p-sheet"><div class="p-sheet-w">' +
        '<div class="p-c"><div class="p-h">' + U.esc(co.name_ar || 'أونو للخدمات التكنولوجية') + '</div>' +
        (co.phone ? '<div>' + U.esc(co.phone) + '</div>' : '') + (co.address ? '<div>' + U.esc(co.address) + '</div>' : '') + '</div>' +
        '<div class="p-sep"></div>' +
        '<div class="p-t"><span>' + U.esc(t('rcNo')) + '</span><b class="num">' + U.esc(doc.number) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('rcWhen')) + '</span><b class="num">' + U.date(doc.created_at) + ' ' + U.time(doc.created_at) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('rcCashier')) + '</span><b>' + U.esc(String((S.ctx || {}).email || '').split('@')[0]) + '</b></div>' +
        '<div class="p-sep"></div>' +
        (S.cart && S.cart.lines.length ? S.cart.lines.map(function (l) {
          return '<div class="p-t"><span>' + U.esc(l.description) + ' × ' + U.esc(U.qty(l.qty, l.measured)) + '</span><b class="num">' + U.money(Number(l.unit_price) * Number(l.qty)) + '</b></div>';
        }).join('') : '') +
        '<div class="p-sep"></div>' +
        '<div class="p-t"><span>' + U.esc(t('rcSub')) + '</span><b class="num">' + U.money(doc.subtotal) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('rcTax')) + '</span><b class="num">' + U.money(doc.tax) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('rcTotal')) + '</span><b class="num p-big">' + U.money(doc.total) + '</b></div>' +
        '<div class="p-sep"></div>' +
        '<div class="p-t"><span>' + U.esc(t('rcTender')) + '</span><b class="num">' + U.money(doc.paid_total) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('rcChange')) + '</span><b class="num">' + U.money(doc.change_due) + '</b></div>' +
        '<div class="p-sep"></div><div class="p-c">' + U.esc(t('rcThanks')) + '</div>' +
        '<div class="p-c p-mono">' + U.esc(doc.number) + '</div></div></div>';
      U.print(t('printCta'), body, { width: '76mm' }).catch(function () { U.toast(t('noPrint'), 'bad'); });
    });
  }

  function holdOrder() {
    if (!S.cart || !S.cart.lines.length) { U.toast(t('emptyCart'), 'warn'); return; }
    var tot = P.cart.totals(S.cart);
    U.modal({
      title: t('holdCta'), sub: U.money(tot.estimate) + ' ' + cur(),
      fields: [{ name: 'name', label: t('holdName'), value: (S.cart.customer_name || '') }]
    }).then(function (v) {
      if (!v) return;
      U.busy($('holdCta'), true);
      P.holds.save({ name: v.name, payload: P.cart.write(S.cart), total: tot.estimate, customer_id: S.cart.customer_id || undefined })
        .then(function () {
          U.busy($('holdCta'), false);
          P.cart.clear(); S.cart = null;
          U.toast(t('holdOk'), 'ok');
          render();
          setTimeout(function () { G.location.href = 'pos2-held.html'; }, 500);
        }, function (e) {
          U.busy($('holdCta'), false);
          U.toast((e && (e.ar || e.message)) || t('serverDown'), 'bad');
        });
    });
  }

  /* ------------------------------------------------------------------ tabs */
  function setTab(name) {
    Array.prototype.forEach.call(document.querySelectorAll('.sh-tab'), function (b) {
      var on = b.getAttribute('data-tab') === name;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.sh-pane'), function (p) {
      p.classList.toggle('is-on', p.getAttribute('data-pane') === name);
    });
    var cta = $('dockCta');
    if (cta) {
      cta.textContent = name === 'pay' ? t('confirmCta') : t('printCta');
      cta.setAttribute('data-dock', name === 'pay' ? 'confirm' : 'print');
    }
    var lbl = $('dockLabel');
    if (lbl) lbl.textContent = name === 'pay' ? t('dueLabel') : t('rcTotal');
  }

  function bind() {
    document.addEventListener('click', function (e) {
      var q = e.target.closest('.py-q');
      if (q) {
        Array.prototype.forEach.call(document.querySelectorAll('.py-q'), function (x) { x.classList.remove('is-on'); });
        q.classList.add('is-on');
        var amt = q.getAttribute('data-amt');
        var el = $('tender');
        if (el) el.value = amt === 'exact' ? U.money(P.cart.totals(S.cart || { lines: [] }).estimate) : U.money(Number(amt));
        recalc(); return;
      }
      var seg = e.target.closest('.rt-seg-b');
      if (seg) { setMethod(seg.getAttribute('data-m')); return; }
      var tab = e.target.closest('[data-tab]');
      if (tab) { setTab(tab.getAttribute('data-tab')); return; }
      var act = e.target.closest('[data-act]');
      if (act) {
        var a = act.getAttribute('data-act');
        if (a === 'lang') { lang = lang === 'ar' ? 'en' : 'ar'; U.applyDict(I18N, lang); render(); setTab(document.querySelector('.sh-pane.is-on').getAttribute('data-pane')); return; }
        if (a === 'theme') { var r = document.documentElement; r.setAttribute('data-theme', r.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); return; }
        if (a === 'back') { G.location.href = 'pos.html'; return; }
        if (a === 'backPay') { setTab('pay'); return; }
        if (a === 'confirm') { confirmPayment(); return; }
        if (a === 'hold') { holdOrder(); return; }
        if (a === 'print') { printReceipt(); return; }
        if (a === 'new') { G.location.href = 'pos.html'; return; }
        return;
      }
      var dock = e.target.closest('[data-dock]');
      if (dock) { if (dock.getAttribute('data-dock') === 'confirm') confirmPayment(); else printReceipt(); return; }
      var rp = e.target.closest('[data-replay]');
      if (rp) {
        rp.disabled = true;
        P.pending.replay(rp.getAttribute('data-replay')).then(function () { return load(); }, function (err) { rp.disabled = false; U.toast((err && (err.ar || err.message)) || t('serverDown'), 'bad'); });
      }
    });
    var tEl = $('tender');
    if (tEl) tEl.addEventListener('input', recalc);
    var cs = $('custSel');
    if (cs) cs.addEventListener('change', function () {
      if (!S.cart) return;
      S.cart.customer_id = cs.value || null;
      var c = S.customers.filter(function (x) { return x.id === cs.value; })[0];
      S.cart.customer_name = c ? c.name : null;
      P.cart.write(S.cart);
      creditRow(); recalc();
    });
    var cr = $('creditAmt');
    if (cr) cr.addEventListener('input', function () { S.credit = U.parseNum(cr.value); recalc(); });
  }

  function start() {
    U.applyDict(I18N, 'ar');
    bind(); setTab('pay');
    U.gate().then(function (c) {
      S.ctx = c;
      return load();
    }).catch(function (e) {
      if (e && e.code === 'NO_SESSION') return;
      U.banner($('payPane'), '<b>' + U.esc(e && e.code === 'NETWORK' ? t('serverDown') : (e.ar || e.message)) + '</b>', 'bad');
    });
    if (G.UnoBot) ['botPay', 'botRc'].forEach(function (id) { var s = $(id); if (s) G.UnoBot.mount(s, { state: 'happy' }); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  G.Pos2Pay = { state: S, reload: load };
})(window);
