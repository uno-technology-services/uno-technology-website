/* ==========================================================================
   UNO POS — pos2-price.js  (M5)
   Price check against the real branch catalogue: barcode, weighing-scale
   barcode, product name or id. Price, unit, stock and whether the item is
   sold by weight all come from the server (products, core_stock_levels,
   core_item_settings). "Add to sale" appends the item to the documented
   "uno_pos_pay" cart handoff; "print label" prints a real barcode label
   through assets/uno-barcode.js.
   ========================================================================== */
(function (G) {
  'use strict';
  var P = G.Pos2, U = G.Pos2UI;

  var I18N = {
    brand: ['أونو تكنولوجي', 'Uno Technology'],
    branch: ['الفرع الرئيسي', 'Main branch'],
    demo: ['محلي', 'Local'],
    screen: ['فحص السعر', 'Price check'],
    searchPh: ['امسح الباركود أو اكتب اسم الصنف', 'Scan a barcode or type a product name'],
    searchHint: ['امسح الباركود، أو اكتب أول حروف اسم الصنف. الباركود الوزني يقرأ الوزن من الكود.', 'Scan the barcode or type the start of a product name. A weighing-scale barcode reads the weight from the code.'],
    clearCta: ['مسح', 'Clear'],
    priceLbl: ['السعر', 'Price'],
    cur: ['ج.م', 'EGP'],
    unitPiece: ['قطعة', 'Piece'],
    unitLbl: ['الوحدة', 'Unit'],
    taxLbl: ['الضريبة', 'Tax'],
    taxVal: ['حسب الإعدادات', 'per settings'],
    branchLbl: ['الفرع', 'Branch'],
    lastLbl: ['الحالة', 'Status'],
    inStock: ['قطعة متاحة', 'in stock'],
    lowStock: ['قطعة — قارب النفاد', 'left — running low'],
    outStock: ['غير متاح', 'Out of stock'],
    addCta: ['إضافة للبيع', 'Add to sale'],
    labelCta: ['طباعة ملصق', 'Print label'],
    emptyT: ['لا يوجد صنف بهذا الرقم', 'No product with that code'],
    emptyB: ['راجع الباركود أو ابحث بالاسم.', 'Check the barcode or search by name.'],
    recentT: ['آخر ما تم فحصه', 'Recently checked'],
    catT: ['الأصناف في هذا الفرع', 'Products in this branch'],
    demoChip: ['محلي', 'Local'],
    taxTitle: ['الضريبة', 'Tax'],
    draftChip: ['الخادم', 'Server'],
    taxBody: ['حالة الضريبة تُقرأ من إعدادات الشركة على مستوى الصنف، والشاشة لا تفترض نسبة.', 'The tax status comes from the company settings per product; this screen does not assume a rate.'],
    botName: ['مساعد أونو', 'Uno assistant'],
    botTip: ['الصنف متاح في الفرع.', 'The product is available in the branch.'],
    botOut: ['الصنف غير متاح. متقولش للعميل إنه متاح قبل ما تتأكد.', 'This product is out of stock. Do not tell the customer it is available before checking.'],
    botLow: ['المخزون قارب النفاد. راجع الرف قبل ما تبيع.', 'Stock is running low. Check the shelf before selling.'],
    addToast: ['أُضيف إلى الفاتورة', 'Added to the invoice'],
    labelToast: ['جارٍ إرسال الملصق للطباعة', 'Sending the label to the printer'],
    clearToast: ['تم تفريغ البحث', 'Search cleared'],
    weightWord: ['وزن', 'weight'],
    byWeight: ['يُباع بالوزن', 'sold by weight'],
    addFail: ['تعذرت الإضافة للفاتورة', 'Could not add to the invoice'],
    noPrint: ['الطباعة غير متاحة على هذا الجهاز', 'Printing is not available on this device'],
    serverDown: ['تعذر الوصول للخادم. تحقق من الشبكة وأعد المحاولة.', 'Could not reach the server. Check the network and try again.'],
    retry: ['إعادة المحاولة', 'Retry'],
    scaleRead: ['قراءة الميزان', 'scale read'],
    perKg: ['للكيلو', 'per kg'],
    perUnit: ['للقطعة', 'per piece'],
    codeLbl: ['الكود', 'Code'],
    stockLbl: ['المخزون', 'Stock'],
    none: ['—', '—'],
    itemsWord: ['صنف', 'products'],
    loading: ['جارٍ تحميل الكتالوج…', 'Loading the catalogue…']
  };
  function t(k) { var p = I18N[k]; return p ? p[lang === 'ar' ? 0 : 1] : k; }
  var lang = 'ar';
  function $(id) { return document.getElementById(id); }

  var S = { cat: null, cur: null, qty: 1, recent: [], scale: null };

  function setText(id, v) { var el = $(id); if (el) el.textContent = v; }

  function load() {
    return P.catalog().then(function (cat) {
      S.cat = cat;
      renderCat();
      renderRecent();
      var last = P._internal.store.get('uno_p2_lastprice');
      if (last) search(last); else renderResult(null);
    });
  }

  function renderCat() {
    var host = $('cat');
    if (!host || !S.cat) return;
    var rows = S.cat.items.slice(0, 60).map(function (p) {
      return '<button type="button" class="pr-row" data-id="' + U.esc(p.id) + '">' +
        '<span><span class="pr-row-n">' + U.esc(p.name_ar) + '</span><br><span class="pr-row-c num">' + U.esc(p.barcode || p.scale_code || p.id) + ' · ' + U.esc(p.category_ar || '') + '</span></span>' +
        '<span class="pr-row-p num">' + U.money(p.price) + '</span></button>';
    }).join('');
    host.innerHTML = rows || '<p class="p2-note">' + U.esc(t('none')) + '</p>';
    setText('catCount', String(S.cat.items.length));
  }

  function renderRecent() {
    var host = $('recent');
    if (!host) return;
    S.recent = [];
    try { S.recent = JSON.parse(P._internal.store.get('uno_p2_recent') || '[]'); } catch (e) { S.recent = []; }
    host.innerHTML = S.recent.length ? S.recent.slice(0, 6).map(function (r) {
      return '<div class="pr-rec" data-code="' + U.esc(r.code) + '"><span>' + U.esc(r.name) + '</span><b class="num">' + U.money(r.price) + '</b></div>';
    }).join('') : '<p class="p2-note">' + U.esc(t('none')) + '</p>';
  }
  function pushRecent(p) {
    var list = S.recent.filter(function (x) { return x.code !== (p.barcode || p.scale_code || p.id); });
    list.unshift({ code: p.barcode || p.scale_code || p.id, name: p.name_ar, price: p.price });
    S.recent = list.slice(0, 8);
    P._internal.store.set('uno_p2_recent', JSON.stringify(S.recent));
    renderRecent();
  }

  /* ------------------------------------------------------------------ search */
  function search(q) {
    q = String(q || '').trim();
    if (!q || !S.cat) { renderResult(null); return; }
    P._internal.store.set('uno_p2_lastprice', q);
    var scale = P.parseScale(q, S.cat);
    if (scale) {
      S.scale = scale; S.cur = scale.item; S.qty = scale.qty;
      renderResult(scale.item, scale.qty, true);
      return;
    }
    S.scale = null;
    var hits = P.lookup(S.cat, q);
    if (hits.length) { S.cur = hits[0]; S.qty = 1; renderResult(hits[0]); pushRecent(hits[0]); }
    else { S.cur = null; renderResult(null); }
  }

  function stockText(p) {
    var st = Number(p.stock || 0);
    if (st <= 0) return { txt: t('outStock'), cls: 'is-bad' };
    if (p.measured) {
      return { txt: U.qty(st, true) + ' ' + (p.unit_code || 'kg') + (st <= 2 ? ' · ' + t('lowStock') : ''), cls: st <= 2 ? 'is-warn' : 'is-ok' };
    }
    var n = Math.floor(st);
    return { txt: n + ' ' + t('inStock') + (n <= 3 ? ' · ' + t('lowStock') : ''), cls: n <= 3 ? 'is-warn' : 'is-ok' };
  }

  function renderResult(p, weight, fromScale) {
    var card = $('result'), empty = $('empty');
    if (!p) {
      if (card) card.hidden = true;
      if (empty) empty.hidden = false;
      setMoney('dockAmt', 0);
      setText('dockLabel', t('priceLbl'));
      setText('botTip', t('botTip'));
      return;
    }
    if (card) card.hidden = false;
    if (empty) empty.hidden = true;
    setText('pName', p.name_ar);
    setText('pCode', p.barcode || p.scale_code || p.id);
    setText('pUnit', p.measured ? t('perKg') : t('perUnit'));
    setText('pUnitV', p.measured ? (p.unit_code || 'kg') : t('unitPiece'));
    setText('pTaxV', t('taxVal'));
    setText('pBranchV', String(P._internal.store.get('uno_pos_device') || 'POS-01'));
    var st = stockText(p);
    var stEl = $('pStock');
    if (stEl) stEl.className = 'pr-stock ' + st.cls;
    setText('pStockT', st.txt);
    setText('pStatus', p.measured ? t('byWeight') : t('unitPiece'));
    var price = Number(p.price || 0);
    var shown = weight ? Math.round(price * weight * 100) / 100 : price;
    setMoney('pPrice', shown);
    setMoney('dockAmt', shown);
    setText('dockLabel', weight ? t('scaleRead') + ' · ' + U.qty(weight, true) + ' ' + (p.unit_code || 'kg') : t('priceLbl'));
    var addBtn = $('addCta');
    if (addBtn) addBtn.disabled = Number(p.stock || 0) <= 0;
    setText('botTip', Number(p.stock || 0) <= 0 ? t('botOut') : (Number(p.stock) <= 3 ? t('botLow') : t('botTip')));
    if (fromScale) U.toast(t('scaleRead') + ' · ' + U.qty(weight, true) + ' ' + (p.unit_code || 'kg'), 'ok');
  }
  function setMoney(id, v) { var el = $(id); if (el) el.innerHTML = U.money(v) + ' <i>' + U.esc(t('cur')) + '</i>'; }

  /* -------------------------------------------------------------- add to sale */
  function addToSale() {
    var p = S.cur;
    if (!p) return;
    var qty = S.scale ? S.scale.qty : 1;
    if (Number(p.stock || 0) < qty) { U.toast(t('botOut'), 'bad'); return; }
    var wh = S.cat && S.cat.warehouses && S.cat.warehouses[0] ? S.cat.warehouses[0].id : null;
    var cart = P.cart.read() || { lines: [], discount: 0 };
    var existing = cart.lines.filter(function (l) { return l.product_id === p.id && !p.measured; })[0];
    if (existing) existing.qty += qty;
    else cart.lines.push({ product_id: p.id, warehouse_id: wh, description: p.name_ar, qty: qty,
      unit_price: Number(p.price), discount: 0, measured: !!p.measured, unit: p.measured ? (p.unit_code || 'kg') : '' });
    P.cart.write(cart);
    var tot = P.cart.totals(cart);
    U.toast(t('addToast') + ' · ' + P.cart.read().lines.length + ' ' + t('itemsWord') + ' · ' + U.money(tot.estimate) + ' ' + t('cur'), 'ok');
  }

  /* ---------------------------------------------------------------- label */
  function printLabel() {
    var p = S.cur;
    if (!p) return;
    var code = p.barcode || p.scale_code || '';
    var bc = '';
    if (code && G.UnoBC) {
      bc = G.UnoBC.svg(/^\d{13}$/.test(code) ? 'ean13' : 'code128', code, { mod: 0.3, h: 11, human: true }) || '';
    }
    var price = S.scale ? Math.round(Number(p.price) * S.scale.qty * 100) / 100 : Number(p.price);
    var body = '<div class="p-sheet"><div class="p-sheet-w">' +
      '<div class="p-c" style="font-weight:700;font-size:1.05em">' + U.esc(p.name_ar) + '</div>' +
      (p.name_en ? '<div class="p-c" style="font-size:.9em">' + U.esc(p.name_en) + '</div>' : '') +
      '<div class="p-c p-big">' + U.money(price) + ' ' + U.esc(t('cur')) + (p.measured ? ' / ' + U.esc(p.unit_code || 'kg') : '') + '</div>' +
      (S.scale ? '<div class="p-c">' + U.esc(U.qty(S.scale.qty, true)) + ' ' + U.esc(p.unit_code || 'kg') + '</div>' : '') +
      (bc ? '<div class="p-svg p-c">' + bc + '</div>' : '<div class="p-c p-mono">' + U.esc(code || p.id) + '</div>') +
      '</div></div>';
    U.print(t('labelCta'), body, { width: '50mm', page: '50mm 30mm', margin: '2mm', font: '11px' })
      .then(function () { U.toast(t('labelToast'), 'ok'); })
      .catch(function () { U.toast(t('noPrint'), 'bad'); });
  }

  function bind() {
    var q = $('q');
    if (q) {
      var timer = null;
      q.addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(function () { search(q.value); }, 140);
      });
      q.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); search(q.value); }
      });
    }
    document.addEventListener('click', function (e) {
      var row = e.target.closest('.pr-row');
      if (row) {
        var p = (S.cat ? S.cat.items : []).filter(function (x) { return x.id === row.getAttribute('data-id'); })[0];
        if (p) { S.cur = p; S.scale = null; S.qty = 1; renderResult(p); pushRecent(p); }
        return;
      }
      var rec = e.target.closest('.pr-rec');
      if (rec) {
        var code = rec.getAttribute('data-code');
        if (q) q.value = code;
        search(code); return;
      }
      var act = e.target.closest('[data-act]');
      if (act) {
        var a = act.getAttribute('data-act');
        if (a === 'lang') { lang = lang === 'ar' ? 'en' : 'ar'; U.applyDict(I18N, lang); renderCat(); renderRecent(); renderResult(S.cur, S.scale ? S.scale.qty : null); return; }
        if (a === 'theme') { var r = document.documentElement; r.setAttribute('data-theme', r.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); return; }
        if (a === 'back') { G.location.href = 'pos.html'; return; }
        if (a === 'clear') { if (q) q.value = ''; S.scale = null; S.cur = null; P._internal.store.set('uno_p2_lastprice', ''); renderResult(null); U.toast(t('clearToast')); return; }
        if (a === 'add') { addToSale(); return; }
        if (a === 'label') { printLabel(); return; }
        return;
      }
    });
  }

  function start() {
    U.applyDict(I18N, 'ar');
    bind();
    U.gate().then(function () { return load(); }).catch(function (e) {
      if (e && e.code === 'NO_SESSION') return;
      U.banner($('pricePane'), '<b>' + U.esc(e && e.code === 'NETWORK' ? t('serverDown') : (e.ar || e.message)) + '</b>' +
        '<span class="p2-banner-a"><button type="button" class="p2-btn p2-btn-sm" data-act="reload">' + U.esc(t('retry')) + '</button></span>', 'bad');
    });
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-act="reload"]')) load().catch(function () {});
    });
    if (G.UnoBot) { var s = $('botA'); if (s) G.UnoBot.mount(s, { state: 'happy' }); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  G.Pos2Price = { state: S, search: search };
})(window);
