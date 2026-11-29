/*!
 * UNO ERP: quotes module (erp-quotes.js). Live data only, no demo rows.
 * RPCs (admin session, direct call): crm_quotes_all2 (falls back to crm_quotes_all), crm_quote_share_create, crm_quote_share_revoke, crm_quote_to_invoice.
 * Creating a quote stays in the staff app (it starts from a lead). Needs erp-kernel.js. The share link is shown once and is never stored.
 */
(function () {
  'use strict';
  var U = window.UnoERP, C = window.UNO_CFG, CL = window.CLOUD;
  if (!U || !U.__kernel || !U.registerModule) { if (window.console) console.warn('[UnoERP] erp-kernel.js must load before erp-quotes.js'); return; }
  var ui = U.ui, t = U.t, esc = U.esc, fmt = U.fmt, icon = U.icon;
  var AR = function (ar, en) { return U.state.lang === 'ar' ? ar : en; };
  var ROWS = {};

  function rpcRaw(name, args) {
    if (!C || !CL || !CL.token) return Promise.reject(new Error(AR('الخدمة غير متصلة', 'Not connected')));
    return CL.token().then(function (tk) {
      return fetch(C.url + '/rest/v1/rpc/' + name, { method: 'POST', headers: { apikey: C.key, Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) })
        .then(function (r) {
          return r.text().then(function (x) {
            var d = null; try { d = x ? JSON.parse(x) : null; } catch (e) { d = x; }
            if (!r.ok) {
              if (r.status === 401 || r.status === 403) throw new Error(AR('ليس لديك صلاحية لهذه العملية.', 'You do not have permission for this action.'));
              var m = (d && (d.message || d.msg)) || ('HTTP ' + r.status); throw new Error(String(m).replace(/^[A-Z][A-Z_]{2,}:\s*/, ''));
            }
            return d;
          });
        });
    });
  }
  var V4 = { crm_quote_share_create: 'crm_quote_share_create4', crm_quote_share_revoke: 'crm_quote_share_revoke4', crm_quote_to_invoice: 'crm_quote_to_invoice4', crm_quotes_all2: 'crm_quotes_all4' };
  /* branch-aware (0200) version first; old one only when the new function does not exist yet */
  function rpc(name, args) {
    if (!V4[name]) return rpcRaw(name, args);
    return rpcRaw(V4[name], args).catch(function (e) { if (/PGRST202|Could not find|not find the function|\b404\b/i.test(String(e && e.message || e))) return rpcRaw(name, args); throw e; });
  }
  var STAT = { draft: ['مسودة', 'Draft', 'neutral'], sent: ['مرسل', 'Sent', 'info'], accepted: ['مقبول', 'Accepted', 'ok'], rejected: ['مرفوض', 'Rejected', 'bad'] };
  function statusPill(q) {
    var s = STAT[q.status] || [q.status || '', q.status || '', 'neutral'];
    return ui.pill(AR(s[0], s[1]), s[2]) + (q.expired ? ' ' + ui.pill(AR('منتهي', 'Expired'), 'warn', false) : '');
  }
  function head(actions) {
    return '<div class="page-head"><div class="ph-txt"><div class="crumbs"><span>' + esc(AR('الرئيسية', 'Home')) + '</span>' + icon('chevStart', 12) + '<span>' + esc(AR('المالية', 'Accounting')) + '</span>' + icon('chevStart', 12) + '<span>' + esc(AR('عروض الأسعار', 'Quotes')) + '</span></div>' +
      '<h1 class="page-title">' + esc(AR('عروض الأسعار', 'Quotes')) + '</h1><p class="page-sub">' + esc(AR('عروض الأسعار المرسلة للعملاء. الإنشاء من تطبيق الموظفين.', 'Quotes sent to customers. New quotes are created in the staff app.')) + '</p></div><div class="page-actions"><a class="btn btn--primary" href="app.html#newquote" target="_blank" rel="noopener">' + esc(AR('عرض سعر جديد', 'New quote')) + '</a></div></div>';
  }
  function load(ctx) {
    var f = ctx.filters; f.filter = f.filter || 'all';
    return rpc('crm_quotes_all2', {}).catch(function () { return rpc('crm_quotes_all', {}); }).then(function (rows) {
      rows = Array.isArray(rows) ? rows : []; ROWS = {}; rows.forEach(function (q) { ROWS[q.id] = q; }); return rows;
    });
  }
  function view(ctx, rows) {
    var f = ctx.filters, cnt = function (s) { return rows.filter(function (q) { return q.status === s; }).length; };
    var list = f.filter === 'all' ? rows : rows.filter(function (q) { return q.status === f.filter; });
    var tabs = ui.tabs([{ id: 'all', label: t('app.all') }, { id: 'draft', label: AR('مسودات', 'Drafts') }, { id: 'sent', label: AR('مرسلة', 'Sent') }, { id: 'accepted', label: AR('مقبولة', 'Accepted') }, { id: 'rejected', label: AR('مرفوضة', 'Rejected') }], f.filter, 'q-tab');
    var cols = [
      { key: 'no', label: AR('الرقم', 'Number'), cell: function (q) { return '<span class="num">#' + esc(q.no) + '</span>'; } },
      { key: 'cust', label: AR('العميل', 'Customer'), cls: 'id-col', cell: function (q) { return '<div class="id-t">' + esc(q.customer_name || q.name || '—') + '</div><div class="id-s num">' + esc(q.phone || '') + '</div>'; } },
      { key: 'st', label: AR('الحالة', 'Status'), cell: statusPill },
      { key: 'vu', label: AR('صالح حتى', 'Valid until'), cell: function (q) { return q.valid_until ? '<span class="num">' + esc(fmt.date(q.valid_until)) + '</span>' : '<span class="faint">—</span>'; } },
      { key: 'tot', label: AR('الإجمالي', 'Total'), align: 'end', cell: function (q) { return '<span class="num amt-strong">' + esc(fmt.money(q.total)) + '</span>'; } }
    ];
    return head() + '<div class="kpis">' +
      ui.kpi({ label: AR('كل العروض', 'All quotes'), value: fmt.num(rows.length) }) + ui.kpi({ label: AR('مسودات', 'Drafts'), value: fmt.num(cnt('draft')) }) +
      ui.kpi({ label: AR('مرسلة', 'Sent'), value: fmt.num(cnt('sent')) }) + ui.kpi({ label: AR('مقبولة', 'Accepted'), value: fmt.num(cnt('accepted')) }) + '</div>' +
      (rows.length >= 500 ? '<p class="faint">' + esc(AR('يعرض أحدث ٥٠٠ عرض.', 'Showing the latest 500 quotes.')) + '</p>' : '') + '<section class="card"><div class="tab-pad">' + tabs + '</div>' +
      ui.table({ cols: cols, rows: list, rowId: function (q) { return q.id; }, rowAct: 'q-open', empty: ui.empty({ title: AR('لا توجد عروض أسعار', 'No quotes yet'), hint: AR('تظهر هنا العروض التي ينشئها الفريق.', 'Quotes created by the team appear here.'), icon: 'file' }) }) + '</section>';
  }
  function sheet(id) {
    var q = ROWS[id]; if (!q) return;
    var lines = (q.lines || []).map(function (l) { return '<div class="id-s" style="display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid var(--line,rgba(128,128,128,.25))"><span>' + esc(l.name || l.desc || '') + ' &times; <span class="num">' + esc(l.qty) + '</span></span><span class="num">' + esc(fmt.money(Number(l.qty) * Number(l.price))) + '</span></div>'; }).join('');
    var body = '<div id="q-err"></div><p>' + statusPill(q) + '</p>' +
      '<p><b>' + esc(q.customer_name || q.name || '—') + '</b> <span class="num faint">' + esc(q.phone || '') + '</span></p>' +
      '<div>' + lines + '</div>' +
      (q.discount ? '<p class="faint">' + esc(AR('خصم: ', 'Discount: ')) + '<span class="num">' + esc(fmt.money(q.discount)) + '</span></p>' : '') +
      (q.vat_rate ? '<p class="faint">' + esc(AR('ضريبة القيمة المضافة ', 'VAT ')) + '<span class="num">' + esc(q.vat_rate) + '%</span></p>' : '') +
      '<p><b>' + esc(AR('الإجمالي: ', 'Total: ')) + '<span class="num">' + esc(fmt.money(q.total)) + '</span></b></p>' +
      (q.public_note ? '<p class="faint">' + esc(q.public_note) + '</p>' : '') +
      '<div id="q-link"></div>' +
      (q.converted_doc_id ? '<p>' + ui.pill(AR('تم التحويل إلى فاتورة', 'Converted to invoice'), 'ok') + '</p>' : '');
    var foot = '<span class="grow"></span>' + ui.btn(t('app.close'), { act: 'a-close' }) +
      (q.status !== 'rejected' && q.share_active !== undefined ? ui.btn(q.share_active ? AR('رابط جديد', 'New link') : AR('إنشاء رابط', 'Create link'), { act: 'q-share', data: { id: q.id } }) : '') +
      (q.share_active ? ui.btn(AR('إلغاء الرابط', 'Revoke link'), { act: 'q-revoke', data: { id: q.id } }) : '') +
      (q.status === 'accepted' && !q.converted_doc_id ? ui.btn(AR('تحويل إلى فاتورة (مسودة)', 'Convert to invoice (draft)'), { act: 'q-inv', kind: 'primary', data: { id: q.id } }) : '');
    var root = document.querySelector('.uerp'); if (!root) return;
    if (!document.getElementById('erp-q-css')) { var st = document.createElement('style'); st.id = 'erp-q-css'; st.textContent = '.uerp .sheet-foot{flex-wrap:wrap}.uerp .sheet-foot .grow{flex:1 1 100%;height:0}'; document.head.appendChild(st); }
    root.insertAdjacentHTML('beforeend', ui.overlay({ id: 'qs', title: AR('عرض سعر #', 'Quote #') + q.no, body: body, foot: foot }));
  }
  function showErr(e) { var b = document.getElementById('q-err'); if (b) b.innerHTML = ui.banner({ tone: 'bad', icon: 'alert', title: AR('لم يتم', 'Failed'), text: e && e.message ? e.message : '' }); }
  function closeSheet() { var o = document.querySelector('.uerp [data-ovl="qs"]'); if (o) o.remove(); }
  var A = {
    'q-tab': function (ctx, el) { ctx.filters.filter = el.getAttribute('data-id'); ctx.reload(); },
    'q-open': function (ctx, el) { sheet(el.getAttribute('data-id')); },
    'a-close': closeSheet, 'close-sheet': closeSheet,
    'q-share': function (ctx, el) {
      var id = el.getAttribute('data-id'); el.disabled = true;
      rpc('crm_quote_share_create', { p_id: id, p_days: 14 }).then(function (tok) {
        var url = location.origin + '/quote.html?t=' + encodeURIComponent(tok), box = document.getElementById('q-link'); if (!box) return;
        box.innerHTML = '<div class="hist" style="word-break:break-all;direction:ltr;text-align:left" id="q-url"></div><p><a class="btn btn--outline btn--sm" target="_blank" rel="noopener" id="q-wa"><span>' + esc(AR('واتساب', 'WhatsApp')) + '</span></a> <button class="btn btn--outline btn--sm" id="q-cp"><span>' + esc(AR('نسخ الرابط', 'Copy link')) + '</span></button></p><p class="faint">' + esc(AR('الرابط يظهر مرة واحدة وينتهي بعد ١٤ يومًا.', 'This link is shown once and expires in 14 days.')) + '</p>';
        document.getElementById('q-url').textContent = url;
        var q = ROWS[id] || {}, ph = String(q.phone || '').replace(/[^0-9]/g, ''); if (/^01[0-9]{9}$/.test(ph)) ph = '20' + ph.slice(1);
        document.getElementById('q-wa').href = 'https://wa.me/' + (ph.length >= 11 ? ph : '') + '?text=' + encodeURIComponent(url);
        document.getElementById('q-cp').onclick = function () { try { navigator.clipboard.writeText(url); ui.toast(AR('تم النسخ', 'Copied'), 'ok'); } catch (e) { } };
        el.disabled = false;
      }).catch(function (e) { el.disabled = false; showErr(e); });
    },
    'q-revoke': function (ctx, el) { el.disabled = true; rpc('crm_quote_share_revoke', { p_id: el.getAttribute('data-id') }).then(function () { closeSheet(); ui.toast(AR('تم إلغاء الرابط', 'Link revoked'), 'ok'); ctx.reload(); }).catch(function (e) { el.disabled = false; showErr(e); }); },
    'q-inv': function (ctx, el) { el.disabled = true; rpc('crm_quote_to_invoice', { p_id: el.getAttribute('data-id') }).then(function () { closeSheet(); ui.toast(AR('تم إنشاء فاتورة مسودة', 'Draft invoice created'), 'ok'); ctx.reload(); }).catch(function (e) { el.disabled = false; showErr(e); }); }
  };
  U.registerModule({
    id: 'quotes', group: 'accounting',
    nav: [{ group: 'accounting', screen: 'accounting.quotes', label: { ar: 'عروض الأسعار', en: 'Quotes' }, icon: 'file', order: 16 }],
    screens: [{ id: 'accounting.quotes', title: { ar: 'عروض الأسعار', en: 'Quotes' }, load: load, view: view, actions: A }]
  });
})();
