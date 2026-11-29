/* admin2-tips: a fixed Uno robot button with one short tip for the section that is open.
   Reads the active section from #nav .ni.on (data-m). Does not touch #ttl, .sbf or any admin code.
   Tips are guidance only: no numbers, no data. Unknown sections get a generic tip. */
(function () {
  'use strict';
  var T = {
    emp: ["الموظفون: حدّث بيانات الموظف قبل ما تعدّل صلاحياته، وأوقف الحساب بدل المسح.", "Employees: update the employee record before changing access, and suspend instead of deleting."],
    ppl: ["ربط حسابات العملاء: اربط حساب العميل بحسابه على البوابة عشان يشوف مستنداته.", "Customer portal links: link a customer to their portal account so they can see their documents."],
    prs: ["إعدادات الطباعة: اختار الطابعة والمقاس، وجرّب طباعة قبل الاعتماد.", "Print settings: choose the printer and size and test a print before relying on it."],
    bcl: ["ملصقات الباركود: اختار الأصناف والمقاس، واطبع ملصق واحد للتجربة الأول.", "Barcode labels: pick items and size and print one label as a test first."],
    lbl: ["ملصقات ميزان الباركود: اطبع ملصق تجريبي وجرّبه على الميزان.", "Scale labels: print a test label and try it on the scale."],
    cur: ["العملات: اتأكد إن العملة الأساسية صح قبل أي حركة.", "Currencies: make sure the base currency is correct before any transaction."],
    exb: ["المصروفات حسب النوع: لو نوع كبير بشكل مش مفهوم، افتح المصروفات وراجعها.", "Expenses by category: if a category looks unusually large, open the expenses and check them."],
    rem: ["تذكيرات الدفع: اختار نص مهذب وتوقيت مناسب قبل ما تفعّل التذكير.", "Payment reminders: choose polite wording and a fitting time before you turn a reminder on."],
    rec: ["فواتير دورية: حدد التكرار وتاريخ البداية وراجع العميل قبل التفعيل.", "Recurring invoices: set the repeat and start date and check the customer before activating."],
    chq: ["الشيكات: تابع تاريخ الاستحقاق وحالة كل شيك.", "Cheques: follow each cheque's due date and status."],
    pl: ["قوائم الأسعار: اربط القائمة بالعملاء المعنيين وراجع الأسعار قبل التفعيل.", "Price lists: link the list to the customers concerned and review prices before activating."],
    rcf: ["ذيل الإيصال: نص قصير بيظهر في آخر كل إيصال. اطبع نسخة تجريبية للتأكد.", "Receipt footer: a short text at the end of every receipt. Print a test to check it."],
    loy: ["نقاط الولاء: القواعد بتتحدد مرة واحدة، وأي تغيير بيأثر على النقاط الجاية بس.", "Loyalty points: set the rules once. A change affects future points only."],
    stmt: ["كشوف حساب العملاء: اختار العميل والفترة، وراجع الكشف قبل ما ترسله.", "Customer statements: pick the customer and period and review the statement before sending."],
    trs: ["الخزائن: سجّل كل حركة داخلة وخارجة، وراجع الرصيد مع العدّ الفعلي.", "Treasuries: record every movement in and out and compare the balance with a physical count."],
    acc_tb: ["ميزان المراجعة: لو مش متوازن، راجع القيود الأخيرة الأول.", "Trial balance: if it does not balance, check the latest entries first."],
    acc_gl: ["دفتر الأستاذ: اختار الحساب والفترة، وافتح القيد الأصلي لو محتاج تتأكد.", "General ledger: pick the account and period, and open the source entry to check."],
    acc_jrn: ["القيود اليومية: كل قيد لازم يكون متوازن ومعاه وصف واضح.", "Journal: every entry must balance and carry a clear description."],
    acc_chart: ["دليل الحسابات: ماتحذفش حساب عليه حركة. أوقفه بدل ما تمسحه.", "Chart of accounts: do not delete an account with entries. Deactivate it instead."],
    sw: ["الخيارات المدفوعة: اقرأ وصف كل خيار قبل ما تفعّله.", "Paid options: read each option's description before turning it on."],
    trf: ["الزيارات: الأرقام هنا من الموقع نفسه. اختار الفترة وقارن بالفترة اللي قبلها.", "Traffic: the figures come from the website itself. Pick a period and compare with the one before."],
    an_br: ["مقارنة الفروع: استخدم نفس الفترة لكل الفروع.", "Branch comparison: use the same period for every branch."],
    an_iv: ["تحليل المخزون: ركّز على الأصناف الراكدة والناقصة.", "Inventory analytics: focus on slow and missing items."],
    an_pc: ["نقطة البيع والنقدية: قارن الكاش المسجل بالعدّ الفعلي في آخر الوردية.", "POS and cash: compare the recorded cash with the actual count at shift end."],
    an_sl: ["تحليل المبيعات: اختار الفترة والفرع الأول عشان المقارنة تبقى عادلة.", "Sales analytics: pick the period and branch first so the comparison is fair."],
    an_ov: ["نظرة عامة: ابدأ من هنا وبعدين ادخل على التفاصيل في القسم اللي يهمك.", "Overview: start here, then go into the section you care about."],
    cin: ["المخزون: الصنف تحت حد الطلب محتاج أمر شراء. الحد بيتحدد من الإعدادات.", "Inventory: an item below its reorder level needs a purchase order. The level is set in settings."],
    tax: ["الضريبة والفاتورة الإلكترونية: القيم بتيجي من الإعدادات المعتمدة. راجع حالة كل فاتورة.", "Tax and e-invoice: values come from the approved settings. Check the status of each invoice."],
    pay: ["المدفوعات والمالية: سجّل كل دفعة وربطها بالفاتورة اللي تخصها.", "Payments and finance: record each payment and link it to its invoice."],
    ins: ["التحليلات والمتابعة: استخدمها تعرف إيه اللي محتاج متابعة، وبعدين افتح القسم المعني.", "Insights and follow-up: use it to see what needs attention, then open the section concerned."],
    inst: ["التقسيط: اختار خطة العميل، وراجع مواعيد الأقساط قبل التأكيد.", "Installments: choose the customer's plan and check the due dates before confirming."],
    cpa: ["العملاء والموردون: ابحث قبل ما تضيف، عشان ماتتكررش الأسماء.", "Partners: search before you add, so names are not duplicated."],
    cun: ["وحدات القياس: عرّف الوحدة مرة واحدة واستخدمها في كل الأصناف.", "Units: define a unit once and use it for all items."],
    cbr: ["الفروع والمخازن: كل فرع أو مخزن ليه اسم واضح، والمخزون بيتتبع بيه.", "Branches and warehouses: give each a clear name, since stock is tracked by it."],
    cdoc: ["الإيصالات والفواتير: راجع الترقيم والشكل قبل ما تطبع أول مستند.", "Receipts and invoices: check the numbering and layout before you print the first document."],
    cco: ["بيانات الشركة: الاسم والعنوان هنا بيظهروا على المستندات. خليهم صح.", "Company: the name and address appear on documents. Keep them correct."],
    cset: ["إعدادات النظام: التغيير هنا بيأثر على كل الفروع. راجع قبل الحفظ.", "System settings: a change here affects every branch. Review before saving."],
    aud: ["سجل التدقيق: بيوضح التغييرات الحساسة. استخدمه للمراجعة، مش للتعديل.", "Audit trail: it shows sensitive changes. Use it to review, not to edit."],
    bk: ["نسخة احتياطية: خد نسخة قبل أي تغيير كبير، وخزّنها في مكان آمن.", "Backup: take a copy before any big change and keep it somewhere safe."],
    rmx: ["مصفوفة الأدوار: شوف كل دور يقدر يعمل إيه. اديه أقل صلاحية ممكنة.", "Role matrix: see what each role can do. Give the least access that works."],
    ads2: ["أماكن الإعلانات: دي المواضع اللي بتظهر فيها الإعلانات. الاسم الواضح بيسهّل الاختيار.", "Ad slots: the places where ads appear. A clear name makes choosing easier."],
    ads: ["الإعلانات: اربط كل إعلان بمكان وتاريخ، وراجع الصورة قبل التفعيل.", "Ads: link each ad to a slot and dates and check the image before you activate it."],
    ptn: ["البراندات والشركاء: اللوجو هنا بيظهر على الموقع. استخدم صورة واضحة.", "Brands and partners: logos here show on the website. Use a clear image."],
    ret: ["طلبات الاسترجاع: ابدأ بالأقدم، وسجّل قرارك عشان العميل يتبلّغ.", "Returns: start with the oldest and record your decision so the customer is told."],
    sset: ["إعدادات المتجر: غيّر حاجة واحدة في المرة وراجع الموقع بعدها.", "Store settings: change one thing at a time and check the website afterwards."],
    pol: ["سياسات المتجر: اكتب الصياغة اللي بتلتزم بيها فعلا، لأن العميل بيقراها.", "Policies: write only what you will honour, because customers read it."],
    promo: ["العروض: حدد بداية العرض ونهايته، وراجع المنتجات المشمولة.", "Promotions: set the start and end and check which products are included."],
    cpn: ["كوبونات الخصم: حدد مدة الكوبون وشروطه، وجرّبه قبل ما تعلنه.", "Coupons: set the dates and conditions and test the coupon before you announce it."],
    paym: ["طرق الدفع: فعّل الطرق اللي بتقبلها فعلا، وراجع بياناتها قبل الحفظ.", "Payment methods: turn on only the methods you really accept and check their details before saving."],
    ship: ["أسعار الشحن: حدد السعر لكل منطقة، وراجعه قبل ما تفعّله.", "Shipping rates: set a price per area and review it before you turn it on."],
    attr: ["مواصفات المنتجات: استخدم نفس الاسم لنفس المواصفة في كل المنتجات، عشان الفلترة تشتغل.", "Attributes: use the same name for the same spec across products so filters work."],
    vari: ["خيارات المنتجات: زي المقاس واللون. كل خيار يتربط بمنتج قبل ما يظهر للعميل.", "Variants: such as size and colour. Link each option to a product before customers see it."],
    rv: ["التقييمات: راجع التقييم الجديد قبل نشره، وردّ على الشكاوى بأدب.", "Reviews: check a new review before it is published and answer complaints politely."],
    cat: ["التصنيفات: رتّب التصنيفات بحيث العميل يوصل للمنتج في خطوتين.", "Categories: arrange them so a customer reaches a product in two steps."],
    dash: ['اللوحة بتلخّص الشغل كله. لو رقم ظاهر صفر، يبقى مفيش بيانات مسجّلة لسه، مش عطل.', 'The dashboard sums up the work. A zero means nothing is recorded yet, not a fault.'],
    pos: ['شاشة الكاشير: راجع الوردية المفتوحة قبل أي بيع، وراجع الجرد في آخر اليوم.', 'POS: check the open shift before any sale and review the count at day end.'],
    sal: ['المبيعات: افلتر بالفرع أو بالفترة الأول، وبعدين افتح الفاتورة اللي محتاجها.', 'Sales: filter by branch or period first, then open the invoice you need.'],
    inv: ["تصميمات الفاتورة: عدّل الشكل وبعدين اطبع نسخة تجريبية قبل ما تعتمده.", "Invoice designs: edit the layout and print a test copy before you use it."],
    pur: ['المشتريات: اربط كل أمر شراء بمورّد، وراجع الاستلام قبل ما تقفله.', 'Purchases: link every order to a supplier and check the receipt before you close it.'],
    sup: ["الدعم المباشر: رد على المحادثة المفتوحة الأول، وسلّمها لزميلك لو مش من تخصصك.", "Live support: answer open chats first and hand over to a colleague if it is not your area."],
    req: ['الطلبات: رد على الطلب الجديد وحدد المسؤول عنه، ومتسيبوش من غير صاحب.', 'Requests: reply to new requests and assign an owner so none is left unowned.'],
    inbox: ['صندوق الوارد: الرسائل الجديدة فوق. افتح الرسالة وردّ منها مباشرة.', 'Inbox: new messages come first. Open one and reply right from it.'],
    prod: ['المنتجات: كل منتج محتاج اسم وسعر وصورة. الناقص بيظهر للعميل ناقص.', 'Products: each product needs a name, price and image. Gaps show to customers as gaps.'],
    ord: ['الأوردرات: غيّر الحالة خطوة بخطوة، والعميل بيشوف التغيير.', 'Orders: move the status step by step and the customer sees each change.'],
    content: ['المحتوى: اللي بتنشره هنا بيظهر على الموقع. راجعه قبل الحفظ.', 'Content: what you publish here shows on the website. Review it before saving.'],
    kb: ['قاعدة المعرفة: الإجابات الجديدة بتبدأ مسودة، وبتظهر للعملاء بعد موافقة الموظف.', 'Knowledge base: new answers start as drafts and reach customers after staff approve them.'],
    team: ["فريق القيادة: الاسم والمنصب هنا بيظهروا على الموقع. راجعهم قبل الحفظ.", "Leadership team: names and titles here show on the website. Review them before saving."],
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
