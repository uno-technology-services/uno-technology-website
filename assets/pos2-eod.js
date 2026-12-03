/* ==========================================================================
   UNO POS — pos2-eod.js  (M5)
   End of day. Every figure is computed from what the server recorded for
   the local day (documents, payments, returns, drawer moves) — the VAT line
   is the tax the server stamped on each invoice, never an assumed rate.
   Closing the day is pos_shift_close on the open shift: the drawer is fixed
   at the counted figure, the variance is stored with its note, and the Z
   report prints from the same numbers.
   ========================================================================== */
(function (G) {
  'use strict';
  var P = G.Pos2, U = G.Pos2UI;

  var I18N = {
    brand: ['أونو تكنولوجي', 'Uno Technology'],
    branch: ['الفرع الرئيسي', 'Main branch'],
    demo: ['محلي', 'Local'],
    screen: ['إغلاق اليوم', 'End of day'],
    tabSum: ['ملخص اليوم', 'Day summary'],
    tabCount: ['عدّ النقدية', 'Cash count'],
    netLabel: ['صافي مبيعات اليوم', 'Net sales today'],
    netSub: ['—', '—'],
    dateLbl: ['التاريخ', 'Date'],
    cur: ['ج.م', 'EGP'],
    kpiGross: ['إجمالي المبيعات', 'Gross sales'],
    kpiGrossSub: ['قبل المرتجعات', 'before returns'],
    kpiRet: ['المرتجعات', 'Returns'],
    kpiRetSub: ['—', '—'],
    kpiDisc: ['الخصومات', 'Discounts'],
    kpiDiscSub: ['—', '—'],
    kpiTax: ['الضريبة', 'VAT'],
    kpiTaxSub: ['من الفواتير', 'from the invoices'],
    mixTitle: ['المبيعات حسب طريقة الدفع', 'Sales by payment method'],
    demoChip: ['محلي', 'Local'],
    mCash: ['نقدي', 'Cash'],
    mCard: ['شبكة', 'Card'],
    mWallet: ['محفظة', 'Wallet'],
    mTransfer: ['تحويل', 'Transfer'],
    mixTotal: ['الإجمالي', 'Total'],
    openTitle: ['ما زال مفتوحًا', 'Still open'],
    openHeld: ['طلبات معلّقة', 'Held orders'],
    openRet: ['مرتجعات غير مُرحّلة', 'Unposted returns'],
    openInv: ['فواتير غير مُسددة', 'Unpaid invoices'],
    openHeldAmt: ['قيمة المعلّقة', 'Held orders value'],
    openInvAmt: ['قيمة غير المُسددة', 'Unpaid invoices value'],
    openRetToday: ['مرتجعات اليوم', 'Returns today'],
    openNote: ['الطلبات المعلّقة لا تُغلق اليوم تلقائيًا: تنتقل إلى وردية الغد أو تُلغى بقرار الكاشير.', 'Held orders do not close with the day: they move to tomorrow\'s shift or are cancelled by the cashier.'],
    chkTitle: ['قبل الإغلاق', 'Before closing'],
    chkHeld: ['طلبات معلّقة', 'Held orders'],
    chkRet: ['مرتجعات مُرحّلة', 'Returns posted'],
    chkCounted: ['الدرج معَدود', 'Drawer counted'],
    chkReason: ['الفرق مُفسَّر', 'Variance explained'],
    chkNo: ['ناقص', 'missing'],
    chkYes: ['تم', 'done'],
    taxTitle: ['الضريبة', 'Tax'],
    draftChip: ['من الخادم', 'from the server'],
    taxBody: ['الضريبة في الملخص مجموع ما سجّله الخادم على كل فاتورة، وليست نسبة تفترضها الشاشة.', 'The tax in this summary is the sum the server stamped on each invoice, not a rate this screen assumes.'],
    botName: ['مساعد أونو', 'Uno assistant'],
    botTip: ['راجع الفرق قبل ما تقفل اليوم. لو الفرق كبير، اكتب السبب في الملاحظة.', 'Review the variance before closing the day. If it is large, write the reason in the note.'],
    botCountTip: ['الإغلاق يقفل الدرج على الفرق ويطبع تقرير Z، واليوم التالي يبدأ بعهدة جديدة.', 'Closing fixes the drawer at the variance and prints the Z report; the next day starts with a new float.'],
    botRailTip: ['لو الفرق أكبر من 100 ج.م، اطلب من المشرف يراجع الدرج قبل الإغلاق.', 'If the variance is over 100 EGP, have the supervisor review the drawer before closing.'],
    countTitle: ['عدّ الدرج', 'Drawer count'],
    countChip: ['آخر خطوة', 'last step'],
    cFloat: ['العهدة الافتتاحية', 'Opening float'],
    cCash: ['نقدي من المبيعات', 'Cash from sales'],
    cRet: ['مرتجع نقدي', 'Cash refunds'],
    cOut: ['مدفوعات من الدرج', 'Paid out'],
    cIn: ['إيداع نقدي', 'Cash in'],
    cExpect: ['المتوقع في الدرج', 'Expected in drawer'],
    countedLabel: ['النقدية المعدودة', 'Counted cash'],
    qExpect: ['المتوقع', 'Expected'],
    shortLabel: ['عجز في الدرج', 'Short in drawer'],
    overLabel: ['زيادة في الدرج', 'Over in drawer'],
    noteLabel: ['سبب الفرق (اختياري)', 'Reason for the difference (optional)'],
    notePh: ['مثال: فكة ناقصة من الصباح', 'e.g. short change from the morning'],
    closeCta: ['إغلاق اليوم', 'Close the day'],
    zCta: ['طباعة تقرير Z', 'Print Z report'],
    afterTitle: ['بعد الإغلاق', 'After closing'],
    afterBody: ['يُقفل الدرج على الفرق، يُسجَّل الإغلاق على الوردية باسم الكاشير، ويُطبع تقرير Z للطباعة أو التصدير.', 'The drawer is fixed at the variance, the close is recorded on the shift under the cashier\'s name, and the Z report prints.'],
    goCount: ['عدّ النقدية', 'Count the cash'],
    goCountCta: ['عدّ النقدية', 'Count the cash'],
    /* wired */
    noShift: ['لا توجد وردية مفتوحة اليوم — الإغلاق يحتاج وردية مفتوحة.', 'No shift is open today; closing needs an open shift.'],
    shiftRow: ['وردية', 'shift'],
    closedOk: ['تم إغلاق اليوم. الفرق: ', 'Day closed. Variance: '],
    needNote: ['الفرق كبير — لازم ملاحظة قبل الإغلاق.', 'Large variance: a note is required before closing.'],
    noteRequired: ['اكتب سبب الفرق', 'Write the reason for the difference'],
    serverDown: ['تعذر الوصول للخادم. تحقق من الشبكة وأعد المحاولة.', 'Could not reach the server. Check the network and try again.'],
    retry: ['إعادة المحاولة', 'Retry'],
    pendingWrite: ['لم يتأكد الحفظ. أعد المحاولة بنفس الرقم ولن يتكرر القيد.', 'The save is not confirmed. Retry with the same key and nothing is recorded twice.'],
    loading: ['جارٍ تحميل ملخص اليوم…', 'Loading the day summary…'],
    emptyCount: ['أدخل المبلغ المعدود', 'Enter the counted amount'],
    invWord: ['فاتورة', 'invoices'],
    retWord: ['مرتجع', 'returns'],
    movesWord: ['حركة درج', 'drawer moves'],
    closedCard: ['اليوم مغلق', 'Day closed'],
    printFail: ['الطباعة غير متاحة على هذا الجهاز', 'Printing is not available on this device'],
    zTitle: ['تقرير Z — إغلاق اليوم', 'Z report — day close'],
    none: ['—', '—']
  };
  function t(k) { var p = I18N[k]; return p ? p[lang === 'ar' ? 0 : 1] : k; }
  var lang = 'ar';
  function $(id) { return document.getElementById(id); }

  var S = { ctx: null, rep: null, shift: null, exp: null, closed: null };

  /* The count box is pre-filled with the expected cash so the cashier has a starting point.
     That value is not a count: only an entry or a denomination tap (data-touched) is. */
  function setIc(row, ok) { var i = row.querySelector('.eod-chk-ic'); if (i) i.textContent = ok ? '\u2713' : '!'; }
  function isCounted() {
    var c = $('counted');
    return !!(S.shift && c && c.dataset.touched && String(c.value || '').trim() !== '');
  }
  function setText(id, v) { var el = $(id); if (el) el.textContent = v; }
  function setMoney(id, v, withCur) { var el = $(id); if (el) el.innerHTML = U.money(v) + (withCur === false ? '' : ' <i>' + U.esc(t('cur')) + '</i>'); }

  function load() {
    return Promise.all([
      P.day.report(),
      P.shift.current().catch(function () { return null; })
    ]).then(function (r) {
      S.rep = r[0]; S.shift = r[1];
      if (!S.shift) { S.exp = null; render(); return; }
      return P.shift.expected(S.shift.id).then(function (e) { S.exp = e; render(); });
    });
  }

  function render() {
    var rep = S.rep || {};
    var e = S.exp || {};
    setText('dateVal', U.date(rep.from || new Date().toISOString()));
    setMoney('netVal', rep.net || 0);
    setText('netSub', (rep.count || 0) + ' ' + t('invWord') + ' · ' + (rep.returnsCount || 0) + ' ' + t('retWord') + ' · ' + (rep.moves ? rep.moves.length : 0) + ' ' + t('movesWord'));
    setMoney('kpiGrossV', rep.gross || 0, false);
    setMoney('kpiRetV', '−' + U.money(rep.returns || 0), false);
    setMoney('kpiDiscV', rep.discount || 0, false);
    setMoney('kpiTaxV', rep.tax || 0, false);
    setText('kpiRetSub', (rep.returnsCount || 0) + ' ' + t('retWord'));
    setText('kpiDiscSub', (rep.docs || []).filter(function (d) { return Number(d.discount) > 0; }).length + ' ' + t('invWord'));

    var mix = rep.mix || {};
    var total = Object.keys(mix).reduce(function (s, k) { return s + Number(mix[k] || 0); }, 0);
    var order = ['cash', 'card', 'wallet', 'transfer', 'other'];
    var host = $('mixRows');
    if (host) {
      host.innerHTML = order.filter(function (m) { return mix[m] != null; }).map(function (m) {
        var pct = total ? (Number(mix[m]) / total * 100) : 0;
        var lbl = m === 'cash' ? t('mCash') : m === 'card' ? t('mCard') : m === 'wallet' ? t('mWallet') : m === 'transfer' ? t('mTransfer') : m;
        return '<div class="eod-mix-row"><div class="eod-mix-t"><span>' + U.esc(lbl) + '</span><b class="num">' + U.money(mix[m]) + '</b></div>' +
          '<div class="eod-bar"><i style="width:' + pct.toFixed(1) + '%"></i></div></div>';
      }).join('') || '<p class="p2-note">' + U.esc(t('none')) + '</p>';
    }
    setMoney('mixTotalV', total, false);

    setText('openHeldV', String(rep.held || 0));
    setMoney('openHeldTotal', rep.heldTotal || 0, false);
    setText('openRetV', String((rep.returnsList || []).length));
    setText('openInvV', String((rep.unpaid || []).length));
    setMoney('openInvTotal', rep.unpaidTotal || 0, false);

    setText('chkHeldV', String(rep.held || 0));
    setText('chkRetV', String(rep.returnsCount || 0));
    var counted = isCounted();
    var countedRow = $('chkCounted');
    if (countedRow) { countedRow.classList.toggle('is-warn', !counted); setIc(countedRow, counted); }
    setText('chkCountedV', counted ? t('chkYes') : t('chkNo'));
    var varOk = counted && Math.abs(Number(e.expected || 0) - U.parseNum($('counted').value)) < 0.01;
    var reasonRow = $('chkReason');
    if (reasonRow) { reasonRow.classList.toggle('is-warn', !(varOk || String(($('note') || {}).value || '').trim())); setIc(reasonRow, varOk || String(($('note') || {}).value || '').trim()); }
    setText('chkReasonV', varOk ? t('chkYes') : (String(($('note') || {}).value || '').trim() ? t('chkYes') : t('chkNo')));

    setMoney('cFloatV', Number(e.opening || 0), false);
    setMoney('cCashV', Number(e.cash_sales || 0), false);
    setMoney('cRetV', '−' + U.money(Number(e.cash_refunds || 0)), false);
    setMoney('cOutV', '−' + U.money(Number(e.pay_out || 0)), false);
    setMoney('cInV', '+' + U.money(Number(e.pay_in || 0)), false);
    setMoney('expectV', Number(e.expected || 0));
    setMoney('dockAmt', Number(e.expected || 0));
    var cta = $('closeCta');
    if (cta) cta.disabled = !S.shift;
    if (!S.shift) U.banner($('eodMain'), '<b>' + U.esc(t('noShift')) + '</b>', 'warn');
    else U.banner($('eodMain'), '');
    if (!counted && $('counted') && !$('counted').dataset.touched) {
      $('counted').value = U.money(Number(e.expected || 0));
      $('counted').dataset.auto = '1';
    }
    variance();
  }

  function variance() {
    var exp = S.exp ? Number(S.exp.expected || 0) : 0;
    var v = U.parseNum(($('counted') || {}).value);
    var d = Math.round((v - exp) * 100) / 100;
    var row = $('varRow');
    var lbl = $('varLbl');
    if (lbl) lbl.textContent = d < 0 ? t('shortLabel') : t('overLabel');
    if (row) row.classList.toggle('is-short', d < 0);
    setMoney('varVal', Math.abs(d));
    var big = Math.abs(d) > Math.max(200, 0.2 * exp);
    var hint = $('noteHint');
    if (hint) hint.textContent = big ? t('needNote') : '';
    return { counted: v, diff: d, needNote: big, empty: !String(($('counted') || {}).value || '').trim() };
  }

  function closeDay() {
    if (!S.shift) { U.toast(t('noShift'), 'warn'); return; }
    var r = variance();
    if (r.empty) { U.toast(t('emptyCount'), 'bad'); return; }
    var note = (($('note') || {}).value || '').trim();
    var go = function (n) {
      U.busy($('closeCta'), true);
      return P.shift.close({ counted: r.counted, note: n }).then(function (res) {
        U.busy($('closeCta'), false);
        S.closed = res;
        U.toast(t('closedOk') + U.money(res.diff) + ' ' + t('cur'), Math.abs(Number(res.diff)) < 0.01 ? 'ok' : 'warn');
        return load().then(function () {
          U.banner($('eodMain'), '<b>' + U.esc(t('closedCard')) + '</b>' +
            '<div class="sh-kv"><span>' + U.esc(t('cExpect')) + '</span><b class="num">' + U.money(res.expected) + '</b></div>' +
            '<div class="sh-kv"><span>' + U.esc(t('countedLabel')) + '</span><b class="num">' + U.money(res.counted) + '</b></div>' +
            '<div class="sh-kv is-strong"><span>' + U.esc(t('shortLabel')) + '</span><b class="num">' + U.money(res.diff) + '</b></div>', 'ok');
        });
      }).catch(function (e) {
        U.busy($('closeCta'), false);
        if (e && e.pending) {
          U.banner($('eodMain'), '<b>' + U.esc(t('pendingWrite')) + '</b><span class="p2-banner-a">' +
            '<button type="button" class="p2-btn p2-btn-sm" data-replay="' + U.esc(e.idem) + '">' + U.esc(t('retry')) + '</button></span>', 'warn');
          return;
        }
        U.toast((e && (e.ar || e.message)) || t('serverDown'), 'bad');
      });
    };
    if (r.needNote && !note) {
      U.modal({ title: t('needNote'), fields: [{ name: 'note', label: t('noteRequired'), value: '' }],
        validate: function (v) { return String(v.note || '').trim() ? null : t('noteRequired'); } })
        .then(function (v) { if (v) go(String(v.note).trim()); });
      return;
    }
    go(note);
  }

  function printZ() {
    var rep = S.rep || {}, e = S.exp || {};
    P.docSettings().then(function (ds) {
      var co = (ds && ds.company) || {};
      var mix = rep.mix || {};
      var body = '<div class="p-sheet"><div class="p-sheet-w">' +
        '<div class="p-c"><div class="p-h">' + U.esc(co.name_ar || 'أونو للخدمات التكنولوجية') + '</div>' +
        (co.phone ? '<div>' + U.esc(co.phone) + '</div>' : '') + '</div><div class="p-sep"></div>' +
        '<div class="p-c p-h">' + U.esc(t('zTitle')) + '</div>' +
        '<div class="p-t"><span>' + U.esc(t('dateLbl')) + '</span><b class="num">' + U.date(rep.from) + '</b></div>' +
        '<div class="p-sep"></div>' +
        '<div class="p-t"><span>' + U.esc(t('kpiGross')) + '</span><b class="num">' + U.money(rep.gross) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('kpiRet')) + '</span><b class="num">−' + U.money(rep.returns) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('kpiDisc')) + '</span><b class="num">' + U.money(rep.discount) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('kpiTax')) + '</span><b class="num">' + U.money(rep.tax) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('netLabel')) + '</span><b class="num p-big">' + U.money(rep.net) + '</b></div>' +
        '<div class="p-sep"></div>' +
        ['cash', 'card', 'wallet', 'transfer', 'other'].filter(function (m) { return mix[m] != null; }).map(function (m) {
          var lbl = m === 'cash' ? t('mCash') : m === 'card' ? t('mCard') : m === 'wallet' ? t('mWallet') : m === 'transfer' ? t('mTransfer') : m;
          return '<div class="p-t"><span>' + U.esc(lbl) + '</span><b class="num">' + U.money(mix[m]) + '</b></div>';
        }).join('') +
        '<div class="p-sep"></div>' +
        '<div class="p-t"><span>' + U.esc(t('cFloat')) + '</span><b class="num">' + U.money(e.opening) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('cCash')) + '</span><b class="num">+' + U.money(e.cash_sales) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('cOut')) + '</span><b class="num">−' + U.money(e.pay_out) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('cRet')) + '</span><b class="num">−' + U.money(e.cash_refunds) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('cExpect')) + '</span><b class="num p-big">' + U.money(e.expected) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('countedLabel')) + '</span><b class="num">' + U.money(U.parseNum(($('counted') || {}).value)) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('shortLabel')) + '</span><b class="num">' + U.money(U.parseNum(($('counted') || {}).value) - Number(e.expected || 0)) + '</b></div>' +
        '<div class="p-sep"></div><div class="p-c p-mono">UNO POS · Z</div></div></div>';
      U.print(t('zCta'), body, { width: '76mm' }).catch(function () { U.toast(t('printFail'), 'bad'); });
    });
  }

  function setTab(name) {
    Array.prototype.forEach.call(document.querySelectorAll('.sh-tab'), function (b) {
      var on = b.getAttribute('data-tab') === name;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.sh-pane'), function (p) {
      p.classList.toggle('is-on', p.getAttribute('data-pane') === name);
    });
    var cta = $('dockCta'), lbl = $('dockLabel');
    if (cta) {
      cta.textContent = name === 'sum' ? t('goCountCta') : t('closeCta');
      cta.setAttribute('data-dock', name === 'sum' ? 'count' : 'close');
    }
    if (lbl) lbl.textContent = name === 'sum' ? t('cExpect') : t('countedLabel');
  }

  function bind() {
    document.addEventListener('click', function (e) {
      var tab = e.target.closest('[data-tab]');
      if (tab) { setTab(tab.getAttribute('data-tab')); return; }
      var q = e.target.closest('.py-q');
      if (q) {
        Array.prototype.forEach.call(document.querySelectorAll('.py-q'), function (x) { x.classList.remove('is-on'); });
        q.classList.add('is-on');
        var amt = q.getAttribute('data-amt');
        var el = $('counted');
        if (el) { el.value = amt === 'expect' ? U.money(S.exp ? S.exp.expected : 0) : U.money(Number(amt)); el.dataset.touched = '1'; }
        variance(); return;
      }
      var act = e.target.closest('[data-act]');
      if (act) {
        var a = act.getAttribute('data-act');
        if (a === 'lang') { lang = lang === 'ar' ? 'en' : 'ar'; U.applyDict(I18N, lang); render(); setTab(document.querySelector('.sh-pane.is-on').getAttribute('data-pane')); return; }
        if (a === 'theme') { var r = document.documentElement; r.setAttribute('data-theme', r.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); return; }
        if (a === 'back') { G.location.href = 'pos.html'; return; }
        if (a === 'close') { closeDay(); return; }
        if (a === 'printZ') { printZ(); return; }
        return;
      }
      var dock = e.target.closest('[data-dock]');
      if (dock) { if (dock.getAttribute('data-dock') === 'count') setTab('count'); else closeDay(); return; }
      var rp = e.target.closest('[data-replay]');
      if (rp) {
        rp.disabled = true;
        P.pending.replay(rp.getAttribute('data-replay')).then(function () { return load(); }, function (err) {
          rp.disabled = false; U.toast((err && (err.ar || err.message)) || t('serverDown'), 'bad');
        });
      }
    });
    var c = $('counted');
    if (c) c.addEventListener('input', function () { c.dataset.touched = '1'; variance(); renderChecks(); });
    var n = $('note');
    if (n) n.addEventListener('input', function () { renderChecks(); });
  }
  function renderChecks() {
    var rep = S.rep || {}, e = S.exp || {};
    var counted = isCounted();
    var countedRow = $('chkCounted');
    if (countedRow) { countedRow.classList.toggle('is-warn', !counted); setIc(countedRow, counted); }
    setText('chkCountedV', counted ? t('chkYes') : t('chkNo'));
    var varOk = counted && Math.abs(Number(e.expected || 0) - U.parseNum(($('counted') || {}).value)) < 0.01;
    var hasNote = String(($('note') || {}).value || '').trim() !== '';
    var reasonRow = $('chkReason');
    if (reasonRow) { reasonRow.classList.toggle('is-warn', !(varOk || hasNote)); setIc(reasonRow, varOk || hasNote); }
    setText('chkReasonV', (varOk || hasNote) ? t('chkYes') : t('chkNo'));
  }

  function start() {
    U.applyDict(I18N, 'ar');
    bind(); setTab('sum');
    U.gate().then(function (c) { S.ctx = c; return load(); }).catch(function (e) {
      if (e && e.code === 'NO_SESSION') return;
      U.banner($('eodMain'), '<b>' + U.esc(e && e.code === 'NETWORK' ? t('serverDown') : (e.ar || e.message)) + '</b>' +
        '<span class="p2-banner-a"><button type="button" class="p2-btn p2-btn-sm" data-act="reload">' + U.esc(t('retry')) + '</button></span>', 'bad');
    });
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-act="reload"]')) load().catch(function () {});
    });
    if (G.UnoBot) ['botA', 'botB', 'botC'].forEach(function (id) { var s = $(id); if (s) G.UnoBot.mount(s, { state: 'happy' }); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  G.Pos2Eod = { state: S, reload: load };
})(window);
