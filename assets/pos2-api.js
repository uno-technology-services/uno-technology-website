/* ==========================================================================
   UNO POS — pos2-api.js  (M5 data layer for the pos2 screens)
   --------------------------------------------------------------------------
   One place where the pos2 pages (shift, pay, held, returns, eod, price,
   login) talk to the server. The wire is the same Supabase-compatible
   surface the till already uses (assets/pos-live.js):
     POST /auth/v1/token?grant_type=password|refresh_token
     GET  /auth/v1/user
     GET  /rest/v1/<table>?<postgrest subset>
     POST /rest/v1/rpc/<fn>
   The server is the authority: totals, change, VAT, drawer expected, stock
   and every permission gate are computed there. This file never invents a
   number the server would not also produce; where it shows a figure before
   the server has spoken it is labelled as an estimate by the page.

   Config: assets/config.js sets window.UNO_CFG. A local run overrides it
   without editing that shared file:
     - pos2-shift.html?local=1            -> http://127.0.0.1:8787, key "local"
     - pos2-shift.html?api=<url>&key=<k>  -> explicit
     - localStorage "uno_cfg_override"    -> {"url":..., "key":...} (dev only)
     - window.UNO_CFG_OVERRIDE = {...}    -> set inline before this file
   LOCAL ONLY: nothing here points at a real environment on its own.

   Session: the same localStorage key and shape as assets/cloud.js
   ("uno_sess"), so signing in on pos2-login.html signs in the till and the
   other way round. If window.CLOUD is present (a page that also loads
   cloud.js) its token()/login() are used instead of a second session.

   Loaded as a classic script: window.Pos2. Also module.exports for node
   tests (no DOM touched by the data functions).
   ========================================================================== */
