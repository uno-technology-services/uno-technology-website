/* ==========================================================================
   UNO — assist.js : the admin sub-assistant's screen controller
   --------------------------------------------------------------------------
   The manager types in his own words; the brain (assist-brain.js) turns that
   into a draft; this file shows the draft, and only the confirm button calls a
   write RPC. Nothing is written from a chat message alone.

   It talks to the same local/hosted server as the till through pos2-api.js, so
   the session, the config override (?api=… / ?local=1) and the error codes are
   the ones the rest of the system already uses.

   Every draft carries an idempotency key made once, when the card is drawn, so
   a double tap or a retry after a dropped connection returns the first answer
   instead of adding a second product or invoice.
   ========================================================================== */
(function (G) {
  'use strict';

  var B = G.UnoAssistBrain, P = G.Pos2;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var money = function (n) {
    var v = Number(n) || 0;
    return new Intl.NumberFormat('en-EG', { maximumFractionDigits: 2 }).format(v) + (S.lang === 'en' ? ' EGP' : ' ج.م');
  };
  var num = function (n) { return new Intl.NumberFormat('en-EG', { maximumFractionDigits: 2 }).format(Number(n) || 0); };
  var uid = function () {
    try { return G.crypto.randomUUID(); } catch (e) { return 'k-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10); }
  };

  var S = { thread: null, msgs: [], busy: false, company: null, lang: 'ar', theme: 'light', threads: [], acts: [] };

  /* ------------------------------------------------------------------ i18n
     Arabic is the working language of the shop, so it is the default and the
     English switch is for whoever shares the screen with an English reader. */
  function t(ar, en) { return S.lang === 'en' ? en : ar; }

  var CHIPS = [
    ['ضيف منتج كابل HDMI 2 متر سعر 150 و20 قطعة', 'Add a product with a price and a quantity'],
    ['بكام الأرز؟', 'How much is rice?'],
    ['اعمل عرض سعر لشركة النور: أرز 2، زيت 1', 'Make a quote for a customer'],
    ['فاتورة لأحمد محمود: أرز 2، زيت 1', 'Make an invoice'],
    ['خلي سعر الأرز 40', 'Change a price']
  ];

  /* --------------------------------------------------------------- helpers */
  function errText(e) {
    var m = (e && (e.ar || e.message)) || 'خطأ';
    return String(m).replace(/^[A-Z][A-Z0-9_]{2,}:\s*/, '');
  }
  function rpc(name, args) { return P.rpc(name, args || {}); }
  function money0(n) { return num(n); }

  function setTheme(next) {
    S.theme = next === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', S.theme);
    try { localStorage.setItem('uno_assist_theme', S.theme); } catch (e) {}
  }
  function setLang(next) {
    S.lang = next === 'en' ? 'en' : 'ar';
    document.documentElement.setAttribute('lang', S.lang);
    document.documentElement.setAttribute('dir', S.lang === 'en' ? 'ltr' : 'rtl');
    try { localStorage.setItem('uno_assist_lang', S.lang); } catch (e) {}
    $('#asTitle').textContent = t('مساعد أونو', 'Uno assistant');
    $('#asSub').textContent = t('مساعد الإدارة: بيضيف منتجات وأسعار ويعمل عروض وفواتير', 'Admin assistant: adds products and prices, makes quotes and invoices');
    $('#asNew').textContent = t('محادثة جديدة', 'New chat');
    $('#asLang').textContent = S.lang === 'en' ? 'ع' : 'EN';
    $('#asIn').placeholder = t('اكتب طلبك… مثال: ضيف منتج كابل HDMI 2 متر سعر 150 و20 قطعة', 'Type your request… e.g. add product HDMI cable 2m price 150 qty 20');
    $('#asBotTip').textContent = t('أنا مساعدك جوه النظام. اكتب طلبك بالعامية وأنا أجهّز المسودة، ومش بنفّذ حاجة غير لما توافق.', 'I work inside the system. Write it in your own words and I prepare the draft; nothing is saved until you confirm.');
    renderChips();
    renderAll();
  }
  function renderChips() {
    $('#asChips').innerHTML = CHIPS.map(function (c) {
      return '<button type="button" class="as-chipb" data-fill="' + esc(c[0]) + '">' + esc(S.lang === 'en' ? c[1] : c[0]) + '</button>';
    }).join('');
  }

  /* ------------------------------------------------------------------- data */
  async function addMsg(role, text, card) {
    var r = await rpc('assist_msg_add', { thread: S.thread, role: role, text: text || '', card: card || null });
    S.msgs.push({ id: r.id, role: role, text: text || '', card: card || null, created_at: new Date().toISOString() });
    renderAll();
    return r.id;
  }
  async function patchCard(mid, card) {
    try { await rpc('assist_msg_patch', { id: mid, card: card }); } catch (e) {}
    var m = S.msgs.filter(function (x) { return x.id === mid; })[0];
    if (m) m.card = card;
  }
  async function loadMsgs() {
    S.msgs = await rpc('assist_msgs', { thread: S.thread });
  }
  async function loadThreads() {
    S.threads = await rpc('assist_threads').catch(function () { return []; });
    renderThreads();
  }
  async function newThread() {
    var r = await rpc('assist_thread_create', { title: '' });
    S.thread = r.id;
    S.msgs = [];
    await loadThreads();
  }
  async function refreshActs() {
    S.acts = await rpc('assist_actions', { limit: 12 }).catch(function () { return []; });
    renderActs();
  }

  /* --------------------------------------------------------------- rendering */
  function renderAll() { renderMsgs(); }

  function renderMsgs() {
    var w = $('#asWrap');
    w.innerHTML = S.msgs.map(function (m) { return turn(m); }).join('');
    var box = $('#asMsgs');
    box.scrollTop = box.scrollHeight;
  }

  function turn(m) {
    if (m.role === 'user') {
      return '<div class="as-turn user"><div class="as-bub">' + esc(m.text) + '</div></div>';
    }
    var body = m.text ? '<div class="as-bub">' + esc(m.text) + '</div>' : '';
    var card = m.card ? cardHtml(m) : '';
    return '<div class="as-turn bot"><div class="as-face"><img src="assets/uno-bot-thumbs.webp" alt=""></div>' +
      '<div style="min-width:0;flex:1;display:flex;flex-direction:column;gap:10px">' + body + card + '</div></div>';
  }

  function cardHtml(m) {
    var c = m.card || {};
    var done = c.status === 'done' || c.status === 'cancelled';
    if (c.type === 'products') return productsCard(m, c, done);
    if (c.type === 'price') return priceCard(m, c, done);
    if (c.type === 'doc') return docCard(m, c, done);
    if (c.type === 'result') return resultCard(m, c);
    if (c.type === 'list') return listCard(c);
    return '';
  }

  function cardHead(title, tag, count) {
    return '<div class="as-card-h"><b>' + esc(title) + '</b><span class="as-tag">' + esc(tag) + '</span>' +
      '<span class="as-count">' + esc(count) + '</span></div>';
  }

  function warnBox(list) {
    if (!list || !list.length) return '';
    return '<div style="margin-top:8px;font-size:12.5px;color:var(--uno-warn-ink,#A35A05);background:var(--uno-warn-soft,#FEF3E2);border-radius:10px;padding:8px 10px">' +
      list.map(function (w) { return '· ' + esc(w); }).join('<br>') + '</div>';
  }

  function productsCard(m, c, done) {
    var dis = done ? ' disabled' : '';
    var rows = (c.items || []).map(function (it, i) {
      return '<tr data-row="' + i + '">' +
        '<td class="c-item"><label><span class="lbl">' + esc(t('المنتج', 'Product')) + '</span>' +
          '<input class="as-in" data-k="name" value="' + esc(it.name) + '" aria-label="' + esc(t('المنتج', 'Product')) + '"' + dis + '></label>' +
          (it.exists ? '<div style="font-size:11px;color:var(--uno-warn-ink,#A35A05);margin-top:2px">' + esc(t('موجود بالفعل في الكتالوج', 'Already in the catalogue')) + '</div>' : '') + '</td>' +
        '<td class="c-row">' +
          '<label><span class="lbl">' + esc(t('السعر', 'Price')) + '</span><input class="as-in num" data-k="price" inputmode="decimal" value="' + (it.price == null ? '' : it.price) + '" aria-label="' + esc(t('السعر', 'Price')) + '"' + dis + '></label>' +
          '<label><span class="lbl">' + esc(t('الكمية', 'Qty')) + '</span><input class="as-in num" data-k="qty" inputmode="decimal" value="' + (it.qty == null ? '' : it.qty) + '" aria-label="' + esc(t('الكمية', 'Quantity')) + '"' + dis + '></label>' +
          '<label><span class="lbl">' + esc(t('الوحدة', 'Unit')) + '</span><select class="as-in" data-k="unit" aria-label="' + esc(t('الوحدة', 'Unit')) + '"' + dis + '>' +
            ['unit', 'weight', 'volume', 'length'].map(function (u) {
              return '<option value="' + u + '"' + ((it.unit || 'unit') === u ? ' selected' : '') + '>' +
                esc(t({ unit: 'بالقطعة', weight: 'بالكيلو', volume: 'باللتر', length: 'بالمتر' }[u], { unit: 'piece', weight: 'kg', volume: 'litre', length: 'metre' }[u])) + '</option>';
            }).join('') + '</select></label>' +
        '</td>' +
        '<td class="c-item"><label><span class="lbl">' + esc(t('التصنيف', 'Category')) + '</span>' +
          '<input class="as-in" data-k="category" value="' + esc(it.category || '') + '" aria-label="' + esc(t('التصنيف', 'Category')) + '"' + dis + '></label></td>' +
        '</tr>';
    }).join('');
    return '<div class="as-card' + (done ? ' done' : '') + '" data-mid="' + m.id + '" data-type="products">' +
      cardHead(t('مسودة إضافة منتجات', 'Product draft'), t('منتجات', 'Products'), (c.items || []).length + t(' صنف', ' items')) +
      '<div class="as-card-b"><div style="overflow-x:auto"><table class="as-table"><thead><tr>' +
        '<th>' + esc(t('المنتج', 'Product')) + '</th><th>' + esc(t('السعر والكمية', 'Price and qty')) + '</th><th>' + esc(t('التصنيف', 'Category')) + '</th>' +
        '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
        warnBox(c.warnings) + '</div>' +
      '<div class="as-card-f"><button class="as-btn" type="button" data-act="products-apply">' +
        esc(t('أضف ' + (c.items || []).length + ' منتج', 'Add ' + (c.items || []).length + ' product(s)')) +
        '</button><button class="as-btn ghost" type="button" data-act="cancel">' + esc(t('إلغاء', 'Cancel')) + '</button></div></div>';
  }

  function priceCard(m, c, done) {
    var rows = (c.items || []).map(function (it, i) {
      return '<tr data-row="' + i + '">' +
        '<td>' + esc(it.name) + (it.product_id ? '' : ' <small style="color:var(--uno-warn-ink,#A35A05)">' + esc(t('مش متأكد من الصنف', 'product not matched')) + '</small>') + '</td>' +
        '<td class="as-num">' + money(it.from) + '</td>' +
        '<td><input class="as-in num" data-k="price" inputmode="decimal" value="' + it.to + '" aria-label="' + esc(t('السعر الجديد', 'New price')) + '"></td>' +
        '</tr>';
    }).join('');
    return '<div class="as-card' + (done ? ' done' : '') + '" data-mid="' + m.id + '" data-type="price">' +
      cardHead(t('مسودة تعديل أسعار', 'Price change'), t('أسعار', 'Prices'), (c.items || []).length + t(' صنف', ' items')) +
      '<div class="as-card-b"><div style="overflow-x:auto"><table class="as-table"><thead><tr>' +
        '<th>' + esc(t('الصنف', 'Product')) + '</th><th>' + esc(t('السعر الحالي', 'Now')) + '</th><th>' + esc(t('الجديد', 'New')) + '</th>' +
        '</tr></thead><tbody>' + rows + '</tbody></table></div>' + warnBox(c.warnings) + '</div>' +
      '<div class="as-card-f"><button class="as-btn" type="button" data-act="price-apply">' + esc(t('طبّق الأسعار', 'Apply prices')) +
        '</button><button class="as-btn ghost" type="button" data-act="cancel">' + esc(t('إلغاء', 'Cancel')) + '</button></div></div>';
  }

  function docCard(m, c, done) {
    var dis = done ? ' disabled' : '';
    var kindAr = c.kind === 'quote' ? t('عرض سعر', 'Quote') : t('فاتورة', 'Invoice');
    var rows = (c.lines || []).map(function (l, i) {
      var opts = (l.cands || []).map(function (p) {
        return '<option value="' + esc(p.id) + '"' + (l.product_id === p.id ? ' selected' : '') + '>' + esc(p.name) + ' - ' + money(p.price) + '</option>';
      }).join('');
      opts = '<option value=""' + (l.product_id ? '' : ' selected') + '>' + esc(t('سطر حر (مش في الكتالوج)', 'Free line (not in catalogue)')) + '</option>' + opts;
      return '<tr data-row="' + i + '">' +
        '<td class="c-item"><label><span class="lbl">' + esc(t('الصنف', 'Item')) + '</span>' +
          '<select class="as-in" data-k="product" aria-label="' + esc(t('الصنف', 'Item')) + '"' + dis + '>' + opts + '</select></label>' +
          '<input class="as-in" data-k="desc" value="' + esc(l.name) + '" placeholder="' + esc(t('الوصف على المستند', 'Description on the document')) + '" style="margin-top:4px' + (l.product_id ? ';display:none' : '') + '" aria-label="' + esc(t('الوصف', 'Description')) + '"' + dis + '></td>' +
        '<td class="c-row">' +
          '<label><span class="lbl">' + esc(t('الكمية', 'Qty')) + '</span><input class="as-in num" data-k="qty" inputmode="decimal" value="' + l.qty + '" aria-label="' + esc(t('الكمية', 'Qty')) + '"' + dis + '></label>' +
          '<label><span class="lbl">' + esc(t('السعر', 'Price')) + '</span><input class="as-in num" data-k="price" inputmode="decimal" value="' + (l.price == null ? '' : l.price) + '" aria-label="' + esc(t('السعر', 'Price')) + '"' + dis + '></label>' +
        '</td>' +
        '<td class="c-x">' + (done ? '' : '<button class="as-x" type="button" data-act="line-del" aria-label="' + esc(t('حذف السطر', 'Remove line')) + '">✕</button>') + '</td>' +
        '</tr>';
    }).join('');
    var tot = c.totals || { subtotal: 0, tax: 0, total: 0, discount: 0 };
    var needPrice = (c.lines || []).filter(function (l) { return l.price == null || l.price === ''; });
    var hints = (c.warnings || []).slice();
    if (needPrice.length && !done) hints.push(t('فيه سطر من غير سعر: اكتب السعر أو اختار صنف من الكتالوج.', 'A line has no price: type one or pick a catalogue item.'));
    return '<div class="as-card' + (done ? ' done' : '') + '" data-mid="' + m.id + '" data-type="doc">' +
      cardHead(t('مسودة ' + kindAr, kindAr + ' draft'), kindAr, (c.lines || []).length + t(' سطر', ' lines')) +
      '<div class="as-card-b">' +
        '<div class="as-cust">' +
          '<label style="flex:1 1 180px"><span class="lbl">' + esc(t('العميل', 'Customer')) + '</span>' +
            '<input class="as-in" data-k="customer" value="' + esc(c.customer && c.customer.name || '') + '" placeholder="' + esc(t('اسم العميل', 'Customer')) + '" aria-label="' + esc(t('العميل', 'Customer')) + '"' + dis + '></label>' +
          '<label style="flex:0 1 150px"><span class="lbl">' + esc(t('الموبايل', 'Phone')) + '</span>' +
            '<input class="as-in" data-k="phone" dir="ltr" value="' + esc(c.customer && c.customer.phone || '') + '" placeholder="' + esc(t('اختياري', 'optional')) + '" aria-label="' + esc(t('الموبايل', 'Phone')) + '"' + dis + '></label>' +
        '</div>' +
        '<div style="overflow-x:auto"><table class="as-table"><thead><tr>' +
          '<th>' + esc(t('الصنف', 'Item')) + '</th><th>' + esc(t('الكمية والسعر', 'Qty and price')) + '</th><th></th>' +
          '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<div class="as-docfoot">' +
          '<label class="as-disc"><span class="lbl">' + esc(t('خصم', 'Discount')) + '</span>' +
            '<input class="as-in num" data-k="discount" inputmode="decimal" placeholder="' + esc(t('خصم', 'Discount')) + '" value="' + (c.discount && c.discount.value ? c.discount.value : '') + '" aria-label="' + esc(t('خصم', 'Discount')) + '"' + dis + '></label>' +
          '<select class="as-in" data-k="dtype" aria-label="' + esc(t('نوع الخصم', 'Discount type')) + '"' + dis + '>' +
            '<option value="amount"' + ((c.discount && c.discount.type === 'percent') ? '' : ' selected') + '>' + esc(t('مبلغ', 'Amount')) + '</option>' +
            '<option value="percent"' + ((c.discount && c.discount.type === 'percent') ? ' selected' : '') + '>' + esc(t('نسبة %', 'Percent %')) + '</option>' +
          '</select>' +
          (done ? '' : '<button class="as-ghostbtn" type="button" data-act="doc-addline">+ ' + esc(t('سطر', 'Line')) + '</button>') +
        '</div>' +
        '<div class="as-tot" data-tot>' + totHtml(tot) + '</div>' +
        warnBox(hints) +
      '</div>' +
      (done ? '' : '<div class="as-card-f"><button class="as-btn" type="button" data-act="doc-apply"' + (c.ready === false ? ' disabled' : '') + '>' +
        esc(c.kind === 'quote' ? t('أنشئ عرض السعر', 'Create the quote') : t('أنشئ الفاتورة', 'Create the invoice')) +
        '</button><button class="as-btn ghost" type="button" data-act="cancel">' + esc(t('إلغاء', 'Cancel')) + '</button></div>') + '</div>';
  }

  function totHtml(tot) {
    return '<div class="row"><span>' + esc(t('الإجمالي قبل الخصم', 'Subtotal')) + '</span><b class="as-num">' + money(tot.subtotal) + '</b></div>' +
      (Number(tot.discount) > 0 ? '<div class="row"><span>' + esc(t('الخصم', 'Discount')) + '</span><b class="as-num">- ' + money(tot.discount) + '</b></div>' : '') +
      '<div class="row"><span>' + esc(t('ض.ق.م (محتسبة في السعر)', 'VAT (included in price)')) + '</span><b class="as-num">' + money(tot.tax) + '</b></div>' +
      '<div class="row big"><span>' + esc(t('الإجمالي', 'Total')) + '</span><b class="as-num">' + money(tot.total) + '</b></div>';
  }

  function resultCard(m, c) {
    var ok = c.ok !== false;
    /* once a document is issued its card stops being a draft */
    var title = c.title || '';
    if (c.doc && c.doc.number) title = (c.doc.kind === 'quote' ? t('عرض سعر', 'Quote') : t('فاتورة', 'Invoice')) + ' ' + c.doc.number;
    var body = '<div class="as-res' + (ok ? '' : ' bad') + '"><div class="ic">' + (ok ? '✓' : '!') + '</div><div class="t"><b>' + esc(title) + '</b>' +
      (c.sub ? '<p>' + esc(c.sub) + '</p>' : '') + '</div></div>';
    if (c.rows && c.rows.length) {
      body += '<div style="margin-top:10px;overflow-x:auto"><table class="as-table"><tbody>' +
        c.rows.map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td class="as-num" style="text-align:end">' + esc(r[1]) + '</td></tr>'; }).join('') +
        '</tbody></table></div>';
    }
    var acts = '';
    if (c.doc && c.doc.id) {
      if (!c.doc.number) acts += '<button class="as-btn" type="button" data-act="doc-issue" data-doc="' + esc(c.doc.id) + '">' + esc(t('إصدار المستند', 'Issue the document')) + '</button>';
      else acts += '<button class="as-btn" type="button" data-act="print" data-doc="' + esc(c.doc.id) + '">' + esc(t('طباعة', 'Print')) + '</button>';
    }
    return '<div class="as-card' + (acts ? '' : ' done') + '" data-mid="' + (m && m.id || '') + '" data-type="result"><div class="as-card-b">' + body + '</div>' +
      (acts ? '<div class="as-card-f">' + acts + '</div>' : '') + '</div>';
  }

  function listCard(c) {
    var rows = (c.rows || []).map(function (r) {
      return '<tr><td>' + esc(r.name_ar) + '</td><td class="as-num">' + money(r.price) + '</td><td class="as-num">' + num(r.stock) + '</td></tr>';
    }).join('');
    return '<div class="as-card done" data-type="list"><div class="as-card-h"><b>' + esc(t('نتيجة البحث', 'Search result')) + '</b><span class="as-count">' + (c.rows || []).length + '</span></div>' +
      '<div class="as-card-b"><div style="overflow-x:auto"><table class="as-table"><thead><tr><th>' + esc(t('الصنف', 'Product')) + '</th><th>' + esc(t('السعر', 'Price')) + '</th><th>' + esc(t('المخزون', 'Stock')) + '</th></tr></thead><tbody>' + rows + '</tbody></table></div></div></div>';
  }

  function renderActs() {
    var el = $('#asActs');
    if (!el) return;
    $('#asActN').textContent = S.acts.length ? String(S.acts.length) : '';
    if (!S.acts.length) { el.innerHTML = '<li class="in" style="color:var(--uno-text-3)">' + esc(t('لسه مفيش أعمال', 'Nothing yet')) + '</li>'; return; }
    el.innerHTML = S.acts.map(function (a) {
      var d = a.details || {}, label = '', sub = '';
      if (a.action === 'assist.product_add') { label = t('أضاف منتج', 'Added product') + ': ' + (d.name || ''); sub = money(d.price) + (d.qty ? ' · ' + num(d.qty) : ''); }
      else if (a.action === 'assist.price_set') { label = t('غيّر سعر', 'Changed price') + ': ' + (d.name || ''); sub = money(d.from) + ' → ' + money(d.to); }
      else if (a.action === 'assist.doc_draft') { label = t(d.kind === 'quote' ? 'جهّز عرض سعر' : 'جهّز فاتورة', d.kind === 'quote' ? 'Drafted a quote' : 'Drafted an invoice'); sub = money(d.total); }
      else if (a.action === 'assist.doc_issue') { label = t('أصدر', 'Issued') + ' ' + (d.number || ''); sub = money(d.total); }
      else { label = a.action; sub = a.at || ''; }
      return '<li><button type="button" disabled style="cursor:default"><b>' + esc(label) + '</b><small>' + esc(sub) + '</small></button></li>';
    }).join('');
  }

  function renderThreads() {
    var el = $('#asThreads');
    if (!el) return;
    $('#asThrN').textContent = S.threads.length ? String(S.threads.length) : '';
    el.innerHTML = S.threads.map(function (th) {
      return '<li><button type="button" data-thread="' + esc(th.id) + '"' + (th.id === S.thread ? ' style="background:var(--uno-orange-soft,#FFF1E8)"' : '') + '>' +
        '<b>' + esc(th.title || t('محادثة', 'Chat')) + '</b><small>' + esc((th.last_text || '').slice(0, 46)) + '</small></button></li>';
    }).join('') || '<li class="in" style="color:var(--uno-text-3)">' + esc(t('مفيش محادثات', 'No chats')) + '</li>';
  }

  /* ------------------------------------------------------------------- brain */
  async function handle(text) {
    var intent = B.classify(text);

    if (intent === 'help' || intent === 'unknown') {
      await addMsg('bot', t(
        'أنا مساعد الإدارة. أقدر:\n· أضيف منتجات وأسعار للكتالوج (فتظهر في الموقع والمتجر والكاشير)\n· أغيّر سعر صنف موجود\n· أجهّز عرض سعر أو فاتورة\n· أقولك سعر ومخزون أي صنف\n\nاكتب مثلاً: «ضيف منتج كابل HDMI 2 متر سعر 150 و20 قطعة» أو «فاتورة لأحمد: أرز 2، زيت 1».',
        'I am the admin assistant. I can add products and prices to the catalogue (they show on the site, the store and the till), change a price, draft a quote or an invoice, and tell you a product\'s price and stock.\n\nTry: "add product HDMI cable 2m price 150 qty 20" or "invoice for Ahmed: rice 2, oil 1".'
      ));
      return;
    }

    if (intent === 'find') {
      var q = text.replace(/(بكام|بكم|عندك|عندكم|موجود|متاح|كم\s*سعر|سعر|price of|how much|do you have|in stock|\?|؟)/g, ' ').trim();
      var res = await rpc('assist_catalog', { q: q, limit: 6 });
      if (!res.rows.length) { await addMsg('bot', t('مفيش صنف بالاسم ده في الكتالوج. جرّب اسم تاني أو ضيفه الأول.', 'No product with that name. Try another name or add it first.')); return; }
      await addMsg('bot', t('دي نتيجة البحث:', 'Here is what I found:'), { type: 'list', rows: res.rows });
      return;
    }

    if (intent === 'add') {
      var parsed = B.parseProducts(text);
      if (!parsed.items.length) { await addMsg('bot', t('فهمت إنك عايز تضيف، بس مفيش منتج واضح. اكتب: «ضيف منتج كابل HDMI 2 متر سعر 150 و20 قطعة».', 'I see you want to add, but no clear product. Try: "add product HDMI cable 2m price 150 qty 20".')); return; }
      for (var i = 0; i < parsed.items.length; i++) {
        var hit = await rpc('assist_catalog', { q: parsed.items[i].name, limit: 3 }).catch(function () { return { rows: [] }; });
        var exact = (hit.rows || []).filter(function (r) { return B.fold(r.name_ar) === B.fold(parsed.items[i].name); })[0];
        if (exact) parsed.items[i].exists = true;
      }
      var card = { type: 'products', idem: uid(), items: parsed.items, warnings: parsed.warnings, status: 'open' };
      await addMsg('bot', t('دي المسودة. راجع الأرقام وأكّد عشان تتضاف في الكتالوج والمتجر.', 'Here is the draft. Check the numbers and confirm to add them to the catalogue and the store.'), card);
      return;
    }

    if (intent === 'price') {
      var pp = B.parsePrice(text);
      if (!pp.items.length) { await addMsg('bot', t('مش واضح سعر إيه. اكتب: «خلي سعر الأرز 40».', 'Not clear which price. Try: "set the price of rice to 40".')); return; }
      var items = [];
      for (var k = 0; k < pp.items.length; k++) {
        var qq = pp.items[k].name;
        var found = await rpc('assist_catalog', { q: qq, limit: 5 });
        var rows = found.rows || [];
        var best = rows.filter(function (r) { return B.fold(r.name_ar) === B.fold(qq); })[0] ||
          rows.filter(function (r) { return B.fold(r.name_ar).indexOf(B.fold(qq)) >= 0 || B.fold(qq).indexOf(B.fold(r.name_ar)) >= 0; })[0];
        if (!best && rows.length === 1) best = rows[0];
        if (best) items.push({ product_id: best.id, name: best.name_ar, from: best.price, to: pp.items[k].price });
        else items.push({ product_id: null, name: qq, from: null, to: pp.items[k].price });
      }
      var unresolved = items.filter(function (x) { return !x.product_id; });
      var warns = unresolved.length ? [t('مش لاقي الصنف ده في الكتالوج: ', 'Not in the catalogue: ') + unresolved.map(function (x) { return x.name; }).join('، ')] : [];
      await addMsg('bot', t('دي المسودة. أكّد التعديل.', 'Here is the draft. Confirm to apply.'), { type: 'price', idem: uid(), items: items, warnings: warns, status: 'open' });
      return;
    }

    /* quote / invoice */
    var kind = intent === 'quote' ? 'quote' : 'invoice';
    var doc = B.parseDoc(text, kind);
    if (!doc.lines.length) {
      await addMsg('bot', t('فهمت إنك عايز ' + (kind === 'quote' ? 'عرض سعر' : 'فاتورة') + '، بس مفيش أصناف. اكتب: «' + (kind === 'quote' ? 'عرض سعر' : 'فاتورة') + ' لأحمد: أرز 2، زيت 1».',
        'I see you want a ' + kind + ', but there are no items. Try: "' + kind + ' for Ahmed: rice 2, oil 1".'));
      return;
    }
    var lines = [];
    for (var j = 0; j < doc.lines.length; j++) {
      var L = doc.lines[j];
      var cat = await rpc('assist_catalog', { q: L.name, limit: 5 }).catch(function () { return { rows: [] }; });
      var cands = (cat.rows || []).map(function (r) { return { id: r.id, name: r.name_ar, price: r.price }; });
      var pick = cands.filter(function (r) { return B.fold(r.name) === B.fold(L.name); })[0] || (cands.length === 1 ? cands[0] : null);
      lines.push({
        name: L.name, qty: L.qty,
        price: L.price != null ? L.price : (pick ? pick.price : null),
        product_id: pick ? pick.id : null, cands: cands
      });
    }
    var prev = await rpc('assist_doc_preview', { lines: lines, discount: doc.discount }).catch(function () { return null; });
    var cardDoc = {
      type: 'doc', kind: kind, idem: uid(), customer: doc.customer, lines: lines,
      discount: doc.discount && doc.discount.value ? doc.discount : { type: 'amount', value: 0 },
      totals: prev ? prev.totals : { subtotal: 0, tax: 0, total: 0, discount: 0 },
      ready: prev ? prev.ready : false, warnings: doc.warnings, status: 'open'
    };
    await addMsg('bot', t('دي مسودة ' + (kind === 'quote' ? 'عرض السعر' : 'الفاتورة') + '. راجعها وعدّل أي حاجة، وبعدها أنشئها.',
      'Here is the ' + kind + ' draft. Review and edit, then create it.'), cardDoc);
  }

  /* ---------------------------------------------------------------- actions */
  async function onAct(act, mid, btn) {
    var m = S.msgs.filter(function (x) { return x.id === mid; })[0];
    if (!m || !m.card) return;
    var c = m.card;

    if (act === 'cancel') {
      c.status = 'cancelled';
      await patchCard(mid, c);
      renderAll();
      return;
    }

    if (act === 'products-apply') {
      var rows = [].slice.call(document.querySelectorAll('[data-mid="' + mid + '"] tbody tr'));
      var items = rows.map(function (tr) {
        var g = function (k) { var el = tr.querySelector('[data-k="' + k + '"]'); return el ? el.value : ''; };
        return { name: g('name').trim(), price: g('price'), qty: g('qty'), category: g('category').trim(), unit: g('unit') };
      }).filter(function (x) { return x.name; });
      if (!items.length) return;
      btn.disabled = true;
      try {
        var r = await rpc('assist_products_apply', { idem: c.idem, items: items });
        c.status = 'done';
        await patchCard(mid, c);
        await addMsg('bot', t('تمت الإضافة ✓ الأصناف بقت في الكتالوج، وظاهرة في الموقع والمتجر والكاشير.',
          'Added ✓ They are in the catalogue now, visible on the site, the store and the till.'), {
          type: 'result', ok: true, title: t('اتضاف ' + r.count + ' صنف', r.count + ' product(s) added'),
          rows: r.created.map(function (x) { return [x.name, money(x.price) + (x.qty ? ' · ' + num(x.qty) : '')]; })
        });
        refreshActs();
      } catch (e) {
        await addMsg('bot', t('مش قادر أضيف: ', 'Could not add: ') + errText(e), { type: 'result', ok: false, title: t('الإضافة اترفضت', 'Add refused') });
      }
      renderAll();
      return;
    }

    if (act === 'price-apply') {
      var prow = [].slice.call(document.querySelectorAll('[data-mid="' + mid + '"] tbody tr'));
      var pitems = [];
      prow.forEach(function (tr, i) {
        var src = c.items[i]; if (!src) return;
        var el = tr.querySelector('[data-k="price"]');
        pitems.push({ product_id: src.product_id, price: el ? el.value : src.to, name: src.name });
      });
      var bad = pitems.filter(function (x) { return !x.product_id; });
      if (bad.length) { await addMsg('bot', t('محتاج تحديد الصنف بدقة: ' + bad.map(function (x) { return x.name; }).join('، '), 'I need the exact product: ' + bad.map(function (x) { return x.name; }).join(', '))); return; }
      btn.disabled = true;
      try {
        var pr = await rpc('assist_price_apply', { idem: c.idem, items: pitems });
        c.status = 'done';
        await patchCard(mid, c);
        await addMsg('bot', t('تم تعديل السعر ✓', 'Price updated ✓'), {
          type: 'result', ok: true, title: t('اتعدل ' + pr.count + ' سعر', pr.count + ' price(s) updated'),
          rows: pr.changed.map(function (x) { return [x.name, money(x.from) + ' → ' + money(x.to)]; })
        });
        refreshActs();
      } catch (e) {
        await addMsg('bot', t('مش قادر أعدّل: ', 'Could not update: ') + errText(e), { type: 'result', ok: false, title: t('التعديل اترفض', 'Update refused') });
      }
      renderAll();
      return;
    }

    if (act === 'doc-addline') {
      c.lines.push({ name: '', qty: 1, price: null, product_id: null, cands: [] });
      await patchCard(mid, c);
      renderAll();
      return;
    }

    if (act === 'line-del') {
      var idx = Number(btn.closest('tr').getAttribute('data-row'));
      c.lines.splice(idx, 1);
      if (!c.lines.length) c.lines.push({ name: '', qty: 1, price: null, product_id: null, cands: [] });
      await patchCard(mid, c);
      renderAll();
      return;
    }

    if (act === 'doc-apply') {
      var drow = [].slice.call(document.querySelectorAll('[data-mid="' + mid + '"] tbody tr'));
      var root = document.querySelector('[data-mid="' + mid + '"]');
      var cust = root.querySelector('[data-k="customer"]').value.trim();
      var phone = root.querySelector('[data-k="phone"]').value.trim();
      var dval = root.querySelector('[data-k="discount"]').value;
      var dtype = root.querySelector('[data-k="dtype"]').value;
      var lines = drow.map(function (tr) {
        var g = function (k) { var el = tr.querySelector('[data-k="' + k + '"]'); return el ? el.value : ''; };
        return { product_id: g('product') || null, description: g('desc').trim(), qty: g('qty'), price: g('price') };
      }).filter(function (x) { return x.description || x.product_id; });
      btn.disabled = true;
      try {
        var r = await rpc('assist_doc_apply', {
          idem: c.idem, kind: c.kind, customer: { name: cust, phone: phone }, lines: lines,
          discount: dval === '' ? 0 : { type: dtype, value: Number(dval) }
        });
        c.status = 'done';
        await patchCard(mid, c);
        await addMsg('bot', t('المستند جاهز كمسودة. راجعه وبعدها أصدره.',
          'The document is ready as a draft. Review it, then issue it.'), {
          type: 'result', ok: true,
          title: (c.kind === 'quote' ? t('عرض سعر', 'Quote') : t('فاتورة', 'Invoice')) + ' · ' + t('مسودة', 'draft'),
          sub: t('الإجمالي ', 'Total ') + money(r.totals.total) + (cust ? ' · ' + cust : ''),
          rows: r.lines.map(function (l) { return [l.description, num(l.qty) + ' × ' + money(l.unit_price)]; }),
          doc: { id: r.doc_id, kind: r.kind, number: null, totals: r.totals, customer: cust, phone: phone, lines: r.lines }
        });
        refreshActs();
      } catch (e) {
        await addMsg('bot', t('مش قادر أعمل المستند: ', 'Could not create it: ') + errText(e), { type: 'result', ok: false, title: t('المستند اترفض', 'Document refused') });
      }
      renderAll();
      return;
    }

    if (act === 'doc-issue') {
      var docId = btn.getAttribute('data-doc');
      btn.disabled = true;
      try {
        var iss = await rpc('assist_doc_issue', { doc_id: docId });
        await addMsg('bot', t('اتصدر ✓ رقم المستند ' + iss.number, 'Issued ✓ Number ' + iss.number), {
          type: 'result', ok: true, title: (iss.doc.kind === 'quote' ? t('عرض سعر', 'Quote') : t('فاتورة', 'Invoice')) + ' ' + iss.number,
          sub: t('الإجمالي ', 'Total ') + money(iss.total) + (iss.doc.kind === 'invoice' ? ' · ' + t('المخزون اتخصم', 'stock deducted') : ''),
          doc: { id: iss.doc.id, kind: iss.doc.kind, number: iss.number, totals: { subtotal: iss.doc.subtotal, tax: iss.doc.tax, total: iss.doc.total, discount: iss.doc.discount },
            customer: iss.doc.customer_name, date: iss.doc.doc_date, lines: (c.doc && c.doc.lines) || [] }
        });
        /* the draft card that produced it is now paper: freeze it so the manager
           cannot press issue twice on the same document */
        /* freeze the card that produced it, and save that state so a reload
           does not offer to issue the same document again */
        var froze = S.msgs.filter(function (x) {
          if (!(x.card && x.card.doc && x.card.doc.id === docId)) return false;
          x.card.doc.number = iss.number;
          x.card.doc.issued = true;
          if (x.card.type === 'doc') x.card.status = 'done';
          return true;
        });
        froze.forEach(function (x) { patchCard(x.id, x.card); });
        refreshActs();
      } catch (e) {
        await addMsg('bot', t('مش قادر أصدر: ', 'Could not issue: ') + errText(e), { type: 'result', ok: false, title: t('الإصدار اترفض', 'Issue refused') });
      }
      renderAll();
      return;
    }

    if (act === 'print') {
      printDoc(btn.getAttribute('data-doc'));
      return;
    }
  }

  /* the last issued document card carries everything the paper needs */
  function findDoc(docId) {
    for (var i = S.msgs.length - 1; i >= 0; i--) {
      var c = S.msgs[i].card;
      if (c && c.doc && c.doc.id === docId) return c.doc;
    }
    return null;
  }

  function printDoc(docId) {
    var d = findDoc(docId);
    if (!d) return;
    var co = (S.company && S.company.company) || {};
    var kindAr = d.kind === 'quote' ? t('عرض سعر', 'QUOTATION') : t('فاتورة', 'INVOICE');
    var rows = (d.lines || []).map(function (l) {
      return '<tr><td>' + esc(l.description || l.name || '') + '</td><td>' + num(l.qty) + '</td><td>' + money(l.unit_price) + '</td><td>' + money((Number(l.qty) || 0) * (Number(l.unit_price) || 0)) + '</td></tr>';
    }).join('');
    var tot = d.totals || {};
    $('#asPrint').innerHTML =
      '<div class="ph"><div class="k">' +
        '<div>' + esc(t('رقم', 'No.')) + ': ' + esc(d.number || t('مسودة', 'draft')) + '</div>' +
        '<div>' + esc(t('التاريخ', 'Date')) + ': ' + esc(d.date || new Date().toISOString().slice(0, 10)) + '</div>' +
        '<div>' + esc(t('العميل', 'Customer')) + ': ' + esc(d.customer || '') + (d.phone ? ' · ' + esc(d.phone) : '') + '</div></div>' +
        '<div class="co"><b>' + esc(co.name_ar || 'أونو للخدمات التكنولوجية') + '</b>' +
        '<span>' + esc(co.phone || '01505946321') + '</span>' +
        (co.address ? '<span>' + esc(co.address) + '</span>' : '') +
        (co.tax_id ? '<span>' + esc(t('الرقم الضريبي', 'Tax no.')) + ': ' + esc(co.tax_id) + '</span>' : '') + '</div></div>' +
      '<h1>' + esc(kindAr) + '</h1>' +
      '<table><thead><tr><th>' + esc(t('الصنف', 'Item')) + '</th><th>' + esc(t('الكمية', 'Qty')) + '</th><th>' + esc(t('السعر', 'Price')) + '</th><th>' + esc(t('الإجمالي', 'Amount')) + '</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="tot"><div><span>' + esc(t('قبل الخصم', 'Subtotal')) + '</span><b>' + money(tot.subtotal) + '</b></div>' +
      (Number(tot.discount) > 0 ? '<div><span>' + esc(t('الخصم', 'Discount')) + '</span><b>- ' + money(tot.discount) + '</b></div>' : '') +
      '<div><span>' + esc(t('ض.ق.م', 'VAT')) + '</span><b>' + money(tot.tax) + '</b></div>' +
      '<div class="big"><span>' + esc(t('الإجمالي', 'Total')) + '</span><b>' + money(tot.total) + '</b></div></div>' +
      '<div class="ft">' + esc(t('صدر من مساعد أونو — أونو للخدمات التكنولوجية', 'Issued from the Uno assistant — Uno Technology Services')) + '</div>';
    document.body.classList.add('as-printing');
    var done = function () { document.body.classList.remove('as-printing'); G.removeEventListener('afterprint', done); };
    G.addEventListener('afterprint', done);
    G.print();
    setTimeout(done, 1500);
  }

  /* ------------------------------------------------------------- live totals
     Editing a line changes the number the manager is about to confirm, so the
     totals are re-asked from the server (debounced), never computed in the page. */
  var totTimer = null;
  function scheduleTotals(mid) {
    clearTimeout(totTimer);
    totTimer = setTimeout(async function () {
      var m = S.msgs.filter(function (x) { return x.id === mid; })[0];
      if (!m || !m.card || m.card.type !== 'doc') return;
      var root = document.querySelector('[data-mid="' + mid + '"]');
      if (!root) return;
      var lines = [].slice.call(root.querySelectorAll('tbody tr')).map(function (tr) {
        var g = function (k) { var el = tr.querySelector('[data-k="' + k + '"]'); return el ? el.value : ''; };
        return { product_id: g('product') || null, description: g('desc'), qty: g('qty'), price: g('price') };
      }).filter(function (x) { return x.description || x.product_id; });
      var dval = root.querySelector('[data-k="discount"]').value;
      var dtype = root.querySelector('[data-k="dtype"]').value;
      var prev = await rpc('assist_doc_preview', { lines: lines, discount: dval === '' ? 0 : { type: dtype, value: Number(dval) } }).catch(function () { return null; });
      if (!prev) return;
      var box = root.querySelector('[data-tot]');
      if (box) box.innerHTML = totHtml(prev.totals);
      m.card.totals = prev.totals;
      m.card.ready = prev.ready;
      var applyBtn = root.querySelector('[data-act="doc-apply"]');
      if (applyBtn) applyBtn.disabled = !prev.ready;
    }, 320);
  }

  /* ------------------------------------------------------------------- wiring */
  function bind() {
    $('#asForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var ta = $('#asIn');
      var text = ta.value.trim();
      if (!text || S.busy) return;
      ta.value = ''; ta.style.height = '';
      send(text);
    });
    $('#asIn').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#asForm').dispatchEvent(new Event('submit', { cancelable: true })); }
    });
    $('#asIn').addEventListener('input', function () {
      this.style.height = 'auto';
      this.style.height = Math.min(this.scrollHeight, 160) + 'px';
    });
    $('#asChips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-fill]');
      if (!b) return;
      var ta = $('#asIn');
      ta.value = b.getAttribute('data-fill');
      ta.focus();
    });
    $('#asWrap').addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var holder = b.closest('[data-mid]');
      var mid = holder ? holder.getAttribute('data-mid') : '';
      onAct(b.getAttribute('data-act'), mid, b).catch(function (err) { console.error(err); });
    });
    $('#asWrap').addEventListener('change', function (e) {
      var sel = e.target.closest('[data-k="product"]');
      if (!sel) return;
      var tr = sel.closest('tr');
      var mid = sel.closest('[data-mid]').getAttribute('data-mid');
      var m = S.msgs.filter(function (x) { return x.id === mid; })[0];
      if (!m || !m.card) return;
      var idx = Number(tr.getAttribute('data-row'));
      var line = m.card.lines[idx];
      if (!line) return;
      line.product_id = sel.value || null;
      var de0 = tr.querySelector('[data-k="desc"]');
      if (de0) de0.style.display = sel.value ? 'none' : '';
      if (sel.value) {
        var cand = (line.cands || []).filter(function (c2) { return c2.id === sel.value; })[0];
        if (cand) {
          var pe = tr.querySelector('[data-k="price"]');
          if (pe) pe.value = cand.price;
          var de = tr.querySelector('[data-k="desc"]');
          if (de && !de.value.trim()) de.value = cand.name;
          line.name = cand.name;
          line.price = cand.price;
        }
      }
      scheduleTotals(mid);
    });
    $('#asWrap').addEventListener('input', function (e) {
      var t2 = e.target;
      if (!t2.closest('[data-k="qty"],[data-k="price"],[data-k="discount"]')) return;
      var holder = t2.closest('[data-mid]');
      if (holder && holder.getAttribute('data-type') === 'doc') scheduleTotals(holder.getAttribute('data-mid'));
    });
    $('#asThreads').addEventListener('click', function (e) {
      var b = e.target.closest('[data-thread]');
      if (!b) return;
      openThread(b.getAttribute('data-thread')).catch(function (err) { console.error(err); });
    });
    $('#asNew').addEventListener('click', function () {
      newThread().then(function () { welcome(); refreshActs(); }).catch(function (e) { console.error(e); });
    });
    $('#asLang').addEventListener('click', function () { setLang(S.lang === 'en' ? 'ar' : 'en'); });
    $('#asTheme').addEventListener('click', function () { setTheme(S.theme === 'dark' ? 'light' : 'dark'); });
    $('#asLoginForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = $('#asLoginBtn'); btn.disabled = true;
      $('#asLoginErr').textContent = '';
      try {
        await P.auth.login($('#asEmail').value.trim(), $('#asPw').value);
        await start();
      } catch (err) {
        $('#asLoginErr').textContent = t('الدخول مش ناجح: ', 'Sign-in failed: ') + errText(err);
      } finally { btn.disabled = false; }
    });
  }

  async function openThread(id) {
    S.thread = id;
    await loadMsgs();
    renderAll();
    renderThreads();
  }

  async function welcome() {
    if (S.msgs.length) return;
    await addMsg('bot', t(
      'أهلاً يا هندسة\nأنا مساعد الإدارة. اكتب طلبك زي ما بتتكلم مع موظف:\n· «ضيف منتج كابل HDMI 2 متر سعر 150 و20 قطعة»\n· «خلي سعر الأرز 40»\n· «اعمل عرض سعر لشركة النور: أرز 2، زيت 1»\n· «فاتورة لأحمد محمود: أرز 2، زيت 1»\n\nومش بنفّذ أي حاجة غير لما توافق على المسودة.',
      'Welcome\nI am the admin assistant. Write it like you would to a colleague:\n· "add product HDMI cable 2m price 150 qty 20"\n· "set the price of rice to 40"\n· "quote for El-Nour: rice 2, oil 1"\n· "invoice for Ahmed: rice 2, oil 1"\n\nNothing is saved until you confirm the draft.'
    ), null);
  }

  async function send(text) {
    S.busy = true;
    setBusy(true);
    try {
      await addMsg('user', text, null);
      var box = $('#asMsgs');
      var typing = document.createElement('div');
      typing.className = 'as-turn bot';
      typing.id = 'asTyping';
      typing.innerHTML = '<div class="as-face"><img src="assets/uno-bot-thumbs.webp" alt=""></div><div class="as-bub"><span class="as-typing"><i></i><i></i><i></i></span></div>';
      $('#asWrap').appendChild(typing);
      box.scrollTop = box.scrollHeight;
      await handle(text);
    } catch (e) {
      await addMsg('bot', t('حصلت مشكلة: ', 'Something went wrong: ') + errText(e), { type: 'result', ok: false, title: t('خطأ', 'Error') });
    } finally {
      var ty = $('#asTyping'); if (ty) ty.remove();
      S.busy = false;
      setBusy(false);
      renderAll();
    }
  }
  function setBusy(b) { var s = $('#asSend'); if (s) s.disabled = !!b; }

  async function start() {
    $('#asLogin').hidden = true;
    S.company = await rpc('doc_settings_get').catch(function () { return null; });
    await loadThreads();
    if (!S.threads.length) await newThread();
    else S.thread = S.threads[0].id;
    await loadMsgs();
    if (!S.msgs.length) await welcome();
    else renderAll();
    renderThreads();
    refreshActs();
    $('#asMode').textContent = P.isLocal() ? t('محلي', 'local') : t('سحابي', 'cloud');
  }

  function boot() {
    try { S.theme = localStorage.getItem('uno_assist_theme') || 'light'; } catch (e) {}
    try { S.lang = localStorage.getItem('uno_assist_lang') || 'ar'; } catch (e) {}
    setTheme(S.theme);
    setLang(S.lang);
    bind();
    if (!P.auth.loggedIn()) { $('#asLogin').hidden = false; return; }
    start().catch(function (e) {
      console.error(e);
      if (String(e && e.code) === 'NO_SESSION') { $('#asLogin').hidden = false; return; }
      $('#asWrap').innerHTML = '<div class="as-turn bot"><div class="as-bub">' + esc(t('مش قادر أحمّل المساعد: ', 'Could not load the assistant: ') + errText(e)) + '</div></div>';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  G.UnoAssist = { state: S, send: send, openThread: openThread };
})(typeof window !== 'undefined' ? window : globalThis);
