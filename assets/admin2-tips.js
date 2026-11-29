/* admin2-tips: a fixed Uno robot button with one short tip for the section that is open.
   Reads the active section from #nav .ni.on (data-m). Does not touch #ttl, .sbf or any admin code.
   Tips are guidance only: no numbers, no data. Unknown sections get a generic tip. */
(function () {
  'use strict';
  var T = {
    dash: ['اللوحة بتلخّص الشغل كله. لو رقم ظاهر صفر، يبقى مفيش بيانات مسجّلة لسه، مش عطل.', 'The dashboard sums up the work. A zero means nothing is recorded yet, not a fault.'],
    pos: ['شاشة الكاشير: راجع الوردية المفتوحة قبل أي بيع، وراجع الجرد في آخر اليوم.', 'POS: check the open shift before any sale and review the count at day end.'],
    sal: ['المبيعات: افلتر بالفرع أو بالفترة الأول، وبعدين افتح الفاتورة اللي محتاجها.', 'Sales: filter by branch or period first, then open the invoice you need.'],
    inv: ['المخزون: أي صنف تحت حد الطلب محتاج أمر شراء. الحد بتحدده من الإعدادات.', 'Inventory: an item below its reorder level needs a purchase order. You set the level in settings.'],
    pur: ['المشتريات: اربط كل أمر شراء بمورّد، وراجع الاستلام قبل ما تقفله.', 'Purchases: link every order to a supplier and check the receipt before you close it.'],
    sup: ['الموردين: خلّي بيانات التواصل محدّثة، عشان أوامر الشراء توصل لصاحبها.', 'Suppliers: keep contact details current so purchase orders reach the right person.'],
    req: ['الطلبات: رد على الطلب الجديد وحدد المسؤول عنه، ومتسيبوش من غير صاحب.', 'Requests: reply to new requests and assign an owner so none is left unowned.'],
    inbox: ['صندوق الوارد: الرسائل الجديدة فوق. افتح الرسالة وردّ منها مباشرة.', 'Inbox: new messages come first. Open one and reply right from it.'],
    prod: ['المنتجات: كل منتج محتاج اسم وسعر وصورة. الناقص بيظهر للعميل ناقص.', 'Products: each product needs a name, price and image. Gaps show to customers as gaps.'],
    ord: ['الأوردرات: غيّر الحالة خطوة بخطوة، والعميل بيشوف التغيير.', 'Orders: move the status step by step and the customer sees each change.'],
    content: ['المحتوى: اللي بتنشره هنا بيظهر على الموقع. راجعه قبل الحفظ.', 'Content: what you publish here shows on the website. Review it before saving.'],
    kb: ['قاعدة المعرفة: الإجابات الجديدة بتبدأ مسودة، وبتظهر للعملاء بعد موافقة الموظف.', 'Knowledge base: new answers start as drafts and reach customers after staff approve them.'],
    team: ['الفريق: حدّث الأدوار قبل ما تضيف حد جديد، وحدد له صلاحية أقل ما يلزم.', 'Team: review roles before adding someone and give the least access they need.'],
    users: ['المستخدمين: أي حساب مش مستخدم أوقفه بدل ما تمسحه، عشان السجل يفضل كامل.', 'Users: suspend an unused account instead of deleting it so the history stays whole.'],
    log: ['السجل: بيسجل مين عمل إيه ومتى. استخدمه لمراجعة أي تغيير غريب.', 'Log: it records who did what and when. Use it to check any odd change.']
  };
  var G = ['افتح القسم من القائمة. لو احتجت مساعدة في أي خطوة، اضغط عليّ.', 'Pick a section from the menu. Tap me for help with any step.'];
  var L = { ar: { hi: 'مساعد أونو', close: 'إغلاق', ask: 'نصيحة للقسم ده', demo: 'نصيحة عامة، مش بيانات حقيقية.' },
            en: { hi: 'Uno assistant', close: 'Close', ask: 'Tip for this section', demo: 'General guidance, not live data.' } };
  var IMG = 'assets/robot-uno-3d.webp';
  function lang() { return document.documentElement.getAttribute('lang') === 'en' ? 'en' : 'ar'; }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function cur() { var n = document.querySelector('#nav .ni.on'); return n ? (n.getAttribute('data-m') || '') : ''; }
  function seen(k) { try { return sessionStorage.getItem('u2t_' + k) === '1'; } catch (e) { return false; } }
  function mark(k) { try { sessionStorage.setItem('u2t_' + k, '1'); } catch (e) {} }

  var fab, pop, hp, hs, dot, key = '';
  function build() {
    fab = el('button', 'u2t-fab'); fab.type = 'button'; fab.setAttribute('aria-expanded', 'false');
    var img = el('img'); img.src = IMG; img.alt = ''; img.width = 44; img.height = 44; fab.appendChild(img);
    dot = el('span', 'u2t-dot'); fab.appendChild(dot);
    pop = el('div', 'u2t-pop'); pop.hidden = true; pop.setAttribute('role', 'dialog');
    var h = el('div', 'u2t-h'); hs = el('b', '', ''); var x = el('button', 'u2t-x', '\u00d7'); x.type = 'button';
    h.appendChild(hs); h.appendChild(x);
    hp = el('p', 'u2t-p'); var s = el('span', 'u2t-s');
    pop.appendChild(h); pop.appendChild(hp); pop.appendChild(s);
    document.body.appendChild(pop); document.body.appendChild(fab);
    function open(v) { pop.hidden = !v; fab.setAttribute('aria-expanded', v ? 'true' : 'false'); if (v) { dot.style.display = 'none'; mark(key || '_'); } }
    fab.addEventListener('click', function () { open(pop.hidden); });
    x.addEventListener('click', function () { open(false); fab.focus(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !pop.hidden) open(false); });
    pop._s = s; pop._x = x;
  }
  function paint() {
    var k = cur(), t = T[k] || G, l = lang(), i = l === 'en' ? 1 : 0;
    pop.dir = l === 'en' ? 'ltr' : 'rtl'; key = k; hp.textContent = t[i]; hs.textContent = L[l].hi;
    pop._s.textContent = L[l].demo; pop._x.setAttribute('aria-label', L[l].close);
    fab.setAttribute('aria-label', L[l].ask);
    dot.style.display = seen(k || '_') ? 'none' : '';
  }
  function init() {
    build(); paint();
    var nav = document.getElementById('nav');
    if (nav) new MutationObserver(function () { var k = cur(); if (k !== key) paint(); }).observe(nav, { attributes: true, subtree: true, childList: true, attributeFilter: ['class'] });
    new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    document.addEventListener('uno-lang', paint);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
