/* Uno Staff: quote document settings (app.html#quotesettings). Manager only (server checks core). Uses quote_settings_get / quote_settings_save. All text is set with textContent / value, never innerHTML. */
(function () {
  'use strict';
  var S = window.UNO_SA; if (!S) return;
  var T = S.T;
  function rpc(n, b) { return S.api('POST', 'rpc/' + n, b || {}); }
  /* branch-aware (0200) function first; the old one only when the new one does not exist */
  function rpcv(n2, n1, b2, b1) { return rpc(n2, b2).catch(function (e) { if (/PGRST202|Could not find|not find the function|\b404\b/i.test(String(e && e.message || e))) return rpc(n1, b1); throw e; }); }
  function errmsg(e) { var m = String(e && e.message || e); return navigator.onLine ? m.replace(/^.*?:\s*/, '') : T(['لا يوجد اتصال', 'No connection']); }
  function css() {
    if (document.getElementById('qs-css')) return; var s = document.createElement('style'); s.id = 'qs-css';
    s.textContent = '.qs{padding-bottom:120px}.qs label{display:block;font-weight:700;font-size:13px;margin:12px 0 4px}.qs input[type=text],.qs input[type=number],.qs textarea,.qs select{width:100%;font-size:16px;min-height:44px;padding:10px 12px;border:1px solid var(--ln,#e5ddd4);border-radius:10px;background:var(--card,#fff);color:inherit;font-family:inherit;box-sizing:border-box}' +
      '.qs textarea{min-height:76px}.qs .r2{display:grid;grid-template-columns:1fr 1fr;gap:10px}.qs .ck{display:flex;align-items:center;gap:10px;min-height:44px;margin-top:8px}.qs .ck input{width:22px;height:22px}.qs .ck span{font-weight:600}' +
      '.qs .tp{border:1px solid var(--ln,#e5ddd4);border-radius:12px;padding:10px;margin-top:10px}.qs .er{color:#c0392b;min-height:20px;margin-top:8px;font-size:14px}.qs .ok{color:#1b7f3b;min-height:20px;margin-top:8px;font-size:14px}.qs .btn{min-height:44px}.qs h3{margin:20px 0 4px}.qs .hint{color:var(--mut,#6b6f76);font-size:12px}';
    document.head.appendChild(s);
  }
  function el(tag, props, kids) {
    var e = document.createElement(tag); props = props || {};
    Object.keys(props).forEach(function (k) { if (k === 'text') e.textContent = props[k]; else if (k === 'value') e.value = props[k]; else e.setAttribute(k, props[k]); });
    (kids || []).forEach(function (c) { e.appendChild(c); }); return e;
  }
  function field(id, label, val, max, dirLtr) { var i = el('input', { id: id, type: 'text', maxlength: max || 300, autocomplete: 'off' }); i.value = val || ''; if (dirLtr) i.setAttribute('dir', 'ltr'); return [el('label', { for: id, text: label }), i]; }
  function show() {
    css(); S.applyTheme();
    S.app.innerHTML = '<div class="wrap qs">' + S.shellTop() + '<div class="bar"><button class="sm" id="qsb"></button><h1 id="qsh"></h1></div><div id="qsx"></div></div>';
    document.getElementById('qsb').textContent = T(['رجوع', 'Back']); document.getElementById('qsh').textContent = T(['إعدادات عرض السعر', 'Quote settings']);
    S.wire(); document.getElementById('qsb').onclick = S.home;
    var box = document.getElementById('qsx'); box.textContent = T(['جار التحميل…', 'Loading…']);
    rpcv('quote_settings_get2', 'quote_settings_get', {}, {}).then(function (r) { build(box, (r && (r.company_cfg || r.cfg)) || {}, (r && r.company) || {}); }).catch(function (e) { box.textContent = errmsg(e); });
  }
  function build(box, cfg, co) {
    box.textContent = '';
    var f = document.createDocumentFragment(), add = function (a) { a.forEach(function (n) { f.appendChild(n); }); };
    f.appendChild(el('p', { class: 'hint', text: T(['الرقم الضريبي والسجل التجاري يؤخذان من بيانات الشركة ولا يظهران إلا إذا كانا مسجلين.', 'Tax and commercial register numbers come from the company record and print only if set.']) }));
    f.appendChild(el('h3', { text: T(['الشركة', 'Company']) }));
    add(field('qs_name_ar', T(['اسم الشركة بالعربي', 'Company name (Arabic)']), cfg.name_ar || co.name_ar, 120));
    add(field('qs_name_en', T(['اسم الشركة بالإنجليزي', 'Company name (English)']), cfg.name_en || co.name_en, 120, true));
    add(field('qs_phone', T(['الهاتف', 'Phone']), cfg.phone || co.phone, 40, true));
    add(field('qs_addr_ar', T(['العنوان بالعربي', 'Address (Arabic)']), cfg.address_ar || '', 200));
    add(field('qs_addr_en', T(['العنوان بالإنجليزي', 'Address (English)']), cfg.address_en || '', 200, true));
    function ck(id, label, on) { var i = el('input', { id: id, type: 'checkbox' }); i.checked = !!on; return el('label', { class: 'ck', for: id }, [i, el('span', { text: label })]); }
    f.appendChild(ck('qs_sa', T(['إظهار العنوان على العرض', 'Show the address on quotes']), cfg.show_address === true));
    f.appendChild(ck('qs_sp', T(['إظهار الهاتف على العرض', 'Show the phone on quotes']), cfg.show_phone !== false));
    f.appendChild(ck('qs_wm', T(['علامة مائية خفيفة', 'Faint watermark']), cfg.watermark !== false));
    f.appendChild(el('h3', { text: T(['الشعار والتصميم', 'Logo and layout']) }));
    var sl = el('select', { id: 'qs_logo' }); [['icon', T(['الأيقونة الدائرية', 'Round icon'])], ['horizontal', T(['الشعار الأفقي', 'Horizontal logo'])], ['none', T(['بدون شعار', 'No logo'])]].forEach(function (o) { var op = el('option', { value: o[0], text: o[1] }); if ((cfg.logo_choice || 'icon') === o[0]) op.selected = true; sl.appendChild(op); });
    f.appendChild(el('label', { for: 'qs_logo', text: T(['الشعار', 'Logo']) })); f.appendChild(sl);
    var sd = el('select', { id: 'qs_lang' }); [['ar', 'العربية'], ['en', 'English'], ['fr', 'Français'], ['de', 'Deutsch'], ['es', 'Español'], ['tr', 'Türkçe']].forEach(function (o) { var op = el('option', { value: o[0], text: o[1] }); if ((cfg.default_lang || 'ar') === o[0]) op.selected = true; sd.appendChild(op); });
    f.appendChild(el('label', { for: 'qs_lang', text: T(['لغة العرض الافتراضية', 'Default quote language']) })); f.appendChild(sd);
    var dv = el('input', { id: 'qs_days', type: 'number', inputmode: 'numeric', min: 1, max: 365 }); dv.value = cfg.default_valid_days || 7;
    f.appendChild(el('label', { for: 'qs_days', text: T(['مدة الصلاحية الافتراضية (أيام)', 'Default validity (days)']) })); f.appendChild(dv);
    f.appendChild(el('h3', { text: T(['الدفع', 'Payment']) }));
    add(field('qs_bank', T(['بيانات الحساب البنكي', 'Bank account details']), cfg.bank, 300, true));
    add(field('qs_insta', T(['إنستا باي', 'InstaPay']), cfg.instapay, 300, true));
    add(field('qs_wallet', T(['محفظة (فودافون كاش وغيرها)', 'Wallet (Vodafone Cash etc.)']), cfg.wallet, 300, true));
    f.appendChild(el('h3', { text: T(['قوالب الشروط', 'Terms presets']) }));
    var tl = el('div', { id: 'qs_tl' }); f.appendChild(tl);
    function tp(t) {
      var d = el('div', { class: 'tp' }), ti = el('input', { type: 'text', maxlength: 80, 'aria-label': T(['العنوان', 'Title']) }), tx = el('textarea', { maxlength: 1000, 'aria-label': T(['النص', 'Text']) }), lg = el('select', { 'aria-label': 'Language' }), rm = el('button', { type: 'button', class: 'btn alt', text: T(['حذف', 'Remove']) });
      ti.value = (t && t.title) || ''; tx.value = (t && t.text) || '';
      [['ar', 'العربية'], ['en', 'English'], ['fr', 'Français'], ['de', 'Deutsch'], ['es', 'Español'], ['tr', 'Türkçe']].forEach(function (o) { var op = el('option', { value: o[0], text: o[1] }); if (((t && t.lang) || 'ar') === o[0]) op.selected = true; lg.appendChild(op); });
      rm.onclick = function () { d.remove(); };
      [ti, lg, tx, rm].forEach(function (n) { d.appendChild(n); n.style.marginTop = '8px'; }); tl.appendChild(d);
    }
    (cfg.terms_presets || []).forEach(tp);
    var ad = el('button', { type: 'button', class: 'btn alt', id: 'qs_add', text: '+ ' + T(['إضافة قالب', 'Add preset']) }); ad.style.marginTop = '10px'; ad.onclick = function () { if (tl.children.length < 20) tp(null); }; f.appendChild(ad);
    f.appendChild(el('div', { class: 'er', id: 'qs_er', role: 'alert' })); f.appendChild(el('div', { class: 'ok', id: 'qs_ok', role: 'status' }));
    var sv = el('button', { type: 'button', class: 'btn', id: 'qs_save', text: T(['حفظ الإعدادات', 'Save settings']) }); f.appendChild(sv);
    box.appendChild(f);
    sv.onclick = function () {
      var er = document.getElementById('qs_er'), ok = document.getElementById('qs_ok'); er.textContent = ''; ok.textContent = '';
      function v(id) { return document.getElementById(id).value.trim(); }
      var days = parseInt(v('qs_days'), 10); if (!(days >= 1 && days <= 365)) { er.textContent = T(['مدة الصلاحية من 1 إلى 365 يومًا', 'Validity must be 1 to 365 days']); return; }
      var out = { name_ar: v('qs_name_ar'), name_en: v('qs_name_en'), phone: v('qs_phone'), address_ar: v('qs_addr_ar'), address_en: v('qs_addr_en'), bank: v('qs_bank'), instapay: v('qs_insta'), wallet: v('qs_wallet'),
        show_address: document.getElementById('qs_sa').checked, show_phone: document.getElementById('qs_sp').checked, watermark: document.getElementById('qs_wm').checked,
        logo_choice: v('qs_logo'), default_lang: v('qs_lang'), default_valid_days: days, terms_presets: [] };
      [].forEach.call(tl.children, function (d) { var i = d.querySelectorAll('input,textarea,select'); var t = { title: i[0].value.trim(), lang: i[1].value, text: i[2].value.trim() }; if (t.title || t.text) out.terms_presets.push(t); });
      sv.disabled = true;
      rpcv('quote_settings_save2', 'quote_settings_save', { p_branch: null, p_cfg: out }, { p_cfg: out }).then(function () { sv.disabled = false; ok.textContent = T(['تم الحفظ', 'Saved']); try { window.UNO_QD_RESET && window.UNO_QD_RESET(); } catch (e) {} }).catch(function (e) { sv.disabled = false; er.textContent = errmsg(e); });
    };
  }
  S.quotesettings = show;
})();
