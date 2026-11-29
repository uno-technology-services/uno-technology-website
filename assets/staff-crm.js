/* Uno Staff: sales leads and follow-up. Server enforces ownership and stage rules. */
(function () {
  'use strict';
  var S = window.UNO_SA; if (!S) return;
  var T = S.T, esc = S.esc, flt = 'open';
  var STG = { new: ['جديد', 'New'], contacted: ['تم التواصل', 'Contacted'], quoted: ['عرض سعر', 'Quoted'], won: ['تم البيع', 'Won'], lost: ['خسارة', 'Lost'] };
  var NK = { call: ['اتصال', 'Call'], visit: ['زيارة', 'Visit'], whatsapp: ['واتساب', 'WhatsApp'], note: ['ملاحظة', 'Note'], stage: ['المرحلة', 'Stage'] };
  function rpc(n, b) { return S.api('POST', 'rpc/' + n, b || {}); }
  function can(p) { var c = S.ctx; return c.role === 'owner' || (c.perms || []).indexOf(p) >= 0; }
  function errmsg(e) { var m = String(e && e.message || e); return navigator.onLine ? m.replace(/^.*?:\s*/, '') : T(['لا يوجد اتصال', 'No connection']); }
  function val(i) { return document.getElementById(i).value.trim(); }
  function dy(x) { return new Date(x + 'T00:00:00').toLocaleDateString(S.lang() === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn', { day: 'numeric', month: 'short' }); }
  function today() { return new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10); }
  function digits(p) { return String(p || '').replace(/\D/g, '').replace(/^0/, '20'); }
  function page(inner, root) {
    S.applyTheme();
    S.app.innerHTML = '<div class="wrap">' + S.shellTop() + '<div class="bar"><button class="sm" id="bk">' + T(['رجوع', 'Back']) + '</button><h1>' + T(['المبيعات والعملاء', 'Sales and CRM']) + '</h1>' + (root ? '<button class="sm" id="qa0">' + T(['عروض الأسعار', 'Quotes']) + '</button>' : '') + (root && can('crm.edit') ? '<button class="sm pr" id="nw">+ ' + T(['عميل', 'Lead']) + '</button>' : '') + '</div>' + inner + '</div>';
    S.wire(); document.getElementById('bk').onclick = root ? S.home : list;
  }
  var qFlt = 'all', qTxt = '';
  function quotesAll() {
    S.applyTheme();
    S.app.innerHTML = '<div class="wrap">' + S.shellTop() + '<div class="bar"><button class="sm" id="bk">' + T(['رجوع', 'Back']) + '</button><h1>' + T(['عروض الأسعار', 'Quotes']) + '</h1></div><div class="empty">' + T(['جارٍ التحميل...', 'Loading...']) + '</div></div>';
    S.wire(); document.getElementById('bk').onclick = list;
    rpc('crm_quotes_all', {}).then(function (rows) {
      var cnt = function (st) { return rows.filter(function (r) { return st === 'all' || r.status === st; }).length; };
      var sent = rows.filter(function (r) { return r.status === 'sent'; }), openV = sent.reduce(function (t, r) { return t + Number(r.total || 0); }, 0);
      var acc = cnt('accepted'), dec = acc + cnt('rejected');
      var h = '<div class="jst"><div><b>' + money(openV) + '</b><small>' + T(['قيمة المرسل (ج.م)', 'Sent value (EGP)']) + '</small></div><div><b>' + sent.length + '</b><small>' + T(['بانتظار الرد', 'Awaiting reply']) + '</small></div><div><b>' + (dec ? Math.round(100 * acc / dec) + '%' : '-') + '</b><small>' + T(['نسبة القبول', 'Acceptance']) + '</small></div></div>';
      h += '<div class="chips">' + [['all', ['الكل', 'All']], ['draft', QS.draft], ['sent', QS.sent], ['accepted', QS.accepted], ['rejected', QS.rejected]].map(function (c) { return '<button class="sm' + (qFlt === c[0] ? ' on' : '') + '" data-qf="' + c[0] + '">' + T(c[1]) + ' (' + cnt(c[0]) + ')</button>'; }).join('') + '</div>';
      h += '<input id="qsr" style="width:100%;box-sizing:border-box;padding:12px 14px;margin:0 0 12px;border:1px solid var(--bd,#e3e3e3);border-radius:12px;font:inherit;background:var(--card,#fff);color:inherit" placeholder="' + T(['ابحث برقم العرض أو اسم العميل', 'Search quote no. or customer']) + '" value="' + esc(qTxt) + '">';
      var shown = rows.filter(function (r) { var t = qTxt.trim().toLowerCase(); return (qFlt === 'all' || r.status === qFlt) && (!t || String(r.no).toLowerCase().indexOf(t) >= 0 || String(r.name || '').toLowerCase().indexOf(t) >= 0); });
      h += '<div id="ql2">' + (shown.length ? shown.map(function (q) {
        return '<div class="job"><div class="r"><b>' + esc(q.name || '') + '</b><span class="st s-' + (q.status === 'accepted' ? 'approved' : q.status === 'rejected' ? 'cancelled' : q.status === 'sent' ? 'assigned' : 'new') + '">' + T(QS[q.status]) + '</span></div><small>#' + esc(String(q.no)) + ' · ' + q.lines.map(function (x) { return esc(x.name) + ' × ' + x.qty; }).join(' · ') + '</small><div class="r" style="margin-top:8px"><b>' + money(q.total) + ' ' + T(['ج.م', 'EGP']) + '</b><span><button class="sm" data-pdf2="' + q.id + '">PDF</button> <button class="sm" data-open="' + q.lead_id + '">' + T(['فتح العميل', 'Open lead']) + '</button></span></div></div>';
      }).join('') : '<div class="empty">' + T(['لا توجد عروض هنا.', 'No quotes here.']) + '</div>') + '</div>';
      document.querySelector('.wrap .empty').outerHTML = h;
      [].forEach.call(document.querySelectorAll('[data-qf]'), function (b) { b.onclick = function () { qFlt = b.getAttribute('data-qf'); quotesAll(); }; });
      var sr = document.getElementById('qsr'); if (sr) sr.onchange = function () { qTxt = sr.value; quotesAll(); };
      [].forEach.call(document.querySelectorAll('[data-pdf2]'), function (b) { b.onclick = function () { var q = rows.filter(function (z) { return z.id === b.getAttribute('data-pdf2'); })[0]; if (q) quotePdf(q, { name: q.name, phone: q.phone }); }; });
      [].forEach.call(document.querySelectorAll('[data-open]'), function (b) { b.onclick = function () { detail(b.getAttribute('data-open')); }; });
    }).catch(function (e) { document.querySelector('.wrap .empty').textContent = errmsg(e); });
  }
  function list() {
    page('<div class="empty">' + T(['جارٍ التحميل...', 'Loading...']) + '</div>', true);
    var nw = document.getElementById('nw'); if (nw) nw.onclick = function () { form(); };
    var q0 = document.getElementById('qa0'); if (q0) q0.onclick = quotesAll;
    rpc('crm_leads_list', {}).then(function (rows) {
      var f = { open: function (r) { return r.stage !== 'won' && r.stage !== 'lost'; }, won: function (r) { return r.stage === 'won'; }, lost: function (r) { return r.stage === 'lost'; } };
      var ch = [['open', ['المفتوحة', 'Open']], ['won', ['تم البيع', 'Won']], ['lost', ['الخسارة', 'Lost']]];
      var h = '<div class="chips">' + ch.map(function (c) { return '<button class="sm' + (flt === c[0] ? ' on' : '') + '" data-f="' + c[0] + '">' + T(c[1]) + ' (' + rows.filter(f[c[0]]).length + ')</button>'; }).join('') + '</div>';
      var shown = rows.filter(f[flt]);
      h += shown.length ? shown.map(function (r) {
        var late = r.next_follow_day && r.next_follow_day <= today() && f.open(r);
        return '<button class="job' + (late ? ' p-high' : '') + '" data-id="' + r.id + '"><div class="r"><b>' + esc(r.name) + '</b><span class="st s-' + (r.stage === 'won' ? 'approved' : r.stage === 'lost' ? 'cancelled' : 'in_progress') + '">' + T(STG[r.stage]) + '</span></div><small>' + (r.phone ? '<span dir="ltr">' + esc(r.phone) + '</span>' : '') + (r.next_follow_day ? ' · ' + T(['متابعة', 'Follow-up']) + ' ' + dy(r.next_follow_day) + (late ? ' ⚑' : '') : '') + (r.est_value ? ' · ' + Number(r.est_value).toLocaleString() : '') + '</small></button>';
      }).join('') : '<div class="empty">' + T(['لا يوجد عملاء هنا.', 'No leads here.']) + '</div>';
      document.querySelector('.wrap .empty').outerHTML = '<div>' + h + '</div>';
      [].forEach.call(document.querySelectorAll('[data-f]'), function (b) { b.onclick = function () { flt = b.getAttribute('data-f'); list(); }; });
      [].forEach.call(document.querySelectorAll('.job'), function (b) { b.onclick = function () { detail(b.getAttribute('data-id')); }; });
    }).catch(function (e) { document.querySelector('.wrap .empty').textContent = errmsg(e); });
  }
  function form(l) {
    l = l || {};
    page('<form class="panel" id="lf"><label>' + T(['الاسم', 'Name']) + '</label><input id="ln" required value="' + esc(l.name || '') + '">' +
      '<label>' + T(['الهاتف', 'Phone']) + '</label><input id="lp" type="tel" inputmode="tel" dir="ltr" value="' + esc(l.phone || '') + '">' +
      '<label>' + T(['المصدر (مثال: معرض، إحالة)', 'Source (e.g. referral)']) + '</label><input id="lso" value="' + esc(l.source || '') + '">' +
      '<label>' + T(['القيمة التقديرية', 'Estimated value']) + '</label><input id="lv" type="number" min="0" step="any" inputmode="decimal" value="' + esc(l.est_value || '') + '">' +
      '<label>' + T(['موعد المتابعة', 'Next follow-up']) + '</label><input id="lnx" type="date" value="' + esc(l.next_follow_day || '') + '">' +
      '<label>' + T(['تفاصيل', 'Details']) + '</label><textarea id="ld" rows="3">' + esc(l.details || '') + '</textarea>' +
      '<div class="msg" id="le" hidden></div><div class="acts"><button class="btn" type="submit">' + T(['حفظ', 'Save']) + '</button></div></form>');
    document.getElementById('lf').onsubmit = function (e) {
      e.preventDefault(); var b = this.querySelector('button'); b.disabled = true;
      rpc('crm_lead_save', { p: { id: l.id || null, ref: l.id ? null : 'w' + Date.now() + Math.random().toString(36).slice(2, 7), name: val('ln'), phone: val('lp'), source: val('lso'), est_value: val('lv'), next_follow_day: val('lnx'), details: val('ld') } })
        .then(function (id) { detail(id); }).catch(function (x) { b.disabled = false; var m = document.getElementById('le'); m.hidden = false; m.textContent = errmsg(x); });
    };
  }

  function money(n) { return Number(n || 0).toLocaleString(S.lang() === 'en' ? 'en-US' : 'ar-EG-u-nu-latn'); }
  var QS = { draft: ['مسودة', 'Draft'], sent: ['مرسل', 'Sent'], accepted: ['مقبول', 'Accepted'], rejected: ['مرفوض', 'Rejected'] };

  /* Quote document: A4 overlay, printed or saved as PDF through the device print dialog. No server change, no company tax or phone numbers printed until confirmed. */
  /* MARK qd-1: new quote document (assets/quote-doc.js). Falls back to the old print view when the files cannot load or paper is A5. */
  var QD_CO = null;
  function qdLoad(cb) {
    if (window.UNO_QDOC && window.UnoQBC) return cb(true);
    var done = false, fin = function (ok) { if (!done) { done = true; cb(ok); } };
    var a = document.createElement('script'); a.src = 'assets/quote-bc.js?v=1';
    a.onload = function () { var b = document.createElement('script'); b.src = 'assets/quote-doc.js?v=1'; b.onload = function () { fin(!!window.UNO_QDOC); }; b.onerror = function () { fin(false); }; document.head.appendChild(b); };
    a.onerror = function () { fin(false); }; document.head.appendChild(a);
  }
  function qdCompany(cb) {
    if (QD_CO) return cb(QD_CO);
    var d = { name_ar: 'أونو للخدمات التكنولوجية', name_en: 'Uno Technology Services', phone: '01505946321', show_address: false };
    var step = 0, fin = function () { if (++step < 2) return; QD_CO = d; cb(d); };
    rpc('doc_settings_get').then(function (r) {
      var c = (r && r.company) || {};
      if (c && !c.is_placeholder) { if (c.name_ar) d.name_ar = c.name_ar; if (c.name_en) d.name_en = c.name_en; if (c.phone) d.phone = c.phone; if (c.address) d.address = c.address; if (c.tax_id) d.tax = c.tax_id; if (c.commercial_reg) d.reg = c.commercial_reg; }
      fin();
    }).catch(fin);
    rpc('quote_settings_get').then(function (r) {
      var c = (r && r.cfg) || {};
      if (c.name_ar) d.name_ar = c.name_ar; if (c.name_en) d.name_en = c.name_en; if (c.phone) d.phone = c.phone;
      d.address_ar = c.address_ar; d.address_en = c.address_en; d.show_address = c.show_address === true; d.show_phone = c.show_phone !== false;
      d.logo = c.logo_choice || 'icon'; d.watermark = c.watermark !== false;
      var bk = [c.bank, c.instapay && ('InstaPay: ' + c.instapay), c.wallet && ('Wallet: ' + c.wallet)].filter(Boolean).join('\n'); if (bk) d.bank = bk;
      d.default_lang = c.default_lang; d.terms_presets = c.terms_presets || [];
      fin();
    }).catch(fin);
  }
  window.UNO_QD_RESET = function () { QD_CO = null; };
  function qdPdf(q, l) {
    var old = document.getElementById('qpdf'); if (old) old.remove();
    if (!document.getElementById('qpdf-css2')) { var st = document.createElement('style'); st.id = 'qpdf-css2'; st.textContent =
      '#qpdf{position:fixed;inset:0;z-index:999;background:#e9e6e1;overflow:auto;padding:12px}#qpdf .qbar{display:flex;gap:8px;justify-content:center;align-items:center;flex-wrap:wrap;margin-bottom:12px;position:sticky;top:0;z-index:2}#qpdf .qbar .btn{width:auto;flex:0 0 auto;min-width:130px;min-height:44px}#qpdf .qbar select{min-height:44px;font-size:16px;border-radius:10px;padding:0 10px}' +
      '#qpdf .qdw{box-shadow:0 6px 24px rgba(0,0,0,.12);width:fit-content;margin:0 auto;background:#fff}' +
      '@media print{body>*:not(#qpdf){display:none!important}#qpdf{position:static;background:#fff;padding:0;overflow:visible}#qpdf .qbar{display:none}#qpdf .qdw{box-shadow:none}#qpdf .qd{zoom:1!important}}';
      document.head.appendChild(st); }
    var ps = document.getElementById('qpdf-pg'); if (!ps) { ps = document.createElement('style'); ps.id = 'qpdf-pg'; document.head.appendChild(ps); } ps.textContent = '@media print{@page{size:A4;margin:0}}';
    var LG = [['ar', 'العربية'], ['en', 'English'], ['fr', 'Français'], ['de', 'Deutsch'], ['es', 'Español'], ['tr', 'Türkçe']], lang = q.lang || (S.lang() === 'en' ? 'en' : 'ar');
    /* default language from settings is applied after load below */
    var el = document.createElement('div'); el.id = 'qpdf';
    el.innerHTML = '<div class="qbar"><button class="btn" id="qpp"></button><select id="qpl" aria-label="Language"></select><button class="btn alt" id="qpc"></button></div><div class="qdw" id="qdw"></div>';
    document.body.appendChild(el);
    el.querySelector('#qpp').textContent = T(['طباعة / حفظ PDF', 'Print / Save PDF']); el.querySelector('#qpc').textContent = T(['إغلاق', 'Close']);
    var sel = el.querySelector('#qpl'); LG.forEach(function (g) { var o = document.createElement('option'); o.value = g[0]; o.textContent = g[1]; if (g[0] === lang) o.selected = true; sel.appendChild(o); });
    function draw(co) {
      var qd = { lang: sel.value, no: q.no, status: q.status, at: q.at, valid_until: q.valid_until, title: q.reference || q.title, customer_name: q.customer_name || l.name || '', customer_phone: l.phone || q.customer_phone || '',
        customer_company: q.customer_company, customer_address: q.customer_address, customer_tax_id: q.customer_tax_id, customer_contact: q.customer_contact, lines: q.lines, discount: q.discount, vat_rate: q.vat_rate,
        public_note: q.public_note, pay_terms: q.pay_terms, deposit: q.deposit, delivery: q.delivery, warranty: q.warranty, install_note: q.install_note, prepared_by: q.prepared_by };
      var w = el.querySelector('#qdw'); var co2 = Object.assign({}, co); co2.address = (sel.value === 'ar' ? co.address_ar : co.address_en) || co.address_ar || co.address_en || co.address; w.innerHTML = window.UNO_QDOC.html(qd, co2, {});
      var pg = w.querySelector('.qd'); pg.style.zoom = Math.min(1, (window.innerWidth - 24) / 794);
    }
    qdCompany(function (co) { if (!q.lang && co.default_lang) sel.value = co.default_lang; draw(co); sel.onchange = function () { draw(co); }; });
    el.querySelector('#qpc').onclick = function () { el.remove(); if (l.onclose) l.onclose(); };
    el.querySelector('#qpp').onclick = function () { try { window.print(); } catch (e) { alert(T(['الطباعة غير متاحة على هذا الجهاز', 'Printing is not available on this device'])); } };
  }
  function quotePdf(q, l) {
    if (q.paper !== 'A5' && !q.__old) { qdLoad(function (ok) { if (ok) qdPdf(q, l || {}); else { q.__old = 1; quotePdf(q, l); } }); return; }
    var ar = S.lang() !== 'en', old = document.getElementById('qpdf'); if (old) old.remove();
    if (!document.getElementById('qpdf-css')) { var st = document.createElement('style'); st.id = 'qpdf-css'; st.textContent =
      '#qpdf{position:fixed;inset:0;z-index:999;background:#e9e6e1;overflow:auto;padding:12px}#qpdf .qbar{display:flex;gap:8px;justify-content:center;margin-bottom:12px;position:sticky;top:0}#qpdf .qbar .btn{width:auto;flex:0 0 auto;min-width:130px}' +
      '#qpdf .qpg{background:#fff;color:#191A1E;max-width:794px;margin:0 auto;padding:36px 32px;border-radius:6px;box-shadow:0 6px 24px rgba(0,0,0,.12);font-size:14px;line-height:1.6}' +
      '#qpdf h1{margin:0;font-size:22px}#qpdf .qh{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;border-bottom:3px solid #F65A00;padding-bottom:12px;margin-bottom:16px}' +
      '#qpdf .qm{display:grid;grid-template-columns:1fr 1fr;gap:6px 24px;margin-bottom:16px}#qpdf .qm small{color:#5D6168;display:block;font-size:11px}' +
      '#qpdf table{width:100%;border-collapse:collapse;margin-top:8px}#qpdf th{background:#F5F3F0;text-align:start;padding:8px;font-size:12px;border-bottom:1px solid #ECE8E1}#qpdf td{padding:8px;border-bottom:1px solid #ECE8E1;font-variant-numeric:tabular-nums}' +
      '#qpdf .qt{margin-top:14px;display:flex;justify-content:flex-end;font-size:18px;font-weight:800}#qpdf .qn{margin-top:18px;color:#5D6168;font-size:12px}' +
      '@media print{body>*:not(#qpdf){display:none!important}#qpdf{position:static;background:#fff;padding:0;overflow:visible}#qpdf .qbar{display:none}#qpdf .qpg{box-shadow:none;border-radius:0;max-width:none;padding:0}@page{margin:14mm}}';
      document.head.appendChild(st); }
    /* MARK q2-B: paper size and discount/VAT lines in the print view */
    var pp = (q.paper === 'A5' ? 'A5' : 'A4'), ps = document.getElementById('qpdf-pg'); if (!ps) { ps = document.createElement('style'); ps.id = 'qpdf-pg'; document.head.appendChild(ps); } ps.textContent = '@media print{@page{size:' + pp + ';margin:14mm}}';
    var sub0 = q.lines.reduce(function (a, x) { return a + x.qty * x.price; }, 0), dsc = Number(q.discount || 0), vr = q.vat_rate == null ? null : Number(q.vat_rate);
    var d = new Date(q.at || Date.now()), ds = d.toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB'), vu = q.valid_until ? new Date(q.valid_until).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB') : '';
    var rows = q.lines.map(function (x, i) { return '<tr><td>' + (i + 1) + '</td><td>' + esc(x.name) + '</td><td>' + money(x.qty) + '</td><td>' + money(x.price) + '</td><td>' + money(x.qty * x.price) + '</td></tr>'; }).join('');
    var el = document.createElement('div'); el.id = 'qpdf'; el.setAttribute('dir', ar ? 'rtl' : 'ltr');
    el.innerHTML = '<div class="qbar"><button class="btn" id="qpp">' + T(['طباعة / حفظ PDF', 'Print / Save PDF']) + '</button><button class="btn alt" id="qpc">' + T(['إغلاق', 'Close']) + '</button></div>' +
      '<div class="qpg"><div class="qh"><div><h1>' + T(['عرض سعر', 'Quotation']) + ' #' + esc(q.no) + '</h1><div style="margin-top:6px">' + T(['أونو للخدمات التكنولوجية', 'Uno Technology']) + '</div></div><img src="assets/logo-uno-technology.png" alt="Uno Technology" style="height:56px;width:auto"><div style="text-align:end"><b>' + T(QS[q.status]) + '</b></div></div>' +
      '<div class="qm"><div><small>' + T(['العميل', 'Customer']) + '</small>' + esc(q.customer_name || l.name || '') + '</div><div><small>' + T(['التاريخ', 'Date']) + '</small>' + ds + '</div>' +
      (l.phone ? '<div><small>' + T(['الهاتف', 'Phone']) + '</small><span dir="ltr">' + esc(l.phone) + '</span></div>' : '<div></div>') + (vu ? '<div><small>' + T(['ساري حتى', 'Valid until']) + '</small>' + vu + '</div>' : '<div></div>') + '</div>' +
      '<table><thead><tr><th>#</th><th>' + T(['البند', 'Item']) + '</th><th>' + T(['الكمية', 'Qty']) + '</th><th>' + T(['السعر', 'Price']) + '</th><th>' + T(['الإجمالي', 'Total']) + '</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      ((dsc > 0 || vr) ? '<div class="qn" style="text-align:end">' + T(['الإجمالي قبل الخصم', 'Subtotal']) + ': ' + money(sub0) + (dsc > 0 ? ' · ' + T(['الخصم', 'Discount']) + ': ' + money(dsc) : '') + (vr ? ' · ' + T(['ضريبة', 'VAT']) + ' ' + vr + '%: ' + money((sub0 - dsc) * vr / 100) : '') + '</div>' : '') +
      '<div class="qt">' + T(['الإجمالي', 'Total']) + ': ' + money(q.total) + ' ' + T(['ج.م', 'EGP']) + '</div>' +
      (q.public_note ? '<div class="qn">' + esc(q.public_note) + '</div>' : '') + '<div class="qn">' + T(['الأسعار بالجنيه المصري. هذا عرض سعر وليس فاتورة.', 'Prices in Egyptian pounds. This is a quotation, not an invoice.']) + '</div></div>';
    document.body.appendChild(el);
    document.getElementById('qpc').onclick = function () { el.remove(); if (l.onclose) l.onclose(); };
    document.getElementById('qpp').onclick = function () { try { window.print(); } catch (e) { alert(T(['الطباعة غير متاحة على هذا الجهاز', 'Printing is not available on this device'])); } };
  }
  /* MARK nq-1: expose the print view to the standalone New quote screen */
  S.quotePdf = quotePdf;
  function quotes(id, l, ed) {
    var box = document.getElementById('qp'); if (!box) return;
    var lines = [];
    /* MARK q2-A: read the 0194 fields; falls back to the old list if 0195 is not applied */
    rpc('crm_quotes_list2', { p_lead: id }).catch(function () { return rpc('crm_quotes_list', { p_lead: id }); }).then(function (qs) {
      var h = '<div class="panel"><h3>' + T(['العميل وعروض الأسعار', 'Customer & quotes']) + '</h3>';
      h += l.partner_id ? '<div class="hist">' + T(['مرتبط بسجل عميل', 'Linked to a customer record']) + '</div>' : (ed ? '<div class="acts"><button class="btn alt" id="cv">' + T(['تحويل إلى عميل', 'Convert to customer']) + '</button></div>' : '');
      h += qs.map(function (q) { return '<div class="hist" style="margin-top:8px"><b>#' + q.no + '</b> · ' + T(QS[q.status]) + ' · ' + money(q.total) + ' ' + T(['ج.م', 'EGP']) + '<br>' + q.lines.map(function (x) { return esc(x.name) + ' × ' + x.qty; }).join(' · ') +
        (q.expired ? ' · <b>' + T(['منتهي الصلاحية', 'Expired']) + '</b>' : '') + (q.discount > 0 ? '<br>' + T(['خصم', 'Discount']) + ': ' + money(q.discount) : '') + (q.vat_rate ? ' · ' + T(['ضريبة', 'VAT']) + ' ' + q.vat_rate + '%' : '') +
        '<div class="acts"><button class="btn alt" data-pdf="' + q.id + '">' + T(['PDF / طباعة', 'PDF / Print']) + '</button></div>' +
        /* MARK q2-C: share link, WhatsApp link, revoke, quote to draft invoice */
        (ed && q.share_active !== undefined && q.status !== 'rejected' ? '<div class="acts"><button class="btn alt" data-sh="' + q.id + '">' + T([q.share_active ? 'رابط جديد' : 'إنشاء رابط مشاركة', q.share_active ? 'New link' : 'Create share link']) + '</button>' + (q.share_active ? '<button class="btn alt bd" data-rv="' + q.id + '">' + T(['إلغاء الرابط', 'Revoke link']) + '</button>' : '') + '</div><div id="sl-' + q.id + '"></div>' : '') +
        (ed && q.status === 'accepted' && q.share_active !== undefined && !q.converted_doc_id ? '<div class="acts"><button class="btn" data-inv="' + q.id + '">' + T(['تحويل إلى فاتورة (مسودة)', 'Convert to draft invoice']) + '</button></div>' : '') + (q.converted_doc_id ? '<div class="hist">' + T(['تم التحويل إلى فاتورة مسودة', 'Converted to a draft invoice']) + '</div>' : '') +
        (ed && q.status === 'draft' ? '<div class="acts"><button class="btn alt" data-q="' + q.id + '|sent">' + T(['تم الإرسال', 'Mark sent']) + '</button></div>' : '') +
        (ed && q.status === 'sent' ? '<div class="acts"><button class="btn" data-q="' + q.id + '|accepted">' + T(['مقبول', 'Accepted']) + '</button><button class="btn alt bd" data-q="' + q.id + '|rejected">' + T(['مرفوض', 'Rejected']) + '</button></div>' : '') + '</div>'; }).join('');
      if (ed && l.stage !== 'won' && l.stage !== 'lost') h += '<h3 style="margin-top:12px">' + T(['عرض سعر جديد', 'New quote']) + '</h3><div id="ql"></div><input id="qn" placeholder="' + T(['البند', 'Item']) + '"><div class="row2"><input id="qq" type="number" min="1" value="1" inputmode="decimal"><input id="qp2" type="number" min="0" placeholder="' + T(['السعر', 'Price']) + '" inputmode="decimal"><button class="sm" id="qa">+</button></div><div class="msg" id="qe" hidden></div>' +
        /* MARK q2-E: customer, discount, VAT, validity, paper, customer-visible note */
        '<label>' + T(['اسم العميل على العرض', 'Customer name on quote']) + '</label><input id="qcn" value="' + esc(l.name || '') + '" maxlength="120"><div class="row2"><input id="qdc" type="number" min="0" placeholder="' + T(['خصم', 'Discount']) + '" inputmode="decimal"><input id="qvr" type="number" min="0" max="100" placeholder="' + T(['ضريبة % (اختياري)', 'VAT % (optional)']) + '" inputmode="decimal"></div><div class="row2"><input id="qvu" type="date"><select id="qpaper"><option value="A4">A4</option><option value="A5">A5</option></select></div><input id="qpn" maxlength="500" placeholder="' + T(['ملاحظة تظهر للعميل (اختياري)', 'Note shown to the customer (optional)']) + '"><div class="acts"><button class="btn" id="qs" disabled>' + T(['حفظ كمسودة', 'Save draft']) + '</button></div>';
      box.innerHTML = h + '</div>';
      var er = function (x) { var m = document.getElementById('qe'); if (m) { m.hidden = false; m.textContent = errmsg(x); } else alert(errmsg(x)); };
      var cv = document.getElementById('cv'); if (cv) cv.onclick = function () { cv.disabled = true; rpc('crm_convert_customer', { p_id: id }).then(function () { detail(id); }).catch(function (x) { cv.disabled = false; er(x); }); };
      [].forEach.call(box.querySelectorAll('[data-q]'), function (b) { b.onclick = function () { var a = b.getAttribute('data-q').split('|'); b.disabled = true; rpc('crm_quote_status', { p_id: a[0], p_status: a[1] }).then(function () { detail(id); }).catch(function (x) { b.disabled = false; er(x); }); }; });
      /* MARK q2-D: handlers (link is shown once, only its hash is stored) */
      [].forEach.call(box.querySelectorAll('[data-sh]'), function (b) { b.onclick = function () { var qid = b.getAttribute('data-sh'); b.disabled = true; rpc('crm_quote_share_create', { p_id: qid, p_days: 14 }).then(function (tok) {
        var url = location.origin + '/quote.html?t=' + tok, w = document.getElementById('sl-' + qid); if (!w) return; w.innerHTML = '<div class="hist" style="word-break:break-all;direction:ltr;text-align:left" id="slu-' + qid + '"></div><div class="acts"><button class="btn alt" id="slc-' + qid + '">' + T(['نسخ الرابط', 'Copy link']) + '</button><a class="btn alt" target="_blank" rel="noopener" id="slw-' + qid + '">' + T(['واتساب', 'WhatsApp']) + '</a></div><div class="hist">' + T(['الرابط يظهر مرة واحدة وينتهي بعد ١٤ يومًا.', 'This link is shown once and expires in 14 days.']) + '</div>';
        document.getElementById('slu-' + qid).textContent = url; document.getElementById('slw-' + qid).href = 'https://wa.me/?text=' + encodeURIComponent(url);
        document.getElementById('slc-' + qid).onclick = function () { try { navigator.clipboard.writeText(url).then(function () { alert(T(['تم النسخ', 'Copied'])); }); } catch (e) { alert(url); } }; b.disabled = false; }).catch(function (x) { b.disabled = false; er(x); }); }; });
      [].forEach.call(box.querySelectorAll('[data-rv]'), function (b) { b.onclick = function () { b.disabled = true; rpc('crm_quote_share_revoke', { p_id: b.getAttribute('data-rv') }).then(function () { detail(id); }).catch(function (x) { b.disabled = false; er(x); }); }; });
      [].forEach.call(box.querySelectorAll('[data-inv]'), function (b) { b.onclick = function () { b.disabled = true; rpc('crm_quote_to_invoice', { p_id: b.getAttribute('data-inv') }).then(function () { detail(id); alert(T(['تم إنشاء فاتورة مسودة. راجعها في الحسابات قبل الإصدار.', 'Draft invoice created. Review it in accounting before issuing.'])); }).catch(function (x) { b.disabled = false; er(x); }); }; });
      [].forEach.call(box.querySelectorAll('[data-pdf]'), function (b) { b.onclick = function () { var q = qs.filter(function (z) { return z.id === b.getAttribute('data-pdf'); })[0]; if (q) quotePdf(q, l); }; });
      var qa = document.getElementById('qa'); if (!qa) return;
      var draw = function () { document.getElementById('ql').innerHTML = lines.map(function (x) { return '<div class="hist">' + esc(x.name) + ' × ' + x.qty + ' = ' + money(x.qty * x.price) + '</div>'; }).join(''); document.getElementById('qs').disabled = !lines.length; };
      qa.onclick = function () { var n = val('qn'), q = Number(val('qq')), p = Number(val('qp2')); if (!n || !(q > 0) || !(p >= 0) || val('qp2') === '') return er(T(['أكمل البند والكمية والسعر', 'Complete item, quantity and price'])); lines.push({ name: n, qty: q, price: p }); document.getElementById('qn').value = ''; document.getElementById('qp2').value = ''; draw(); };
      document.getElementById('qs').onclick = function () { var b = this; b.disabled = true; rpc('crm_quote_save2', { p: { lead_id: id, lines: lines, customer_name: val('qcn'), customer_phone: l.phone || '', discount: val('qdc') || 0, vat_rate: val('qvr'), valid_until: val('qvu'), paper: val('qpaper'), public_note: val('qpn') } }).then(function () { detail(id); }).catch(function (x) { b.disabled = false; er(x); }); };
    }).catch(function () { box.innerHTML = ''; });
  }
  function detail(id) {
    page('<div class="empty">' + T(['جارٍ التحميل...', 'Loading...']) + '</div>');
    rpc('crm_lead_get', { p_id: id }).then(function (l) {
      var closed = l.stage === 'won' || l.stage === 'lost', ed = can('crm.edit');
      var h = '<div class="panel"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(l.name) + '</b><span class="st">' + T(STG[l.stage]) + '</span></div>' +
        (l.phone ? '<div class="row2" style="margin-top:10px"><a class="sm" style="display:grid;place-items:center;text-decoration:none;flex:1" href="tel:' + esc(l.phone) + '">' + T(['اتصال', 'Call']) + '</a><a class="sm" style="display:grid;place-items:center;text-decoration:none;flex:1" target="_blank" rel="noopener" href="https://wa.me/' + digits(l.phone) + '">' + T(['واتساب', 'WhatsApp']) + '</a></div>' : '') +
        '<div class="hist" style="margin-top:8px">' + (l.source ? T(['المصدر', 'Source']) + ': ' + esc(l.source) + ' · ' : '') + (l.est_value ? T(['التقدير', 'Est.']) + ': ' + Number(l.est_value).toLocaleString() + ' · ' : '') + (l.next_follow_day ? T(['المتابعة', 'Follow-up']) + ': ' + dy(l.next_follow_day) : '') + '</div>' +
        (l.details ? '<p style="margin:8px 0 0">' + esc(l.details) + '</p>' : '') + (l.lost_reason ? '<div class="hist">' + T(['سبب الخسارة', 'Lost reason']) + ': ' + esc(l.lost_reason) + '</div>' : '') +
        (ed && !closed ? '<div class="acts"><button class="btn alt" id="eb">' + T(['تعديل البيانات', 'Edit details']) + '</button></div>' : '') + '</div>';
      if (ed && !closed) h += '<div class="panel"><h3>' + T(['تسجيل متابعة', 'Log follow-up']) + '</h3><select id="nk">' + ['call', 'visit', 'whatsapp', 'note'].map(function (k) { return '<option value="' + k + '">' + T(NK[k]) + '</option>'; }).join('') + '</select><label>' + T(['ماذا حدث؟', 'What happened?']) + '</label><textarea id="nb" rows="2"></textarea><label>' + T(['المتابعة القادمة', 'Next follow-up']) + '</label><input id="nn" type="date"><div class="msg" id="ne" hidden></div><div class="acts"><button class="btn" id="na">' + T(['حفظ', 'Save']) + '</button></div></div>' +
        '<div class="panel"><h3>' + T(['المرحلة', 'Stage']) + '</h3><label>' + T(['ملاحظة (إجبارية عند الخسارة)', 'Note (required if lost)']) + '</label><input id="sn"><div class="acts">' + ['contacted', 'quoted', 'won', 'lost'].filter(function (s) { return s !== l.stage; }).map(function (s) { return '<button class="btn ' + (s === 'won' ? '' : 'alt') + (s === 'lost' ? ' bd' : '') + '" data-s="' + s + '">' + T(STG[s]) + '</button>'; }).join('') + '</div></div>';
      h += '<div class="panel"><h3>' + T(['السجل', 'History']) + '</h3>' + (l.notes.length ? l.notes.map(function (n) { return '<div class="hist"><b>' + T(NK[n.kind]) + '</b> · ' + esc(n.body) + ' · ' + new Date(n.at).toLocaleDateString(S.lang() === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn') + '</div>'; }).join('') : '<div class="hist">—</div>') + '</div>';
      h = h.replace('<div class="panel"><h3>' + T(['السجل', 'History']) + '</h3>', '<div id="qp"></div><div class="panel"><h3>' + T(['السجل', 'History']) + '</h3>');
      document.querySelector('.wrap .empty').outerHTML = h; quotes(id, l, ed);
      var eb = document.getElementById('eb'); if (eb) eb.onclick = function () { form(l); };
      var show = function (x) { var m = document.getElementById('ne'); if (m) { m.hidden = false; m.textContent = errmsg(x); } else alert(errmsg(x)); };
      var na = document.getElementById('na'); if (na) na.onclick = function () { na.disabled = true; rpc('crm_note_add', { p_id: id, p_kind: val('nk'), p_body: val('nb'), p_next: val('nn') || null }).then(function () { detail(id); }).catch(function (x) { na.disabled = false; show(x); }); };
      [].forEach.call(document.querySelectorAll('[data-s]'), function (b) { b.onclick = function () { b.disabled = true; rpc('crm_lead_stage', { p_id: id, p_stage: b.getAttribute('data-s'), p_note: val('sn') || null }).then(function () { detail(id); }).catch(function (x) { b.disabled = false; show(x); }); }; });
    }).catch(function (e) { document.querySelector('.wrap .empty').textContent = errmsg(e); });
  }
  S.crm = list;
})();
