/* quote-view v2 (error msg bilingual + Arabic wording): reads ?t=<token>, calls quote_public_get (anon), renders the quote with textContent only. Never sends anything. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var lang = /[?&]lang=en/.test(location.search) ? 'en' : (localStorage.getItem('lang') === 'en' ? 'en' : 'ar');
  var T = {
    ar: { title: 'عرض سعر', no: 'رقم العرض', cust: 'العميل', valid: 'صالح حتى', status: 'الحالة', item: 'البند', qty: 'الكمية', price: 'السعر', amt: 'المبلغ',
      sub: 'الإجمالي قبل الخصم', disc: 'الخصم', vat: 'ضريبة القيمة المضافة', total: 'الإجمالي', print: 'طباعة / حفظ PDF', wa: 'مشاركة واتساب', cur: 'ج.م',
      st: { draft: 'مسودة', sent: 'مُرسل', accepted: 'مقبول', rejected: 'مرفوض', expired: 'منتهي' }, bad: 'الرابط ده مش صحيح أو صلاحيته انتهت. كلّم الشركة اللي بعتهولك واطلب منهم رابط جديد.', load: 'جارٍ التحميل…', foot: 'عرض السعر للاطلاع ولا يُعد فاتورة.', share: 'عرض سعر من ' },
    en: { title: 'Quotation', no: 'Quote no.', cust: 'Customer', valid: 'Valid until', status: 'Status', item: 'Item', qty: 'Qty', price: 'Price', amt: 'Amount',
      sub: 'Subtotal', disc: 'Discount', vat: 'VAT', total: 'Total', print: 'Print / Save PDF', wa: 'Share on WhatsApp', cur: 'EGP',
      st: { draft: 'Draft', sent: 'Sent', accepted: 'Accepted', rejected: 'Rejected', expired: 'Expired' }, bad: 'This link is invalid or has expired. Ask the company for a new one.', load: 'Loading…', foot: 'This quotation is not an invoice.', share: 'Quotation from ' }
  };
  var D = T[lang];
  document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function money(n) { return Number(n || 0).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + D.cur; }
  function num(n) { return Number(n).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US'); }
  var root = $('#qw');
  function fail() { root.textContent = ''; var m = el('div', 'msg'); m.appendChild(el('div', '', D.bad)); var ob = (lang === 'ar' ? T.en : T.ar).bad; var o = el('div', '', ob); o.style.cssText = 'margin-top:10px;font-size:13px;color:var(--mut);direction:' + (lang === 'ar' ? 'ltr' : 'rtl'); m.appendChild(o); root.appendChild(m); }
  var tok = (new URLSearchParams(location.search).get('t') || '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(tok) || !window.UNO_CFG || !window.fetch) return fail();
  root.appendChild(el('div', 'msg', D.load));
  fetch(UNO_CFG.url + '/rest/v1/rpc/quote_public_get', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: UNO_CFG.key, Authorization: 'Bearer ' + UNO_CFG.key }, body: JSON.stringify({ p_token: tok }) })
    .then(function (r) { if (!r.ok) throw 0; return r.json(); })
    .then(function (q) { if (!q || typeof q !== 'object') throw 0; render(q); })
    .catch(fail);
  function render(q) {
    var co = lang === 'ar' ? (q.company_ar || q.company_en) : (q.company_en || q.company_ar) || '';
    var paper = q.paper === 'A5' ? 'A5' : 'A4';
    var lines = Array.isArray(q.lines) ? q.lines : [];
    var sub = 0; lines.forEach(function (l) { sub += Number(l.qty) * Number(l.price); });
    var disc = Number(q.discount || 0), vr = q.vat_rate == null ? null : Number(q.vat_rate);
    root.textContent = '';
    var bar = el('div', 'qb');
    var bp = el('button', 'pri', D.print); bp.type = 'button'; bp.onclick = function () { window.print(); };
    var b4 = el('button', '', 'A4'), b5 = el('button', '', 'A5'); b4.type = b5.type = 'button';
    var bw = el('a', '', D.wa); bw.target = '_blank'; bw.rel = 'noopener';
    bw.href = 'https://wa.me/?text=' + encodeURIComponent(D.share + co + ' ' + location.origin + location.pathname + '?t=' + tok);
    var bl = el('button', '', lang === 'ar' ? 'English' : 'العربية'); bl.type = 'button';
    bl.onclick = function () { try { localStorage.setItem('lang', lang === 'ar' ? 'en' : 'ar'); } catch (e) {} location.search = '?t=' + tok + '&lang=' + (lang === 'ar' ? 'en' : 'ar'); };
    [bp, b4, b5, bw, bl].forEach(function (b) { bar.appendChild(b); });
    var wrap = el('div', 'qw'); var sh = el('div', 'sheet');
    var hd = el('div', 'hd'); var t = el('div'); t.appendChild(el('h1', '', D.title)); t.appendChild(el('small', '', co));
    var logo = el('img'); logo.src = 'assets/logo-uno-technology.png'; logo.alt = ''; hd.appendChild(t); hd.appendChild(logo); sh.appendChild(hd);
    var meta = el('div', 'meta');
    function m(k, v) { var d = el('div'); d.appendChild(el('b', '', k)); d.appendChild(el('span', '', v)); meta.appendChild(d); return d; }
    m(D.no, '#' + num(q.quote_no));
    var sd = el('div'); sd.appendChild(el('b', '', D.status)); sd.appendChild(el('span', 'st ' + q.status, D.st[q.status] || q.status)); meta.appendChild(sd);
    if (q.customer_name) m(D.cust, q.customer_name);
    if (q.valid_until) m(D.valid, new Date(q.valid_until + 'T00:00:00').toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB'));
    sh.appendChild(meta);
    var tb = el('table'); var th = el('tr'); [D.item, D.qty, D.price, D.amt].forEach(function (h, i) { var c = el('th', i ? 'n' : '', h); th.appendChild(c); }); tb.appendChild(th);
    lines.forEach(function (l) { var tr = el('tr'); tr.appendChild(el('td', '', String(l.name || ''))); tr.appendChild(el('td', 'n', num(l.qty))); tr.appendChild(el('td', 'n', money(l.price))); tr.appendChild(el('td', 'n', money(Number(l.qty) * Number(l.price)))); tb.appendChild(tr); });
    sh.appendChild(tb);
    var tt = el('div', 'tot');
    function row(k, v, c) { var d = el('div', c || ''); d.appendChild(el('span', '', k)); d.appendChild(el('span', 'n', v)); tt.appendChild(d); }
    if (disc > 0 || vr) row(D.sub, money(sub));
    if (disc > 0) row(D.disc, '- ' + money(disc));
    if (vr) row(D.vat + ' ' + num(vr) + '%', money((sub - disc) * vr / 100));
    row(D.total, money(q.total), 'g'); sh.appendChild(tt);
    if (q.note) sh.appendChild(el('div', 'note', q.note));
    sh.appendChild(el('div', 'ft', D.foot));
    wrap.appendChild(sh); root.appendChild(bar); root.appendChild(wrap);
    function setP(p) { sh.className = 'sheet' + (p === 'A5' ? ' a5' : ''); b4.setAttribute('aria-pressed', p === 'A4'); b5.setAttribute('aria-pressed', p === 'A5');
      var s = document.getElementById('pg'); if (!s) { s = document.createElement('style'); s.id = 'pg'; document.head.appendChild(s); } s.textContent = '@page{size:' + p + ';margin:12mm}'; }
    b4.onclick = function () { setP('A4'); }; b5.onclick = function () { setP('A5'); }; setP(paper);
  }
})();
