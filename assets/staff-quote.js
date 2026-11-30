/* Uno Staff: quote editor. New quote (app.html#newquote, a lead is created behind the scenes) and edit of a saved quote with revisions.
   Uses crm_quote_save4 / list4 / revisions4 (branch aware, 0200) and falls back to save3 / list3 / revisions3 (0199) while 0200 is not applied.
   Lines keep their server lid; cost is never read or shown here. Text is written with textContent or escaped. */
/* the shop's calendar day (Africa/Cairo, UNO_TZ override): a UTC date shows yesterday's figures
   and dates a document to the day before after midnight. Business dates use this; timestamps stay UTC. */
(function(g){ if (g.SHOPDAY) return; g.SHOPDAY = function (v) { return new Date(v === undefined ? Date.now() : v)
  .toLocaleDateString('en-CA', { timeZone: g.UNO_TZ || 'Africa/Cairo' }); }; })(typeof window !== 'undefined' ? window : globalThis);
(function () {
  'use strict';
  var S = window.UNO_SA; if (!S) return;
  var T = S.T, esc = S.esc;
  function rpc(n, b) { return S.api('POST', 'rpc/' + n, b || {}); }
  function rpcv(n4, n3, b) { return rpc(n4, b).catch(function (e) { if (/PGRST202|Could not find|not find the function|\b404\b/i.test(String(e && e.message || e))) return rpc(n3, b); throw e; }); }
  function errmsg(e) { var m = String(e && e.message || e); return navigator.onLine ? m.replace(/^.*?:\s*/, '') : T(['لا يوجد اتصال', 'No connection']); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).replace(',', '.')); return isFinite(n) ? n : 0; }
  function money(n) { return Number(n || 0).toLocaleString(S.lang() === 'en' ? 'en-US' : 'ar-EG-u-nu-latn', { maximumFractionDigits: 2 }); }
  var LANGS = [['', ['حسب الإعداد', 'Default']], ['ar', ['العربية', 'Arabic']], ['en', ['الإنجليزية', 'English']], ['fr', ['الفرنسية', 'French']], ['de', ['الألمانية', 'German']], ['es', ['الإسبانية', 'Spanish']], ['tr', ['التركية', 'Turkish']]];
  var LAYOUTS = [['', ['حسب الإعداد', 'Default']], ['classic', ['كلاسيك', 'Classic']], ['band', ['شريط', 'Band']], ['bilingual', ['ثنائي اللغة', 'Bilingual']]];
  var ST = { draft: ['مسودة', 'Draft'], sent: ['مرسل', 'Sent'], accepted: ['مقبول', 'Accepted'], rejected: ['مرفوض', 'Rejected'], declined: ['مرفوض', 'Declined'], expired: ['منتهي', 'Expired'], invoiced: ['تم تحويله لفاتورة', 'Invoiced'] };
  var saving = false, leadRef = null;
  function css() {
    if (document.getElementById('nq-css')) return; var s = document.createElement('style'); s.id = 'nq-css';
    s.textContent = '.nq{padding-bottom:120px}.nq label{display:block;font-weight:700;font-size:13px;margin:12px 0 4px}.nq input,.nq textarea,.nq select{width:100%;font-size:16px;min-height:44px;padding:10px 12px;border:1px solid var(--ln,#e5ddd4);border-radius:10px;background:var(--card,#fff);color:inherit;font-family:inherit;box-sizing:border-box}' +
      '.nq textarea{min-height:76px}.nq .r2{display:grid;grid-template-columns:1fr 1fr;gap:10px}.nq .li{border:1px solid var(--ln,#e5ddd4);border-radius:12px;padding:10px;margin-top:10px}.nq .li .r3{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}.nq .li .r3 label{margin:0 0 2px;font-size:12px}' +
      '.nq .lt{display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-weight:700}.nq .tot{margin-top:14px;padding:14px;border-radius:12px;background:rgba(246,90,0,.08);font-weight:800;font-size:18px;display:flex;justify-content:space-between}' +
      '.nq .btn{min-height:44px}.nq .er{color:#c0392b;min-height:20px;margin-top:8px;font-size:14px}.nq .rm{min-width:44px;min-height:44px;border-radius:10px;border:1px solid var(--ln,#e5ddd4);background:transparent;color:inherit;font-size:18px;cursor:pointer}' +
      '.nq details{margin-top:8px}.nq summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-weight:700;font-size:13px}.nq .note{font-size:13px;opacity:.8;margin-top:8px}.nq .rev{border:1px solid var(--ln,#e5ddd4);border-radius:12px;padding:10px;margin-top:8px;font-size:14px}.nq .chip{display:inline-block;min-height:44px;padding:0 12px;line-height:44px;border:1px solid var(--ln,#e5ddd4);border-radius:22px;margin:4px 4px 0 0;font-size:13px;background:transparent;color:inherit;cursor:pointer}';
    document.head.appendChild(s);
  }
  function opts(arr, sel) { return arr.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === (sel || '') ? ' selected' : '') + '>' + esc(T(o[1])) + '</option>'; }).join(''); }
  function inp(id, lbl, val, extra) { return '<label for="' + id + '">' + esc(T(lbl)) + '</label><input id="' + id + '" value="' + esc(val == null ? '' : val) + '" ' + (extra || 'maxlength="200"') + '>'; }
  function show(o) {
    o = o || {}; css(); S.applyTheme(); saving = false; if (!o.quote) leadRef = null;
    var q = o.quote || null, lead = o.lead || null, edit = !!q, back = o.back || S.home;
    var valid = q && q.valid_until ? String(q.valid_until).slice(0, 10) : SHOPDAY(new Date(Date.now() + 2 * 3600e3 + 14 * 864e5));
    var g = function (k) { return q ? q[k] : ''; };
    var nm0 = q ? (q.customer_name || '') : (lead ? lead.name || '' : ''), ph0 = q ? (q.customer_phone || '') : (lead ? lead.phone || '' : '');
    S.app.innerHTML = '<div class="wrap nq">' + S.shellTop() + '<div class="bar"><button class="sm" id="nqb">' + esc(T(['رجوع', 'Back'])) + '</button><h1>' + esc(edit ? T(['تعديل عرض سعر', 'Edit quote']) + ' #' + q.no : T(['عرض سعر جديد', 'New quote'])) + '</h1></div>' +
      (edit ? '<div class="note">' + esc(T(['النسخة', 'Revision'])) + ' ' + (q.rev || 1) + ' · ' + esc(T(ST[q.status] || [q.status, q.status])) + '. ' + esc(T(['الحفظ يعيد العرض إلى مسودة ويلغي رابط المشاركة، وتُحفظ النسخة السابقة.', 'Saving returns the quote to draft, revokes the share link and keeps the previous revision.'])) + '</div>' : '') +
      '<div id="nqbr"></div>' +
      inp('nqn', ['اسم العميل', 'Customer name'], nm0, 'maxlength="120" autocomplete="off"') + inp('nqp', ['رقم الهاتف', 'Phone'], ph0, 'type="tel" inputmode="tel" maxlength="30" dir="ltr" autocomplete="off"') +
      '<details' + (g('customer_company') || g('customer_address') || g('customer_tax_id') || g('customer_contact') || g('reference') ? ' open' : '') + '><summary>' + esc(T(['بيانات الشركة والمشروع (اختياري)', 'Company and project (optional)'])) + '</summary>' +
      inp('nqc', ['الشركة', 'Company'], g('customer_company')) + inp('nqad', ['العنوان', 'Address'], g('customer_address'), 'maxlength="300"') + inp('nqtx', ['الرقم الضريبي', 'Tax ID'], g('customer_tax_id'), 'maxlength="60" dir="ltr"') + inp('nqct', ['مسؤول التواصل', 'Contact person'], g('customer_contact'), 'maxlength="120"') + inp('nqrf', ['المشروع / المرجع', 'Project / reference'], g('reference'), 'maxlength="200"') + '</details>' +
      '<h3 style="margin-top:18px">' + esc(T(['البنود', 'Items'])) + '</h3><div id="nql"></div><button class="btn alt" id="nqa" type="button" style="margin-top:10px">+ ' + esc(T(['إضافة بند', 'Add item'])) + '</button>' +
      '<div class="r2"><div><label for="nqdt">' + esc(T(['نوع الخصم', 'Discount type'])) + '</label><select id="nqdt"><option value="fixed">' + esc(T(['مبلغ (ج.م)', 'Amount (EGP)'])) + '</option><option value="percent"' + (g('discount_type') === 'percent' ? ' selected' : '') + '>%</option></select></div>' +
      '<div><label for="nqd">' + esc(T(['الخصم', 'Discount'])) + '</label><input id="nqd" inputmode="decimal" value="' + esc(q ? (q.discount_value != null ? q.discount_value : q.discount) || 0 : 0) + '"></div></div>' +
      '<div class="r2"><div><label for="nqv">' + esc(T(['الضريبة %', 'Tax %'])) + '</label><input id="nqv" inputmode="decimal" placeholder="0" value="' + esc(q && q.vat_rate != null ? q.vat_rate : '') + '"></div><div><label for="nqu">' + esc(T(['ساري حتى', 'Valid until'])) + '</label><input id="nqu" type="date" value="' + esc(valid) + '"></div></div>' +
      '<div class="r2"><div><label for="nqlg">' + esc(T(['لغة العرض', 'Quote language'])) + '</label><select id="nqlg">' + opts(LANGS.map(function (x) { return [x[0], x[1]]; }), g('lang')) + '</select></div><div><label for="nqly">' + esc(T(['التصميم', 'Layout'])) + '</label><select id="nqly">' + opts(LAYOUTS, g('layout')) + '</select></div></div>' +
      '<div class="r2"><div><label for="nqz">' + esc(T(['حجم الورق', 'Paper'])) + '</label><select id="nqz"><option>A4</option><option' + (g('paper') === 'A5' ? ' selected' : '') + '>A5</option></select></div>' + '<div>' + inp('nqdp', ['العربون (ج.م)', 'Deposit (EGP)'], q && q.deposit != null ? q.deposit : '', 'inputmode="decimal"') + '</div></div>' +
      '<details' + (g('pay_terms') || g('delivery') || g('warranty') || g('install_note') ? ' open' : '') + '><summary>' + esc(T(['الشروط', 'Terms'])) + '</summary>' + inp('nqpt', ['شروط الدفع', 'Payment terms'], g('pay_terms'), 'maxlength="300"') + inp('nqdl', ['مدة التسليم', 'Delivery time'], g('delivery'), 'maxlength="200"') + inp('nqw', ['الضمان', 'Warranty'], g('warranty'), 'maxlength="300"') + inp('nqi', ['التركيب', 'Installation'], g('install_note'), 'maxlength="300"') + '</details>' +
      '<label for="nqo">' + esc(T(['ملاحظات تظهر على العرض', 'Notes shown on the quote'])) + '</label><div id="nqpr"></div><textarea id="nqo" maxlength="600">' + esc(g('public_note')) + '</textarea>' +
      inp('nqpb', ['أعدّه', 'Prepared by'], g('prepared_by'), 'maxlength="120"') +
      '<label for="nqin">' + esc(T(['ملاحظة داخلية (لا تظهر)', 'Internal note (not shown)'])) + '</label><textarea id="nqin" maxlength="600">' + esc(g('note')) + '</textarea>' +
      '<div class="tot"><span>' + esc(T(['الإجمالي', 'Total'])) + '</span><span id="nqt">0</span></div><div class="er" id="nqe" role="alert"></div>' +
      '<button class="btn" id="nqs" type="button" style="margin-top:6px">' + esc(edit ? T(['حفظ التعديل وعرض النسخة', 'Save changes and show quote']) : T(['حفظ وعرض النسخة للطباعة', 'Save and show printable quote'])) + '</button>' +
      (edit ? '<h3 style="margin-top:22px">' + esc(T(['النسخ السابقة', 'Revisions'])) + '</h3><div id="nqrv"><div class="note">' + esc(T(['جار التحميل', 'Loading'])) + '</div></div>' : '') + '</div>';
    S.wire(); document.getElementById('nqb').onclick = back;
    var $ = function (i) { return document.getElementById(i); };
    // settings: default validity (new only) and terms presets
    rpcv('quote_settings_get2', 'quote_settings_get', {}).then(function (r) {
      var c = (r && r.cfg) || {}, u = $('nqu');
      if (!edit && c.default_valid_days && u) u.value = SHOPDAY(new Date(Date.now() + 2 * 3600e3 + c.default_valid_days * 864e5));
      var pr = (c.terms_presets || []).filter(function (x) { return x && x.text; }), box = $('nqpr');
      if (box && pr.length) { pr.forEach(function (x) { var b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = x.title || x.text.slice(0, 20); b.onclick = function () { var t = $('nqo'); t.value = (t.value ? t.value + '\n' : '') + x.text; }; box.appendChild(b); }); }
    }).catch(function () {});
    // branch picker (new quote only, and only when the user can see more than one branch)
    var branchId = q ? q.branch_id || null : null;
    if (!edit) rpc('branch_list', {}).then(function (r) { if (!r || !r.branches || r.branches.length < 2 || !r.can_all) return; var d = $('nqbr'); if (!d) return; d.innerHTML = '<label for="nqbs">' + esc(T(['الفرع', 'Branch'])) + '</label><select id="nqbs"></select>'; var s = $('nqbs'); r.branches.forEach(function (b) { var op = document.createElement('option'); op.value = b.id; op.textContent = (S.lang() === 'en' && b.name_en) ? b.name_en : b.name_ar; if (b.id === r.mine) op.selected = true; s.appendChild(op); }); s.onchange = function () { branchId = s.value; }; branchId = s.value; }).catch(function () {});
    var L = $('nql');
    function row(x) {
      x = x || {}; var d = document.createElement('div'); d.className = 'li'; d._keep = x;
      d.innerHTML = '<label>' + esc(T(['البند', 'Item'])) + '</label><input class="in" maxlength="300"><div class="r3"><div><label>' + esc(T(['الكمية', 'Qty'])) + '</label><input class="iq" inputmode="decimal"></div><div><label>' + esc(T(['سعر الوحدة', 'Unit price'])) + '</label><input class="ip" inputmode="decimal"></div></div>' +
        '<details><summary>' + esc(T(['تفاصيل البند', 'Item details'])) + '</summary><div class="r3"><div><label>' + esc(T(['الكود', 'Code'])) + '</label><input class="ic" maxlength="60"></div><div><label>' + esc(T(['الوحدة', 'Unit'])) + '</label><input class="iu" maxlength="30"></div><div><label>' + esc(T(['خصم البند', 'Item discount'])) + '</label><input class="idv" inputmode="decimal"></div><div><label>' + esc(T(['نوع الخصم', 'Type'])) + '</label><select class="idt"><option value="fixed">' + esc(T(['مبلغ', 'Amount'])) + '</option><option value="percent">%</option></select></div></div></details>' +
        '<div class="lt"><span class="ls">0</span><button type="button" class="rm" aria-label="' + esc(T(['حذف البند', 'Remove item'])) + '">✕</button></div>';
      d.querySelector('.in').value = x.name || ''; d.querySelector('.iq').value = x.qty != null ? x.qty : 1; d.querySelector('.ip').value = x.price != null ? x.price : ''; d.querySelector('.ic').value = x.code || ''; d.querySelector('.iu').value = x.unit || ''; d.querySelector('.idv').value = x.disc || ''; d.querySelector('.idt').value = x.disc_type === 'percent' ? 'percent' : 'fixed';
      if (x.code || x.unit || x.disc) d.querySelector('details').open = true;
      d.querySelector('.rm').onclick = function () { if (L.children.length > 1) { d.remove(); calc(); } };
      L.appendChild(d);
    }
    function lineOf(d) { return { name: d.querySelector('.in').value.trim(), qty: num(d.querySelector('.iq').value), price: num(d.querySelector('.ip').value), code: d.querySelector('.ic').value.trim(), unit: d.querySelector('.iu').value.trim(), disc: num(d.querySelector('.idv').value), disc_type: d.querySelector('.idt').value }; }
    function net(x) { var g0 = x.qty * x.price; return g0 - (x.disc_type === 'percent' ? g0 * x.disc / 100 : x.disc); }
    function calc() {
      var sub = 0; [].forEach.call(L.children, function (d) { var x = lineOf(d), n = net(x); d.querySelector('.ls').textContent = money(n); sub += n; });
      var dv = Math.max(0, num($('nqd').value)), dc = $('nqdt').value === 'percent' ? sub * dv / 100 : dv, vr = num($('nqv').value), base = Math.max(0, sub - dc);
      $('nqt').textContent = money(Math.round((base + base * vr / 100) * 100) / 100) + ' ' + T(['ج.م', 'EGP']);
    }
    if (q && q.lines && q.lines.length) q.lines.forEach(row); else row();
    $('nqa').onclick = function () { row(); L.lastChild.querySelector('.in').focus(); };
    S.app.oninput = S.app.onchange = function () { if ($('nqt')) calc(); }; calc();
    if (edit) rpcv('crm_quote_revisions4', 'crm_quote_revisions3', { p_id: q.id }).then(function (rv) {
      var b = $('nqrv'); if (!b) return; b.textContent = '';
      if (!rv || !rv.length) { var e0 = document.createElement('div'); e0.className = 'note'; e0.textContent = T(['لا توجد نسخ سابقة', 'No earlier revisions']); b.appendChild(e0); return; }
      rv.forEach(function (r) { var d = document.createElement('div'); d.className = 'rev'; var h = document.createElement('b'); h.textContent = T(['نسخة', 'Revision']) + ' ' + r.rev + ' · ' + money(r.total) + ' ' + T(['ج.م', 'EGP']) + ' · ' + String(r.at || '').slice(0, 10); d.appendChild(h);
        (r.lines || []).forEach(function (x) { var p = document.createElement('div'); p.textContent = (x.name || '') + ' × ' + x.qty + ' = ' + money(x.qty * x.price); d.appendChild(p); }); b.appendChild(d); });
    }).catch(function () { var b = $('nqrv'); if (b) b.textContent = ''; });
    $('nqs').onclick = function () {
      var er = $('nqe'), b = this; er.textContent = '';
      var nm = $('nqn').value.trim(), ph = $('nqp').value.trim(), ln = [].map.call(L.children, function (d) { return { d: d, x: lineOf(d) }; }).filter(function (z) { return z.x.name || z.x.price; });
      if (!nm) { er.textContent = T(['اكتب اسم العميل', 'Enter the customer name']); return; }
      if (!ln.length || ln.some(function (z) { return !z.x.name || z.x.qty <= 0 || z.x.price < 0; })) { er.textContent = T(['كل بند يحتاج اسم وكمية وسعر', 'Every item needs a name, quantity and price']); return; }
      var dtp = $('nqdt').value, dv = Math.max(0, num($('nqd').value)), sub = ln.reduce(function (a, z) { return a + net(z.x); }, 0);
      if (dv > 0 && ((dtp === 'percent' && dv > 100) || (dtp === 'fixed' && dv > sub))) { er.textContent = T(['الخصم أكبر من الإجمالي', 'Discount is larger than the subtotal']); return; }
      if (ln.some(function (z) { return net(z.x) < 0; })) { er.textContent = T(['خصم بند أكبر من قيمته', 'An item discount is larger than the item']); return; }
      var lines = ln.map(function (z) { var x = z.x, o2 = Object.assign({}, z.d._keep || {}); o2.name = x.name; o2.qty = x.qty; o2.price = x.price; o2.code = x.code; o2.unit = x.unit; if (x.disc > 0) { o2.disc = x.disc; o2.disc_type = x.disc_type; } else { delete o2.disc; delete o2.disc_type; } return o2; });
      var vrs = $('nqv').value.trim(), dps = $('nqdp').value.trim();
      var body = function (lid) { var p = { lead_id: lid, lines: lines, customer_name: nm, customer_phone: ph, customer_company: $('nqc').value.trim(), customer_address: $('nqad').value.trim(), customer_tax_id: $('nqtx').value.trim(), customer_contact: $('nqct').value.trim(), reference: $('nqrf').value.trim(),
        discount_type: dv > 0 ? dtp : null, discount_value: dv > 0 ? dv : 0, vat_rate: vrs === '' ? null : num(vrs), valid_until: $('nqu').value, paper: $('nqz').value, lang: $('nqlg').value, layout: $('nqly').value, deposit: dps === '' ? null : num(dps),
        pay_terms: $('nqpt').value.trim(), delivery: $('nqdl').value.trim(), warranty: $('nqw').value.trim(), install_note: $('nqi').value.trim(), public_note: $('nqo').value.trim(), note: $('nqin').value.trim(), prepared_by: $('nqpb').value.trim() };
        if (edit) p.id = q.id; else if (branchId) p.branch_id = branchId; return p; };
      if (saving) return; saving = true; b.disabled = true;
      var getLead = edit ? Promise.resolve(q.lead_id || (lead && lead.id)) : (lead && lead.id ? Promise.resolve(lead.id) : (leadRef = leadRef || ('nq' + Date.now() + Math.random().toString(36).slice(2, 7)), rpc('crm_lead_save', { p: { id: null, ref: leadRef, name: nm, phone: ph, source: 'quote', est_value: sub } })));
      getLead.then(function (lid) {
        if (!lid) throw new Error(T(['تعذر تحديد العميل', 'Could not resolve the customer']));
        return rpcv('crm_quote_save4', 'crm_quote_save3', { p: body(lid) }).then(function (sv) { return rpcv('crm_quotes_list4', 'crm_quotes_list3', { p_lead: lid }).then(function (qs) { return { q: qs.filter(function (z) { return z.id === sv.id; })[0], lid: lid }; }); });
      }).then(function (r) {
        if (!r.q) throw new Error(T(['تم الحفظ لكن تعذر فتح العرض', 'Saved but the quote could not be opened']));
        if (S.quotePdf) S.quotePdf(r.q, { name: nm, phone: ph, onclose: back }); else back();
      }).catch(function (x) { saving = false; b.disabled = false; er.textContent = errmsg(x); });
    };
    if (!edit) setTimeout(function () { var n = $('nqn'); if (n && !n.value) n.focus(); }, 50);
  }
  S.newquote = function () { show({ back: S.home }); };
  S.quoteEditor = show;
})();
