/* UNO quote document renderer (preview build, not wired into the staff app yet).
   UNO_QDOC.html(q, s) returns a self-contained A4 page. q = quote, s = company settings (empty values are not printed).
   Languages: ar en fr de es tr (labels). Amount in words: ar, en. Cost and profit are never read here. */
(function () {
  'use strict';
  var D = {
    ar: { dir: 'rtl', quote: 'عرض سعر', no: 'رقم العرض', date: 'تاريخ الإصدار', valid: 'ساري حتى', ref: 'المشروع / المرجع', to: 'مقدم إلى', phone: 'الهاتف', company: 'الشركة', addr: 'العنوان', tax: 'الرقم الضريبي', contact: 'مسؤول التواصل', item: 'البند', code: 'الكود', unit: 'الوحدة', qty: 'الكمية', price: 'سعر الوحدة', disc: 'خصم', total: 'الإجمالي', sub: 'الإجمالي الفرعي', discount: 'الخصم', vat: 'ضريبة القيمة المضافة', grand: 'الإجمالي النهائي', words: 'المبلغ كتابةً', terms: 'الشروط والملاحظات', pay: 'شروط الدفع', deposit: 'الدفعة المقدمة', delivery: 'مدة التسليم', warranty: 'الضمان', install: 'التركيب', bank: 'بيانات الدفع', by: 'أعدّه', stamp: 'التوقيع والختم', accept: 'قبول العميل', name: 'الاسم', sign: 'التوقيع', dt: 'التاريخ', cur: 'ج.م', draft: 'مسودة', notq: 'هذا عرض سعر وليس فاتورة.', crn: 'السجل التجاري', taxc: 'البطاقة الضريبية', scan: 'امسح للبحث عن العرض' },
    en: { dir: 'ltr', quote: 'Quotation', no: 'Quote no.', date: 'Issue date', valid: 'Valid until', ref: 'Project / reference', to: 'Prepared for', phone: 'Phone', company: 'Company', addr: 'Address', tax: 'Tax ID', contact: 'Contact person', item: 'Description', code: 'Code', unit: 'Unit', qty: 'Qty', price: 'Unit price', disc: 'Disc.', total: 'Total', sub: 'Subtotal', discount: 'Discount', vat: 'VAT', grand: 'Grand total', words: 'Amount in words', terms: 'Terms and notes', pay: 'Payment terms', deposit: 'Deposit', delivery: 'Delivery time', warranty: 'Warranty', install: 'Installation', bank: 'Payment details', by: 'Prepared by', stamp: 'Signature and stamp', accept: 'Customer acceptance', name: 'Name', sign: 'Signature', dt: 'Date', cur: 'EGP', draft: 'Draft', notq: 'This is a quotation, not an invoice.', crn: 'Commercial register', taxc: 'Tax card', scan: 'Scan to look up this quote' },
    fr: { dir: 'ltr', quote: 'Devis', no: 'N° de devis', date: "Date d'émission", valid: "Valable jusqu'au", ref: 'Projet / référence', to: 'Établi pour', phone: 'Téléphone', company: 'Société', addr: 'Adresse', tax: 'N° fiscal', contact: 'Contact', item: 'Désignation', code: 'Code', unit: 'Unité', qty: 'Qté', price: 'Prix unitaire', disc: 'Rem.', total: 'Total', sub: 'Sous-total', discount: 'Remise', vat: 'TVA', grand: 'Total général', words: 'Montant en lettres', terms: 'Conditions et notes', pay: 'Conditions de paiement', deposit: 'Acompte', delivery: 'Délai de livraison', warranty: 'Garantie', install: 'Installation', bank: 'Moyens de paiement', by: 'Établi par', stamp: 'Signature et cachet', accept: 'Acceptation du client', name: 'Nom', sign: 'Signature', dt: 'Date', cur: 'EGP', draft: 'Brouillon', notq: "Ceci est un devis, pas une facture.", crn: 'Registre du commerce', taxc: 'Carte fiscale', scan: 'Scannez pour retrouver ce devis' },
    de: { dir: 'ltr', quote: 'Angebot', no: 'Angebotsnr.', date: 'Datum', valid: 'Gültig bis', ref: 'Projekt / Referenz', to: 'Erstellt für', phone: 'Telefon', company: 'Firma', addr: 'Adresse', tax: 'Steuernr.', contact: 'Ansprechpartner', item: 'Beschreibung', code: 'Code', unit: 'Einheit', qty: 'Menge', price: 'Einzelpreis', disc: 'Rab.', total: 'Summe', sub: 'Zwischensumme', discount: 'Rabatt', vat: 'MwSt.', grand: 'Gesamtsumme', words: 'Betrag in Worten', terms: 'Bedingungen und Hinweise', pay: 'Zahlungsbedingungen', deposit: 'Anzahlung', delivery: 'Lieferzeit', warranty: 'Garantie', install: 'Installation', bank: 'Zahlungsdaten', by: 'Erstellt von', stamp: 'Unterschrift und Stempel', accept: 'Annahme durch den Kunden', name: 'Name', sign: 'Unterschrift', dt: 'Datum', cur: 'EGP', draft: 'Entwurf', notq: 'Dies ist ein Angebot, keine Rechnung.', crn: 'Handelsregister', taxc: 'Steuerkarte', scan: 'Scannen, um dieses Angebot zu finden' },
    es: { dir: 'ltr', quote: 'Presupuesto', no: 'N.º de presupuesto', date: 'Fecha de emisión', valid: 'Válido hasta', ref: 'Proyecto / referencia', to: 'Preparado para', phone: 'Teléfono', company: 'Empresa', addr: 'Dirección', tax: 'ID fiscal', contact: 'Contacto', item: 'Descripción', code: 'Código', unit: 'Unidad', qty: 'Cant.', price: 'Precio unitario', disc: 'Dto.', total: 'Total', sub: 'Subtotal', discount: 'Descuento', vat: 'IVA', grand: 'Total general', words: 'Importe en letras', terms: 'Condiciones y notas', pay: 'Condiciones de pago', deposit: 'Anticipo', delivery: 'Plazo de entrega', warranty: 'Garantía', install: 'Instalación', bank: 'Datos de pago', by: 'Preparado por', stamp: 'Firma y sello', accept: 'Aceptación del cliente', name: 'Nombre', sign: 'Firma', dt: 'Fecha', cur: 'EGP', draft: 'Borrador', notq: 'Esto es un presupuesto, no una factura.', crn: 'Registro mercantil', taxc: 'Tarjeta fiscal', scan: 'Escanee para buscar este presupuesto' },
    tr: { dir: 'ltr', quote: 'Teklif', no: 'Teklif no', date: 'Düzenleme tarihi', valid: 'Geçerlilik', ref: 'Proje / referans', to: 'Hazırlanan', phone: 'Telefon', company: 'Şirket', addr: 'Adres', tax: 'Vergi no', contact: 'İlgili kişi', item: 'Açıklama', code: 'Kod', unit: 'Birim', qty: 'Adet', price: 'Birim fiyat', disc: 'İnd.', total: 'Toplam', sub: 'Ara toplam', discount: 'İndirim', vat: 'KDV', grand: 'Genel toplam', words: 'Yazıyla tutar', terms: 'Şartlar ve notlar', pay: 'Ödeme şartları', deposit: 'Peşinat', delivery: 'Teslim süresi', warranty: 'Garanti', install: 'Kurulum', bank: 'Ödeme bilgileri', by: 'Hazırlayan', stamp: 'İmza ve kaşe', accept: 'Müşteri onayı', name: 'Ad', sign: 'İmza', dt: 'Tarih', cur: 'EGP', draft: 'Taslak', notq: 'Bu bir tekliftir, fatura değildir.', crn: 'Ticaret sicil', taxc: 'Vergi levhası', scan: 'Bu teklifi bulmak için tarayın' }
  };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  /* amount in words */
  var A1 = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
  var A10 = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
  var A100 = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
  function ar999(n) {
    var p = [], h = Math.floor(n / 100), r = n % 100;
    if (h) p.push(A100[h]);
    if (r) { if (r < 20) p.push(A1[r]); else { var u = r % 10, t = Math.floor(r / 10); p.push(u ? A1[u] + ' و' + A10[t] : A10[t]); } }
    return p.join(' و');
  }
  function arWords(n) {
    if (n === 0) return 'صفر';
    var mi = Math.floor(n / 1e6), th = Math.floor((n % 1e6) / 1000), r = n % 1000, p = [];
    if (mi) p.push(mi === 1 ? 'مليون' : mi === 2 ? 'مليونان' : mi <= 10 ? ar999(mi) + ' ملايين' : ar999(mi) + ' مليون');
    if (th) {
      var w;
      if (th === 1) w = 'ألف'; else if (th === 2) w = 'ألفان'; else if (th <= 10) w = ar999(th) + ' آلاف'; else w = ar999(th) + ' ألف';
      p.push(w);
    }
    if (r) p.push(ar999(r));
    return p.join(' و');
  }
  var E1 = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  var E10 = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  function en999(n) {
    var p = [], h = Math.floor(n / 100), r = n % 100;
    if (h) p.push(E1[h] + ' hundred');
    if (r) { if (r < 20) p.push(E1[r]); else p.push(E10[Math.floor(r / 10)] + (r % 10 ? '-' + E1[r % 10] : '')); }
    return p.join(' ');
  }
  function enWords(n) {
    if (n === 0) return 'zero';
    var m = Math.floor(n / 1e6), th = Math.floor((n % 1e6) / 1000), r = n % 1000, p = [];
    if (m) p.push(en999(m) + ' million'); if (th) p.push(en999(th) + ' thousand'); if (r) p.push(en999(r));
    return p.join(' ');
  }
  function words(total, lang) {
    var n = Math.floor(total + 1e-9), c = Math.round((total - n) * 100);
    if (lang === 'ar') { var m = n % 100, cu = (m >= 3 && m <= 10) ? 'جنيهات مصرية' : (m >= 11) ? 'جنيهًا مصريًا' : 'جنيه مصري'; var cuw = (n === 1) ? 'جنيه مصري واحد' : (n === 2) ? 'جنيهان مصريان' : null; return (cuw ? (n === 1 ? 'جنيه مصري واحد' : 'جنيهان مصريان') : (n === 200 ? 'مائتا ' + 'جنيه مصري' : arWords(n) + ' ' + cu)) + (c ? ' و' + arWords(c) + ' قرشًا' : '') + ' فقط لا غير'; }
    if (lang === 'en') { var s = enWords(n) + ' Egyptian pounds' + (c ? ' and ' + enWords(c) + ' piasters' : '') + ' only'; return s.charAt(0).toUpperCase() + s.slice(1); }
    return '';
  }
  function fmt(n, lang) { return Number(n || 0).toLocaleString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { maximumFractionDigits: 2, minimumFractionDigits: 0 }); }
  var CSS = '.qd{box-sizing:border-box;width:210mm;min-height:297mm;margin:0 auto;padding:13mm 14mm 16mm;background:#fff;color:#191A1E;font-family:Alexandria,Inter,Arial,sans-serif;font-size:12px;line-height:1.55;position:relative;overflow:hidden}' +
    '.qd *{box-sizing:border-box}.qd .hd{display:flex;align-items:center;justify-content:space-between;gap:14px;padding-bottom:12px;border-bottom:1.5px solid #F65A00}' +
    '.qd .brand{display:flex;align-items:center;gap:12px}.qd .brand img{width:74px;height:74px;object-fit:contain}.qd .brand img.lh{width:auto;height:62px;max-width:230px}.qd .cn{font-size:20px;font-weight:800;line-height:1.25}.qd .cs{color:#5D6168;font-size:11px;margin-top:2px}' +
    '.qd .tt{text-align:end}.qd .tt h1{margin:0;font-size:22px;font-weight:700;color:#191A1E}.qd .tt .nm{font-size:15px;font-weight:700;margin-top:2px}.qd .st{display:inline-block;margin-top:6px;padding:2px 10px;border:1px solid #E4C9B8;border-radius:99px;color:#B04A10;font-size:11px;font-weight:600}' +
    '.qd .meta{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:18px}.qd .box{border:1px solid #ECEEF0;border-radius:8px;padding:10px 14px}.qd .box h3{margin:0 0 5px;font-size:10px;letter-spacing:.06em;color:#8a8f98;font-weight:700;text-transform:uppercase}' +
    '.qd .kv{display:flex;justify-content:space-between;gap:10px;padding:1px 0}.qd .kv span:first-child{color:#5D6168}.qd .kv b{font-weight:700}' +
    '.qd table{width:100%;border-collapse:collapse;margin-top:14px}.qd th{background:#F6F7F8;text-align:start;padding:8px 8px;font-size:10.5px;color:#4a4e55;border-bottom:1px solid #F65A00}.qd td{padding:8px 8px;border-bottom:1px solid #EEF0F2;vertical-align:top;font-variant-numeric:tabular-nums}' +
    '.qd td.n,.qd th.n{text-align:end;white-space:nowrap}.qd .tot{display:flex;justify-content:flex-end;margin-top:12px}.qd .tb{min-width:250px}.qd .tb .r{display:flex;justify-content:space-between;gap:20px;padding:3px 0}.qd .tb .g{margin-top:4px;padding:8px 12px;background:#F65A00;color:#fff;border-radius:6px;font-size:14px;font-weight:700}' +
    '.qd .wd{margin-top:10px;padding:8px 12px;background:#F8F5F2;border-radius:8px;font-size:12px}.qd .wd b{color:#C24700}' +
    '.qd .tm{margin-top:14px;padding:10px 14px;border:1px solid #ECEEF0;border-radius:8px}.qd .tm h3{margin:0 0 4px;font-size:11px;color:#C24700}.qd .tm div{padding:1px 0;white-space:pre-line}' +
    '.qd .sg{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:22px;align-items:end}.qd .sg .b{border:1px solid #ECEEF0;border-radius:8px;padding:8px 14px;min-height:92px}.qd .sg h3{margin:0 0 4px;font-size:10.5px;color:#5D6168}' +
    '.qd .ln{display:flex;gap:8px;align-items:flex-end;margin-top:14px;font-size:10.5px;color:#5D6168}.qd .ln i{flex:1;border-bottom:1px solid #999;height:14px}' +
    '.qd .bcw{text-align:center;margin-top:22px;direction:ltr}.qd .bcw svg{display:block;margin:0 auto;height:44px;width:auto;max-width:260px}.qd .bcw .bn{font-size:12px;letter-spacing:.12em;margin-top:2px;color:#191A1E;font-variant-numeric:tabular-nums}' +
    '.qd .ft{margin-top:16px;padding-top:8px;border-top:1px solid #ECEEF0;display:flex;justify-content:space-between;color:#8a8f98;font-size:10px}' +
    '.qd .wm{position:absolute;left:50%;top:52%;width:380px;transform:translate(-50%,-50%);opacity:.025;pointer-events:none}.qd>*:not(.wm){position:relative}';
  function ldisc(x) { var d = Number(x.disc || 0); return x.disc_type === 'percent' ? x.qty * x.price * d / 100 : d; }
  function html(q, s, opts) {
    opts = opts || {}; s = s || {}; var lang = D[q.lang] ? q.lang : 'ar', L = D[lang], F = function (n) { return fmt(n, lang); };
    var lines = q.lines || [], sub = lines.reduce(function (a, x) { return a + x.qty * x.price - ldisc(x); }, 0);
    var anyCode = lines.some(function (x) { return x.code; }), anyUnit = lines.some(function (x) { return x.unit; }), anyDisc = lines.some(function (x) { return x.disc; });
    var disc = Number(q.discount || 0), vr = q.vat_rate == null ? null : Number(q.vat_rate), base = Math.max(0, sub - disc), vat = vr ? base * vr / 100 : 0, grand = Math.round((base + vat) * 100) / 100;
    var date = new Date(q.at || Date.now()), dl = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
    var cname = lang === 'ar' ? (s.name_ar || '') : (s.name_en || s.name_ar || '');
    var no = q.no ? String(q.no) : L.draft;
    function kv(k, v) { return v ? '<div class="kv"><span>' + esc(k) + '</span><b>' + esc(v) + '</b></div>' : ''; }
    var cust = kv(L.company, q.customer_company) + kv(L.phone, q.customer_phone) + kv(L.addr, q.customer_address) + kv(L.tax, q.customer_tax_id) + kv(L.contact, q.customer_contact);
    var rows = lines.map(function (x, i) {
      return '<tr><td class="n">' + (i + 1) + '</td>' + (anyCode ? '<td>' + esc(x.code || '') + '</td>' : '') + '<td>' + esc(x.name) + '</td>' + (anyUnit ? '<td>' + esc(x.unit || '') + '</td>' : '') + '<td class="n">' + F(x.qty) + '</td><td class="n">' + F(x.price) + '</td>' + (anyDisc ? '<td class="n">' + (x.disc ? (x.disc_type === 'percent' ? x.disc + '%' : F(x.disc)) : '') + '</td>' : '') + '<td class="n"><b>' + F(x.qty * x.price - ldisc(x)) + '</b></td></tr>';
    }).join('');
    var tm = [[L.pay, q.pay_terms], [L.deposit, q.deposit], [L.delivery, q.delivery], [L.warranty, q.warranty], [L.install, q.install_note]].filter(function (a) { return a[1]; }).map(function (a) { return '<div><b>' + esc(a[0]) + ':</b> ' + esc(a[1]) + '</div>'; }).join('') + (q.public_note ? '<div>' + esc(q.public_note) + '</div>' : '');
    var bank = s.bank ? '<div class="tm"><h3>' + esc(L.bank) + '</h3><div>' + esc(s.bank) + '</div></div>' : '';
    var bt = opts.barcodeText || (q.no ? 'Q' + q.no : ''), bc = ''; try { bc = (window.UnoQBC && bt) ? '<div class="bcw">' + window.UnoQBC.svg(bt, { module: 2, height: 56, quiet: 10 }) + '<div class="bn">' + esc(bt) + '</div></div>' : ''; } catch (e) {}
    var legal = [s.reg ? L.crn + ': ' + s.reg : '', s.tax ? L.taxc + ': ' + s.tax : ''].filter(Boolean).join('  |  ');
    var wd = words(grand, lang);
    return '<style>' + CSS + '</style><div class="qd" dir="' + L.dir + '" lang="' + lang + '">' + (s.watermark === false || s.logo === 'none' ? '' : '<img class="wm" src="assets/quote-mark.png" alt="">') +
      '<div class="hd"><div class="brand">' + (s.logo === 'horizontal' ? '<img class="lh" src="assets/quote-logo-h.png" alt="">' : s.logo === 'none' ? '' : '<img src="assets/quote-mark.png" alt="">') + '<div>' + (s.logo === 'horizontal' ? '' : '<div class="cn">' + esc(cname) + '</div>') + '<div class="cs">' + esc([s.show_address === true ? s.address : '', s.show_phone === false ? '' : s.phone].filter(Boolean).join(' · ')) + '</div>' + (legal ? '<div class="cs">' + esc(legal) + '</div>' : '') + '</div></div>' +
      '<div class="tt"><h1>' + esc(L.quote) + '</h1><div class="nm">#' + esc(no) + '</div>' + (q.status === 'draft' ? '<span class="st">' + esc(L.draft) + '</span>' : '') + '</div></div>' +
      '<div class="meta"><div class="box"><h3>' + esc(L.to) + '</h3><div class="kv"><b style="font-size:14px">' + esc(q.customer_name || '') + '</b></div>' + cust + '</div>' +
      '<div class="box"><h3>' + esc(L.quote) + '</h3>' + kv(L.no, no) + kv(L.date, date.toLocaleDateString(dl)) + kv(L.valid, q.valid_until ? new Date(q.valid_until).toLocaleDateString(dl) : '') + kv(L.ref, q.title) + '</div></div>' +
      '<table><thead><tr><th class="n">#</th>' + (anyCode ? '<th>' + esc(L.code) + '</th>' : '') + '<th style="width:100%">' + esc(L.item) + '</th>' + (anyUnit ? '<th>' + esc(L.unit) + '</th>' : '') + '<th class="n">' + esc(L.qty) + '</th><th class="n">' + esc(L.price) + '</th>' + (anyDisc ? '<th class="n">' + esc(L.disc) + '</th>' : '') + '<th class="n">' + esc(L.total) + '</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="tot"><div class="tb">' + ((disc > 0 || vr) ? '<div class="r"><span>' + esc(L.sub) + '</span><span>' + F(sub) + '</span></div>' : '') + (disc > 0 ? '<div class="r"><span>' + esc(L.discount) + '</span><span>- ' + F(disc) + '</span></div>' : '') + (vr ? '<div class="r"><span>' + esc(L.vat) + ' ' + vr + '%</span><span>' + F(vat) + '</span></div>' : '') +
      '<div class="r g"><span>' + esc(L.grand) + '</span><span>' + F(grand) + ' ' + esc(L.cur) + '</span></div></div></div>' +
      (wd ? '<div class="wd"><b>' + esc(L.words) + ':</b> ' + esc(wd) + '</div>' : '') +
      (tm ? '<div class="tm"><h3>' + esc(L.terms) + '</h3>' + tm + '</div>' : '') + bank +
      '<div class="sg"><div class="b"><h3>' + esc(L.by) + '</h3>' + (q.prepared_by ? '<div>' + esc(q.prepared_by) + '</div>' : '') + '<div class="ln"><i></i></div><h3 style="margin-top:6px">' + esc(L.stamp) + '</h3></div>' +
      '<div class="b"><h3>' + esc(L.accept) + '</h3><div class="ln"><span>' + esc(L.name) + '</span><i></i></div><div class="ln"><span>' + esc(L.sign) + '</span><i></i></div><div class="ln"><span>' + esc(L.dt) + '</span><i></i></div></div>' +
      '</div>' + bc +
      '<div class="ft"><span>' + esc(L.notq) + '</span><span>' + esc(cname) + '</span></div></div>';
  }
  window.UNO_QDOC = { html: html, words: words, langs: Object.keys(D) };
})();
