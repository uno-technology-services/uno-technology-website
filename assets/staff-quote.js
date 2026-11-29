/* Uno Staff: standalone New quote screen (app.html#newquote). No lead picker: a lead for the customer is created behind the scenes through crm_lead_save, then crm_quote_save2 saves the quote and the A4/A5 print view opens. */
(function () {
  'use strict';
  var S = window.UNO_SA; if (!S) return;
  var T = S.T, esc = S.esc;
  function rpc(n, b) { return S.api('POST', 'rpc/' + n, b || {}); }
  function errmsg(e) { var m = String(e && e.message || e); return navigator.onLine ? m.replace(/^.*?:\s*/, '') : T(['لا يوجد اتصال', 'No connection']); }
  function num(v) { var n = parseFloat(String(v).replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).replace(',', '.')); return isFinite(n) ? n : 0; }
  function money(n) { return Number(n || 0).toLocaleString(S.lang() === 'en' ? 'en-US' : 'ar-EG-u-nu-latn', { maximumFractionDigits: 2 }); }
  var leadRef = null, saving = false;
  function css() {
    if (document.getElementById('nq-css')) return; var s = document.createElement('style'); s.id = 'nq-css';
    s.textContent = '.nq{padding-bottom:120px}.nq label{display:block;font-weight:700;font-size:13px;margin:12px 0 4px}.nq input,.nq textarea,.nq select{width:100%;font-size:16px;min-height:44px;padding:10px 12px;border:1px solid var(--ln,#e5ddd4);border-radius:10px;background:var(--card,#fff);color:inherit;font-family:inherit;box-sizing:border-box}' +
      '.nq textarea{min-height:76px}.nq .r2{display:grid;grid-template-columns:1fr 1fr;gap:10px}.nq .li{border:1px solid var(--ln,#e5ddd4);border-radius:12px;padding:10px;margin-top:10px}.nq .li .r3{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}.nq .li .r3 label{margin:0 0 2px;font-size:12px}' +
      '.nq .lt{display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-weight:700}.nq .tot{margin-top:14px;padding:14px;border-radius:12px;background:rgba(246,90,0,.08);font-weight:800;font-size:18px;display:flex;justify-content:space-between}' +
      '.nq .btn{min-height:44px}.nq .er{color:#c0392b;min-height:20px;margin-top:8px;font-size:14px}.nq .rm{min-width:44px;min-height:44px;border-radius:10px;border:1px solid var(--ln,#e5ddd4);background:transparent;color:inherit;font-size:18px;cursor:pointer}';
    document.head.appendChild(s);
  }
  function show(first) {
    css(); S.applyTheme(); leadRef = null; saving = false;
    var valid = new Date(Date.now() + 2 * 3600e3 + 14 * 864e5).toISOString().slice(0, 10);
    S.app.innerHTML = '<div class="wrap nq">' + S.shellTop() + '<div class="bar"><button class="sm" id="nqb">' + T(['رجوع', 'Back']) + '</button><h1>' + T(['عرض سعر جديد', 'New quote']) + '</h1></div>' +
      '<label for="nqn">' + T(['اسم العميل', 'Customer name']) + '</label><input id="nqn" maxlength="120" autocomplete="off">' +
      '<label for="nqp">' + T(['رقم الهاتف', 'Phone']) + '</label><input id="nqp" type="tel" inputmode="tel" maxlength="30" dir="ltr" autocomplete="off">' +
      '<h3 style="margin-top:18px">' + T(['البنود', 'Items']) + '</h3><div id="nql"></div><button class="btn alt" id="nqa" type="button" style="margin-top:10px">+ ' + T(['إضافة بند', 'Add item']) + '</button>' +
      '<div class="r2"><div><label for="nqd">' + T(['الخصم (ج.م)', 'Discount (EGP)']) + '</label><input id="nqd" inputmode="decimal" value="0"></div><div><label for="nqv">' + T(['الضريبة %', 'Tax %']) + '</label><input id="nqv" inputmode="decimal" placeholder="0"></div></div>' +
      '<div class="r2"><div><label for="nqu">' + T(['ساري حتى', 'Valid until']) + '</label><input id="nqu" type="date" value="' + valid + '"></div><div><label for="nqz">' + T(['حجم الورق', 'Paper']) + '</label><select id="nqz"><option>A4</option><option>A5</option></select></div></div>' +
      '<label for="nqo">' + T(['ملاحظات تظهر على العرض', 'Notes shown on the quote']) + '</label><textarea id="nqo" maxlength="600"></textarea>' +
      '<div class="tot"><span>' + T(['الإجمالي', 'Total']) + '</span><span id="nqt">0</span></div><div class="er" id="nqe" role="alert"></div>' +
      '<button class="btn" id="nqs" type="button" style="margin-top:6px">' + T(['حفظ وعرض النسخة للطباعة', 'Save and show printable quote']) + '</button></div>';
    S.wire(); document.getElementById('nqb').onclick = S.home;
    rpc('quote_settings_get').then(function (r) { var d = r && r.cfg && r.cfg.default_valid_days, u = document.getElementById('nqu'); if (d && u && first) u.value = new Date(Date.now() + 2 * 3600e3 + d * 864e5).toISOString().slice(0, 10); }).catch(function () {});
    var L = document.getElementById('nql');
    function row() {
      var d = document.createElement('div'); d.className = 'li';
      d.innerHTML = '<label>' + T(['البند', 'Item']) + '</label><input class="in" maxlength="300"><div class="r3"><div><label>' + T(['الكمية', 'Qty']) + '</label><input class="iq" inputmode="decimal" value="1"></div><div><label>' + T(['سعر الوحدة', 'Unit price']) + '</label><input class="ip" inputmode="decimal"></div></div><div class="lt"><span class="ls">0</span><button type="button" class="rm" aria-label="' + T(['حذف البند', 'Remove item']) + '">✕</button></div>';
      d.querySelector('.rm').onclick = function () { if (L.children.length > 1) { d.remove(); calc(); } };
      L.appendChild(d);
    }
    function lines() { return [].map.call(L.children, function (d) { return { name: d.querySelector('.in').value.trim(), qty: num(d.querySelector('.iq').value), price: num(d.querySelector('.ip').value) }; }); }
    function calc() {
      var sub = 0; [].forEach.call(L.children, function (d) { var q = num(d.querySelector('.iq').value), p = num(d.querySelector('.ip').value); d.querySelector('.ls').textContent = money(q * p); sub += q * p; });
      var dc = Math.max(0, num(document.getElementById('nqd').value)), vr = num(document.getElementById('nqv').value), base = Math.max(0, sub - dc);
      document.getElementById('nqt').textContent = money(Math.round((base + base * vr / 100) * 100) / 100) + ' ' + T(['ج.م', 'EGP']);
    }
    row(); document.getElementById('nqa').onclick = function () { row(); L.lastChild.querySelector('.in').focus(); };
    S.app.oninput = function () { if (document.getElementById('nqt')) calc(); };
    document.getElementById('nqs').onclick = function () {
      var er = document.getElementById('nqe'), b = this; er.textContent = '';
      var nm = document.getElementById('nqn').value.trim(), ph = document.getElementById('nqp').value.trim(), ln = lines().filter(function (x) { return x.name || x.price; });
      if (!nm) { er.textContent = T(['اكتب اسم العميل', 'Enter the customer name']); return; }
      if (!ln.length || ln.some(function (x) { return !x.name || x.qty <= 0 || x.price < 0; })) { er.textContent = T(['كل بند يحتاج اسم وكمية وسعر', 'Every item needs a name, quantity and price']); return; }
      var sub = ln.reduce(function (a, x) { return a + x.qty * x.price; }, 0), dc = Math.max(0, num(document.getElementById('nqd').value)), vrs = document.getElementById('nqv').value.trim();
      if (dc > sub) { er.textContent = T(['الخصم أكبر من الإجمالي', 'Discount is larger than the subtotal']); return; }
      if (saving) return; saving = true; b.disabled = true;
      leadRef = leadRef || ('nq' + Date.now() + Math.random().toString(36).slice(2, 7));
      rpc('crm_lead_save', { p: { id: null, ref: leadRef, name: nm, phone: ph, source: 'quote', est_value: sub - dc } }).then(function (lid) {
        return rpc('crm_quote_save2', { p: { lead_id: lid, lines: ln, customer_name: nm, customer_phone: ph, discount: dc, vat_rate: vrs === '' ? null : num(vrs), valid_until: document.getElementById('nqu').value, paper: document.getElementById('nqz').value, public_note: document.getElementById('nqo').value.trim() } }).then(function () { return rpc('crm_quotes_list2', { p_lead: lid }); }).then(function (qs) { return { q: qs[0], lid: lid }; });
      }).then(function (r) {
        if (!r.q) throw new Error(T(['تم الحفظ لكن تعذر فتح العرض', 'Saved but the quote could not be opened']));
        if (S.quotePdf) S.quotePdf(r.q, { name: nm, phone: ph, onclose: show });
      }).catch(function (x) { saving = false; b.disabled = false; er.textContent = errmsg(x); });
    };
    if (first) setTimeout(function () { var n = document.getElementById('nqn'); if (n) n.focus(); }, 50);
  }
  S.newquote = function () { show(true); };
})();
