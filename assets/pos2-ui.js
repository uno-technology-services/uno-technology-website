/* ==========================================================================
   UNO POS — pos2-ui.js  (M5 shared screen helpers)
   --------------------------------------------------------------------------
   DOM only: money and time formatting, the toast the pos2 pages already
   have, a small dialog (confirm / manager PIN / short forms), the sign-in
   gate, and printing. No data access — every number a page shows comes from
   Pos2 (assets/pos2-api.js), which reads it from the server.

   Requires: window.Pos2. Styles: assets/pos2-wire.css.
   ========================================================================== */
(function (G) {
  'use strict';
  var P = G.Pos2;

  /* ------------------------------------------------------------ numbers */
  var NF = null;
  try { NF = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); } catch (e) {}
  /* Latin digits in Arabic text: always en-US grouping, never ar-EG numerals */
  function money(n) {
    var v = Number(n || 0);
    if (!isFinite(v)) v = 0;
    return NF ? NF.format(v) : (Math.round(v * 100) / 100).toFixed(2);
  }
  function qty(n, measured) {
    var v = Number(n || 0);
    if (!measured) return String(Math.round(v));
    var r = Math.round(v * 1000) / 1000;
    return String(r);
  }
  function parseNum(s) {
    var v = String(s == null ? '' : s).replace(/[^\d.\-]/g, '');
    var n = parseFloat(v);
    return isFinite(n) ? n : 0;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function time(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function date(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
  }
  function dur(ms) {
    var m = Math.max(0, Math.round(Number(ms || 0) / 60000));
    return Math.floor(m / 60) + ':' + pad(m % 60);
  }
  function durAr(ms, lang) {
    var m = Math.max(0, Math.round(Number(ms || 0) / 60000));
    var h = Math.floor(m / 60), r = m % 60;
    return lang === 'en' ? (h + 'h ' + r + 'm') : (h + ' س ' + r + ' د');
  }
  function daysBetween(a, b) { return Math.floor((b - a) / 86400000); }

  /* -------------------------------------------------------------- toast */
  function toast(msg, kind) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'sh-toast is-on' + (kind ? ' is-' + kind : '');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('is-on'); }, kind === 'bad' ? 4200 : 2600);
  }

  /* ------------------------------------------------------------- dialog
     modal({title, body, fields:[{name,label,type,value,options,min,max,step,placeholder}],
            ok, cancel, danger}) -> Promise<{name:value}|null>
     Resolves null on cancel / Escape. Focus trap is the first field. */
  function modal(opts) {
    return new Promise(function (resolve) {
      var prev = document.querySelector('.p2-modal');
      if (prev) prev.parentNode.removeChild(prev);
      var wrap = document.createElement('div');
      wrap.className = 'p2-modal';
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      var fields = opts.fields || [];
      var html = '<form class="p2-modal-card" novalidate>' +
        '<div class="p2-modal-h"><b>' + esc(opts.title || '') + '</b>' +
        (opts.sub ? '<span>' + esc(opts.sub) + '</span>' : '') + '</div>' +
        (opts.body ? '<div class="p2-modal-b">' + opts.body + '</div>' : '') +
        fields.map(function (f) {
          var id = 'p2f-' + f.name;
          var lab = '<label class="p2-modal-l" for="' + id + '">' + esc(f.label || '') + '</label>';
          if (f.type === 'select') {
            return '<div class="p2-modal-row">' + lab + '<select class="p2-modal-in" id="' + id + '" name="' + esc(f.name) + '">' +
              (f.options || []).map(function (o) {
                return '<option value="' + esc(o.value) + '"' + (String(o.value) === String(f.value) ? ' selected' : '') + '>' + esc(o.label) + '</option>';
              }).join('') + '</select></div>';
          }
          if (f.type === 'checkbox') {
            return '<div class="p2-modal-row p2-modal-check"><input type="checkbox" id="' + id + '" name="' + esc(f.name) + '"' + (f.value ? ' checked' : '') + '><label for="' + id + '">' + esc(f.label || '') + '</label></div>';
          }
          return '<div class="p2-modal-row">' + lab + '<input class="p2-modal-in' + (f.numeric ? ' num' : '') + '" id="' + id + '" name="' + esc(f.name) + '" type="' +
            (f.type === 'password' ? 'password' : f.type === 'number' ? 'number' : 'text') + '"' +
            (f.type === 'password' ? ' inputmode="numeric" autocomplete="off"' : '') +
            (f.numeric ? ' inputmode="decimal" autocomplete="off"' : '') +
            (f.min != null ? ' min="' + f.min + '"' : '') + (f.max != null ? ' max="' + f.max + '"' : '') +
            (f.step != null ? ' step="' + f.step + '"' : '') +
            (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '') +
            ' value="' + esc(f.value == null ? '' : f.value) + '"></div>';
        }).join('') +
        '<div class="p2-modal-msg" role="alert"></div>' +
        '<div class="p2-modal-a"><button type="button" class="p2-btn p2-btn-ghost" data-x="cancel">' + esc(opts.cancel || 'إلغاء') + '</button>' +
        '<button type="submit" class="p2-btn ' + (opts.danger ? 'p2-btn-danger' : 'p2-btn-primary') + '" data-x="ok">' + esc(opts.ok || 'تأكيد') + '</button></div>' +
        '</form>';
      wrap.innerHTML = html;
      document.body.appendChild(wrap);
      var form = wrap.querySelector('form');
      var msg = wrap.querySelector('.p2-modal-msg');
      var first = form.querySelector('input,select');
      if (first) setTimeout(function () { try { first.focus(); first.select && first.select(); } catch (e) {} }, 30);
      function done(v) {
        document.removeEventListener('keydown', onKey);
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
        resolve(v);
      }
      function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); done(null); } }
      document.addEventListener('keydown', onKey);
      wrap.addEventListener('click', function (e) { if (e.target === wrap) done(null); });
      wrap.querySelector('[data-x=cancel]').addEventListener('click', function () { done(null); });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var out = {};
        fields.forEach(function (f) {
          var el = form.querySelector('[name="' + f.name + '"]');
          if (!el) return;
          out[f.name] = f.type === 'checkbox' ? el.checked : el.value;
        });
        var err = opts.validate ? opts.validate(out) : null;
        if (err) { msg.textContent = err; return; }
        if (opts.onSubmit) {
          var btn = wrap.querySelector('[data-x=ok]');
          btn.disabled = true;
          Promise.resolve(opts.onSubmit(out)).then(function (r) {
            btn.disabled = false;
            if (r === false) return;              /* keep the dialog open */
            done(r === true ? out : (r || out));
          }, function (e2) { btn.disabled = false; msg.textContent = (e2 && (e2.ar || e2.message)) || String(e2); });
          return;
        }
        done(out);
      });
    });
  }

  function confirm2(opts) {
    return modal({ title: opts.title, body: opts.body ? '<p class="p2-modal-p">' + esc(opts.body) + '</p>' : '',
      ok: opts.ok || 'تأكيد', cancel: opts.cancel || 'إلغاء', danger: opts.danger, fields: opts.fields || [] });
  }

  /* ---------------------------------------------------------- manager PIN
     verify_manager_pin issues a single-use 5-minute token. The page passes
     it to the server, which decides what it unlocks. */
  var PIN = { token: null, at: 0 };
  function pin(opts) {
    opts = opts || {};
    var need = function () { return !PIN.token || (Date.now() - PIN.at) > 240000; };
    if (!need() && opts.reuse !== false) return Promise.resolve(PIN.token);
    return modal({
      title: opts.title || 'إذن المدير',
      sub: opts.sub || 'أدخل رمز المدير للمتابعة',
      fields: [{ name: 'pin', label: opts.label || 'رمز المدير', type: 'password', value: '' }],
      ok: opts.ok || 'تأكيد',
      cancel: opts.cancel || 'إلغاء',
      validate: function (v) { return !v.pin ? (opts.empty || 'أدخل الرمز') : null; },
      onSubmit: function (v) {
        return P.pin(v.pin).then(function (tok) {
          if (!tok) throw new Error(opts.fail || 'رمز المدير غير صحيح');
          PIN.token = tok; PIN.at = Date.now();
          return { token: tok };
        }, function (e) { throw new Error((e && (e.ar || e.message)) || 'رمز المدير غير صحيح'); });
      }
    }).then(function (r) { return r ? r.token : null; });
  }
  function pinReset() { PIN.token = null; PIN.at = 0; }

  /* ---------------------------------------------------------------- gate
     Every pos2 screen needs a signed-in staff account. Without one the page
     sends the person to pos2-login.html with the page they wanted, instead
     of showing demo numbers. */
  function gate() {
    if (!P.auth.loggedIn()) {
      var here = '';
      try { here = (G.location.pathname.split('/').pop() || '') + (G.location.search || ''); } catch (e) {}
      try { G.location.replace('pos2-login.html?next=' + encodeURIComponent(here)); } catch (e) {}
      return Promise.reject(P._internal.perr('NO_SESSION', 'سجّل الدخول أولًا'));
    }
    return P.auth.context();
  }

  /* ---------------------------------------------------------------- print
     A real print job from real data: a hidden iframe with its own document,
     then the browser print dialog (thermal 58/80mm friendly, A4 for reports). */
  function print(title, bodyHtml, opts) {
    opts = opts || {};
    var css = [
      '@page{size:' + (opts.page || 'auto') + ';margin:' + (opts.margin || '6mm') + '}',
      'html,body{margin:0;padding:0;background:#fff;color:#000}',
      'body{font-family:Alexandria,"Segoe UI",Tahoma,sans-serif;font-size:' + (opts.font || '12px') + ';line-height:1.5}',
      '.p-sheet{width:' + (opts.width || '76mm') + ';margin:0 auto;padding:2mm}',
      '.p-c{text-align:center}.p-r{text-align:right}.p-l{text-align:left}',
      '.p-h{font-weight:700;font-size:1.15em;margin:0 0 2mm}',
      '.p-t{display:flex;justify-content:space-between;gap:6px;padding:0.6mm 0}',
      '.p-t b{font-weight:600}.p-sep{border-top:1px dashed #000;margin:2mm 0}',
      '.p-big{font-size:1.5em;font-weight:700}.p-mono{font-family:ui-monospace,monospace}',
      '.p-tbl{width:100%;border-collapse:collapse}.p-tbl th,.p-tbl td{padding:1mm 0;text-align:right;font-size:0.95em}',
      '.p-tbl th{border-bottom:1px solid #000}.num{font-variant-numeric:tabular-nums;direction:ltr;unicode-bidi:embed}',
      '.p-lbl{display:block;font-size:10px;letter-spacing:.04em;text-transform:uppercase;margin-bottom:1mm}',
      '.p-svg svg{width:100%;height:auto}'
    ].join('');
    var html = '<!DOCTYPE html><html dir="' + (opts.dir || 'rtl') + '" lang="' + (opts.lang || 'ar') + '"><head><meta charset="utf-8">' +
      '<title>' + esc(title || 'UNO') + '</title><style>' + css + '</style></head><body>' + bodyHtml + '</body></html>';
    if (typeof G.print !== 'function' || typeof G.document === 'undefined' || !G.document.createElement) {
      return Promise.reject(P._internal.perr('NO_PRINT', 'الطباعة غير متاحة في هذه البيئة'));
    }
    return new Promise(function (resolve) {
      var f = G.document.createElement('iframe');
      f.setAttribute('title', title || 'print');
      f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
      G.document.body.appendChild(f);
      var d = f.contentWindow.document;
      d.open(); d.write(html); d.close();
      var go = function () {
        try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) {}
        setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f); resolve(true); }, 900);
      };
      if (f.contentWindow.document.readyState === 'complete') setTimeout(go, 120);
      else f.onload = function () { setTimeout(go, 120); };
      setTimeout(function () { if (f.parentNode) { try { go(); } catch (e) {} } }, 1200);
    });
  }

  /* ------------------------------------------------------------- language */
  function applyDict(dict, lang) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-i]'), function (el) {
      var pair = dict[el.getAttribute('data-i')];
      if (!pair) return;
      var v = pair[lang === 'ar' ? 0 : 1];
      if (v != null) el.textContent = v;
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-ph]'), function (el) {
      var pair = dict[el.getAttribute('data-ph')];
      if (pair) el.setAttribute('placeholder', pair[lang === 'ar' ? 0 : 1]);
    });
    var root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    var lbl = document.getElementById('langLabel');
    if (lbl) lbl.textContent = lang === 'ar' ? 'EN' : 'ع';
  }

  /* a banner the pages use for the states that are not a toast:
     no shift open, server unreachable, pending write, empty list */
  function banner(host, html, kind) {
    if (!host) return;
    var el = host.querySelector('.p2-banner');
    if (!html) { if (el) el.parentNode.removeChild(el); return; }
    if (!el) {
      el = document.createElement('div');
      el.className = 'p2-banner';
      host.insertBefore(el, host.firstChild);
    }
    el.className = 'p2-banner' + (kind ? ' is-' + kind : '');
    el.innerHTML = html;
  }
  function busy(btn, on) {
    if (!btn) return;
    if (on) { btn.setAttribute('data-p2busy', '1'); btn.disabled = true; }
    else { btn.removeAttribute('data-p2busy'); btn.disabled = false; }
  }

  var UI = {
    money: money, qty: qty, parseNum: parseNum, esc: esc, time: time, date: date,
    dur: dur, durAr: durAr, daysBetween: daysBetween, toast: toast, modal: modal, confirm: confirm2,
    pin: pin, pinReset: pinReset, gate: gate, print: print, applyDict: applyDict,
    banner: banner, busy: busy
  };
  G.Pos2UI = UI;
  if (typeof module !== 'undefined' && module.exports) module.exports = UI;
})(typeof window !== 'undefined' ? window : globalThis);
