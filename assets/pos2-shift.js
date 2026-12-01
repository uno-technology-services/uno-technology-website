/* ==========================================================================
   UNO POS — pos2-shift.js  (M5)
   Shift open / close and drawer moves against the real backend.
   Reads: current shift, server-computed expected cash, drawer moves,
   payments of the shift, last closed shift, yesterday's branch totals.
   Writes: pos_shift_open, pos_shift_close, pos_cash_move — each with an
   idempotency key, so a retry after a cut replays instead of double-booking.
   Prints: opening slip and the shift report, built from the same numbers.
   ========================================================================== */
(function (G) {
  'use strict';
  var P = G.Pos2, U = G.Pos2UI;

  var I18N = {
    brand: ['أونو تكنولوجي', 'Uno Technology'],
    branch: ['الفرع الرئيسي', 'Main branch'],
    demo: ['محلي', 'Local'],
    screen: ['وردية الكاشير', 'Cashier shift'],
    tabOpen: ['فتح وردية', 'Open shift'],
    tabClose: ['إغلاق وردية', 'Close shift'],
    openTitle: ['العهدة الافتتاحية', 'Opening float'],
    step1: ['خطوة 1 من 2', 'Step 1 of 2'],
    cashier: ['الكاشير', 'Cashier'],
    terminal: ['الماكينة', 'Terminal'],
    started: ['بدأت', 'Started'],
    floatLabel: ['النقدية في الدرج عند الفتح', 'Cash in the drawer at open'],
    cur: ['ج.م', 'EGP'],
    noteLabel: ['ملاحظة (اختياري)', 'Note (optional)'],
    notePh: ['مثال: وردية صباحية، درج مُعاد تعبئته', 'e.g. morning shift, drawer refilled'],
    floatTotal: ['إجمالي العهدة', 'Opening float total'],
    openCta: ['فتح الوردية', 'Open shift'],
    printCta: ['طباعة إيصال الفتح', 'Print opening slip'],
    botName: ['مساعد أونو', 'Uno assistant'],
    botOpenTip: ['لا توجد وردية مفتوحة الآن. اكتب العهدة اللي في الدرج وافتح الوردية قبل أول فاتورة.', 'No shift is open. Enter the cash in the drawer and open the shift before the first sale.'],
    botOpenLive: ['الوردية مفتوحة الآن. عدّ الدرج وسجّل الفرق قبل الإغلاق.', 'The shift is open. Count the drawer and record any difference before closing.'],
    botCloseTip: ['الفرق صفر — الدرج مطابق للمتوقع.', 'Variance is zero: the drawer matches what was expected.'],
    botCountFirst: ['عدّ الدرج الأول وسجّل المعدود عشان يظهر الفرق.', 'Count the drawer first to see the variance.'],
    botVarBad: ['الفرق مش صفر — راجع الدرج أو اكتب سبب الفرق قبل الإغلاق.', 'Variance is not zero: recheck the drawer or note the reason before closing.'],
    statusNow: ['حالة الوردية', 'Shift status'],
    statusClosed: ['مغلقة', 'Closed'],
    statusOpen: ['مفتوحة', 'Open'],
    lastClose: ['آخر إغلاق', 'Last closed'],
    lastVar: ['الفرق', 'Variance'],
    lastBy: ['أغلقت بواسطة', 'Closed by'],
    yesterday: ['أمس في الفرع', 'Yesterday at the branch'],
    ySales: ['المبيعات', 'Sales'],
    yInv: ['الفواتير', 'Invoices'],
    yCash: ['نقدي', 'Cash'],
    yCard: ['شبكة', 'Card'],
    yRef: ['مرتجعات', 'Refunds'],
    closeTitle: ['ملخص الوردية', 'Shift summary'],
    live: ['مفتوحة الآن', 'Open now'],
    salesTotal: ['إجمالي المبيعات', 'Total sales'],
    invWord: ['فاتورة', 'invoices'],
    mCash: ['نقدي', 'Cash'],
    mCard: ['شبكة', 'Card'],
    mWallet: ['محفظة', 'Wallet'],
    mRef: ['مرتجعات', 'Refunds'],
    countTitle: ['النقدية المعدودة', 'Counted cash'],
    expected: ['المتوقع في الدرج', 'Expected in drawer'],
    counted: ['المعدود', 'Counted'],
    diff: ['الفرق', 'Difference'],
    den: ['الفئة', 'Denomination'],
    qty: ['العدد', 'Count'],
    amount: ['المبلغ', 'Amount'],
    denTotal: ['الإجمالي', 'Total'],
    handTitle: ['التسليم', 'Handover'],
    nextLabel: ['الكاشير التالي', 'Next cashier'],
    closeNoteLabel: ['ملاحظة الإغلاق', 'Closing note'],
    closeNotePh: ['مثال: فرق 0.06 من التقريب، تمت تسويته', 'e.g. 0.06 rounding difference, settled'],
    closeCta: ['إغلاق الوردية', 'Close shift'],
    reportCta: ['طباعة تقرير الوردية', 'Print shift report'],
    drawerTitle: ['حركة الدرج', 'Drawer movement'],
    openFloat: ['عهدة افتتاحية', 'Opening float'],
    cashSales: ['مبيعات نقدية', 'Cash sales'],
    cashRef: ['مرتجعات نقدية', 'Cash refunds'],
    paidOut: ['مدفوعات من الدرج', 'Paid out of the drawer'],
    dur: ['—', '—'],
    cashierName: ['—', '—'],
    cashierInit: ['', ''],
    lastByName: ['—', '—'],
    next1: ['بدون تسليم', 'No handover'],
    next2: ['—', '—'],
    dockOpenLbl: ['العهدة', 'Float'],
    dockCloseLbl: ['وردية مفتوحة', 'Shift open'],
    dockLabel: ['وردية مفتوحة', 'Shift open'],
    dockCta: ['إغلاق الوردية', 'Close shift'],
    none: ['— بدون تسليم —', '— no handover —'],
    /* new keys for the wired screen */
    openBanner: ['لديك وردية مفتوحة. أغلقها من تبويب «إغلاق وردية» قبل فتح واحدة جديدة.', 'You already have a shift open. Close it from the "Close shift" tab before opening a new one.'],
    noShift: ['لا توجد وردية مفتوحة على حسابك. افتح وردية أولًا.', 'No shift is open on your account. Open a shift first.'],
    openedOk: ['تم فتح الوردية', 'Shift opened'],
    closedOk: ['تم إغلاق الوردية. الفرق: ', 'Shift closed. Variance: '],
    needNote: ['الفرق كبير — لازم ملاحظة قبل الإغلاق.', 'Large variance: a note is required before closing.'],
    noteRequired: ['اكتب سبب الفرق', 'Write the reason for the difference'],
    movesTitle: ['حركة الدرج', 'Drawer movement'],
    addMove: ['إضافة حركة', 'Add move'],
    payIn: ['إيداع نقدي', 'Cash in'],
    payOut: ['صرف من الدرج', 'Pay out'],
    expense: ['مصروف', 'Expense'],
    safeDrop: ['توريد للخزنة', 'Safe drop'],
    moveAmount: ['المبلغ', 'Amount'],
    moveReason: ['السبب', 'Reason'],
    moveNote: ['تفاصيل (اختياري)', 'Details (optional)'],
    rDelivery: ['توصيل', 'Delivery'],
    rChange: ['فكة', 'Change'],
    rPurchase: ['مشتريات', 'Purchases'],
    rOps: ['مصروف تشغيل', 'Running cost'],
    rSafe: ['توريد للخزنة', 'Safe drop'],
    rOther: ['أخرى', 'Other'],
    moveOk: ['تم تسجيل الحركة — إيصال رقم ', 'Move recorded — voucher '],
    noMoves: ['لا توجد حركات على الدرج في هذه الوردية', 'No drawer moves on this shift'],
    openShiftFirst: ['افتح وردية قبل أي حركة على الدرج', 'Open a shift before any drawer move'],
    serverDown: ['تعذر الوصول للخادم. تحقق من الشبكة وأعد المحاولة.', 'Could not reach the server. Check the network and try again.'],
    pendingWrite: ['لم يتأكد الحفظ. أعد المحاولة بنفس الرقم ولن يتكرر القيد.', 'The save is not confirmed. Retry with the same key and nothing will be recorded twice.'],
    retry: ['إعادة المحاولة', 'Retry'],
    loading: ['جارٍ تحميل الوردية…', 'Loading the shift…'],
    emptyCount: ['أدخل المبلغ المعدود', 'Enter the counted amount'],
    countWait: ['مستني العد', 'Awaiting count'],
    closedCard: ['الوردية مغلقة', 'Shift closed'],
    closedAt: ['أُغلقت', 'Closed'],
    countedLbl: ['المعدود', 'Counted'],
    printZ: ['طباعة تقرير Z', 'Print Z report'],
    devSeq: ['رقم الوردية', 'Shift label'],
    movesCount: ['حركات', 'moves'],
    lastShiftNone: ['لا يوجد إغلاق سابق', 'No previous close'],
    varianceChipOk: ['مطابق', 'Matches'],
    varianceChipBad: ['فرق', 'Variance'],
    handNote: ['التسليم للكاشير التالي يتم على الدرج المعدود بعد الإغلاق.', 'Handover to the next cashier happens on the counted drawer after closing.'],
    printing: ['جارٍ إرسال الطباعة…', 'Sending to the printer…'],
    printFail: ['الطباعة غير متاحة على هذا الجهاز', 'Printing is not available on this device']
  };
  function t(k) { var p = I18N[k]; return p ? p[lang === 'ar' ? 0 : 1] : k; }
  var lang = 'ar';
  function $(id) { return document.getElementById(id); }
  function cur() { return t('cur'); }

  var S = { ctx: null, shift: null, exp: null, moves: [], pays: [], rets: [], last: null, yday: null, closed: null, loading: false };
  /* notes and coins a Cairo drawer actually holds. The 50 and 25 piaster coins were missing, so a cashier
     counting a float with change in the till could not enter them and the opening total came out short. */
  var DENOMS = [200, 100, 50, 20, 10, 5, 1, 0.5, 0.25];

  /* ------------------------------------------------------------- rendering */
  function setText(id, v) { var el = $(id); if (el) el.textContent = v; }
  function setMoney(id, v, withCur) {
    var el = $(id);
    if (!el) return;
    el.innerHTML = U.money(v) + (withCur === false ? '' : ' <i>' + U.esc(cur()) + '</i>');
  }
  function modeChip() {
    var el = $('modeChip');
    if (!el) return;
    el.textContent = P.isLocal() ? t('demo') : 'live';
    el.hidden = false;
  }

  function renderOpen() {
    var c = S.ctx || {};
    var name = String(c.email || '').split('@')[0] || '—';
    setText('cashierName', name);
    setText('cashierInit', name.charAt(0).toUpperCase());
    setText('termLabel', String(P._internal.store.get('uno_pos_device') || 'POS-01'));
    setText('startedAt', S.shift ? U.time(S.shift.opened_at) : '—');
    var open = !!S.shift;
    if (open) {
      U.banner($('openPane'), '<b>' + U.esc(t('openBanner')) + '</b>');
      var fi = $('floatIn'); if (fi) fi.disabled = true;
      var oc = $('openCta'); if (oc) { oc.disabled = true; oc.textContent = t('statusOpen'); }
    } else {
      U.banner($('openPane'), '');
      var f2 = $('floatIn'); if (f2) f2.disabled = false;
      var oc2 = $('openCta'); if (oc2) { oc2.disabled = false; oc2.textContent = t('openCta'); }
    }
    var lbl = S.last ? U.date(S.last.closed_at) + ' · ' + U.time(S.last.closed_at) : t('lastShiftNone');
    setText('stLastClose', lbl);
    setText('stStatus', open ? t('statusOpen') : t('statusClosed'));
    var st = $('stStatus'); if (st) st.className = 'sh-status-v' + (open ? ' sh-ok' : '');
    if (S.last) {
      setText('stLastVar', U.money(S.last.diff || 0));
      setText('stLastBy', (S.last.opened_by && S.ctx && S.last.opened_by === S.ctx.uid) ? (String(S.ctx.email).split('@')[0]) : '—');
      var lv = $('stLastVar'); if (lv) lv.className = 'num ' + (Math.abs(Number(S.last.diff || 0)) < 0.01 ? 'sh-ok' : 'sh-bad');
    } else {
      setText('stLastVar', '—'); setText('stLastBy', '—');
    }
    var y = S.yday || {};
    setMoney('ySales', y.net || 0, false);
    setText('yInv', String(y.count || 0));
    setMoney('yCash', (y.mix && y.mix.cash) || 0, false);
    setMoney('yCard', (y.mix && y.mix.card) || 0, false);
    setMoney('yRef', '−' + U.money(y.returns || 0), false);
    /* the opening float starts from what the drawer held at the last close */
    var fi2 = $('floatIn');
    if (fi2 && !fi2.dataset.touched && !S.shift) {
      fi2.value = U.money(S.last && S.last.counted_cash != null ? S.last.counted_cash : 0);
    }
    floatOut();
    botTexts();
  }

  function botTexts() {
    if (S.shift) {
      setText('botOpenTip', t('botOpenLive'));
      setText('botCloseTip', t('botCloseTip'));
    } else {
      setText('botOpenTip', t('botOpenTip'));
    }
  }

  function renderClose() {
    var exp = S.exp || {};
    var pays = S.pays || [];
    var mix = {};
    pays.forEach(function (p) { mix[p.method] = Math.round(((mix[p.method] || 0) + Number(p.amount || 0)) * 100) / 100; });
    var sales = Number(exp.other_sales || 0) + Number(exp.cash_sales || 0);
    setText('liveChip', S.shift ? t('live') : t('statusClosed'));
    var lc = $('liveChip'); if (lc) lc.className = 'sh-chip' + (S.shift ? ' sh-chip-on' : '');
    setMoney('sumSales', sales);
    setText('sumCount', String(exp.sales_count || 0));
    setText('sumDur', S.shift ? U.durAr(P.shift.duration(S.shift), lang) : '—');
    setMoney('mCashV', Number(exp.cash_sales || 0), false);
    setMoney('mCardV', mix.card || 0, false);
    setMoney('mWalletV', (mix.wallet || 0) + (mix.transfer || 0) + (mix.other || 0), false);
    setMoney('mRefV', '−' + U.money(exp.cash_refunds || 0), false);
    setMoney('drOpen', Number(exp.opening || 0), false);
    setMoney('drCash', '+' + U.money(Number(exp.cash_sales || 0)), false);
    setMoney('drRef', '−' + U.money(Number(exp.cash_refunds || 0)), false);
    setMoney('drOut', '−' + U.money(Number(exp.pay_out || 0)), false);
    setMoney('drIn', '+' + U.money(Number(exp.pay_in || 0)), false);
    setMoney('drExpect', Number(exp.expected || 0), false);
    setMoney('expectV', Number(exp.expected || 0));
    setMoney('dockAmt', S.shift ? Number(exp.expected || 0) : 0);
    renderMoves();
    recount(true);
  }

  function moveLabel(type) {
    return { pay_in: t('payIn'), pay_out: t('payOut'), expense: t('expense'), safe_drop: t('safeDrop') }[type] || type;
  }
  function renderMoves() {
    var host = $('moveList');
    if (!host) return;
    if (!S.moves.length) {
      host.innerHTML = '<p class="p2-note">' + U.esc(t('noMoves')) + '</p>';
      return;
    }
    host.innerHTML = S.moves.map(function (m) {
      var sign = m.type === 'pay_in' ? '+' : '−';
      return '<div class="sh-kv"><span>' + U.esc(moveLabel(m.type)) + ' · <span class="num">' + U.esc(m.voucher_no || '') + '</span><br>' +
        '<i class="p2-note">' + U.esc(m.reason || '') + ' · ' + U.time(m.created_at) + '</i></span>' +
        '<b class="num">' + sign + U.money(m.amount) + '</b></div>';
    }).join('');
    setText('movesCount', String(S.moves.length));
  }

  function buildDenoms() {
    var body = $('denBody');
    if (!body) return;
    body.innerHTML = DENOMS.map(function (d) {
      return '<tr><td class="num">' + (d < 1 ? d.toFixed(2) : d) + '</td>' +
        '<td><input class="sh-in num p2-den" data-den="' + d + '" type="text" inputmode="numeric" value="0" aria-label="' + d + '"></td>' +
        '<td class="num" data-denout="' + d + '">0.00</td></tr>';
    }).join('');
    Array.prototype.forEach.call(body.querySelectorAll('.p2-den'), function (inp) {
      inp.addEventListener('input', function () {
        var d = Number(inp.getAttribute('data-den'));
        var n = Math.max(0, Math.round(U.parseNum(inp.value)));
        var out = body.querySelector('[data-denout="' + d + '"]');
        if (out) out.textContent = U.money(n * d);
        var total = 0;
        Array.prototype.forEach.call(body.querySelectorAll('.p2-den'), function (x) {
          total += Math.max(0, Math.round(U.parseNum(x.value))) * Number(x.getAttribute('data-den'));
        });
        var ci = $('countIn');
        if (ci) { ci.value = U.money(total); ci.dataset.touched = '1'; }
        setMoney('denTotal', total, false);
        recount();
      });
    });
    setMoney('denTotal', 0, false);
  }

  function recount(silent) {
    var exp = S.exp ? Number(S.exp.expected || 0) : 0;
    var ci = $('countIn');
    var raw = ci ? ci.value : '';
    var v = U.parseNum(raw);
    /* nothing counted yet is not a shortage: show a neutral dash, not a red variance */
    if (!String(raw).trim()) {
      var co = $('countedOut'); if (co) { co.textContent = '\u2014'; co.className = 'num'; }
      var d0 = $('diffOut'); if (d0) { d0.textContent = '\u2014'; d0.className = 'num'; }
      var c0 = $('varChip'); if (c0) { c0.textContent = t('countWait'); c0.className = 'sh-chip'; }
      var h0 = $('noteHint'); if (h0) { h0.textContent = t('emptyCount'); h0.className = 'p2-note'; }
      setText('botCloseTip', t('botCountFirst'));
      if (!silent) U.busy($('closeCta'), false);
      return { counted: 0, diff: 0, needNote: false, empty: true };
    }
    var d = Math.round((v - exp) * 100) / 100;
    setMoney('countedOut', v, false);
    setMoney('diffOut', (d > 0 ? '+' : '') + U.money(d), false);
    var dif = $('diffOut');
    if (dif) dif.className = 'num ' + (Math.abs(d) < 0.01 ? 'sh-ok' : 'sh-bad');
    var chip = $('varChip');
    if (chip) {
      chip.textContent = Math.abs(d) < 0.01 ? t('varianceChipOk') : t('varianceChipBad');
      chip.className = 'sh-chip ' + (Math.abs(d) < 0.01 ? 'sh-chip-ok' : 'sh-chip-bad');
    }
    setText('botCloseTip', t(Math.abs(d) < 0.01 ? 'botCloseTip' : 'botVarBad'));
    var big = Math.abs(d) > Math.max(200, 0.2 * exp);
    var hint = $('noteHint');
    if (hint) {
      hint.textContent = big ? t('needNote') : '';
      hint.className = 'p2-note' + (big ? ' is-bad' : '');
    }
    if (!silent) U.busy($('closeCta'), false);
    return { counted: v, diff: d, needNote: big, empty: !String(raw).trim() };
  }

  function floatOut() {
    var fi = $('floatIn');
    var v = fi ? U.parseNum(fi.value) : 0;
    setMoney('floatOut', v);
  }

  /* -------------------------------------------------------------- loading */
  function load() {
    var y = new Date(); y.setDate(y.getDate() - 1);
    var ymd = P.day.ymd(y);
    return Promise.all([
      P.shift.current(),
      P.shift.lastClosed().catch(function () { return null; }),
      P.day.report(ymd).catch(function () { return null; })
    ]).then(function (r) {
      S.shift = r[0]; S.last = r[1]; S.yday = r[2];
      if (!S.shift) { S.exp = null; S.moves = []; S.pays = []; return null; }
      return Promise.all([
        P.shift.expected(S.shift.id),
        P.shift.moves(S.shift.id).catch(function () { return []; }),
        P.shift.payments(S.shift.id).catch(function () { return []; }),
        P.shift.returns(S.shift.id).catch(function () { return []; })
      ]).then(function (x) {
        S.exp = x[0] || {}; S.moves = x[1] || []; S.pays = x[2] || []; S.rets = x[3] || [];
      });
    }).then(function () {
      /* land on the tab that matches the drawer: an open shift goes straight to
         its summary, a closed drawer goes to the opening form */
      renderOpen(); renderClose();
      /* until the cashier picks a tab, show the one that matches the drawer */
      setTab(tabPicked ? currentTab : (S.shift ? 'close' : 'open'), true);
      U.banner($('closePane'), '');
    });
  }
  function fail(e) {
    var msg = e && (e.ar || e.message) || '';
    if (e && e.code === 'NO_SESSION') return;
    U.banner($('shMain'), '<b>' + U.esc(e && e.code === 'NETWORK' ? t('serverDown') : msg) + '</b>' +
      '<span class="p2-banner-a"><button type="button" class="p2-btn p2-btn-sm" data-retry="1">' + U.esc(t('retry')) + '</button></span>', 'bad');
  }

  /* ---------------------------------------------------------------- actions */
  function openShift() {
    if (S.shift) { U.toast(t('openBanner'), 'warn'); return; }
    var cash = U.parseNum($('floatIn').value);
    var note = ($('openNote') || {}).value || '';
    if (!(cash >= 0)) { U.toast(t('emptyCount'), 'bad'); return; }
    U.busy($('openCta'), true);
    P.shift.open({ cash: cash, note: note }).then(function (r) {
      U.toast(t('openedOk') + ' · ' + U.time(new Date().toISOString()), 'ok');
      U.busy($('openCta'), false);
      return load().then(function () { setTab('close'); });
    }).catch(function (e) {
      U.busy($('openCta'), false);
      if (e && e.pending) {
        U.banner($('openPane'), '<b>' + U.esc(t('pendingWrite')) + '</b><span class="p2-banner-a">' +
          '<button type="button" class="p2-btn p2-btn-sm" data-replay="' + U.esc(e.idem) + '">' + U.esc(t('retry')) + '</button></span>', 'warn');
        return;
      }
      U.toast((e && (e.ar || e.message)) || t('serverDown'), 'bad');
    });
  }

  function closeShift() {
    if (!S.shift) { U.toast(t('noShift'), 'warn'); return; }
    var r = recount();
    if (r.empty) { U.toast(t('emptyCount'), 'bad'); $('countIn').focus(); return; }
    var note = (($('closeNote') || {}).value || '').trim();
    var go = function (n) {
      U.busy($('closeCta'), true);
      return P.shift.close({ counted: r.counted, note: n }).then(function (res) {
        U.busy($('closeCta'), false);
        U.toast(t('closedOk') + U.money(res.diff) + ' ' + cur(), Math.abs(Number(res.diff)) < 0.01 ? 'ok' : 'warn');
        S.closed = res;
        return load().then(function () { renderClosed(res); });
      }).catch(function (e) {
        U.busy($('closeCta'), false);
        if (e && e.pending) {
          U.banner($('closePane'), '<b>' + U.esc(t('pendingWrite')) + '</b><span class="p2-banner-a">' +
            '<button type="button" class="p2-btn p2-btn-sm" data-replay="' + U.esc(e.idem) + '">' + U.esc(t('retry')) + '</button></span>', 'warn');
          return;
        }
        U.toast((e && (e.ar || e.message)) || t('serverDown'), 'bad');
      });
    };
    if (r.needNote && !note) {
      U.modal({
        title: t('needNote'), sub: U.money(r.counted) + ' / ' + U.money(S.exp ? S.exp.expected : 0),
        fields: [{ name: 'note', label: t('noteRequired'), value: '' }],
        validate: function (v) { return String(v.note || '').trim() ? null : t('noteRequired'); }
      }).then(function (v) { if (v) go(String(v.note).trim()); });
      return;
    }
    go(note);
  }

  function renderClosed(res) {
    if (!res) return;
    var html = '<div class="sh-kv"><span>' + U.esc(t('expected')) + '</span><b class="num">' + U.money(res.expected) + '</b></div>' +
      '<div class="sh-kv"><span>' + U.esc(t('countedLbl')) + '</span><b class="num">' + U.money(res.counted) + '</b></div>' +
      '<div class="sh-kv is-strong"><span>' + U.esc(t('diff')) + '</span><b class="num ' + (Math.abs(Number(res.diff)) < 0.01 ? 'sh-ok' : 'sh-bad') + '">' + U.money(res.diff) + '</b></div>';
    U.banner($('closePane'), '<b>' + U.esc(t('closedCard')) + ' · ' + U.esc(t('closedAt')) + ' ' + U.time(new Date().toISOString()) + '</b>' + html, 'ok');
    var ci = $('countIn'); if (ci) { ci.value = U.money(res.counted); }
    Array.prototype.forEach.call(document.querySelectorAll('.p2-den'), function (x) { x.value = '0'; });
    var cn = $('closeNote'); if (cn) cn.value = '';
  }

  function cashMove(type) {
    if (!S.shift) { U.toast(t('openShiftFirst'), 'warn'); return; }
    var reasons = [
      { value: t('rDelivery'), label: t('rDelivery') },
      { value: t('rChange'), label: t('rChange') },
      { value: t('rPurchase'), label: t('rPurchase') },
      { value: t('rOps'), label: t('rOps') },
      { value: t('rSafe'), label: t('rSafe') },
      { value: t('rOther'), label: t('rOther') }
    ];
    U.modal({
      title: moveLabel(type),
      sub: S.exp ? t('expected') + ': ' + U.money(S.exp.expected) : '',
      fields: [
        { name: 'amount', label: t('moveAmount') + ' (' + cur() + ')', value: '', numeric: true },
        { name: 'reason', label: t('moveReason'), type: 'select', options: reasons, value: reasons[0].value },
        { name: 'note', label: t('moveNote'), value: '' }
      ],
      validate: function (v) { return U.parseNum(v.amount) > 0 ? null : t('moveAmount'); },
      onSubmit: function (v) {
        return P.shift.cashMove({ type: type, amount: U.parseNum(v.amount), reason: v.reason, note: v.note }).then(function (r) {
          U.toast(t('moveOk') + (r.voucher || ''), 'ok');
          return load();
        });
      }
    });
  }

  /* ---------------------------------------------------------------- prints */
  function sheet(inner) { return '<div class="p-sheet"><div class="p-sheet-w">' + inner + '</div></div>'; }
  function companyHead(co) {
    co = co || {};
    return '<div class="p-c"><div class="p-h">' + U.esc(co.name_ar || 'أونو للخدمات التكنولوجية') + '</div>' +
      (co.phone ? '<div>' + U.esc(co.phone) + '</div>' : '') + '</div><div class="p-sep"></div>';
  }
  function printOpening() {
    var cash = U.parseNum(($('floatIn') || {}).value);
    P.docSettings().then(function (ds) {
      var body = sheet(companyHead(ds && ds.company) +
        '<div class="p-c p-h">' + U.esc(t('printCta')) + '</div>' +
        '<div class="p-t"><span>' + U.esc(t('cashier')) + '</span><b>' + U.esc(String((S.ctx || {}).email || '').split('@')[0]) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('terminal')) + '</span><b class="num">' + U.esc(String(P._internal.store.get('uno_pos_device') || 'POS-01')) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('started')) + '</span><b class="num">' + U.time(new Date().toISOString()) + '</b></div>' +
        '<div class="p-sep"></div>' +
        '<div class="p-t"><span>' + U.esc(t('floatTotal')) + '</span><b class="num p-big">' + U.money(S.shift ? S.shift.opening_cash : cash) + '</b></div>' +
        '<div class="p-sep"></div><div class="p-c p-mono">UNO POS</div>');
      U.print(t('printCta'), body, { width: '76mm' }).catch(function () { U.toast(t('printFail'), 'bad'); });
    });
  }
  function printReport() {
    if (!S.shift) { U.toast(t('noShift'), 'warn'); return; }
    P.docSettings().then(function (ds) {
      var e = S.exp || {};
      var body = sheet(companyHead(ds && ds.company) +
        '<div class="p-c p-h">' + U.esc(t('reportCta')) + '</div>' +
        '<div class="p-t"><span>' + U.esc(t('devSeq')) + '</span><b class="num">' + U.esc(P.shift.label(S.shift)) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('started')) + '</span><b class="num">' + U.time(S.shift.opened_at) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('cashier')) + '</span><b>' + U.esc(String((S.ctx || {}).email || '').split('@')[0]) + '</b></div>' +
        '<div class="p-sep"></div>' +
        '<div class="p-t"><span>' + U.esc(t('openFloat')) + '</span><b class="num">' + U.money(e.opening) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('cashSales')) + '</span><b class="num">+' + U.money(e.cash_sales) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('paidOut')) + '</span><b class="num">−' + U.money(e.pay_out) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('cashRef')) + '</span><b class="num">−' + U.money(e.cash_refunds) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('expected')) + '</span><b class="num p-big">' + U.money(e.expected) + '</b></div>' +
        '<div class="p-t"><span>' + U.esc(t('counted')) + '</span><b class="num">' + U.money(U.parseNum(($('countIn') || {}).value)) + '</b></div>' +
        '<div class="p-sep"></div>' +
        '<div class="p-t"><span>' + U.esc(t('invWord')) + '</span><b class="num">' + String(e.sales_count || 0) + '</b></div>' +
        '<div class="p-c p-mono">UNO POS</div>');
      U.print(t('reportCta'), body, { width: '76mm' }).catch(function () { U.toast(t('printFail'), 'bad'); });
    });
  }

  /* ------------------------------------------------------------------- tabs */
  var currentTab = 'open';
  var tabPicked = false;
  function setTab(name, quiet) {
    currentTab = name;
    Array.prototype.forEach.call(document.querySelectorAll('.sh-tab'), function (b) {
      var on = b.getAttribute('data-tab') === name;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.sh-pane'), function (p) {
      p.classList.toggle('is-on', p.getAttribute('data-pane') === name);
    });
    var lbl = $('dockLabel'), amt = $('dockAmt'), cta = $('dockCta');
    if (lbl) lbl.textContent = name === 'open' ? t('dockOpenLbl') : t('dockCloseLbl');
    if (amt) amt.innerHTML = U.money(name === 'open' ? U.parseNum(($('floatIn') || {}).value) : (S.exp ? S.exp.expected : 0)) + ' <i>' + U.esc(cur()) + '</i>';
    if (cta) {
      cta.textContent = name === 'open' ? t('openCta') : t('closeCta');
      cta.setAttribute('data-dock', name === 'open' ? 'open' : 'close');
    }
    if (!quiet) { try { G.history.replaceState(null, '', '#' + name); } catch (e) {} }
  }

  /* ------------------------------------------------------------------ bind */
  function bind() {
    document.addEventListener('click', function (e) {
      var tab = e.target.closest('[data-tab]');
      if (tab) { tabPicked = true; setTab(tab.getAttribute('data-tab')); return; }
      var fill = e.target.closest('[data-fill]');
      if (fill) {
        var v = Number(fill.getAttribute('data-fill'));
        var fi = $('floatIn'); if (fi) { fi.value = U.money(v); fi.dataset.touched = '1'; }
        floatOut(); return;
      }
      var act = e.target.closest('[data-act]');
      if (act) {
        var a = act.getAttribute('data-act');
        if (a === 'lang') { lang = lang === 'ar' ? 'en' : 'ar'; U.applyDict(I18N, lang); renderOpen(); renderClose(); setTab(currentTab, true); return; }
        if (a === 'theme') { var root = document.documentElement; root.setAttribute('data-theme', root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); return; }
        if (a === 'back') { G.location.href = 'pos.html'; return; }
        if (a === 'open') { openShift(); return; }
        if (a === 'close') { closeShift(); return; }
        if (a === 'printOpen') { printOpening(); return; }
        if (a === 'printReport') { printReport(); return; }
        if (a === 'move') { cashMove(act.getAttribute('data-type')); return; }
        return;
      }
      var dock = e.target.closest('[data-dock]');
      if (dock) { if (dock.getAttribute('data-dock') === 'open') openShift(); else closeShift(); return; }
      var rp = e.target.closest('[data-replay]');
      if (rp) {
        var idem = rp.getAttribute('data-replay');
        rp.disabled = true;
        P.pending.replay(idem).then(function () { return load(); }, function (err) { rp.disabled = false; U.toast((err && (err.ar || err.message)) || t('serverDown'), 'bad'); });
        return;
      }
      var rt = e.target.closest('[data-retry]');
      if (rt) { load().catch(fail); }
    });
    var fi = $('floatIn');
    if (fi) fi.addEventListener('input', function () { fi.dataset.touched = '1'; floatOut(); setTab(currentTab, true); });
    var ci = $('countIn');
    if (ci) ci.addEventListener('input', function () { ci.dataset.touched = '1'; recount(); });
    var cn = $('closeNote');
    if (cn) cn.addEventListener('input', function () { recount(true); });
  }

  function start() {
    buildDenoms(); bind(); modeChip();
    U.applyDict(I18N, 'ar');
    var hash = String(G.location.hash || '').replace('#', '');
    if (hash === 'close' || hash === 'open') { currentTab = hash; tabPicked = true; }
    setTab(currentTab, true);
    U.gate().then(function (c) { S.ctx = c; return load(); }).catch(fail);
    if (G.UnoBot) ['botOpen', 'botClose'].forEach(function (id) { var s = $(id); if (s) G.UnoBot.mount(s, { state: 'happy' }); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  G.Pos2Shift = { reload: load, state: S };
})(window);
