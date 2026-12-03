/* Uno robot help button for the order pages that do not carry the full site chat. Official robot image as is. Own code. */
(function () {
  'use strict';
  if (document.getElementById('urh')) return;
  var en = document.documentElement.lang === 'en';
  function T(a, e) { return en ? e : a; }
  var num = (window.UNO_CFG && window.UNO_CFG.hotline) || '01505946321';
  var css = document.createElement('style');
  css.textContent = '#urh{position:fixed;inset-inline-start:14px;inset-block-end:16px;z-index:900;font-family:inherit}' +
    '#urh .b{width:56px;height:56px;border-radius:50%;border:2px solid #ecd9c8;background:#fff url(assets/robot-uno-3d.webp) center/cover no-repeat;box-shadow:0 8px 24px rgba(194,70,0,.25);cursor:pointer;padding:0}' +
    '#urh .c{position:absolute;inset-block-end:66px;inset-inline-start:0;width:min(280px,calc(100vw - 28px));background:#fff;color:#1f1812;border:1px solid #ecd9c8;border-radius:20px;box-shadow:0 18px 44px rgba(194,70,0,.18);padding:16px;display:none}' +
    '#urh.on .c{display:block}#urh .c p{margin:0 0 12px;font-weight:700;line-height:1.6}' +
    '#urh .c a{display:flex;align-items:center;justify-content:center;min-height:44px;border-radius:12px;font-weight:700;text-decoration:none;margin-top:8px}' +
    '#urh .c a.p{background:#F65A00;color:#1C2530}#urh .c a.s{border:1px solid #ecd9c8;color:#1f1812}' +
    'html[data-theme=dark] #urh .c{background:#1b1612;color:#f6efe9;border-color:#3a2f28}html[data-theme=dark] #urh .c a.s{color:#f6efe9;border-color:#3a2f28}' +
    '#urh .b:focus-visible,#urh a:focus-visible{outline:3px solid #C24600;outline-offset:2px}';
  document.head.appendChild(css);
  var w = document.createElement('div'); w.id = 'urh';
  w.innerHTML = '<div class="c" role="dialog" aria-label="' + T('مساعدة', 'Help') + '"><p>' + T('محتاج مساعدة في طلبك؟', 'Need help with your order?') + '</p><a class="p" href="tel:' + num + '" dir="ltr">' + num + '</a><a class="s" href="index.html#contact">' + T('تواصل معنا', 'Contact us') + '</a></div><button class="b" type="button" aria-label="' + T('مساعدة من أونو', 'Help from Uno') + '" aria-expanded="false"></button>';
  document.body.appendChild(w);
  var b = w.querySelector('.b');
  b.onclick = function () { var on = w.classList.toggle('on'); b.setAttribute('aria-expanded', on ? 'true' : 'false'); };
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && w.classList.contains('on')) { w.classList.remove('on'); b.focus(); } });
})();
