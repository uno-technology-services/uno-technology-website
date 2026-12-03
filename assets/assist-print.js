/* ==========================================================================
   UNO — assist-print.js  (the paper an assistant document turns into)
   --------------------------------------------------------------------------
   One template for two callers: the in-admin screen prints it, and
   local/assist-cli.js renders the same markup to a PDF to send on WhatsApp.
   Pure string building - no DOM, no styles of its own beyond the sheet, so
   both callers show the same invoice.

   body(doc, company, L) -> the sheet's inner HTML
     doc     {kind, number, date, customer, phone, lines:[{description,qty,unit_price}], totals:{subtotal,discount,tax,total}}
     company {name_ar, phone, address, tax_id}
     L       labels for the language on screen
   ========================================================================== */
(function (G) {
  'use strict';

  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var money = function (n) {
    var v = Number(n) || 0;
    return (Math.round(v * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ج.م';
  };
  var num = function (n) {
    var v = Number(n) || 0;
    return String(Math.round(v * 1000) / 1000);
  };

  /* A4 sheet. Kept as plain rules: the screen wraps them in @media print, the
     CLI drops them straight into a standalone page. */
  var CSS = [
    '.as-print { display: block; color: #000; background: #fff; font-family: Alexandria, "Segoe UI", sans-serif; direction: rtl; }',
    '.as-print .ph { display: flex; flex-direction: row-reverse; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #F65A00; padding-bottom: 10px; }',
    '.as-print .ph .co { text-align: end; }',
    '.as-print .ph .co b { font-size: 18px; display: block; }',
    '.as-print .ph .co span { font-size: 12px; color: #444; display: block; }',
    '.as-print .ph .k { font-size: 12px; line-height: 1.8; }',
    '.as-print h1 { font-size: 20px; margin: 14px 0 4px; }',
    '.as-print table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }',
    '.as-print th, .as-print td { border-bottom: 1px solid #ddd; padding: 8px; text-align: start; }',
    '.as-print th { background: #FAF9F7; font-size: 12px; }',
    '.as-print .tot { margin-top: 14px; margin-inline-start: auto; width: 260px; font-size: 13px; }',
    '.as-print .tot div { display: flex; justify-content: space-between; padding: 4px 0; }',
    '.as-print .tot .big { border-top: 2px solid #F65A00; font-weight: 800; font-size: 15px; margin-top: 4px; padding-top: 6px; }',
    '.as-print .ft { margin-top: 26px; font-size: 11px; color: #555; border-top: 1px solid #eee; padding-top: 8px; }'
  ].join('\n');

  function body(doc, company, L) {
    var d = doc || {}, co = company || {}, t = L || {};
    var kindAr = d.kind === 'quote' ? (t.quote || 'عرض سعر') : (t.invoice || 'فاتورة');
    var rows = (d.lines || []).map(function (l) {
      var qty = Number(l.qty) || 0, price = Number(l.unit_price) || 0;
      return '<tr><td>' + esc(l.description || l.name || '') + '</td><td>' + num(qty) + '</td>' +
        '<td>' + money(price) + '</td><td>' + money(qty * price) + '</td></tr>';
    }).join('');
    var tot = d.totals || {};
    return '<div class="ph"><div class="k">' +
        '<div>' + esc(t.no || 'رقم') + ': ' + esc(d.number || (t.draft || 'مسودة')) + '</div>' +
        '<div>' + esc(t.date || 'التاريخ') + ': ' + esc(d.date || '') + '</div>' +
        '<div>' + esc(t.customer || 'العميل') + ': ' + esc(d.customer || '') + (d.phone ? ' · ' + esc(d.phone) : '') + '</div></div>' +
        '<div class="co"><b>' + esc(co.name_ar || 'أونو للخدمات التكنولوجية') + '</b>' +
        '<span>' + esc(co.phone || '') + '</span>' +
        (co.address ? '<span>' + esc(co.address) + '</span>' : '') +
        (co.tax_id ? '<span>' + esc(t.taxId || 'الرقم الضريبي') + ': ' + esc(co.tax_id) + '</span>' : '') + '</div></div>' +
      '<h1>' + esc(kindAr) + '</h1>' +
      '<table><thead><tr><th>' + esc(t.item || 'الصنف') + '</th><th>' + esc(t.qty || 'الكمية') + '</th><th>' + esc(t.price || 'السعر') + '</th><th>' + esc(t.amount || 'الإجمالي') + '</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="tot"><div><span>' + esc(t.subtotal || 'قبل الخصم') + '</span><b>' + money(tot.subtotal) + '</b></div>' +
      (Number(tot.discount) > 0 ? '<div><span>' + esc(t.discount || 'الخصم') + '</span><b>- ' + money(tot.discount) + '</b></div>' : '') +
      '<div><span>' + esc(t.vat || 'ض.ق.م') + '</span><b>' + money(tot.tax) + '</b></div>' +
      '<div class="big"><span>' + esc(t.total || 'الإجمالي') + '</span><b>' + money(tot.total) + '</b></div></div>' +
      '<div class="ft">' + esc(t.footer || 'صدر من مساعد أونو — أونو للخدمات التكنولوجية') + '</div>';
  }

  /* a whole standalone page, for a headless browser to turn into a PDF */
  function page(doc, company, L) {
    return '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8">' +
      '<title>' + esc((doc && doc.number) || 'مستند') + '</title><style>' + CSS +
      '\n@page{size:A4;margin:14mm} body{margin:0;padding:14mm;background:#fff}' +
      '</style></head><body><div class="as-print">' + body(doc, company, L) + '</div></body></html>';
  }

  var api = { CSS: CSS, body: body, page: page };
  G.UnoAssistPrint = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
