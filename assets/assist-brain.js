/* ==========================================================================
   UNO — assist-brain.js  (the admin sub-assistant's understanding layer)
   --------------------------------------------------------------------------
   The assistant is a worker, not a chat toy: the manager types what he wants in
   his own Arabic (or English), and this file turns that text into a structured
   draft the page shows for confirmation before anything is written.

   Pure functions only. No DOM, no network, no storage: the page owns those and
   the node tests call these directly. Every number the manager did not say is
   left empty instead of invented; when a field is guessed from position the
   draft says so, because the confirm card is the gate.

   Shapes
     parseProducts(text)  -> { items:[{name,price,qty,cost,category,unit,barcode}], warnings:[] }
     parsePrice(text)     -> { items:[{name,price}], warnings:[] }
     parseDoc(text,kind)  -> { customer:{name,phone}, lines:[{name,qty,price}], discount, warnings:[] }
     classify(text)       -> 'add'|'price'|'quote'|'invoice'|'find'|'help'|'unknown'
   ========================================================================== */
(function (G) {
  'use strict';

  /* ------------------------------------------------------------ normalise
     Arabic is written several ways on the same phone keyboard. Folding is
     1:1 per character (no deletions), so a range found in the folded copy is
     the same range in the cleaned original: that is how a name keeps its own
     spelling while the keywords around it still match. */
  var TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
  var AR_INDIC = /[\u0660-\u0669\u06F0-\u06F9]/g;
  function digits(s) {
    return String(s).replace(AR_INDIC, function (d) {
      var c = d.charCodeAt(0);
      return String(c >= 0x06F0 ? c - 0x06F0 : c - 0x0660);
    });
  }
  function clean(s) {
    return digits(String(s == null ? '' : s).replace(TASHKEEL, ''));
  }
  var FOLD_MAP = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ئ': 'ي', 'ؤ': 'و', 'ة': 'ه' };
  function fold(s) {
    var out = '', str = String(s || '');
    for (var i = 0; i < str.length; i++) out += (FOLD_MAP[str[i]] || str[i]);
    return out.toLowerCase();
  }
  function pair(s) { var base = clean(s); return { base: base, f: fold(base) }; }

  var NUM = '(\\d+(?:[.,]\\d+)?)';
  var CUR = '(?:جنيه|ج\\.م\\.?|ج|egp|le|pounds?)';
  function n(v) {
    if (v == null || v === '') return null;
    var x = Number(String(v).replace(',', '.'));
    return isFinite(x) ? x : null;
  }

  /* ---------------------------------------------------------------- intent
     No \b around Arabic words: JavaScript's word boundary only knows ASCII, so
     "فاتورة " never matches with \b after it. */
  var RE = {
    help: /(مساعده|مساعدة|بتعمل ايه|بتعرف تعمل|ساعدني|help|what can you do)/,
    add: /(ضيف|اضف|اضافه|زود|سجل|حط)\s+(منتج|منتجات|صنف|اصناف)|(منتج|صنف)\s+جديد|(add|new)\s+(product|item)/,
    price: /(غير|عدل|خلي|خلى|ظبط|update|set)\s*(سعر|الاسعار|price)|(سعر|price)\s+\S+\s+(بقى|يبقى|يصبح)/,
    quote: /(عرض\s*سعر|عروض\s*اسعار|كوتيشن|quotation|quote)/,
    invoice: /(فاتوره|فاتورة|invoice|bill)/,
    find: /(بكام|بكم|عندك|عندكم|موجود|متاح|كم\s*سعر|how much|do you have|in stock|بيساوي كام)/
  };
  function classify(text) {
    var f = pair(text).f.trim();
    if (!f) return 'unknown';
    if (RE.price.test(f)) return 'price';
    if (RE.quote.test(f)) return 'quote';
    if (RE.invoice.test(f)) return 'invoice';
    if (RE.add.test(f)) return 'add';
    if (RE.find.test(f)) return 'find';
    /* a price on the line ("150 جنيه كابل شاشة") is an add even without a verb;
       a question mark keeps it a lookup */
    if (/\d/.test(f) && new RegExp(CUR).test(f) && f.indexOf('?') < 0 && f.indexOf('؟') < 0) return 'add';
    if (/^(سعر|price)\b/.test(f) && /\d/.test(f)) return 'add';
    if (RE.help.test(f)) return 'help';
    return 'unknown';
  }

  /* -------------------------------------------------------------- products */
  var FIELD_HEAD = /^\s*(?:و\s*)?(?:سعر|بسعر|price|مخزون|مخزن|الكميه|الكمية|كمية|كميه|qty|تكلفه|تكلفة|شراء|cost|تصنيف|فئه|فئة|قسم|category|باركود|barcode|ملاحظه|ملاحظة)(?:\s|$|[:=])/;
  function hasDigit(s) { return /\d/.test(s); }

  /* One product per new line. Inside a line, a separator only splits when the
     piece after it is another product (carries a number and does not open with
     a field word), so "كابل HDMI 2 متر، سعر 150، مخزون 5" stays one product. */
  function chunks(text) {
    var base = clean(text), out = [];
    base.split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean).forEach(function (line) {
      line = line.replace(/^\s*(?:ضيف|أضف|اضف|اضفلي|ضيفلي|سجل|زود|add)\s[^:：]{0,40}[:：]\s*/, '');
      var pieces = line.split(/\s*[،,;؛]\s*|\s+\+\s+/).filter(function (x) { return x.trim(); });
      if (pieces.length < 2) { out.push(line); return; }
      var keep = [pieces[0]];
      pieces.slice(1).forEach(function (p) {
        if (hasDigit(p) && !FIELD_HEAD.test(fold(p))) keep.push(p);
        else keep[keep.length - 1] += '، ' + p;
      });
      out = out.concat(keep);
    });
    return out.filter(Boolean);
  }

  function stripRanges(base, ranges) {
    var out = base;
    ranges.slice().sort(function (a, b) { return b[0] - a[0]; }).forEach(function (r) {
      out = out.slice(0, r[0]) + ' ' + out.slice(r[1]);
    });
    return out;
  }
  var NAME_NOISE = /^(?:و|ثم|كمان|ايضا|برضه|اضفلي|ضيفلي|اضف|ضيف|اضافه|اضافة|منتج|منتجات|صنف|اصناف|جديد|جديده|جديدة|سعر|بسعر|ب|بـ|علي|على|الاسم|اسم|اسمه|اسمها|من|فيه|فيها)\s+/;
  function tidyName(s) {
    var t = String(s || '')
      .replace(/[\[\]{}()"'`]/g, ' ')
      .replace(/[،,;؛|]+/g, ' ')
      .replace(/[-–—:]\s*$/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
    var prev;
    do { prev = t; t = t.replace(NAME_NOISE, '').trim(); } while (t !== prev && t);
    return t.replace(/^(?:و)\s+/, '').replace(/\s+(?:و|ل|لـ)$/, '').trim();
  }

  /* a number followed by a size word belongs to the name: "2 متر", "25 وات" */
  var SIZE_AFTER = /^\s*(?:متر|م|سم|مم|بوصه|بوصة|انش|إنش|وات|واط|فولت|امبير|أمبير|لتر|مل|كجم|كيلو|جرام|جم|جيجا|تيرا|ميجا|بكسل|ميجابكسل|رام|gb|tb|mb|w|v|mah|ml|inch)/i;
  var UNIT_WORDS = [
    [/(?:بالكيلو|بالكيلوجرام|بالوزن|كجم|per\s*kg|by\s*weight)/, 'weight'],
    [/(?:باللتر|per\s*l(?:itre|eter)?)/, 'volume'],
    [/(?:بالمتر|per\s*m(?:etre|eter)?)/, 'length']
  ];

  function parseOne(chunk) {
    var p = pair(chunk), f = p.f, used = [], w = [];
    function take(re) {
      var m = re.exec(f);
      if (!m) return null;
      used.push([m.index, m.index + m[0].length]);
      return m;
    }
    var item = { name: '', price: null, qty: null, cost: null, category: '', unit: 'unit', barcode: '' };

    /* cost first: "تكلفة 100" must not be read as the sale price */
    var mCost = take(new RegExp('(?:تكلفه|تكلفة|شراء|cost)\\s*[:=]?\\s*' + NUM));
    if (mCost) item.cost = n(mCost[1]);

    var mPrice = take(new RegExp('(?:سعر|بسعر|price)\\s*[:=]?\\s*' + NUM + '\\s*' + CUR + '?'));
    if (!mPrice) mPrice = take(new RegExp(NUM + '\\s*' + CUR));
    if (!mPrice) mPrice = take(new RegExp('(?:بـ|ب)\\s*' + NUM + '\\s*' + CUR));
    if (mPrice) item.price = n(mPrice[1]);

    var mQty = take(new RegExp('(?:الكميه|الكمية|كمية|كميه|مخزون|مخزن|qty|quantity)\\s*[:=]?\\s*' + NUM));
    if (!mQty) mQty = take(new RegExp(NUM + '\\s*(?:قطعه|قطعة|قطع|علبه|علبة|كيس|اكياس|حبه|حبة|عدد|pcs?|units?)'));
    if (mQty) item.qty = n(mQty[1]);

    var mCat = take(new RegExp('(?:تصنيف|فئه|فئة|قسم|category)\\s*[:=]?\\s*([^\\n،,;؛|]+)'));
    if (mCat) item.category = tidyName(mCat[1]);

    var mBar = take(new RegExp('(?:باركود|barcode)\\s*[:=]?\\s*(\\d{6,14})'));
    if (mBar) item.barcode = mBar[1];

    /* a unit word only names the unit when it stands alone: in «أرز 1كجم» the
       كجم belongs to the name, and taking it would leave a dangling "1" */
    UNIT_WORDS.forEach(function (u) {
      if (item.unit !== 'unit') return;
      var m = u[0].exec(f);
      if (!m) return;
      if (/\d\s*$/.test(f.slice(0, m.index))) return;
      used.push([m.index, m.index + m[0].length]);
      item.unit = u[1];
    });

    var rest = stripRanges(p.base, used);

    /* paper order: "كابل HDMI - 150 - 20" (name - price - qty) */
    var dash = /^(.*?)\s+[-–—]\s+(\d+(?:[.,]\d+)?)\s*(?:[-–—]\s*(\d+(?:[.,]\d+)?))?\s*$/.exec(rest);
    if (dash) {
      rest = dash[1];
      if (item.price == null) item.price = n(dash[2]);
      if (item.qty == null && dash[3] != null) item.qty = n(dash[3]);
    }

    /* remaining loose numbers, skipping sizes that belong to the name */
    var loose = [], re = /\d+(?:[.,]\d+)?/g, m2, fr = fold(rest);
    while ((m2 = re.exec(fr))) {
      if (SIZE_AFTER.test(fr.slice(m2.index + m2[0].length))) continue;
      loose.push({ v: n(m2[0]), i: m2.index, len: m2[0].length });
    }
    var guesses = [], cut = [];
    if (loose.length) {
      if (item.price == null) { item.price = loose[0].v; guesses.push('السعر'); cut.push([loose[0].i, loose[0].i + loose[0].len]); loose.shift(); }
      if (item.qty == null && loose.length) { item.qty = loose[0].v; guesses.push('الكمية'); cut.push([loose[0].i, loose[0].i + loose[0].len]); loose.shift(); }
      if (guesses.length) w.push('خدت أول رقمين على الترتيب (' + guesses.join(' ثم ') + ')؛ راجعهم قبل الإضافة.');
    }

    item.name = tidyName(stripRanges(rest, cut));
    if (!item.name) w.push('في سطر من غير اسم منتج واضح.');
    else if (item.price == null) w.push('«' + item.name + '» من غير سعر.');
    return { item: item, warnings: w };
  }

  function parseProducts(text) {
    var list = chunks(text), items = [], warnings = [];
    list = list.filter(function (c) { return !/^\s*(?:ضيف|اضف|اضافه|اضفلي|ضيفلي|سجل|زود)(?:\s|$)[^\d]*[:：]?$/.test(fold(c)); });
    list.forEach(function (c) {
      var r = parseOne(c);
      if (r.item.name || r.item.price != null) items.push(r.item);
      warnings = warnings.concat(r.warnings);
    });
    return { items: items, warnings: warnings };
  }

  /* ----------------------------------------------------------------- price */
  var PRICE_VERB = /^(?:غير|عدل|خلي|خلى|ظبط|حدد|update|set|make)\s+(?:سعر|الاسعار|price)\s*|^(?:سعر|price)\s+/;
  function parsePrice(text) {
    var base = clean(text), items = [], warnings = [];
    base.split(/\n+|\s*[؛;]\s*|\s*،\s*/).forEach(function (line) {
      if (!line.trim()) return;
      var p = pair(line), f = p.f, used = [];
      var m = new RegExp('(?:الي|لـ|ل|بقى|يبقى|ب|to|=)\\s*' + NUM + '\\s*' + CUR + '?\\s*$').exec(f);
      if (!m) m = new RegExp(NUM + '\\s*' + CUR + '?\\s*$').exec(f);
      var price = m ? n(m[1]) : null;
      if (m) used.push([m.index, m.index + m[0].length]);
      var name = tidyName(stripRanges(p.base, used)).replace(PRICE_VERB, '').replace(PRICE_VERB, '').trim();
      name = name.replace(/\s+(?:الي|لـ|ل)$/, '').trim();
      if (name && price != null) items.push({ name: name, price: price });
      else warnings.push('سطر السعر مش واضح: ' + line.trim());
    });
    return { items: items, warnings: warnings };
  }

  /* ------------------------------------------------------------------- docs */
  var CUSTOMER_RE = [
    /(?:لصالح|للعميل|لعميل|العميل|باسم|اسمه|علي\s+اسم|على\s+اسم|customer|for)\s*[:：]?\s*([^\n:：،,|]+?)(?=\s*(?:فيه|فيها|بيحتوي|يحتوي|بتتكون|يتكون|بـ|[:：]|$))/,
    /(?:^|\s)لـ?\s*([^\n:：،,|]+?)(?=\s*(?:فيه|فيها|بيحتوي|يحتوي|بتتكون|يتكون|[:：]|$))/,
    /(?:^|\s)to\s+([^\n:：,|]+?)(?=\s*(?:with|:|$))/
  ];
  var LINES_MARK = /(?:فيه|فيها|بيحتوي|يحتوي|بتتكون من|يتكون من|بـ)\s+/;

  function parseLine(chunk) {
    var p = pair(chunk), f = p.f, used = [];
    var qty = null, price = null;
    var mQ = new RegExp('(?:×|x|\\*)\\s*' + NUM).exec(f);
    if (!mQ) mQ = new RegExp(NUM + '\\s*(?:قطعه|قطعة|قطع|علبه|علبة|كيس|حبه|حبة|عدد|pcs?|units?)').exec(f);
    if (!mQ) mQ = new RegExp('(?:الكميه|الكمية|كمية|qty)\\s*[:=]?\\s*' + NUM).exec(f);
    if (mQ) { qty = n(mQ[1]); used.push([mQ.index, mQ.index + mQ[0].length]); }
    var mP = new RegExp('(?:سعر|price)\\s*[:=]?\\s*' + NUM).exec(f);
    if (!mP) mP = new RegExp('(?:بـ|ب)\\s*' + NUM + '\\s*' + CUR).exec(f);
    if (mP) { price = n(mP[1]); used.push([mP.index, mP.index + mP[0].length]); }
    var rest = stripRanges(p.base, used);
    var dash = rest.split(/\s*[-–—]\s*/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (dash.length >= 2) {
      var tail = dash.slice(1).map(function (s) { return n(s); });
      if (tail.every(function (x) { return x != null; })) {
        if (qty == null) qty = tail[0];
        if (price == null && tail.length > 1) price = tail[1];
        rest = dash[0];
      }
    }
    var mTail = new RegExp('\\s' + NUM + '\\s*$').exec(rest);
    if (mTail) {
      if (qty == null) qty = n(mTail[1]);
      rest = rest.slice(0, mTail.index);
    }
    return { name: tidyName(rest), qty: qty, price: price };
  }

  /* "أرز 2 زيت 1" is two items on one line: a number ends a line and the next
     word is a new product, unless that word is a size ("2 متر") or a currency. */
  var CURRENCY_WORD = /^(?:جنيه|ج\.م|ج|egp|le|pounds?)$/i;
  var QTY_WORD = /^(?:عدد|قطعه|قطعة|قطع|علبه|علبة|كيس|حبه|حبة|pcs?|units?)$/i;
  function splitItems(text) {
    var out = [];
    String(text).split(/\n+|،|,|\+|؛|;|\s+و\s+/).forEach(function (piece) {
      var words = piece.trim().split(/\s+/).filter(Boolean), cur = [];
      words.forEach(function (w, i) {
        cur.push(w);
        var next = words[i + 1];
        if (!next) return;
        if (!/\d$/.test(w)) return;
        if (SIZE_AFTER.test(' ' + next) || CURRENCY_WORD.test(next) || QTY_WORD.test(next) || /^\d/.test(next)) return;
        out.push(cur.join(' ')); cur = [];
      });
      if (cur.length) out.push(cur.join(' '));
    });
    return out.map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function parseDoc(text, kind) {
    var base = clean(text), warnings = [], customer = { name: '', phone: '' }, lines = [], discount = 0;
    var f = fold(base);
    var custRange = null;
    for (var i = 0; i < CUSTOMER_RE.length; i++) {
      var m = CUSTOMER_RE[i].exec(f);
      if (m) {
        var at = m.index + m[0].indexOf(m[1]);
        customer.name = tidyName(base.slice(at, at + m[1].length).split(/[:：،,]/)[0]);
        custRange = [m.index, m.index + m[0].length];
        break;
      }
    }
    var phone = /(01\d{9})/.exec(base);
    if (phone) customer.phone = phone[1];
    if (!customer.name) warnings.push('العميل مش مذكور: اكتبه في الخانة قبل الإصدار.');

    var dPct = /خصم\s*(\d+(?:[.,]\d+)?)\s*%/.exec(f);
    var dAmt = /خصم\s*(\d+(?:[.,]\d+)?)/.exec(f);
    if (dPct) discount = { type: 'percent', value: n(dPct[1]) };
    else if (dAmt) discount = { type: 'amount', value: n(dAmt[1]) };

    /* «فاتورة لأحمد محمود: أرز 2، زيت 1» - everything before the colon is the
       header, everything after it is the item list. Without a colon fall back
       to removing the customer and cutting at the lines marker. */
    var rest;
    var colon = /[:：]/.exec(base);
    if (colon) {
      rest = base.slice(colon.index + 1);
    } else {
      rest = base;
      if (custRange) rest = base.slice(0, custRange[0]) + ' ' + base.slice(custRange[1]);
      var cut = LINES_MARK.exec(fold(rest));
      if (cut) rest = rest.slice(cut.index + cut[0].length);
    }
    if (phone) rest = rest.replace(phone[0], ' ');
    if (dAmt) rest = rest.replace(dAmt[0], ' ');
    splitItems(rest).forEach(function (s) {
      var l = parseLine(s);
      if (!l.name) return;
      lines.push({ name: l.name, qty: l.qty == null ? 1 : l.qty, price: l.price });
    });
    if (!lines.length) warnings.push('مفيش أصناف في الطلب: اكتب «' + (kind === 'quote' ? 'عرض سعر' : 'فاتورة') + ' لأحمد: أرز 2، زيت 1».');
    return { customer: customer, lines: lines, discount: discount, warnings: warnings };
  }

  var brain = {
    clean: clean, fold: fold, classify: classify,
    parseProducts: parseProducts, parsePrice: parsePrice, parseDoc: parseDoc,
    parseOne: parseOne, parseLine: parseLine, _chunks: chunks, _tidy: tidyName
  };
  G.UnoAssistBrain = brain;
  if (typeof module !== 'undefined' && module.exports) module.exports = brain;
})(typeof window !== 'undefined' ? window : globalThis);
