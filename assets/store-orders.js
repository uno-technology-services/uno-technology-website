/* store-orders: the admin's list of storefront orders with cancel. Reads uno_sess like the till. */
(function () {
  'use strict';
  var c = window.UNO_CFG || {};
  function tok() {
    try { var s = JSON.parse(localStorage.getItem('uno_sess') || 'null'); if (s && s.access_token) return s.access_token; } catch (e) {}
    return null;
  }
  function rpc(name, p) {
    return fetch(c.url + '/rest/v1/rpc/' + name, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: c.key, Authorization: 'Bearer ' + tok() },
      body: JSON.stringify({ p: p || {} })
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j && j.message) || 'خطأ'); return j; }); });
  }
  var list = document.getElementById('list'), msg = document.getElementById('msg');
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]; }); }
  function say(t) { msg.textContent = t || ''; }
  function render(rows) {
    if (!rows.length) { list.innerHTML = '<p class="so-mut" style="text-align:center">لا توجد طلبات بعد.</p>'; return; }
    list.innerHTML = rows.map(function (o) {
      var can = o.status === 'new' || o.status === 'confirmed';
      return '<section class="so-card" data-id="' + esc(o.id) + '">' +
        '<div class="so-top"><span class="so-no">' + esc(o.number) + '</span>' +
        '<span class="so-badge ' + (o.status === 'cancelled' ? 'cancelled' : '') + '">' + (o.status === 'cancelled' ? 'ملغي' : o.status === 'new' ? 'جديد' : esc(o.status)) + '</span>' +
        '<span class="so-mut">' + esc((o.created_at || '').replace('T', ' ').slice(0, 16)) + '</span></div>' +
        '<div>' + esc(o.customer) + ' · <span class="num">' + esc(o.phone) + '</span></div>' +
        '<div class="so-mut">' + esc(o.governorate) + (o.city ? '، ' + esc(o.city) : '') + ' — ' + esc(o.address) + '</div>' +
        '<ul class="so-lines">' + (o.items || []).map(function (i) { return '<li>' + esc(i.name) + ' × ' + i.qty + ' = ' + i.amount.toFixed(2) + '</li>'; }).join('') + '</ul>' +
        '<div class="so-top"><b>' + o.total.toFixed(2) + ' ج.م</b></div>' +
        (can ? '<div class="so-act"><button type="button" class="so-cancel" data-cancel="' + esc(o.id) + '" data-no="' + esc(o.number) + '">إلغاء الطلب وإرجاع المخزون</button></div>' : '') +
        '</section>';
    }).join('');
  }
  function load() {
    if (!tok()) { say('سجّل الدخول من شاشة الكاشير أولًا.'); list.innerHTML = '<p style="text-align:center"><a href="pos2-login.html">تسجيل الدخول</a></p>'; return; }
    rpc('store_orders_list').then(render).catch(function (e) { say(e.message || 'تعذر تحميل الطلبات'); });
  }
  list.addEventListener('click', function (e) {
    var b = e.target.closest('[data-cancel]');
    if (!b) return;
    if (!window.confirm('إلغاء الطلب ' + b.getAttribute('data-no') + ' وإرجاع أصنافه للمخزون؟')) return;
    b.disabled = true;
    rpc('store_order_cancel', { id: b.getAttribute('data-cancel') }).then(function () {
      say('أُلغي الطلب ' + b.getAttribute('data-no') + ' ورجع مخزونه.');
      load();
    }).catch(function (er) { say(er.message || 'تعذر الإلغاء'); b.disabled = false; });
  });
  load();
})();
