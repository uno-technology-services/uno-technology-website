/* core2-shell.js: one shell for every role. Sidebar (desktop), bottom bar (phone), header with round logo,
   i-globe, sun/moon, user chip. The host injects a session adapter; the shell never stores a role.
   UnoCoreShell.mount({ el, session:{role,perms,aal,name,branch}, demo:Boolean, embed:function(module,host) })
   Needs: uno2-prefs.js, core2-registry.js, uno-icons.svg inlined by the host page (sprite ids i-*). No network. */
(function (G) {
  'use strict';
  var R = G.UnoCoreRegistry, P = G.UnoPrefs, D = G.document;
  function t(ar, en) { return P.t(ar, en); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function ic(id) { return '<svg class="c2i" aria-hidden="true"><use href="#' + id + '"/></svg>'; }
  function btn(id, ar, en, icon, extra) {
    var l = t(ar, en);
    return '<button type="button" class="c2b" id="' + id + '" title="' + esc(l) + '" aria-label="' + esc(l) + '"' + (extra || '') + '>' + ic(icon) + '</button>';
  }
  /* https absolute, or a same-origin relative path. Anything else (javascript:, data:, //host, backslashes) is dropped. */
  function safeUrl(u) {
    if (typeof u !== 'string' || !u || /[\\\s\u0000-\u001f]/.test(u) || u.indexOf('//') === 0) return '';
    try { var x = new G.URL(u, G.location.href); if (x.protocol === 'https:' || (x.origin === G.location.origin && /^https?:$/.test(x.protocol))) return /^[a-z][a-z0-9+.-]*:/i.test(u) ? x.href : u; } catch (e) {}
    return '';
  }
  var S = null, host = null, cur = 'home';

  function modFromHash() { var h = (G.location.hash || '').replace('#', ''); return R.byId(h) ? h : null; }

  function state(mod) {
    /* returns 'ok' | 'denied' | 'aal2' */
    if (!R.can(mod, S.role, S.perms, S.opts)) return 'denied';
    if (S.mfa && mod.aal2 && (S.aal || 1) < 2) return 'aal2';
    return 'ok';
  }
  function stateView(kind, mod) {
    var title = kind === 'aal2' ? t('محتاج تأكيد إضافي', 'Extra verification needed') : t('مش مسموح لك هنا', 'You do not have access here');
    var msg = kind === 'aal2'
      ? t('القسم ده بيطلب تسجيل دخول بخطوتين. أكمل التحقق وارجع.', 'This section needs two-step sign-in. Complete verification and come back.')
      : t('دورك الحالي ما بيشمل القسم ده. لو محتاجه، كلّم المالك.', 'Your current role does not include this section. Ask the owner if you need it.');
    return '<div class="c2-state"><img src="assets/robot-uno-3d.webp" alt="" width="120" height="120"><h2>' + esc(title) + '</h2><p>' + esc(msg) + '</p>' +
      '<p class="c2-sub">' + esc(mod ? t(mod.ar, mod.en) : '') + '</p>' +
      '<button type="button" class="c2-cta" data-go="' + esc(R.HOME[S.role] || 'home') + '">' + esc(t('رجوع للرئيسية', 'Back to my home')) + '</button></div>';
  }
  function homeView() {
    var mods = R.visibleModules(S.role, S.perms, S.opts).filter(function (m) { return m.id !== 'home'; });
    if (!mods.length) return '<div class="c2-state"><img src="assets/robot-uno-3d.webp" alt="" width="120" height="120"><h2>' + esc(t('مفيش أقسام متاحة لدورك لسه', 'No sections are enabled for your role yet')) + '</h2><p>' + esc(t('كلّم المالك لتفعيل صلاحياتك.', 'Ask the owner to enable your permissions.')) + '</p></div>';
    return '<h1 class="c2-h1">' + esc(t('أهلاً', 'Welcome')) + (S.name ? t('، ', ', ') + esc(S.name) : '') + '</h1><p class="c2-sub">' + esc(t(R.ROLE_LABEL[S.role].ar, R.ROLE_LABEL[S.role].en)) + '</p>' +
      '<div class="c2-tiles">' + mods.map(function (m) {
        return '<button type="button" class="c2-tile" data-go="' + m.id + '">' + ic(m.icon) + '<b>' + esc(t(m.ar, m.en)) + '</b>' + (S.mfa && m.aal2 ? '<span class="c2-tag">' + esc(t('خطوتين', '2-step')) + '</span>' : '') + '</button>';
      }).join('') + '</div>';
  }
  function embedOk(mod) { try { var u = new G.URL(mod.href, G.location.href); return u.origin === G.location.origin && /\.html$/.test(u.pathname); } catch (e) { return false; } }
  /* Demo only: Muse mock module pages (mock data). The map file is loaded by core2.html only; live core.html never has it. */
  function museUrl(mod) { var M = G.UnoCoreMuse; if (!S.demo || !M || !mod || typeof M[mod.id] !== 'string') return ''; return /^modules\/module-[a-z0-9-]+\.html$/.test(M[mod.id]) ? M[mod.id] : ''; }
  function panel(mod) {
    if (S.demo && museUrl(mod)) return null; /* embed(): demo module page */
    if (S.demo) return '<h1 class="c2-h1">' + esc(t(mod.ar, mod.en)) + '</h1><div class="c2-ph"><span class="c2-demo">' + esc(t('بيانات تجريبية', 'Demo data')) + '</span><p>' + esc(t('هنا بتتفتح الشاشة الحالية: ', 'The existing screen opens here: ')) + '<code dir="ltr">' + esc(mod.href) + '</code></p></div>';
    if (S.embedAllowed && embedOk(mod)) return null; /* embed(): built after innerHTML */
    return '<h1 class="c2-h1">' + esc(t(mod.ar, mod.en)) + '</h1><div class="c2-ph"><p>' + esc(t('الشاشة دي بتفتح في صفحتها.', 'This screen opens in its own page.')) + '</p><a class="c2-cta c2-a" href="' + esc(mod.href) + '">' + esc(t('افتح', 'Open')) + '</a></div>';
  }
  /* Embedding is OFF by default (link-out first). When on: same origin only, sandboxed, no tokens in the URL or
     messages, exact-origin postMessage, and only messages from our own frame window are accepted. */
  var msgBound = false;
  function embed(mod, main) {
    var mu = museUrl(mod);
    var u = new G.URL(mu || mod.href, G.location.href); u.searchParams.set('embed', '1');
    if (mu) { u.searchParams.set('lang', P.get('lang') === 'en' ? 'en' : 'ar'); u.searchParams.set('theme', P.get('theme') === 'dark' ? 'dark' : 'light'); }
    main.innerHTML = '<h1 class="c2-h1">' + esc(t(mod.ar, mod.en)) + '</h1>' + (mu ? '<p><span class="c2-demo">' + esc(t('بيانات تجريبية', 'Demo data')) + '</span></p>' : '') + '<iframe class="c2-frame" title="' + esc(t(mod.ar, mod.en)) + '" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" referrerpolicy="same-origin" src="' + esc(u.pathname + u.search + u.hash) + '"></iframe>';
    var fr = main.querySelector('.c2-frame');
    /* the host decides language and theme; the module page reads them from its html element and accepts no messages */
    fr.addEventListener('load', function () { try { var d = fr.contentDocument.documentElement, h = G.document.documentElement; d.setAttribute('lang', h.getAttribute('lang') || 'ar'); d.setAttribute('dir', h.getAttribute('dir') || 'rtl'); d.setAttribute('data-theme', h.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'); } catch (e) {} });
    if (!msgBound) { msgBound = true; G.addEventListener('message', function (e) {
      if (e.origin !== G.location.origin) return;
      var f = host && host.querySelector('.c2-frame'); if (!f || e.source !== f.contentWindow) return;
      if (e.data && e.data.type === 'uno-embed-height' && typeof e.data.h === 'number') f.style.height = Math.min(Math.max(e.data.h, 300), 4000) + 'px';
    }); }
    return fr;
  }
  function view() {
    var m = cur === 'home' ? R.byId('home') : R.byId(cur);
    var main = host.querySelector('.c2-main');
    var k = state(m);
    var h = k !== 'ok' ? stateView(k, m) : (cur === 'home' ? homeView() : panel(m));
    if (h === null) embed(m, main); else main.innerHTML = h;
    main.setAttribute('data-state', k);
    try { main.focus({ preventScroll: true }); } catch (e) {}
    var navs = host.querySelectorAll('[data-nav]');
    for (var i = 0; i < navs.length; i++) { var on = navs[i].getAttribute('data-nav') === cur; navs[i].classList.toggle('on', on); if (on) navs[i].setAttribute('aria-current', 'page'); else navs[i].removeAttribute('aria-current'); }
  }
  function go(id) { cur = id; if (G.history && G.history.replaceState) G.history.replaceState(null, '', '#' + id); view(); }

  function chrome() {
    var mods = R.visibleModules(S.role, S.perms, S.opts), gr = '';
    R.GROUPS.forEach(function (g) {
      var ms = mods.filter(function (m) { return m.group === g[0]; });
      if (!ms.length) return;
      gr += (g[0] === 'main' ? '' : '<div class="c2-gl">' + esc(t(g[1].ar, g[1].en)) + '</div>') + ms.map(function (m) {
        return '<button type="button" class="c2-nv" data-nav="' + m.id + '" data-go="' + m.id + '">' + ic(m.icon) + '<span>' + esc(t(m.ar, m.en)) + '</span></button>';
      }).join('');
    });
    var bottom = mods.slice(0, 4).concat(mods.length > 4 ? [{ id: '__more', icon: 'i-menu', ar: 'المزيد', en: 'More' }] : []);
    var bn = bottom.map(function (m) {
      return '<button type="button" class="c2-bn" data-nav="' + m.id + '" ' + (m.id === '__more' ? 'data-more="1"' : 'data-go="' + m.id + '"') + '>' + ic(m.icon) + '<span>' + esc(t(m.ar, m.en)) + '</span></button>';
    }).join('');
    host.innerHTML =
      '<header class="c2-top"><img class="c2-logo" src="assets/logo-circle.png" width="36" height="36" alt="">' +
      '<b class="c2-brand">' + esc(t('أونو للخدمات التكنولوجية', 'Uno Technology Services')) + '</b><span class="c2-sp"></span>' +
      (S.demo ? '<span class="c2-demo">' + esc(t('بيانات تجريبية', 'Demo data')) + '</span>' : '') +
      '<span class="c2-chip" title="' + esc(t('الدور', 'Role')) + '">' + esc(t(R.ROLE_LABEL[S.role] ? R.ROLE_LABEL[S.role].ar : '?', R.ROLE_LABEL[S.role] ? R.ROLE_LABEL[S.role].en : '?')) + '</span>' +
      btn('c2-lang', 'اللغة', 'Language', 'i-globe') + btn('c2-theme', 'الوضع', 'Theme', P.get('theme') === 'dark' ? 'i-sun' : 'i-moon', ' aria-pressed="' + (P.get('theme') === 'dark') + '"') + '</header>' +
      '<div class="c2-body"><nav class="c2-side" aria-label="' + esc(t('الأقسام', 'Sections')) + '">' + gr + '</nav><main class="c2-main" tabindex="-1"></main></div>' +
      '<nav class="c2-bottom" aria-label="' + esc(t('الأقسام', 'Sections')) + '">' + bn + '</nav>';
    host.querySelector('#c2-lang').onclick = function () { P.toggle('lang'); };
    host.querySelector('#c2-theme').onclick = function () { P.toggle('theme'); };
    host.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('[data-go],[data-more]') : null; if (!b) return;
      if (b.getAttribute('data-more')) { host.classList.toggle('c2-sheet'); return; }
      host.classList.remove('c2-sheet'); go(b.getAttribute('data-go'));
    };
  }
  function statusView(kind) {
    var T = {
      loading: [t('بنحمّل صلاحياتك', 'Loading your access'), ''],
      signed_out: [t('سجّل دخولك الأول', 'Please sign in first'), t('الجلسة منتهية أو مش موجودة.', 'Your session is missing or has expired.')],
      norole: [t('مفيش دور متفعّل لحسابك', 'No role is enabled for your account'), t('كلّم المالك.', 'Ask the owner.')],
      error: [t('ما قدرناش نتأكد من صلاحياتك', 'We could not confirm your access'), t('مفيش حاجة اتفتحت. جرّب تاني.', 'Nothing was opened. Try again.')]
    }[kind] || ['', ''];
    return '<div class="c2-state"><img src="assets/robot-uno-3d.webp" alt="" width="120" height="120"><h2>' + esc(T[0]) + '</h2><p>' + esc(T[1]) + '</p>' +
      (kind === 'error' ? '<button type="button" class="c2-cta" data-retry="1">' + esc(t('حاول تاني', 'Try again')) + '</button>' : '') +
      (kind === 'signed_out' && L.loginUrl ? '<a class="c2-cta c2-a" href="' + esc(L.loginUrl) + '">' + esc(t('تسجيل الدخول', 'Sign in')) + '</a>' : '') + '</div>';
  }
  var L = { loginUrl: '' };
  function chromeOnly(kind) {
    S.role = null; S.perms = null; chrome();
    host.querySelector('.c2-main').innerHTML = statusView(kind);
    host.querySelector('.c2-main').setAttribute('data-state', kind);
  }
  function boot() {
    chromeOnly('loading');
    L.load().then(function (r) {
      if (r.state !== 'ok') { chromeOnly(r.state); return; }
      S.role = r.role; S.perms = r.perms; S.aal = r.aal; S.name = r.name || ''; chrome();
      cur = modFromHash() || R.HOME[S.role] || 'home'; if (!R.can(R.byId(cur), S.role, S.perms, S.opts)) cur = 'home'; view();
    });
  }
  /* Live: mount({ el, load:function()->Promise(session), loginUrl }). */
  function mount(o) {
    S = { role: null, perms: null, aal: 1, name: o.session && o.session.name, demo: !!o.demo, mfa: !!o.mfa, embedAllowed: !!o.embedAllowed, opts: o.demo ? { planned: true } : null };
    host = o.el; host.classList.add('c2'); L.loginUrl = safeUrl(o.loginUrl);
    G.addEventListener('hashchange', function () { var m = modFromHash(); if (m && S.role) { cur = m; view(); } });
    host.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-retry]')) boot(); });
    P.on(function (n) { if (n === 'lang' || n === 'theme') { if (S.role) { chrome(); view(); } else if (host.querySelector('.c2-main')) { var k = host.querySelector('.c2-main').getAttribute('data-state'); chromeOnly(k || 'loading'); } } });
    if (o.demo) { S.role = o.session.role; S.perms = o.session.perms; S.aal = o.session.aal; chrome(); cur = modFromHash() || R.HOME[S.role] || 'home'; view(); }
    else { L.load = o.load; boot(); }
  }
  function setSession(s) { S.role = s.role; S.perms = s.perms || null; S.aal = s.aal; S.name = s.name; chrome(); cur = R.HOME[S.role] || 'home'; if (!R.can(R.byId(cur), S.role, S.perms, S.opts)) cur = 'home'; if (G.history && G.history.replaceState) G.history.replaceState(null, '', '#' + cur); view(); }
  G.UnoCoreShell = { _safeUrl: safeUrl, mount: mount, setSession: setSession, go: go };
})(window);
