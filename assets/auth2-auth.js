/* ==========================================================================
   UNO auth shell — auth2-auth.js
   The Uno robot front face plus one language and theme contract shared by the
   POS till sign-in, the ERP sign-in and the auth2 pages.
     UnoAuth.lang() / setLang('ar'|'en')         persisted in localStorage uno-lang
     UnoAuth.theme() / setTheme('light'|'dark')  persisted in uno-theme
     UnoAuth.bot(el, state)                      mounts assets/uno-bot.js art
     UnoAuth.loginShell(opts)                    split brand + sign-in card
     UnoAuth.card(opts)                          single card (OTP, step-up, pause)
     UnoAuth.otp(len, onDone)                    code input
   No data access, no RPC: the pages own their own submit handlers.
   ========================================================================== */
(function (G) {
  'use strict';
  var K_LANG = 'uno-lang', K_THEME = 'uno-theme';
  function read(k) { try { return G.localStorage.getItem(k); } catch (e) { return null; } }
  function write(k, v) { try { G.localStorage.setItem(k, v); } catch (e) {} }
  function normLang(l) { return l === 'en' ? 'en' : 'ar'; }

  function lang() {
    var l = read(K_LANG) || (document.documentElement.lang || 'ar');
    return normLang(l);
  }
  function applyLang(l) {
    l = normLang(l);
    document.documentElement.lang = l;
    document.documentElement.dir = l === 'en' ? 'ltr' : 'rtl';
  }
  function setLang(l) {
    l = normLang(l);
    write(K_LANG, l);
    applyLang(l);
    try { document.dispatchEvent(new CustomEvent('uno-lang', { detail: { lang: l } })); } catch (e) {}
    return l;
  }
  function theme() {
    var t = read(K_THEME) || document.documentElement.getAttribute('data-theme') || 'light';
    return t === 'dark' ? 'dark' : 'light';
  }
  function setTheme(t) {
    t = t === 'dark' ? 'dark' : 'light';
    write(K_THEME, t); write('theme', t); write('unoTheme', t);
    document.documentElement.setAttribute('data-theme', t);
    try { document.dispatchEvent(new CustomEvent('uno-theme', { detail: { theme: t } })); } catch (e) {}
    return t;
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function bot(el, state) {
    if (!el) return null;
    var tries = 0, asked = false;
    function load() {
      if (asked || G.UnoBot) return;
      asked = true;
      var s = document.createElement('script');
      s.src = 'assets/uno-bot.js'; s.onload = function () { tries = 0; go(); };
      document.head.appendChild(s);
    }
    function go() {
      if (!G.UnoBot) { load(); return; }
      /* the shell is built detached and appended a moment later, so wait for it */
      if (!document.body.contains(el)) { if (tries++ < 60) setTimeout(go, 40); return; }
      try { el.innerHTML = ''; G.UnoBot.mount(el, { state: state || 'idle' }); } catch (e) {}
    }
    go();
    return el;
  }
  var SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19"/></svg>';
  var MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z"/></svg>';

  function bindLang(root, dict, onChange) {
    function paint(l) {
      root.setAttribute('data-lang', l);
      var d = dict[l] || dict.ar;
      root.querySelectorAll('[data-ua-k]').forEach(function (n) {
        var v = d[n.getAttribute('data-ua-k')];
        if (typeof v === 'string') n.textContent = v;
        else if (v && v.html != null) n.innerHTML = v.html;
      });
      var chipBox = root.querySelector('[data-ua-chips]');
      if (chipBox && d.chips) {
        chipBox.innerHTML = d.chips.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('');
      }
      root.querySelectorAll('[data-ua-ph]').forEach(function (n) {
        var v = d[n.getAttribute('data-ua-ph')];
        if (typeof v === 'string') n.setAttribute('placeholder', v);
      });
      root.querySelectorAll('[data-ua-aria]').forEach(function (n) {
        var v = d[n.getAttribute('data-ua-aria')];
        if (typeof v === 'string') n.setAttribute('aria-label', v);
      });
      var lb = root.querySelector('[data-ua-langbtn]');
      if (lb) lb.textContent = l === 'ar' ? 'EN' : 'ع';
      var tb = root.querySelector('[data-ua-themebtn]');
      if (tb) tb.innerHTML = theme() === 'dark' ? SUN : MOON;
      if (onChange) onChange(l, d);
    }
    var cur = lang();
    applyLang(cur);
    paint(cur);
    var lb = root.querySelector('[data-ua-langbtn]');
    if (lb) lb.addEventListener('click', function () { paint(setLang(lang() === 'ar' ? 'en' : 'ar')); });
    var tb = root.querySelector('[data-ua-themebtn]');
    if (tb) tb.addEventListener('click', function () { setTheme(theme() === 'dark' ? 'light' : 'dark'); paint(lang()); });
    document.addEventListener('uno-lang', function (e) { if (e.detail && e.detail.lang !== root.getAttribute('data-lang')) paint(normLang(e.detail.lang)); });
    return { paint: paint, lang: function () { return root.getAttribute('data-lang') || lang(); } };
  }

  function tools() {
    return '<div class="ua-tools">' +
      '<button type="button" class="ua-tool" data-ua-langbtn aria-label="Language">EN</button>' +
      '<button type="button" class="ua-tool" data-ua-themebtn aria-label="Theme"></button>' +
      '</div>';
  }

  function loginShell(opts) {
    opts = opts || {};
    var dict = opts.dict || {};
    var root = document.createElement('div');
    root.className = 'ua';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.innerHTML =
      '<div class="ua-bg" aria-hidden="true"></div>' +
      '<div class="ua-shell">' +
        '<aside class="ua-panel">' +
          '<div class="ua-brand"><img src="' + esc(opts.logo || 'assets/logo-uno-technology.png') + '" alt="">' +
            '<div><b data-ua-k="brand"></b><span data-ua-k="brandSub"></span></div></div>' +
          '<div class="ua-bot" data-ua-bot aria-hidden="true"></div>' +
          '<h1 data-ua-k="head"></h1>' +
          '<p data-ua-k="lead"></p>' +
          '<ul class="ua-chips" data-ua-chips></ul>' +
          '<div class="ua-foot"><i></i><span data-ua-k="foot"></span></div>' +
        '</aside>' +
        '<main class="ua-card">' +
          '<div class="ua-top"><img src="' + esc(opts.mark || 'assets/logo-circle.png') + '" alt="">' + tools() + '</div>' +
          '<div class="ua-mbot" data-ua-bot-m aria-hidden="true"></div>' +
          '<h2 data-ua-k="title"></h2>' +
          '<p class="ua-sub" data-ua-k="sub"></p>' +
          '<form class="ua-form" novalidate>' +
            '<div class="ua-field"><label for="uaE" data-ua-k="emailLabel"></label>' +
              '<input class="ua-input" id="uaE" type="text" inputmode="email" autocomplete="username" dir="ltr" required data-ua-ph="email">' +
            '</div>' +
            '<div class="ua-field"><label for="uaP" data-ua-k="pwLabel"></label>' +
              '<div class="ua-input-wrap has-btn">' +
                '<input class="ua-input" id="uaP" type="password" autocomplete="current-password" dir="ltr" required data-ua-ph="pw">' +
                '<button type="button" class="ua-eye" data-ua-k="show"></button>' +
              '</div>' +
            '</div>' +
            (opts.extraFields || '') +
            '<button type="submit" class="ua-btn" data-ua-k="submit"></button>' +
            '<div class="ua-msg" role="status" aria-live="polite"></div>' +
          '</form>' +
          '<div class="ua-note"><div class="ua-note-bot" data-ua-bot-n aria-hidden="true"></div><div data-ua-k="note"></div></div>' +
          '<div class="ua-flogo is-shell"><img src="' + esc(opts.logo || 'assets/logo-uno-technology.png') + '" alt=""></div>' +
        '</main>' +
      '</div>';
    if (G.UnoStaffEmail) G.UnoStaffEmail.mount(root.querySelector('#uaE'));
    var api = bindLang(root, dict, function (l, d) {
      var eye = root.querySelector('.ua-eye');
      if (eye) eye.textContent = root.querySelector('#uaP').type === 'password' ? d.show : d.hide;
    });
    var pw = root.querySelector('#uaP'), eye = root.querySelector('.ua-eye');
    if (eye) eye.addEventListener('click', function () {
      var h = pw.type === 'password';
      pw.type = h ? 'text' : 'password';
      var d = dict[api.lang()] || dict.ar;
      eye.textContent = h ? d.hide : d.show;
    });
    /* the panel, phone and note slots use the pack's robot render via CSS */
    var form = root.querySelector('form'), msg = root.querySelector('.ua-msg'), btn = root.querySelector('.ua-btn');
    if (opts.onSubmit) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var d = dict[api.lang()] || dict.ar;
        var emailField = root.querySelector('#uaE');
        var email = G.UnoStaffEmail ? G.UnoStaffEmail.full(emailField.value) : emailField.value.trim();
        var pass = pw.value;
        if (!email || !pass) { msg.className = 'ua-msg'; msg.textContent = d.errEmpty || ''; return; }
        msg.className = 'ua-msg'; msg.textContent = d.working || '…';
        btn.disabled = true;
        Promise.resolve(opts.onSubmit({ email: email, password: pass, el: root, msg: msg, btn: btn, dict: d, lang: api.lang() }))
          .then(function () { btn.disabled = false; })
          .catch(function (e) {
            btn.disabled = false;
            msg.className = 'ua-msg';
            var lg = api.lang();
            msg.textContent = ((dict[lg] || dict.ar).errPrefix || '') + (G.UnoAuth && G.UnoAuth.errMsg ? G.UnoAuth.errMsg(e, lg) : (e && e.message ? e.message : ''));
            if (e && e.code === 'LOCKED' && e.seconds > 0) countdown(e.seconds, lg);
          });
      });
    }
    var cdTimer = null;
    function countdown(sec, lg) {
      clearInterval(cdTimer);
      var end = Date.now() + sec * 1000;
      btn.disabled = true;
      cdTimer = setInterval(function () {
        var left = Math.ceil((end - Date.now()) / 1000);
        if (left <= 0) { clearInterval(cdTimer); btn.disabled = false; msg.textContent = ''; return; }
        msg.textContent = G.UnoAuth.errMsg({ code: 'LOCKED', seconds: left }, api.lang());
      }, 1000);
    }
    root.api = api;
    root.q = function (s) { return root.querySelector(s); };
    return root;
  }

  function card(opts) {
    opts = opts || {};
    var dict = opts.dict || {};
    var root = document.createElement('div');
    root.className = 'ua';
    root.innerHTML =
      '<div class="ua-bg" aria-hidden="true"></div>' +
      '<div class="ua-mini">' +
        '<main class="ua-card is-plain">' +
          '<div class="ua-top"><img src="' + esc(opts.mark || 'assets/logo-circle.png') + '" alt="">' + tools() + '</div>' +
          (opts.bot ? '<div class="ua-badge-ic is-bot" data-ua-bot aria-hidden="true"></div>'
                    : '<div class="ua-badge-ic' + (opts.tone === 'bad' ? ' is-bad' : '') + '">' + (opts.icon || '') + '</div>') +
          '<h2 data-ua-k="title"></h2>' +
          '<p class="ua-sub" data-ua-k="sub"></p>' +
          (opts.body || '') +
          '<div class="ua-msg" role="status" aria-live="polite"></div>' +
          '<div class="ua-actions">' + (opts.actions || '') + '</div>' +
          (opts.note ? '<div class="ua-note"><div class="ua-note-bot" data-ua-bot-n aria-hidden="true"></div><div data-ua-k="note"></div></div>' : '') +
        '<div class="ua-flogo"><img src="' + esc(opts.logo || 'assets/logo-uno-technology.png') + '" alt=""></div>' +
        '</main>' +
      '</div>';
    var api = bindLang(root, dict);
    root.api = api;
    root.q = function (s) { return root.querySelector(s); };
    return root;
  }

  function otp(len, onDone) {
    len = len || 6;
    var wrap = document.createElement('div');
    wrap.className = 'ua-otp';
    wrap.setAttribute('role', 'group');
    var boxes = [];
    for (var i = 0; i < len; i++) {
      var b = document.createElement('input');
      b.type = 'text'; b.inputMode = 'numeric'; b.autocomplete = 'one-time-code';
      b.maxLength = 1; b.setAttribute('aria-label', String(i + 1));
      wrap.appendChild(b); boxes.push(b);
    }
    function val() { return boxes.map(function (b) { return b.value; }).join(''); }
    wrap.addEventListener('input', function (e) {
      var t = e.target;
      t.value = t.value.replace(/\D/g, '').slice(0, 1);
      t.classList.toggle('is-filled', !!t.value);
      var i = boxes.indexOf(t);
      if (t.value && i < boxes.length - 1) boxes[i + 1].focus();
      if (val().length === len && onDone) onDone(val());
    });
    wrap.addEventListener('keydown', function (e) {
      var i = boxes.indexOf(e.target);
      if (e.key === 'Backspace' && !e.target.value && i > 0) { boxes[i - 1].focus(); boxes[i - 1].value = ''; boxes[i - 1].classList.remove('is-filled'); }
      if (e.key === 'ArrowLeft' && i > 0) boxes[i - 1].focus();
      if (e.key === 'ArrowRight' && i < boxes.length - 1) boxes[i + 1].focus();
    });
    wrap.addEventListener('paste', function (e) {
      var t = (e.clipboardData || G.clipboardData).getData('text').replace(/\D/g, '').slice(0, len);
      if (!t) return;
      e.preventDefault();
      t.split('').forEach(function (c, k) { boxes[k].value = c; boxes[k].classList.add('is-filled'); });
      boxes[Math.min(t.length, len - 1)].focus();
      if (t.length === len && onDone) onDone(val());
    });
    wrap.value = val;
    wrap.focusFirst = function () { try { boxes[0].focus(); } catch (e) {} };
    return wrap;
  }

  /* Sign-in error text, AR/EN. Latin digits in Arabic text (product rule). */
  function errMsg(e, lg) {
    var ar = lg !== 'en', c = e && e.code, n = e && e.seconds, rem = e && e.remaining;
    function mmss(t) { var m = Math.floor(t / 60), x = t % 60; return m + ':' + (x < 10 ? '0' : '') + x; }
    if (c === 'LOCKED') return ar ? 'الحساب مقفول مؤقتًا بعد محاولات غلط كتير. جرّب بعد ' + mmss(n || 0) : 'Account temporarily locked after too many wrong attempts. Try again in ' + mmss(n || 0);
    if (c === 'BAD_CREDENTIALS') return (ar ? 'الحساب أو كلمة المرور غلط.' : 'Wrong account or password.') + (rem != null && rem <= 3 ? (ar ? ' باقي ' + rem + ' محاولات قبل القفل.' : ' ' + rem + ' attempts left before lock.') : '');
    if (c === 'NETWORK') return ar ? 'مفيش اتصال بالخادم. اتأكد من الشبكة وجرّب تاني.' : 'Cannot reach the server. Check the network and try again.';
    if (c === 'SESSION_EXPIRED') return ar ? 'انتهت الجلسة. سجّل الدخول تاني.' : 'Your session ended. Please sign in again.';
    if (c === 'ACCOUNT_DISABLED') return ar ? 'الحساب موقوف. كلّم المدير.' : 'This account is stopped. Ask the manager.';
    return e && e.message ? e.message : (ar ? 'حصل خطأ' : 'Something went wrong');
  }

  G.UnoAuth = {
    errMsg: errMsg,
    lang: lang, setLang: setLang, applyLang: applyLang,
    theme: theme, setTheme: setTheme,
    bot: bot, esc: esc, loginShell: loginShell, card: card, otp: otp
  };
  applyLang(lang());
  if (!document.documentElement.getAttribute('data-theme')) setTheme(theme());
})(window);
