/* ==========================================================================
   UNO POS — pos2-returns.js  (M5)
   Sales returns against the real invoice. The invoice list, its lines and
   what was already returned come from the server; the return itself is
   pos_return with an idempotency key. The server enforces the return window,
   the full-return gate, the cash drawer and the stock restock — this screen
   asks for the manager PIN exactly when the server says it is needed
   (WINDOW / FULL_RETURN) instead of guessing the policy.
   ========================================================================== */
(function (G) {
  'use strict';
  var P = G.Pos2, U = G.Pos2UI;

  var I18N = {
    brand: ['أونو تكنولوجي', 'Uno Technology'],
    branch: ['الفرع الرئيسي', 'Main branch'],
    demo: ['محلي', 'Local'],
    screen: ['مرتجع مبيعات', 'Sales return'],
    invTitle: ['الفاتورة', 'Invoice'],
    invHint: ['ابحث برقم الفاتورة أو اسم العميل', 'Search by invoice number or customer'],
    invSearchPh: ['مثال: 1024', 'e.g. 1024'],
    searchCta: ['بحث', 'Search'],
    cashierName: ['—', '—'],
    mCash: ['نقدي', 'Cash'],
    mCard: ['شبكة', 'Card'],
    mWallet: ['محفظة', 'Wallet'],
    mCredit: ['رصيد دائن', 'Store credit'],
    linesTitle: ['بنود الفاتورة', 'Invoice lines'],
    reasonTitle: ['سبب الاسترجاع', 'Return reason'],
    r1: ['منتج معيب', 'Defective item'],
    r2: ['منتج خاطئ', 'Wrong item'],
    r3: ['العميل غيّر رأيه', 'Customer changed mind'],
    r4: ['خطأ في السعر', 'Price error'],
    r5: ['منتهي الصلاحية', 'Expired'],
    methodLabel: ['طريقة الاسترداد', 'Refund method'],
    restockLabel: ['إرجاع البنود إلى المخزون', 'Put the items back in stock'],
    refundCta: ['إتمام الاسترجاع', 'Complete return'],
    creditCta: ['طباعة إشعار دائن', 'Print credit note'],
    sumTitle: ['ملخص الاسترداد', 'Refund summary'],
    sumReady: ['جاهز', 'Ready'],
    sumNone: ['لا يوجد بند', 'Nothing selected'],
    sumTotal: ['إجمالي الفاتورة', 'Invoice total'],
    sumPrev: ['مرتجع سابق', 'Previously returned'],
    sumLeft: ['المتبقي للاسترجاع', 'Still returnable'],
    sumNow: ['المسترد الآن', 'Refund now'],
    sumFine: ['شامل الضريبة · يُخصم من درج الوردية المفتوحة عند الاسترداد النقدي', 'Tax included · cash refunds come out of the open shift drawer'],
    policyTitle: ['سياسة الاسترجاع', 'Return policy'],
    pol1: ['عمر الفاتورة', 'Invoice age'],
    pol2: ['الفاتورة', 'Receipt'],
    pol2v: ['مطلوبة', 'Required'],
    pol3: ['الحد الكامل', 'Full return'],
    pol3v: ['يحتاج إذن مدير', 'Needs a manager'],
    polDraft: ['من الخادم', 'From the server'],
    polFine: ['المدة والحد الكامل يقررهما الخادم من إعدادات الشركة، والشاشة تطلب إذن المدير عند الحاجة فقط.', 'The window and the full-return gate are enforced by the server from the company settings; this screen asks for the manager PIN only when it is needed.'],
    botName: ['مساعد أونو', 'Uno assistant'],
    botTip: ['المرتجع بيعكس الكمية للمخزون لو البند سليم، وبيخصم من الدرج لو الرد نقدي.', 'A return puts the quantity back in stock when the item is sound, and comes out of the drawer when the refund is cash.'],
    cur: ['ج.م', 'EGP'],
    /* wired */
    noInv: ['لا توجد فواتير في هذا البحث', 'No invoices in this search'],
    pickInv: ['اختر فاتورة لعرض بنودها', 'Pick an invoice to see its lines'],
    loading: ['جارٍ تحميل الفاتورة…', 'Loading the invoice…'],
    left: ['المتاح', 'left'],
    fullyReturned: ['مُرتجعة بالكامل', 'fully returned'],
    ageDays: ['يوم', 'days'],
    outsideWindow: ['خارج مدة الإرجاع — يلزم إذن المدير', 'Outside the return window: manager approval needed'],
    fullGate: ['المرتجع الكامل يلزمه إذن المدير', 'A full return needs manager approval'],
    pinTitle: ['إذن المدير', 'Manager approval'],
    pinSub: ['أدخل رمز المدير لإتمام المرتجع.', 'Enter the manager PIN to complete the return.'],
    pickLine: ['اختر بندًا واحدًا على الأقل', 'Select at least one line'],
    reasonNeed: ['اختر سبب الاسترجاع', 'Choose a return reason'],
    okReturn: ['تم تسجيل المرتجع', 'Return recorded'],
    cashOnly: ['النقدية بالدرج لا تكفي للرد', 'The drawer does not hold enough cash for this refund'],
    creditNeed: ['الرد كرصيد يلزمه عميل مسجل', 'A store credit refund needs a registered customer'],
    pendingWrite: ['لم يتأكد الحفظ. أعد المحاولة بنفس المرتجع ولن يتكرر.', 'The save is not confirmed. Retry the same return and nothing is duplicated.'],
    retry: ['إعادة المحاولة', 'Retry'],
    serverDown: ['تعذر الوصول للخادم. تحقق من الشبكة وأعد المحاولة.', 'Could not reach the server. Check the network and try again.'],
    printFail: ['الطباعة غير متاحة على هذا الجهاز', 'Printing is not available on this device'],
    noShift: ['لا توجد وردية مفتوحة — المرتجع النقدي يحتاج وردية.', 'No shift is open: a cash refund needs one.'],
    prevReturns: ['مرتجعات سابقة', 'Previous returns'],
    returnNo: ['رقم المرتجع', 'Return number'],
    refundCash: ['رد نقدي', 'Cash refund'],
    creditNote: ['إشعار دائن', 'Credit note'],
    reducedDue: ['خصم من الآجل', 'Reduced from the balance'],
    total: ['الإجمالي', 'Total'],
    reason: ['السبب', 'Reason'],
    done: ['تم', 'Done'],
    invWord: ['فاتورة', 'Invoice'],
    qty: ['الكمية', 'Qty'],
    amount: ['القيمة', 'Amount'],
    restockShort: ['للمخزون', 'to stock'],
    damagedShort: ['تالف', 'damaged'],
    none: ['—', '—']
  };
  function t(k) { var p = I18N[k]; return p ? p[lang === 'ar' ? 0 : 1] : k; }
  var lang = 'ar';
  function $(id) { return document.getElementById(id); }

  var S = { ctx: null, list: [], inv: null, detail: null, method: 'cash', reason: 'defect', restock: true, idem: null, result: null, last: null };
  var REASON = { defect: 'r1', wrong_item: 'r2', change_mind: 'r3', wrong_price: 'r4', expired: 'r5' };

  function setText(id, v) { var el = $(id); if (el) el.textContent = v; }
  function setMoney(id, v) { var el = $(id); if (el) el.textContent = U.money(v); }

  /* ------------------------------------------------------------------ load */
  function loadList(q) {
    return P.invoices.search(q).then(function (rows) {
      S.list = rows || [];
      renderList();
      if (!S.inv && S.list.length) return pick(S.list[0].id);
      if (!S.list.length) { S.inv = null; S.detail = null; renderInv(); }
    });
  }
  function renderList() {
    var host = $('invs');
    if (!host) return;
    if (!S.list.length) { host.innerHTML = '<p class="p2-note">' + U.esc(t('noInv')) + '</p>'; return; }
    host.innerHTML = S.list.map(function (d) {
      var on = S.inv && S.inv.id === d.id;
      return '<button type="button" class="rt-inv' + (on ? ' is-on' : '') + '" data-inv="' + U.esc(d.id) + '">' +
        '<span class="rt-inv-no num">' + U.esc(d.number || '—') + '</span>' +
        '<span class="rt-inv-meta"><span class="num">' + U.time(d.created_at) + '</span> · ' + U.esc(d.customer_name || '') + '</span>' +
        '<span class="rt-inv-amt num">' + U.money(d.total) + '</span>' +
        (Number(d.returned_total) > 0 ? '<span class="p2-tag is-warn">' + U.esc(t('sumPrev')) + '</span>' : '') +
        '</button>';
    }).join('');
  }

  function pick(id) {
    var el = $('lines');
    if (el) el.innerHTML = '<div class="p2-loading"><span class="p2-spin"></span>' + U.esc(t('loading')) + '</div>';
    return P.invoices.detail(id).then(function (d) {
      S.detail = d; S.inv = d.doc;
      d.lines.forEach(function (l) { l.pick = l.returnable > 0; l.take = l.returnable > 0 ? Math.min(1, l.returnable) : 0; });
      renderList(); renderInv(); recalc();
    }).catch(function (e) {
      U.toast((e && (e.ar || e.message)) || t('serverDown'), 'bad');
    });
  }

  function renderInv() {
    var d = S.detail;
    var host = $('lines');
    if (!host) return;
    if (!d) {
      host.innerHTML = '<p class="p2-note">' + U.esc(t('pickInv')) + '</p>';
      setText('invNo', '—'); setMoney('sumTotal', 0); setMoney('sumPrev', 0); setMoney('sumLeft', 0); setMoney('sumNow', 0);
      return;
    }
    var doc = d.doc;
    setText('invNo', doc.number || '—');
    var age = U.daysBetween(new Date(doc.created_at).getTime(), Date.now());
    setText('invAge', age + ' ' + t('ageDays'));
    setText('pol1v', age + ' ' + t('ageDays'));
    setMoney('sumTotal', doc.total);
    setMoney('sumPrev', doc.returned_total || 0);
    setMoney('sumLeft', Math.max(0, Number(doc.total) - Number(doc.returned_total || 0)));
    host.innerHTML = d.lines.map(function (l, i) {
      var full = l.returnable <= 0;
      return '<div class="rt-line' + (full ? ' is-full' : '') + '" data-line="' + U.esc(l.line_id) + '" data-idx="' + i + '">' +
        '<label class="rt-pick"><input type="checkbox" ' + (l.pick ? 'checked' : '') + (full ? ' disabled' : '') + ' aria-label="' + U.esc(l.description) + '">' +
        '<span class="rt-box"></span></label>' +
        '<div class="rt-line-t"><b>' + U.esc(l.description) + '</b>' +
        '<span><span class="num">' + U.esc(U.qty(l.qty, l.qty % 1 !== 0)) + ' × ' + U.money(l.unit_price) + '</span>' +
        (full ? ' · <span class="p2-tag is-bad">' + U.esc(t('fullyReturned')) + '</span>' : ' · <span class="p2-tag">' + U.esc(t('left')) + ' ' + U.esc(U.qty(l.returnable, l.returnable % 1 !== 0)) + '</span>') +
        '</span></div>' +
        '<div class="rt-qty"><button type="button" data-step="-1" aria-label="-">−</button>' +
        '<b class="num">' + U.esc(U.qty(l.take, l.take % 1 !== 0)) + '</b>' +
        '<button type="button" data-step="1" aria-label="+">+</button></div>' +
        '<b class="rt-line-amt num">' + U.money(l.take * l.unit_price * (Number(doc.total) / (Number(doc.subtotal) || 1))) + '</b>' +
        '</div>';
    }).join('');
    var rets = $('prevRet');
    if (rets) {
      rets.innerHTML = (d.returns || []).length ? d.returns.map(function (r) {
        return '<div class="sh-kv"><span>' + U.esc(r.number) + ' · ' + U.time(r.created_at) + '</span><b class="num">' + U.money(r.total) + '</b></div>';
      }).join('') : '<p class="p2-note">' + U.esc(t('none')) + '</p>';
    }
  }

  /* the same amount rule the server uses: qty × price × total / subtotal */
  function recalc() {
    var d = S.detail;
    var sum = 0, count = 0;
    if (d) {
      var ratio = Number(d.doc.total) / (Number(d.doc.subtotal) || 1);
      d.lines.forEach(function (l) {
        if (!l.pick || l.take <= 0) return;
        sum += l.take * l.unit_price * ratio;
        count++;
      });
      Array.prototype.forEach.call(document.querySelectorAll('.rt-line'), function (row) {
        var idx = Number(row.getAttribute('data-idx'));
        var l = d.lines[idx];
        if (!l) return;
        var amt = row.querySelector('.rt-line-amt');
        if (amt) amt.textContent = U.money(l.pick ? l.take * l.unit_price * ratio : 0);
        var b = row.querySelector('.rt-qty b');
        if (b) b.textContent = U.qty(l.take, l.take % 1 !== 0);
        var minus = row.querySelector('[data-step="-1"]');
        var plus = row.querySelector('[data-step="1"]');
        if (minus) minus.disabled = l.take <= 0;
        if (plus) plus.disabled = l.take >= l.returnable;
      });
    }
    sum = Math.round(sum * 100) / 100;
    setText('linesChip', String(count));
    setMoney('sumNow', sum);
    setMoney('dockAmt', sum);
    setText('sumChip', count ? t('sumReady') : t('sumNone'));
    var chip = $('sumChip'); if (chip) chip.className = 'sh-chip ' + (count ? 'sh-chip-on' : '');
    var btn = $('refundCta'); if (btn) btn.disabled = !count;
    return sum;
  }

  /* ----------------------------------------------------------------- submit */
  function submitReturn() {
    var d = S.detail;
    if (!d) { U.toast(t('pickInv'), 'warn'); return; }
    var lines = d.lines.filter(function (l) { return l.pick && l.take > 0; })
      .map(function (l) { return { line_id: l.line_id, qty: l.take, restock: S.restock }; });
    if (!lines.length) { U.toast(t('pickLine'), 'warn'); return; }
    var idem = S.idem || ('rt-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
    S.idem = idem;
    var method = S.method === 'credit' ? 'credit' : S.method === 'cash' ? 'cash' : 'original';
    var go = function (token) {
      var args = { doc_id: d.doc.id, lines: lines, reason: S.reason, method: method, idem: idem };
      if (token) args.manager_token = token;
      U.busy($('refundCta'), true);
      return P.returns.create(args).then(function (r) {
        U.busy($('refundCta'), false);
        S.idem = null; S.result = r;
        U.toast(t('okReturn') + ' · ' + r.number + ' · ' + U.money(r.total), 'ok');
        return P.invoices.detail(d.doc.id).then(function (nd) {
          S.detail = nd; S.inv = nd.doc;
          nd.lines.forEach(function (l) { l.pick = l.returnable > 0; l.take = l.returnable > 0 ? Math.min(1, l.returnable) : 0; });
          renderList(); renderInv(); recalc();
          showResult(r);
        });
      }).catch(function (e) {
        U.busy($('refundCta'), false);
        if (e && (e.code === 'WINDOW' || e.code === 'FULL_RETURN')) {
          return U.pin({ title: t('pinTitle'), sub: e.code === 'WINDOW' ? t('outsideWindow') : t('fullGate') }).then(function (tok) {
            if (!tok) return;
            return go(tok);
          });
        }
        if (e && e.pending) {
          U.banner($('retPane'), '<b>' + U.esc(t('pendingWrite')) + '</b><span class="p2-banner-a">' +
            '<button type="button" class="p2-btn p2-btn-sm" data-replay="' + U.esc(e.idem) + '">' + U.esc(t('retry')) + '</button></span>', 'warn');
          return;
        }
        U.toast((e && (e.ar || e.message)) || t('serverDown'), 'bad');
      });
    };
    go(null);
  }

  function showResult(r) {
    var host = $('resultBox');
    if (!host) return;
    host.hidden = false;
    host.innerHTML = '<div class="sh-kv is-strong"><span>' + U.esc(t('returnNo')) + '</span><b class="num">' + U.esc(r.number) + '</b></div>' +
      '<div class="sh-kv"><span>' + U.esc(t('total')) + '</span><b class="num">' + U.money(r.total) + '</b></div>' +
      (Number(r.refund_cash) > 0 ? '<div class="sh-kv"><span>' + U.esc(t('refundCash')) + '</span><b class="num">' + U.money(r.refund_cash) + '</b></div>' : '') +
      (Number(r.credit_note) > 0 ? '<div class="sh-kv"><span>' + U.esc(t('creditNote')) + '</span><b class="num">' + U.money(r.credit_note) + '</b></div>' : '') +
      (Number(r.due_reduced) > 0 ? '<div class="sh-kv"><span>' + U.esc(t('reducedDue')) + '</span><b class="num">' + U.money(r.due_reduced) + '</b></div>' : '') +
      '<div class="p2-cm-btns"><button type="button" class="p2-btn p2-btn-sm" data-act="printNote">' + U.esc(t('creditCta')) + '</button></div>';
    var btn = $('creditCta'); if (btn) btn.hidden = false;
  }

  function printNote() {
    var r = S.result || S.last;
    if (!r) { U.toast(t('pickInv'), 'warn'); return; }
    P.docSettings().then(function (ds) {
      var co = (ds && ds.company) || {};
      var body = '<div class="p-sheet"><div class="p-sheet-w">' +
        '<div class="p-c"><div class="p-h">' + U.esc(co.name_ar || 'أونو للخدمات التكنولوجية') + '</div>' +
        (co.phone ? '<div>' + U.esc(co.phone) + '</div>' : '') + '</div><div class="p-sep"></div>' +
        '<div class="p-c p-h">' + U.esc(t('creditCta')) + '</div>' +
        '<div class="p-t"><span>' + U.esc(t('returnNo')) + '</span><b class="num">' + U.esc(r.number) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('invWord')) + '</span><b class="num">' + U.esc(S.inv ? S.inv.number : '') + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('reason')) + '</span><b>' + U.esc(t(REASON[S.reason] || 'r1')) + '</b></div>' +
        '<div class="p-sep"></div>' +
        '<div class="p-t"><span>' + U.esc(t('total')) + '</span><b class="num p-big">' + U.money(r.total) + '</b></div>' +
        (Number(r.refund_cash) > 0 ? '<div class="p-t"><span>' + U.esc(t('refundCash')) + '</span><b class="num">' + U.money(r.refund_cash) + '</b></div>' : '') +
        (Number(r.credit_note) > 0 ? '<div class="p-t"><span>' + U.esc(t('creditNote')) + '</span><b class="num">' + U.money(r.credit_note) + '</b></div>' : '') +
        '<div class="p-sep"></div><div class="p-c p-mono">UNO POS</div></div></div>';
      U.print(t('creditCta'), body, { width: '76mm' }).catch(function () { U.toast(t('printFail'), 'bad'); });
    });
  }

  /* ------------------------------------------------------------------- bind */
  function bind() {
    document.addEventListener('click', function (e) {
      var inv = e.target.closest('.rt-inv');
      if (inv) { pick(inv.getAttribute('data-inv')); return; }
      var step = e.target.closest('[data-step]');
      if (step && S.detail) {
        var row = step.closest('.rt-line');
        var idx = Number(row.getAttribute('data-idx'));
        var l = S.detail.lines[idx];
        if (!l) return;
        var delta = Number(step.getAttribute('data-step'));
        var nextQty = l.take + delta;
        if (nextQty < 0) nextQty = 0;
        if (nextQty > l.returnable) nextQty = l.returnable;
        l.take = Math.round(nextQty * 1000) / 1000;
        if (l.take > 0) l.pick = true;
        var cb = row.querySelector('input[type=checkbox]');
        if (cb) cb.checked = l.pick;
        recalc(); return;
      }
      var seg = e.target.closest('.rt-seg-b');
      if (seg) {
        S.method = seg.getAttribute('data-m');
        Array.prototype.forEach.call(document.querySelectorAll('.rt-seg-b'), function (x) { x.classList.toggle('is-on', x === seg); });
        return;
      }
      var act = e.target.closest('[data-act]');
      if (act) {
        var a = act.getAttribute('data-act');
        if (a === 'lang') { lang = lang === 'ar' ? 'en' : 'ar'; U.applyDict(I18N, lang); renderList(); renderInv(); recalc(); return; }
        if (a === 'theme') { var r = document.documentElement; r.setAttribute('data-theme', r.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); return; }
        if (a === 'back') { G.location.href = 'pos.html'; return; }
        if (a === 'search') { loadList(($('invSearch') || {}).value || '').catch(function () {}); return; }
        if (a === 'refund') { submitReturn(); return; }
        if (a === 'printNote') { printNote(); return; }
        return;
      }
      var rp = e.target.closest('[data-replay]');
      if (rp) {
        rp.disabled = true;
        P.pending.replay(rp.getAttribute('data-replay')).then(function () { return loadList(''); }, function (err) {
          rp.disabled = false; U.toast((err && (err.ar || err.message)) || t('serverDown'), 'bad');
        });
      }
    });
    document.addEventListener('change', function (e) {
      var row = e.target.closest && e.target.closest('.rt-line');
      if (row && e.target.type === 'checkbox' && S.detail) {
        var idx = Number(row.getAttribute('data-idx'));
        var l = S.detail.lines[idx];
        if (!l) return;
        l.pick = e.target.checked;
        if (l.pick && l.take <= 0) l.take = Math.min(1, l.returnable);
        recalc(); return;
      }
      if (e.target.id === 'restock') S.restock = e.target.checked;
      if (e.target.id === 'reason') S.reason = e.target.value;
    });
    var q = $('invSearch');
    if (q) q.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); loadList(q.value).catch(function () {}); }
    });
  }

  function start() {
    U.applyDict(I18N, 'ar');
    bind();
    U.gate().then(function (c) {
      S.ctx = c;
      return P.shift.current().then(function (sh) {
        if (!sh) U.banner($('retPane'), '<b>' + U.esc(t('noShift')) + '</b>', 'warn');
        return loadList('');
      });
    }).catch(function (e) {
      if (e && e.code === 'NO_SESSION') return;
      U.banner($('retPane'), '<b>' + U.esc(e && e.code === 'NETWORK' ? t('serverDown') : (e.ar || e.message)) + '</b>', 'bad');
    });
    if (G.UnoBot) { var s = $('botRet'); if (s) G.UnoBot.mount(s, { state: 'happy' }); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  G.Pos2Returns = { state: S, reload: loadList };
})(window);
