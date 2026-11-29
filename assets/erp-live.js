/* UNO Core ERP live bridge: no demo mode. Calls erp_* RPCs (single jsonb arg p) with the admin session.
   Sign-in uses the shared Uno auth shell (auth2-auth.css / auth2-auth.js) so the robot, the AR/EN
   switch and the dark theme match the rest of the product. */
(function () {
  var C = window.UNO_CFG, CL = window.CLOUD, U = window.UnoERP;
  if (!U) return;
  U.config.demo = false;
  var LANG_KEY = 'uno-lang';
  function wantLang() {
    try { var l = localStorage.getItem(LANG_KEY); if (l === 'en' || l === 'ar') return l; } catch (e) {}
    return 'ar';
  }
  function perr(ar, en) { var e = new Error(ar); e.en = en || ar; return e; }
  function msgOf(d, status) {
    var m = (d && (d.message || d.msg)) || ('HTTP ' + status);
    return String(m).replace(/^[A-Z][A-Z_]{2,}:\s*/, '');
  }
  function rpc(name, args) {
    return CL.token().then(function (t) {
      return fetch(C.url + '/rest/v1/rpc/' + name, {
        method: 'POST',
        headers: { apikey: C.key, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p: args || {} })
      }).then(function (r) {
        return r.text().then(function (x) {
          var d = null; try { d = x ? JSON.parse(x) : null; } catch (e) { d = x; }
          if (!r.ok) throw (r.status === 401 || r.status === 403)
            ? perr('ليس لديك صلاحية لهذه العملية.', 'You do not have permission for this action.')
            : perr(msgOf(d, r.status));
          return d;
        });
      }, function () { throw perr('لا يوجد اتصال بالخادم. حاول مرة أخرى.', 'No connection to the server. Try again.'); });
    });
  }
  U.config.rpc = rpc;

  /* ---------------- sign-in ---------------- */
  var AUTH_I18N = {
    ar: {
      brand: 'أونو للخدمات التكنولوجية', brandSub: 'المخزون والإدارة',
      head: 'المخزون والمشتريات والحسابات في نظام واحد',
      lead: 'كل حركة مخزون مربوطة بفاتورة، وكل فاتورة مربوطة بقيد — من أول يوم.',
      chips: ['المخزون', 'المشتريات', 'الحسابات', 'المستحقات'], foot: 'نسخة الإدارة · دخول آمن',
      title: 'دخول المخزون والإدارة', sub: 'بحسابك وصلاحياتك',
      emailLabel: 'البريد الإلكتروني', pwLabel: 'كلمة المرور',
      email: 'name', pw: 'كلمة المرور',
      show: 'إظهار', hide: 'إخفاء', submit: 'دخول',
      note: 'صلاحيات الحساب بتحدد الشاشات اللي تظهر لك بعد الدخول.',
      errEmpty: 'أدخل البريد وكلمة المرور.', working: 'جارٍ الدخول…', errPrefix: 'فشل الدخول: ',
      noAccess: 'غير مسموح', noAccessSub: 'الحساب ده مش عليه صلاحية للوحة المخزون.', signOut: 'تسجيل خروج'
    },
    en: {
      brand: 'Uno Technology Services', brandSub: 'Inventory & admin',
      head: 'Inventory, purchasing and accounting in one system',
      lead: 'Every stock movement ties to an invoice, and every invoice ties to a journal entry — from day one.',
      chips: ['Inventory', 'Purchasing', 'Accounting', 'Receivables'], foot: 'Admin build · secure sign-in',
      title: 'Inventory & admin sign-in', sub: 'Use your account and permissions',
      emailLabel: 'Email', pwLabel: 'Password',
      email: 'name', pw: 'Password',
      show: 'Show', hide: 'Hide', submit: 'Sign in',
      note: 'Your account permissions decide which screens open after sign-in.',
      errEmpty: 'Enter your email and password.', working: 'Signing in…', errPrefix: 'Sign-in failed: ',
      noAccess: 'Not allowed', noAccessSub: 'This account has no access to the inventory console.', signOut: 'Sign out'
    }
  };

  function login() {
    return new Promise(function (resolve) {
      var el;
      function done() { if (el && el.parentNode) el.parentNode.removeChild(el); resolve(); }
      if (window.UnoAuth) {
        el = window.UnoAuth.loginShell({
          dict: AUTH_I18N,
          logo: 'assets/logo-uno-technology.png',
          onSubmit: function (ctx) {
            return CL.login(ctx.email, ctx.password).then(function () { done(); });
          }
        });
      } else {
        /* shared shell missing: still has to let people in */
        el = document.createElement('div');
        el.setAttribute('style', 'position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:#FAF8F5;padding:16px');
        el.innerHTML = '<form style="width:100%;max-width:380px;background:#fff;border:1px solid #ECE8E1;border-radius:20px;padding:24px;display:flex;flex-direction:column;gap:12px">' +
          '<img src="assets/logo-uno-technology.png" alt="Uno" style="height:48px;width:auto;align-self:center">' +
          '<h1 style="margin:0;font-size:20px;text-align:center">UNO ERP</h1>' +
          '<input id="elE" type="email" placeholder="البريد الإلكتروني / Email" dir="ltr" style="padding:12px;border:1px solid #ECE8E1;border-radius:12px;font:inherit">' +
          '<input id="elP" type="password" placeholder="كلمة المرور / Password" dir="ltr" style="padding:12px;border:1px solid #ECE8E1;border-radius:12px;font:inherit">' +
          '<button style="padding:12px;border:0;border-radius:12px;background:#F65A00;color:#fff;font:inherit;font-weight:700">دخول / Sign in</button>' +
          '<small id="elM" style="min-height:16px;font-size:12.5px;color:#C62828;text-align:center"></small></form>';
        if (window.UnoStaffEmail) UnoStaffEmail.mount(el.querySelector('#elE'));
        el.querySelector('form').onsubmit = function (ev) {
          ev.preventDefault();
          var m = el.querySelector('#elM'); m.textContent = '…';
          var em = el.querySelector('#elE');
          CL.login(window.UnoStaffEmail ? UnoStaffEmail.full(em.value) : em.value.trim(), el.querySelector('#elP').value)
            .then(function () { done(); }, function (e) { m.textContent = 'فشل الدخول: ' + e.message; });
        };
      }
      document.body.appendChild(el);
    });
  }

  /* ---------------- document language follows the kernel ---------------- */
  function syncDocLang() {
    var root = document.querySelector('.uerp');
    if (!root) return;
    var l = root.getAttribute('dir') === 'rtl' ? 'ar' : 'en';
    if (document.documentElement.lang !== l) {
      document.documentElement.lang = l;
      document.documentElement.dir = l === 'rtl' ? 'rtl' : 'ltr';
      try { localStorage.setItem(LANG_KEY, l); } catch (e) {}
    }
  }
  function watchLang() {
    syncDocLang();
    var root = document.querySelector('.uerp');
    if (!root || !window.MutationObserver) return;
    new MutationObserver(syncDocLang).observe(root, { attributes: true, attributeFilter: ['dir', 'lang'] });
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-act="toggle-lang"]');
      if (b) setTimeout(syncDocLang, 30);
    }, true);
  }

  /* ---------------- Uno robot in the kernel's empty states ---------------- */
  function dressEmpties() {
    if (!window.UnoAuth) return;
    var icons = document.querySelectorAll('.uerp .empty-ic');
    for (var i = 0; i < icons.length; i++) {
      var ic = icons[i];
      if (ic.getAttribute('data-ua-bot') === '1') continue;
      ic.setAttribute('data-ua-bot', '1');
      ic.classList.add('has-bot');
      try { window.UnoAuth.bot(ic, 'idle'); } catch (e) {}
    }
  }
  function watchEmpties() {
    dressEmpties();
    var host = document.getElementById('erp-host');
    if (!host || !window.MutationObserver) return;
    var pend = false;
    new MutationObserver(function () {
      if (pend) return;
      pend = true;
      requestAnimationFrame(function () { pend = false; dressEmpties(); });
    }).observe(host, { childList: true, subtree: true });
  }

  function noAccess(e) {
    var host = document.getElementById('erp-host');
    var d = AUTH_I18N[wantLang()] || AUTH_I18N.ar;
    var el;
    if (window.UnoAuth) {
      el = window.UnoAuth.card({
        dict: {
          ar: { title: d.noAccess, sub: d.noAccessSub, note: d.noAccessSub },
          en: { title: AUTH_I18N.en.noAccess, sub: AUTH_I18N.en.noAccessSub, note: AUTH_I18N.en.noAccessSub }
        },
        tone: 'bad', bot: true, state: 'idle',
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/></svg>',
        actions: '<button type="button" class="ua-btn is-ghost" id="elOut"></button>'
      });
      document.body.appendChild(el);
      var out = el.querySelector('#elOut');
      function label() {
        var l = el.getAttribute('data-lang') === 'en' ? 'en' : 'ar';
        out.textContent = AUTH_I18N[l].signOut;
      }
      label();
      document.addEventListener('uno-lang', label);
      out.onclick = function () { CL.logout(); location.reload(); };
    } else {
      host.innerHTML = '<div class="erp-login"><form><b>غير مسموح</b><span></span><button type="button" id="elOut">تسجيل خروج</button></form></div>';
      document.getElementById('elOut').onclick = function () { CL.logout(); location.reload(); };
    }
  }

  function start() {
    var host = document.getElementById('erp-host');
    var lang = wantLang();
    return rpc('erp_meta', {}).then(function () {
      U.mount(host, { lang: lang, theme: 'light', screen: new URLSearchParams(location.search).get('screen') || undefined });
      watchLang();
      watchEmpties();
    }, function (e) {
      if (/صلاحية|permission/i.test(e.message)) { noAccess(e); return; }
      CL.logout(); return login().then(start);
    });
  }
  (CL.loggedIn() ? Promise.resolve() : login()).then(start);
})();
