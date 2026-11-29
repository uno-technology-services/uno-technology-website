/* ==========================================================================
   UNO staff email field — uno-staff-email.js
   Staff accounts live on one company domain, so the sign-in field only takes
   the part before the @ and the domain is shown as a fixed chip beside it.

     window.UNO_AUTH_DOMAIN = 'unotechnologyservices.com'   (optional)
       Read from config.js or the admin-controlled settings the builder wires.
       Missing, empty or malformed falls back to the same default.

     UnoStaffEmail.domain()      the domain in use, no leading @
     UnoStaffEmail.local(v)      the part before the @, whitespace removed
     UnoStaffEmail.full(v)       local@domain, or '' when there is no local part
     UnoStaffEmail.mount(input)  wraps one input with the fixed domain chip,
                                 forces LTR, and strips a typed or pasted
                                 domain. Returns the input.

   No data access, no RPC. The pages own their own submit handlers and should
   send UnoStaffEmail.full(input.value).
   ========================================================================== */
(function (G) {
  'use strict';

  var DEFAULT_DOMAIN = 'unotechnologyservices.com';
  var CSS_ID = 'u-dom-css';

  var CSS = [
    '.u-dom{display:flex;align-items:stretch;direction:ltr;width:100%;min-width:0;',
    'border:1px solid var(--c-line,#E7E2DA);border-radius:12px;background:var(--c-surface,#fff);overflow:hidden}',
    '.u-dom:focus-within{border-color:var(--c-orange,#F65A00);box-shadow:0 0 0 3px rgba(246,90,0,.14)}',
    '.u-dom>input{flex:1 1 auto;min-width:0;width:0;margin:0;border:0 !important;border-radius:0 !important;',
    'background:transparent !important;box-shadow:none !important;padding:12px 14px !important;',
    'font:inherit;color:inherit;text-align:left;outline:none}',
    '.u-dom>input::placeholder{color:var(--c-ink-3,#8A847C);opacity:1}',
    '.u-dom-chip{flex:0 0 auto;display:flex;align-items:center;padding:0 12px;white-space:nowrap;',
    'background:var(--c-surface-2,#F4F1EC);color:var(--c-ink-3,#6B665F);font-size:12.5px;font-weight:600;',
    'border-left:1px solid var(--c-line,#E7E2DA);user-select:none;cursor:default}',
    '.u-dom-full .u-dom-chip{display:none}',
    'html[data-theme=dark] .u-dom{background:#1B1917;border-color:#2E2A26}',
    'html[data-theme=dark] .u-dom-chip{background:#221F1C;border-color:#2E2A26;color:#B7B1A9}',
    'html[data-theme=dark] .u-dom>input{color:#F6F3EF}',
    '@media(max-width:430px){.u-dom-chip{font-size:10.5px;padding:0 8px}.u-dom>input{padding:11px 10px !important}}'
  ].join('');

  function domain() {
    var v = '';
    try { v = String(G.UNO_AUTH_DOMAIN == null ? '' : G.UNO_AUTH_DOMAIN); } catch (e) { v = ''; }
    v = v.trim().replace(/^@+/, '').replace(/[\/\s]+$/, '');
    if (!v || v.indexOf('.') < 0 || /[^A-Za-z0-9.\-]/.test(v)) return DEFAULT_DOMAIN;
    return v;
  }

  function local(v) {
    v = String(v == null ? '' : v);
    var i = v.indexOf('@');
    if (i > -1) v = v.slice(0, i);
    return v.replace(/\s+/g, '');
  }

  function full(v) {
    v = String(v == null ? '' : v).trim();
    /* an existing account on another domain (owner, old cashier/support) still signs in with its full address */
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return v;
    var l = local(v);
    return l ? l + '@' + domain() : '';
  }

  function injectCss() {
    if (document.getElementById(CSS_ID)) return;
    var s = document.createElement('style');
    s.id = CSS_ID;
    s.appendChild(document.createTextNode(CSS));
    (document.head || document.documentElement).appendChild(s);
  }

  function mount(input) {
    if (!input || input.getAttribute('data-u-dom') === '1') return input;
    injectCss();

    var wrap = document.createElement('div');
    wrap.className = 'u-dom';
    wrap.setAttribute('dir', 'ltr');
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    var chip = document.createElement('span');
    chip.className = 'u-dom-chip';
    chip.setAttribute('title', '@' + domain());
    chip.textContent = '@' + domain();
    wrap.appendChild(chip);

    input.setAttribute('data-u-dom', '1');
    input.setAttribute('dir', 'ltr');
    input.setAttribute('inputmode', 'email');
    input.setAttribute('autocomplete', 'username');
    input.setAttribute('autocapitalize', 'none');
    input.setAttribute('spellcheck', 'false');
    /* a partial address is not a valid email, so the field is text until submit */
    if (input.type !== 'text') input.type = 'text';

    var lock = null, lockAt = 0;
    function setCaret(n) { try { input.setSelectionRange(n, n); } catch (e) {} }
    function strip() {
      var v = input.value;
      if (v.indexOf('@') >= 0) {
        /* full address typed: keep it, hide the fixed chip while it is there */
        wrap.classList.add('u-dom-full');
        return;
      }
      wrap.classList.remove('u-dom-full');
      /* the rest of a typed domain keeps arriving as single keys: drop them
         for a moment after the @ was removed, then let normal typing through */
      if (lock !== null && v !== lock) {
        if (Date.now() - lockAt < 1500) {
          input.value = lock; lockAt = Date.now(); setCaret(lock.length); return;
        }
        lock = null;
      }
    }
    input.addEventListener('input', strip);
    input.addEventListener('paste', function () { setTimeout(strip, 0); });
    input.addEventListener('blur', function () { lock = null; strip(); });

    input.uDomFull = function () { return full(input.value); };
    return input;
  }

  /* the admin-controlled domain arrives after load: refresh every chip */
  G.addEventListener('uno-auth-domain', function () {
    var cs = document.querySelectorAll('.u-dom-chip');
    for (var i = 0; i < cs.length; i++) { cs[i].textContent = '@' + domain(); cs[i].setAttribute('title', '@' + domain()); }
  });

  G.UnoStaffEmail = { domain: domain, local: local, full: full, mount: mount, DEFAULT_DOMAIN: DEFAULT_DOMAIN };
})(window);