(function (G) {
  'use strict';

  var SESS_KEY = 'uno_sess';
  var MEM = {};
  var store = (function () {
    var ls = null;
    try { ls = G.localStorage; if (ls) { ls.setItem('__p2t', '1'); ls.removeItem('__p2t'); } } catch (e) { ls = null; }
    return {
      get: function (k) { try { return ls ? ls.getItem(k) : (k in MEM ? MEM[k] : null); } catch (e) { return MEM[k] == null ? null : MEM[k]; } },
      set: function (k, v) { try { if (ls) ls.setItem(k, v); else MEM[k] = v; } catch (e) { MEM[k] = v; } },
      del: function (k) { try { if (ls) ls.removeItem(k); else delete MEM[k]; } catch (e) { delete MEM[k]; } }
    };
  })();
  function jget(k, d) { try { var v = store.get(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function jset(k, v) { try { store.set(k, JSON.stringify(v)); } catch (e) {} }

  /* ------------------------------------------------------------ config */
  var CFG = { url: '', key: '', local: false };
  function qs(name) {
    try {
      var m = new RegExp('[?&]' + name + '=([^&]*)').exec(G.location ? G.location.search || '' : '');
      return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : null;
    } catch (e) { return null; }
  }
  function isLocalUrl(u) { return /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(String(u || '').replace(/\/+$/, '')); }
  function resolveCfg() {
    var o = G.UNO_CFG_OVERRIDE && typeof G.UNO_CFG_OVERRIDE === 'object' ? G.UNO_CFG_OVERRIDE : null;
    if (o && o.url) return { url: String(o.url).replace(/\/+$/, ''), key: String(o.key || 'local'), local: isLocalUrl(o.url) };
    var api = qs('api');
    if (api) return { url: api.replace(/\/+$/, ''), key: qs('key') || 'local', local: isLocalUrl(api) };
    if (qs('local') === '1' || qs('local') === 'true') return { url: 'http://127.0.0.1:8787', key: 'local', local: true };
    var saved = jget('uno_cfg_override', null);
    if (saved && saved.url) return { url: String(saved.url).replace(/\/+$/, ''), key: String(saved.key || 'local'), local: isLocalUrl(saved.url) };
    var c = G.UNO_CFG || {};
    return { url: String(c.url || '').replace(/\/+$/, ''), key: String(c.key || ''), local: isLocalUrl(c.url) };
  }
  function configure(next) {
    CFG = { url: String(next.url || '').replace(/\/+$/, ''), key: String(next.key || ''), local: next.local != null ? !!next.local : isLocalUrl(next.url) };
    G.UNO_CFG = { url: CFG.url, key: CFG.key };
    return CFG;
  }
  configure(resolveCfg());

  /* ------------------------------------------------------------- errors */
  function perr(code, ar, extra) {
    var e = new Error(ar || code || 'error');
    e.code = code || 'ERR';
    e.ar = ar || '';
    e.en = ar || '';
    if (extra) for (var k in extra) e[k] = extra[k];
    return e;
  }
  /* the server answers {message:"CODE: نص عربي"}; split the code out so the
     pages can react to DISC_CAP / WINDOW / FULL_RETURN / HAS_RETURNS */
  function fromBody(body, status) {
    var m = (body && (body.message || body.msg || body.error_description || body.error)) || ('HTTP ' + status);
    var c = /^([A-Z][A-Z0-9_]{2,}):\s*/.exec(m);
    var e = perr(c ? c[1] : 'ERR', c ? m.replace(c[0], '') : m);
    e.status = status;
    return e;
  }

  /* --------------------------------------------------------------- http */
  function headers(tok, extra) {
    var h = { 'Content-Type': 'application/json' };
    if (CFG.key) h.apikey = CFG.key;
    if (tok) h.Authorization = 'Bearer ' + tok;
    if (extra) for (var k in extra) h[k] = extra[k];
    return h;
  }
  function raw(path, opt) {
    if (typeof fetch !== 'function') return Promise.reject(perr('NO_FETCH', 'fetch غير متاح'));
    var url = CFG.url + path;
    return fetch(url, opt).then(function (r) {
      return r.text().then(function (x) {
        var d = null;
        try { d = x ? JSON.parse(x) : null; } catch (e) { d = x; }
        if (!r.ok) throw fromBody(d, r.status);
        return d;
      });
    }, function () {
      throw perr('NETWORK', 'لا يوجد اتصال بالخادم. حاول مرة أخرى.');
    });
  }

  /* ------------------------------------------------------------- session */
  function readSess() { return jget(SESS_KEY, null); }
  function writeSess(d) {
    if (!d) { store.del(SESS_KEY); return null; }
    var s = {
      access_token: d.access_token,
      refresh_token: d.refresh_token,
      expires_at: Math.floor(Date.now() / 1000) + (d.expires_in || 3600) - 60,
      email: (d.user && d.user.email) || (d.email || '')
    };
    jset(SESS_KEY, s);
    return s;
  }
  function loggedIn() { return !!(G.CLOUD && G.CLOUD.loggedIn && G.CLOUD.loggedIn()) || !!readSess(); }
  function token() {
    if (G.CLOUD && G.CLOUD.token) return G.CLOUD.token();
    var s = readSess();
    if (!s || !s.access_token) return Promise.reject(perr('NO_SESSION', 'سجّل الدخول أولًا'));
    if (s.expires_at > Date.now() / 1000) return Promise.resolve(s.access_token);
    if (!s.refresh_token) { writeSess(null); return Promise.reject(perr('NO_SESSION', 'انتهت الجلسة، سجّل الدخول من جديد')); }
    return raw('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: headers(null), body: JSON.stringify({ refresh_token: s.refresh_token })
    }).then(function (d) { writeSess(d); return d.access_token; }, function (e) {
      writeSess(null);
      throw e.code === 'NETWORK' ? e : perr('NO_SESSION', 'انتهت الجلسة، سجّل الدخول من جديد');
    });
  }
  function login(email, pw) {
    var run = (G.CLOUD && G.CLOUD.login)
      ? G.CLOUD.login(email, pw).then(function (d) { return d; })
      : raw('/auth/v1/token?grant_type=password', {
          method: 'POST', headers: headers(null), body: JSON.stringify({ email: email, password: pw })
        }).then(function (d) { writeSess(d); return d; });
    return run.then(function (d) { CTX = null; return d; }, function (e) {
      if (e && e.code === 'NETWORK') throw e;
      throw perr('LOGIN', 'البريد أو كلمة المرور غير صحيحة');
    });
  }
  function logout() {
    if (G.CLOUD && G.CLOUD.logout) { try { G.CLOUD.logout(); } catch (e) {} }
    writeSess(null);
    CTX = null;
  }
  function jwtSub(t) {
    try {
      var b = String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      var pad = b + Array((4 - b.length % 4) % 4 + 1).join('=');
      return JSON.parse(typeof atob === 'function' ? atob(pad) : Buffer.from(pad, 'base64').toString()).sub;
    } catch (e) { return null; }
  }

  /* -------------------------------------------------------------- reads */
  function rest(path) { return token().then(function (t) { return raw('/rest/v1/' + path, { headers: headers(t) }); }); }
  function rpc(name, args) {
    return token().then(function (t) {
      return raw('/rest/v1/rpc/' + name, { method: 'POST', headers: headers(t), body: JSON.stringify(args || {}) });
    });
  }
  function enc(v) { return encodeURIComponent(String(v)); }
  function inList(arr) { return '(' + arr.map(function (x) { return String(x); }).join(',') + ')'; }

  /* -------------------------------------------------------------- context */
  var CTX = null;
  function context() {
    if (CTX) return Promise.resolve(CTX);
    return token().then(function (t) {
      var uid = jwtSub(t);
      return Promise.all([
        raw('/auth/v1/user', { headers: headers(t) }).catch(function () { return null; }),
        rest('admin_roles?user_id=eq.' + enc(uid) + '&select=role&limit=1').catch(function () { return []; })
      ]).then(function (r) {
        var me = r[0] || {};
        var role = (r[1] && r[1][0] && r[1][0].role) || 'cashier';
        CTX = { uid: uid, email: me.email || (readSess() || {}).email || '', role: role };
        return CTX;
      });
    });
  }

  /* ---------------------------------------------------------------- shift */
  var SHIFT_COLS = 'id,opened_by,opened_at,opening_cash,closed_at,expected_cash,counted_cash,diff,sales_total,sales_count,note,status';
  function currentShift() {
    return context().then(function (c) {
      return rest('core_shifts?opened_by=eq.' + enc(c.uid) + '&closed_at=is.null&select=' + SHIFT_COLS + '&limit=1')
        .then(function (rows) { return (rows && rows[0]) || null; });
    });
  }
  function shiftExpected(shiftId) {
    var args = shiftId ? { p_shift: shiftId } : {};
    return rpc('pos_shift_expected', args);
  }
  function openShift(p) {
    var idem = p.idem || ('sh-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
    var args = { cash: Number(p.cash) || 0, idem: idem };
    if (p.note) args.note = String(p.note).slice(0, 300);
    return write('pos_shift_open', args, idem).then(function (r) {
      if (p.note && r && r.shift_id) jset('uno_p2_shift_note_' + r.shift_id, String(p.note).slice(0, 300));
      return r;
    });
  }
  function closeShift(p) {
    var args = { counted: Number(p.counted), note: String(p.note || '').trim().slice(0, 300) };
    return write('pos_shift_close', args, 'shc-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
  }
  function cashMove(p) {
    var idem = p.idem || ('cm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
    var reason = String(p.reason || '').trim();
    if (p.note) reason = (reason + ' - ' + String(p.note).trim()).slice(0, 200);
    var type = String(p.type || '');
    var alias = { in: 'pay_in', out: 'pay_out', payin: 'pay_in', payout: 'pay_out', pay_in: 'pay_in',
      pay_out: 'pay_out', expense: 'expense', safe_drop: 'safe_drop' };
    type = alias[type.toLowerCase()] || type;
    if (!alias[type]) throw perr('BAD_TYPE', 'نوع الحركة غير صحيح');
    return write('pos_cash_move', { type: type, amount: Number(p.amount), reason: reason, idem: idem }, idem);
  }
  function shiftMoves(shiftId) {
    return rest('core_cash_moves?shift_id=eq.' + enc(shiftId) + '&select=id,type,amount,reason,voucher_no,user_id,created_at&order=created_at.desc&limit=200');
  }
  function shiftPayments(shiftId) {
    return rest('core_payments?shift_id=eq.' + enc(shiftId) + '&select=id,doc_id,amount,method,created_at&limit=500');
  }
  function shiftReturns(shiftId) {
    return rest('core_returns?shift_id=eq.' + enc(shiftId) + '&select=id,number,doc_id,total,refund_method,refund_cash,credit_note,created_at&limit=500');
  }
  function lastClosedShift() {
    /* the REST subset has no "is not null": read the newest shifts and keep
       the first closed one here */
    return rest('core_shifts?select=' + SHIFT_COLS + '&order=opened_at.desc&limit=20')
      .then(function (rows) {
        var closed = (rows || []).filter(function (s) { return s.closed_at; });
        closed.sort(function (a, b) { return String(b.closed_at).localeCompare(String(a.closed_at)); });
        return closed[0] || null;
      });
  }
  function shiftNote(shiftId) { return shiftId ? String(jget('uno_p2_shift_note_' + shiftId, '') || '') : ''; }
  /* device-date-sequence label, labelling only: nothing is posted */
  function shiftLabel(shift) {
    if (!shift) return '';
    var d = new Date(shift.opened_at || Date.now());
    var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    var ymd = d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate());
    var dev = String(jget('uno_pos_device', 'POS-01') || 'POS-01').replace(/^pos-/i, '').toUpperCase();
    return dev + '-' + ymd;
  }
  function shiftDuration(shift) {
    if (!shift) return 0;
    var end = shift.closed_at ? new Date(shift.closed_at).getTime() : Date.now();
    return Math.max(0, end - new Date(shift.opened_at || Date.now()).getTime());
  }

  /* ----------------------------------------------------------- day bounds */
  function dayStart(dateStr) {
    /* local midnight of YYYY-MM-DD (the till's timezone, not the server's UTC date) */
    var d = dateStr ? new Date(dateStr + 'T00:00:00') : new Date();
    if (!dateStr) d.setHours(0, 0, 0, 0);
    return d;
  }
  function ymd(d) {
    var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  }

  /* --------------------------------------------------------- day report
     End of day is computed from what the server recorded (documents,
     payments, returns, drawer moves), never from a remembered rate: the
     VAT figure is the sum of the tax the server stamped on each invoice. */
  function dayReport(dateStr) {
    var start = dayStart(dateStr), end = new Date(start.getTime() + 86400000);
    var lo = enc(start.toISOString()), hi = enc(end.toISOString());
    var docsQ = 'core_sales_docs?created_at=gte.' + lo + '&created_at=lt.' + hi + '&kind=eq.invoice&select=id,number,status,total,subtotal,tax,discount,paid_total,returned_total,created_at,shift_id,partner_id&order=created_at.desc&limit=1000';
    var payQ = 'core_payments?created_at=gte.' + lo + '&created_at=lt.' + hi + '&select=id,doc_id,amount,method,shift_id,created_at&limit=1000';
    var retQ = 'core_returns?created_at=gte.' + lo + '&created_at=lt.' + hi + '&select=id,number,doc_id,total,refund_method,refund_cash,credit_note,due_reduced,reason,shift_id,created_at&limit=1000';
    var movQ = 'core_cash_moves?created_at=gte.' + lo + '&created_at=lt.' + hi + '&select=id,type,amount,reason,voucher_no,shift_id,created_at&limit=1000';
    return Promise.all([
      rest(docsQ), rest(payQ), rest(retQ), rest(movQ),
      rest('core_hold_carts?select=id,total,created_at,user_id&limit=100').catch(function () { return []; })
    ]).then(function (r) {
      var docs = r[0] || [], pays = r[1] || [], rets = r[2] || [], moves = r[3] || [], holds = r[4] || [];
      var live = docs.filter(function (d) { return d.status === 'issued' || d.status === 'paid'; });
      var voided = docs.filter(function (d) { return d.status === 'cancelled'; });
      var sum = function (a, f) { return Math.round(a.reduce(function (s, x) { return s + (Number(f(x)) || 0); }, 0) * 100) / 100; };
      var gross = sum(live, function (d) { return d.total; });
      var returns = sum(rets, function (x) { return x.total; });
      var discount = sum(live, function (d) { return d.discount; });
      var tax = sum(live, function (d) { return d.tax; });
      var cashRefunds = sum(rets, function (x) { return x.refund_cash; });
      var creditNotes = sum(rets, function (x) { return x.credit_note; });
      var mix = {};
      pays.forEach(function (p) {
        var m = String(p.method || 'other');
        mix[m] = Math.round(((mix[m] || 0) + Number(p.amount || 0)) * 100) / 100;
      });
      var unpaid = live.filter(function (d) { return Number(d.total) - Number(d.paid_total) - Number(d.returned_total) > 0.009; });
      var payIn = sum(moves.filter(function (m) { return m.type === 'pay_in'; }), function (m) { return m.amount; });
      var payOut = sum(moves.filter(function (m) { return m.type !== 'pay_in'; }), function (m) { return m.amount; });
      return {
        date: ymd(start), from: start.toISOString(), to: end.toISOString(),
        gross: gross, returns: returns, net: Math.round((gross - returns) * 100) / 100,
        discount: discount, tax: tax, count: live.length, voided: voided.length,
        returnsCount: rets.length, cashRefunds: cashRefunds, creditNotes: creditNotes,
        mix: mix, unpaid: unpaid, unpaidTotal: sum(unpaid, function (d) { return Number(d.total) - Number(d.paid_total) - Number(d.returned_total); }),
        payIn: payIn, payOut: payOut,
        held: holds.length, heldTotal: sum(holds, function (h) { return h.total; }),
        moves: moves, docs: live, returnsList: rets, payments: pays
      };
    });
  }

  /* ------------------------------------------------------------ invoices */
  function invoiceSearch(q) {
    q = String(q || '').trim().replace(/[*,()%]/g, '');
    if (!q) {
      return rest('core_sales_docs?kind=eq.invoice&status=in.(issued,paid)&select=id,number,status,total,paid_total,returned_total,created_at,customer_name,partner_id&order=created_at.desc&limit=20');
    }
    var byNumber = rest('core_sales_docs?kind=eq.invoice&number=eq.' + enc(/^\d+$/.test(q) ? 'INV-' + q.replace(/^0+/, '').padStart(5, '0') : q) +
      '&select=id,number,status,total,paid_total,returned_total,created_at,customer_name,partner_id&limit=5');
    return byNumber.then(function (rows) {
      if (rows && rows.length) return rows;
      /* the REST subset has no ilike: filter the last 200 invoices here */
      return rest('core_sales_docs?kind=eq.invoice&status=in.(issued,paid)&select=id,number,status,total,paid_total,returned_total,created_at,customer_name,partner_id&order=created_at.desc&limit=200')
        .then(function (all) {
          var needle = q.toLowerCase();
          return all.filter(function (d) {
            return String(d.number || '').toLowerCase().indexOf(needle) >= 0 ||
              String(d.customer_name || '').toLowerCase().indexOf(needle) >= 0;
          }).slice(0, 10);
        });
    });
  }
  function invoiceDetail(docId) {
    return Promise.all([
      rest('core_sales_docs?id=eq.' + enc(docId) + '&select=*&limit=1'),
      rest('core_sales_lines?doc_id=eq.' + enc(docId) + '&select=id,product_id,warehouse_id,description,qty,unit_price,sort&order=sort.asc'),
      rest('core_returns?doc_id=eq.' + enc(docId) + '&select=id,number,total,refund_method,refund_cash,credit_note,created_at&order=created_at.asc').catch(function () { return []; })
    ]).then(function (r) {
      var doc = (r[0] || [])[0];
      if (!doc) throw perr('NOT_FOUND', 'الفاتورة غير موجودة');
      var lines = r[1] || [], rets = r[2] || [];
      if (!rets.length) return { doc: doc, lines: lines.map(function (l) { return withReturned(l, 0); }), returns: [] };
      return rest('core_return_lines?return_id=in.' + inList(rets.map(function (x) { return x.id; })) + '&select=line_id,qty,amount,restock').then(function (rl) {
        var used = {};
        (rl || []).forEach(function (x) { used[x.line_id] = Math.round(((used[x.line_id] || 0) + Number(x.qty)) * 1000) / 1000; });
        return { doc: doc, lines: lines.map(function (l) { return withReturned(l, used[l.id] || 0); }), returns: rets };
      });
    });
  }
  function withReturned(l, returned) {
    var qty = Number(l.qty), left = Math.max(0, Math.round((qty - returned) * 1000) / 1000);
    return { line_id: l.id, product_id: l.product_id, warehouse_id: l.warehouse_id, description: l.description,
      qty: qty, returned: returned, returnable: left, unit_price: Number(l.unit_price) };
  }
  function returnPolicy() {
    /* the return window and the discount cap live in core_pos_settings, which
       the REST subset does not expose. The server enforces both and answers
       with the window in its own words (WINDOW), so the page reads the
       policy from the server's refusal instead of guessing a number. */
    return Promise.resolve({ windowDays: null });
  }
  function createReturn(p) {
    var idem = p.idem || ('rt-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
    var args = {
      idem: idem, doc_id: p.doc_id, reason: p.reason, refund_method: p.method,
      lines: (p.lines || []).map(function (l) { return { line_id: l.line_id, qty: Number(l.qty), restock: l.restock === false ? 'damaged' : 'stock' }; })
    };
    if (p.manager_token) args.manager_token = p.manager_token;
    return write('pos_return', args, idem);
  }

  /* --------------------------------------------------------------- holds */
  function listHolds() {
    return rest('core_hold_carts?select=id,name,customer_id,payload,total,user_id,created_at&order=created_at.desc&limit=50')
      .then(function (rows) {
        return (rows || []).map(function (h) {
          var pl = {};
          try { pl = typeof h.payload === 'string' ? JSON.parse(h.payload) : (h.payload || {}); } catch (e) { pl = {}; }
          var lines = pl.lines || [];
          return {
            id: h.id, name: h.name || '', customer_id: h.customer_id || null, customer_name: pl.customer_name || null,
            lines: lines, items: lines.reduce(function (s, l) { return s + (Number(l.qty) || 0); }, 0),
            total: Number(h.total) || 0, user_id: h.user_id, created_at: h.created_at,
            label: 'HOLD-' + String(h.id).replace(/-/g, '').slice(0, 4).toUpperCase(),
            payload: pl
          };
        });
      });
  }
  function takeHold(id) { return rpc('pos_hold_take', { p_id: id }); }
  function dropHold(id) { return rpc('pos_hold_delete', { p_id: id }); }
  function saveHold(p) {
    var payload = p.payload || {};
    return write('pos_hold_save', { name: String(p.name || '').slice(0, 80), customer_id: p.customer_id || undefined,
      payload: payload, total: Number(p.total) || 0 }, 'hd-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
  }

  /* ------------------------------------------------------------- catalog */
  function catalog() {
    return Promise.all([
      rest('products?select=id,name_ar,name_en,price,barcode,scale_code,category_id,is_demo&active=eq.true&order=name_ar.asc&limit=1000'),
      rest('core_stock_levels?select=product_id,warehouse_id,qty'),
      rest('categories?select=id,name_ar,name_en&order=sort.asc').catch(function () { return []; }),
      rest('core_branches?kind=eq.warehouse&active=eq.true&select=id,name_ar&limit=20').catch(function () { return []; }),
      rpc('pos_item_units').catch(function () { return []; })
    ]).then(function (r) {
      var units = {};
      (r[4] || []).forEach(function (u) { units[u.product_id] = u; });
      var stock = {};
      (r[1] || []).forEach(function (s) { stock[s.product_id] = (stock[s.product_id] || 0) + Number(s.qty || 0); });
      var cats = {};
      (r[2] || []).forEach(function (c) { cats[c.id] = c; });
      return {
        warehouses: r[3] || [],
        categories: r[2] || [],
        items: (r[0] || []).map(function (p) {
          var u = units[p.id] || null;
          var measured = !!(u && u.sold_by && u.sold_by !== 'unit');
          return {
            id: p.id, name_ar: p.name_ar, name_en: p.name_en || p.name_ar, price: Number(p.price) || 0,
            barcode: p.barcode || '', scale_code: p.scale_code || '', category_id: p.category_id || '',
            category_ar: (cats[p.category_id] || {}).name_ar || '', demo: !!p.is_demo,
            measured: measured, sold_by: u ? u.sold_by : 'unit',
            unit_code: u ? String(u.unit || u.unit_code || '') : '',
            step: u ? Number(u.step || u.qty_step || 1) : 1,
            stock: Math.round((stock[p.id] || 0) * 1000) / 1000
          };
        })
      };
    });
  }
  /* barcode / scale code / name, all three, in one pass */
  function lookup(cat, q) {
    q = String(q || '').trim();
    if (!q) return [];
    var needle = q.toLowerCase(), digits = q.replace(/\D/g, '');
    return cat.items.filter(function (p) {
      return (digits && (p.barcode === digits || p.scale_code === digits)) ||
        p.name_ar.toLowerCase().indexOf(needle) >= 0 || p.name_en.toLowerCase().indexOf(needle) >= 0 ||
        String(p.id) === needle;
    });
  }

  /* A weighing-scale barcode carries the weight: the scale code (4 digits,
     as stored on the product) followed by 5 digits of grams. Returns the
     product and the measured quantity, or null when it is not one. */
  function parseScale(code, cat) {
    var digits = String(code || '').replace(/[^0-9]/g, '');
    if (digits.length < 8) return null;
    var items = (cat && cat.items) || [];
    for (var i = 0; i < items.length; i++) {
      var p = items[i];
      var sc = String(p.scale_code || '').replace(/[^0-9]/g, '');
      if (!sc || digits.indexOf(sc) !== 0) continue;
      var rest = digits.slice(sc.length);
      var grams = Number(rest.slice(0, 5));
      if (!isFinite(grams) || grams <= 0) continue;
      return { item: p, qty: Math.round((grams / 1000) * 1000) / 1000, scale_code: sc };
    }
    return null;
  }

  /* ---------------------------------------------------------------- cart
     The cart handoff between the till (or a resumed hold) and the pay
     screen. One documented shape, written under "uno_pos_pay":
       {v:1, lines:[{product_id,warehouse_id,description,qty,unit_price,
        discount,measured,unit}], discount, customer_id, customer_name,
        note, hold_id, created_at} */
  var CART_KEY = 'uno_pos_pay';
  function readCart() {
    var c = jget(CART_KEY, null);
    if (!c || !Array.isArray(c.lines)) return null;
    return c;
  }
  function writeCart(c) {
    var out = { v: 1, lines: (c.lines || []).map(function (l) {
        return { product_id: l.product_id || null, warehouse_id: l.warehouse_id || null, description: String(l.description || ''),
          qty: Number(l.qty) || 0, unit_price: Number(l.unit_price) || 0, discount: Number(l.discount) || 0,
          measured: !!l.measured, unit: l.unit || '' };
      }),
      discount: Number(c.discount) || 0, customer_id: c.customer_id || null, customer_name: c.customer_name || null,
      note: c.note || '', hold_id: c.hold_id || null, created_at: c.created_at || Date.now() };
    jset(CART_KEY, out);
    return out;
  }
  function clearCart() { store.del(CART_KEY); }
  /* Accept the documented cart shape and the till's own hold payload.
     The till dialect is recognised by its own keys (invoiceDiscount /
     camelCase productId) and converted deterministically: its money is in
     piastres and its measured quantities in thousandths, this page's
     contract is EGP and real quantity (the wire units). */
  function normalizeCart(raw, items) {
    if (!raw || !Array.isArray(raw.lines)) return null;
    var till = !raw.v && (raw.invoiceDiscount !== undefined || raw.invoiceDiscountKind !== undefined ||
      raw.lines.some(function (l) { return l && l.productId !== undefined; }));
    var byId = {};
    (items || []).forEach(function (p) { byId[p.id] = p; });
    var lines = raw.lines.map(function (l) {
      l = l || {};
      var pid = l.product_id || l.productId || null;
      var prod = pid ? byId[pid] : null;
      var measured = l.measured != null ? !!l.measured : !!(prod && prod.measured);
      var qty = Number(l.qty) || 0;
      var price = Number(l.unit_price != null ? l.unit_price : l.unitPrice) || 0;
      var disc = Number(l.discount) || 0;
      if (till) { qty = measured ? qty / 1000 : qty; price = price / 100; disc = disc / 100; }
      return { product_id: pid, warehouse_id: l.warehouse_id || l.warehouseId || null,
        description: String(l.description || l.nameAr || l.name || (prod ? prod.name_ar : 'صنف')),
        qty: Math.round(qty * 1000) / 1000, unit_price: Math.round(price * 100) / 100,
        discount: Math.round(disc * 100) / 100, measured: measured,
        unit: l.unit || (prod ? (prod.unit_code || '') : '') };
    }).filter(function (l) { return l.qty > 0; });
    return { v: 1, lines: lines,
      discount: till ? (Number(raw.invoiceDiscount) || 0) / 100 : (Number(raw.discount) || 0),
      customer_id: raw.customer_id || raw.customerId || null,
      customer_name: raw.customer_name || raw.customerName || null,
      note: raw.note || '', hold_id: raw.hold_id || raw.holdId || null,
      created_at: raw.created_at || Date.now() };
  }
  function cartTotals(c) {
    var sub = 0, disc = 0;
    (c && c.lines || []).forEach(function (l) {
      sub += (Number(l.qty) || 0) * (Number(l.unit_price) || 0);
      disc += Number(l.discount) || 0;
    });
    sub = Math.round(sub * 100) / 100;
    var total = Math.round((sub - (Number(c && c.discount) || 0) - disc) * 100) / 100;
    return { subtotal: sub, lineDiscount: Math.round(disc * 100) / 100, discount: Number(c && c.discount) || 0, estimate: total };
  }

  /* ---------------------------------------------------------------- sale */
  function sale(p) {
    var idem = p.idem || ('sl-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
    var args = {
      idem: idem,
      items: (p.items || []).map(function (it) {
        var o = { description: String(it.description || 'صنف').slice(0, 200), qty: Number(it.qty), unit_price: Number(it.unit_price) };
        if (it.product_id) o.product_id = it.product_id;
        if (it.warehouse_id) o.warehouse_id = it.warehouse_id;
        if (it.discount) o.discount = Number(it.discount);
        return o;
      }),
      payments: (p.payments || []).map(function (x) { return { method: x.method, amount: Number(x.amount) }; })
    };
    if (p.discount) args.discount = Number(p.discount);
    if (p.customer_id) args.customer_id = p.customer_id;
    if (p.customer_name) args.customer_name = p.customer_name;
    if (p.manager_token) args.manager_token = p.manager_token;
    args.device_id = jget('uno_pos_device', 'POS-01');
    return write('pos_sale', args, idem);
  }
  function verifyPin(pin) {
    return rpc('verify_manager_pin', { p_pin: String(pin) }).then(function (r) { return r && r.token; });
  }
  function docSettings() { return rpc('doc_settings_get').catch(function () { return null; }); }
  function printDefaults() { return rpc('print_defaults_get').catch(function () { return null; }); }

  /* ------------------------------------------------------------ recovery
     Every write carries an idempotency key. A network failure is retried
     with the SAME key, so a replay after a cut cannot double-book: the
     server answers replay:true with the original document. When the retry
     still cannot reach the server the page gets e.pending = true and the
     key, so it can show "not confirmed" and offer the same key again. */
  var PENDING_KEY = 'uno_p2_pending';
  function pendingList() { return jget(PENDING_KEY, []); }
  function pendingSet(entry) {
    var l = pendingList().filter(function (x) { return x.idem !== entry.idem; });
    l.unshift(entry);
    jset(PENDING_KEY, l.slice(0, 20));
  }
  function pendingClear(idem) {
    jset(PENDING_KEY, pendingList().filter(function (x) { return x.idem !== idem; }));
  }
  function write(name, args, idem) {
    var attempt = 0;
    function go() {
      attempt++;
      return rpc(name, args).then(function (r) {
        if (idem) pendingClear(idem);
        return r;
      }, function (e) {
        if (e && e.code === 'NETWORK' && attempt < 3) {
          return new Promise(function (res) { setTimeout(res, 300 * attempt); }).then(go);
        }
        if (e && e.code === 'NETWORK') {
          if (idem) pendingSet({ idem: idem, name: name, args: args, at: Date.now() });
          e.pending = true; e.idem = idem;
        }
        throw e;
      });
    }
    return go();
  }
  function replayPending(idem) {
    var entry = pendingList().filter(function (x) { return x.idem === idem; })[0];
    if (!entry) return Promise.reject(perr('NO_PENDING', 'لا توجد عملية معلّقة بهذا الرقم'));
    return rpc(entry.name, entry.args).then(function (r) { pendingClear(idem); return r; });
  }

  /* ---------------------------------------------------------------- export */
  var Pos2 = {
    configure: configure, cfg: function () { return { url: CFG.url, key: CFG.key, local: CFG.local }; },
    isLocal: function () { return CFG.local; },
    auth: { login: login, logout: logout, token: token, loggedIn: loggedIn, session: readSess, context: context, uid: function () { return jwtSub((readSess() || {}).access_token); } },
    rest: rest, rpc: rpc,
    shift: { current: currentShift, expected: shiftExpected, open: openShift, close: closeShift, cashMove: cashMove,
      lastClosed: lastClosedShift, note: shiftNote, label: shiftLabel, duration: shiftDuration,
      moves: shiftMoves, payments: shiftPayments, returns: shiftReturns },
    day: { report: dayReport, start: dayStart, ymd: ymd },
    invoices: { search: invoiceSearch, detail: invoiceDetail, policy: returnPolicy },
    returns: { create: createReturn },
    holds: { list: listHolds, take: takeHold, drop: dropHold, save: saveHold },
    catalog: catalog, lookup: lookup, parseScale: parseScale,
    cart: { read: readCart, write: writeCart, clear: clearCart, totals: cartTotals, normalize: normalizeCart },
    sale: sale, pin: verifyPin, docSettings: docSettings, printDefaults: printDefaults,
    pending: { list: pendingList, replay: replayPending, clear: pendingClear },
    _internal: { fromBody: fromBody, perr: perr, store: store, isLocalUrl: isLocalUrl }
  };
  G.Pos2 = Pos2;
  if (typeof module !== 'undefined' && module.exports) module.exports = Pos2;
})(typeof window !== 'undefined' ? window : globalThis);
