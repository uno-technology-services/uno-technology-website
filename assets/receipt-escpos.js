/* UNO ESC/POS export: printer-agnostic receipt bytes (58mm = 32 cols, 80mm = 48 cols). window.UnoEscPos / require().
   Works offline, no network. Arabic modes: 'cp1256' (printer firmware must support the code page and shaping),
   'latin' (uses English names, always safe), 'raster' (caller supplies bitmaps from canvas: reliable on any printer). */
(function (root) {
  var W = typeof window !== 'undefined' ? window : root;
  var ESC = 0x1b, GS = 0x1d, LF = 0x0a;
  /* Windows-1256 high half (0x80..0xFF) */
  var CP1256 = '€پ‚ƒ„…†‡ˆ‰ٹ‹Œچژڈگ‘’“”•–—ک™ڑ›œ‌‍ں\u00a0،¢£¤¥¦§¨©ھ«¬\u00ad®¯°±²³´µ¶·¸¹؛»¼½¾؟ہءآأؤإئابةتثجحخدذرزسشصض×طظعغـفقكàلâمنهوçèéêëىيîïôùûü\u200e\u200fے';
  var AR_MAP = {}; for (var i = 0; i < CP1256.length; i++) AR_MAP[CP1256[i]] = 0x80 + i;
  function isArabic(t) { return /[\u0600-\u06FF]/.test(t); }
  function digits(t) { return String(t).replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x660); }).replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x6F0); }); }
  function enc(t) { t = digits(t); var o = []; for (var k = 0; k < t.length; k++) { var ch = t[k], c = t.charCodeAt(k); if (c < 0x80) o.push(c); else if (AR_MAP[ch] != null) o.push(AR_MAP[ch]); else o.push(0x3f); } return o; }
  function wrap(t, n) { var out = [], line = ''; String(t).split(/\s+/).forEach(function (w) { while (w.length > n) { if (line) { out.push(line); line = ''; } out.push(w.slice(0, n)); w = w.slice(n); } if (!line) line = w; else if ((line + ' ' + w).length <= n) line += ' ' + w; else { out.push(line); line = w; } }); if (line) out.push(line); return out; }
  /* two-column row: label and value, value flush to the far edge. rtl swaps sides. */
  function row(a, b, n, rtl) { a = String(a); b = String(b); var room = n - b.length - 1; if (room < 1) room = 1; var lines = wrap(a, room); if (!lines.length) lines = ['']; return lines.map(function (l, i) { var v = i === lines.length - 1 ? b : ''; var gap = Math.max(1, n - l.length - v.length); return rtl ? v + ' '.repeat(gap) + l : l + ' '.repeat(gap) + v; }); }
  function center(t, n) { t = String(t).slice(0, n); var p = Math.floor((n - t.length) / 2); return ' '.repeat(Math.max(0, p)) + t; }
  function nfx(v, d) { return (Number(v) || 0).toFixed(d == null ? 2 : d).replace(/\B(?=(\d{3})+(?!\d))/g, function (m, o, str) { return str.indexOf('.') > -1 && o > str.indexOf('.') ? '' : ','; }); }
  function mny(v) { var s = ((Number(v) || 0) / 100).toFixed(2), p = s.split('.'); return p[0].replace(/\B(?=(\d{3})+$)/g, ',') + '.' + p[1]; }
  var NAMES = { cash: ['نقدي', 'Cash'], card: ['بطاقة', 'Card'], transfer: ['تحويل', 'Transfer'], wallet: ['محفظة', 'Wallet'], other: ['أخرى', 'Other'] };

  /* Convert RGBA pixels to a GS v 0 raster block (1 = black). */
  function rasterBlock(w, h, rgba, threshold) {
    threshold = threshold == null ? 128 : threshold; var bw = Math.ceil(w / 8), out = [GS, 0x76, 0x30, 0, bw & 255, bw >> 8, h & 255, h >> 8];
    for (var y = 0; y < h; y++) for (var bx = 0; bx < bw; bx++) { var byte = 0; for (var b = 0; b < 8; b++) { var x = bx * 8 + b, on = 0; if (x < w) { var q = (y * w + x) * 4, a = rgba[q + 3] / 255, lum = (0.299 * rgba[q] + 0.587 * rgba[q + 1] + 0.114 * rgba[q + 2]) * a + 255 * (1 - a); on = lum < threshold ? 1 : 0; } byte = (byte << 1) | on; } out.push(byte); }
    return out;
  }
  /* Browser only: draw text lines with Alexandria to a canvas and return a raster block (any printer prints Arabic correctly). */
  function canvasRaster(lines, o) {
    o = o || {}; var dots = o.dots || 576, fs = o.fontPx || 24, rtl = !!o.rtl, lh = Math.round(fs * 1.5);
    var cv = document.createElement('canvas'); cv.width = dots; cv.height = lh * lines.length + 8; var g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#000'; g.font = (o.bold ? '700 ' : '400 ') + fs + 'px Alexandria'; g.direction = rtl ? 'rtl' : 'ltr'; g.textBaseline = 'middle';
    lines.forEach(function (ln, i) { var y = 4 + lh * i + lh / 2; if (typeof ln === 'string') { g.textAlign = rtl ? 'right' : 'left'; g.fillText(ln, rtl ? dots : 0, y); } else { g.textAlign = 'left'; g.fillText(ln[1], 0, y); g.textAlign = 'right'; g.fillText(ln[0], dots, y); } });
    var d = g.getImageData(0, 0, cv.width, cv.height); return rasterBlock(cv.width, cv.height, d.data);
  }

  /* Builds the plain text lines (logical order) for the receipt. */
  function lines(inv, c, o) {
    var tpl = c.tpl || 'th80', cols = o.cols || (tpl === 'th58' ? 32 : 48), ar = c.lang === 'ar' && o.arabic !== 'latin', rtl = ar;
    var T = function (a, e) { return ar ? a : e; }, co = c.co || {}, cf = c.cfg || {}, sh = cf.show || {}, tx = cf.text || {}, on = function (k) { return sh[k] !== false; };
    var L = [], push = function (t, st) { L.push({ t: t, st: st || '' }); }, sep = function (ch) { push((ch || '-').repeat(cols)); };
    var nm = ar ? co.nameAr : (co.nameEn || co.nameAr && c.lang !== 'ar' ? co.nameEn : co.nameEn); nm = nm || co.nameEn || co.nameAr || '';
    if (c.reprint) push(center(T('نسخة مكررة', 'DUPLICATE COPY') + (typeof c.reprint === 'number' && c.reprint > 1 ? ' ' + c.reprint : ''), cols), 'b');
    if (on('name') && nm) push(center(nm, cols), 'bc');
    var addr = tx['address' + (c.lang === 'ar' ? '_ar' : '_en')] || (ar ? co.addrAr : co.addrEn); if (on('address') && addr) wrap(addr, cols).forEach(function (a) { push(center(a, cols)); });
    var phone = tx.phone || co.phone; if (on('phone') && phone) push(center(T('هاتف ', 'Tel ') + phone, cols));
    var taxv = co.taxNo || (cf.tax_fallback_phone !== false ? phone : ''); if (on('tax') && taxv) push(center(T('الرقم الضريبي ', 'Tax No ') + taxv, cols));
    sep();
    var d = new Date(inv.created_at), p2 = function (x) { return (x < 10 ? '0' : '') + x; };
    var dts = p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
    row(T('فاتورة', 'Invoice'), inv.number, cols, rtl).forEach(function (x) { push(x); });
    row(T('التاريخ', 'Date'), dts, cols, rtl).forEach(function (x) { push(x); });
    if (on('cashier') && c.cashier) row(T('الكاشير', 'Cashier'), c.cashier, cols, rtl).forEach(function (x) { push(x); });
    if (on('customer') && c.customer) row(T('العميل', 'Customer'), c.customer, cols, rtl).forEach(function (x) { push(x); });
    sep();
    (inv.lines || []).forEach(function (l) {
      var name = ar ? (l.name_ar || l.name_en) : (l.name_en || l.name_ar), w = l.qty_kind === 'weight';
      var unit = w ? (ar ? (l.unit_ar || 'كجم') : (l.unit_en || 'kg')) : '';
      var q = w ? nfx(l.qty / 1000, 3) + ' ' + unit : String(l.qty);
      wrap(name, cols).forEach(function (x) { push(rtl ? ' '.repeat(cols - x.length) + x : x, 'b'); });
      row(q + ' x ' + mny(l.unit_price) + (w ? '/' + unit : ''), mny(l.amount), cols, rtl).forEach(function (x) { push(x); });
      if (l.discount) row(T('خصم', 'Disc'), '-' + mny(l.discount), cols, rtl).forEach(function (x) { push(x); });
    });
    sep();
    var disc = (inv.invoice_discount || 0) + (inv.lines || []).reduce(function (s, l) { return s + (l.discount || 0); }, 0), net = inv.total - inv.tax;
    var R = function (a, b, st) { row(a, b, cols, rtl).forEach(function (x) { push(x, st); }); };
    R(T('قبل الضريبة', 'Subtotal'), mny(net + disc));
    if (disc) R(T('الخصم', 'Discount'), '-' + mny(disc));
    R(T('ضريبة 14%', 'VAT 14%'), mny(inv.tax));
    R(T('الإجمالي', 'TOTAL'), mny(inv.total), 'b');
    (inv.payments || []).forEach(function (p) { var nmx = NAMES[p.method]; R(nmx ? nmx[ar ? 0 : 1] : p.method, mny(p.amount)); });
    if ((inv.change_due || 0) > 0) R(T('الباقي', 'Change'), mny(inv.change_due), 'b');
    sep();
    if (on('thanks')) push(center(tx['thanks_' + (c.lang === 'ar' ? 'ar' : 'en')] || T('شكرا لزيارتكم', 'Thank you'), cols));
    if (on('footer') && tx['footer_' + (c.lang === 'ar' ? 'ar' : 'en')]) wrap(tx['footer_' + (c.lang === 'ar' ? 'ar' : 'en')], cols).forEach(function (x) { push(center(x, cols)); });
    if (c.reprint) push(center(T('نسخة مكررة', 'DUPLICATE COPY'), cols), 'b');
    return { L: L, cols: cols, ar: ar };
  }

  /* o: {cols, arabic:'cp1256'|'latin'|'raster', codepage:n (ESC t, default 50 = WPC1256 on most Arabic-capable units; verify per printer), cut:true, drawer:false, copies:1, feed:3, qr:true, raster:fn(lines)->bytes} */
  function build(inv, c, o) {
    o = o || {}; c = c || {}; var B = [], put = function (a) { for (var i = 0; i < a.length; i++) B.push(a[i]); };
    var r = lines(inv, c, o), copies = Math.max(1, Math.min(9, o.copies || 1));
    for (var k = 0; k < copies; k++) {
      put([ESC, 0x40]);
      if (o.drawer) put([ESC, 0x70, 0, 25, 250]);
      var raster = o.arabic === 'raster' && typeof o.raster === 'function' && c.lang === 'ar';
      if (raster) { put(o.raster(r.L.map(function (x) { return x.t; }), { dots: r.cols === 32 ? 384 : 576, rtl: true })); }
      else {
        if (r.ar) put([ESC, 0x74, o.codepage == null ? 50 : o.codepage]); else put([ESC, 0x74, 0]);
        r.L.forEach(function (x) { put([ESC, 0x45, x.st.indexOf('b') > -1 ? 1 : 0]); put(enc(x.t)); put([LF]); });
        put([ESC, 0x45, 0]);
      }
      if (o.qr !== false && inv.number) { var q = ['UNO', inv.number, (inv.total / 100).toFixed(2), (inv.tax / 100).toFixed(2)].join('|'), qb = enc(q), n = qb.length + 3;
        put([ESC, 0x61, 1, GS, 0x28, 0x6b, 4, 0, 0x31, 0x41, 0x32, 0, GS, 0x28, 0x6b, 3, 0, 0x31, 0x43, 4, GS, 0x28, 0x6b, 3, 0, 0x31, 0x45, 0x31, GS, 0x28, 0x6b, n & 255, n >> 8, 0x31, 0x50, 0x30]); put(qb); put([GS, 0x28, 0x6b, 3, 0, 0x31, 0x51, 0x30, LF, ESC, 0x61, 0]); }
      put([ESC, 0x64, o.feed == null ? 3 : o.feed]);
      if (o.cut !== false) put([GS, 0x56, 0x42, 0]);
    }
    return Uint8Array.from(B);
  }
  /* Minimal ESC/POS reader used by tests and by "preview what will print": returns {text, cuts, drawer, codepage, qr, raster}. */
  function decode(bytes) {
    var out = { text: '', cuts: 0, drawer: 0, codepage: null, qr: null, raster: 0, bold: 0 }, i = 0, cur = '';
    var dec = function (b) { if (b < 0x80) return String.fromCharCode(b); var ch = CP1256[b - 0x80]; return ch; };
    while (i < bytes.length) { var b = bytes[i];
      if (b === ESC) { var c2 = bytes[i + 1]; if (c2 === 0x40) i += 2; else if (c2 === 0x74) { out.codepage = bytes[i + 2]; i += 3; } else if (c2 === 0x45) { if (bytes[i + 2]) out.bold++; i += 3; } else if (c2 === 0x61) i += 3; else if (c2 === 0x70) { out.drawer++; i += 5; } else if (c2 === 0x64) { out.text += cur ? '' : ''; i += 3; } else i += 2; }
      else if (b === GS) { var g2 = bytes[i + 1];
        if (g2 === 0x56) { out.cuts++; i += 4; }
        else if (g2 === 0x76) { var bw = bytes[i + 4] | bytes[i + 5] << 8, h = bytes[i + 6] | bytes[i + 7] << 8; out.raster += bw * h; i += 8 + bw * h; }
        else if (g2 === 0x28) { var pl = bytes[i + 3] | bytes[i + 4] << 8, fn = bytes[i + 6]; if (fn === 0x50) { out.qr = ''; for (var j = 0; j < pl - 3; j++) out.qr += String.fromCharCode(bytes[i + 8 + j]); } i += 5 + pl; }
        else i += 2; }
      else if (b === LF) { out.text += cur + '\n'; cur = ''; i++; }
      else { cur += dec(b); i++; } }
    out.text += cur; return out;
  }
  function download(bytes, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' })); a.download = name || 'receipt.bin'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
  /* Optional direct path where the browser supports it (WebUSB/WebSerial): never required, and never used without a user gesture. */
  function sendSerial(bytes) { if (!navigator.serial) return Promise.reject(new Error('WebSerial unavailable')); return navigator.serial.requestPort().then(function (p) { return p.open({ baudRate: 9600 }).then(function () { var w = p.writable.getWriter(); return w.write(bytes).then(function () { w.releaseLock(); return p.close(); }); }); }); }
  var API = { build: build, decode: decode, lines: lines, rasterBlock: rasterBlock, canvasRaster: canvasRaster, download: download, sendSerial: sendSerial, enc: enc, wrap: wrap };
  W.UnoEscPos = API; if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
