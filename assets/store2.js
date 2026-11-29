/* store2 v2: storefront prototype. Demo data only (?demo=1). No network, no eval, nothing is sent.
   Demo state (cart, favorites, compare) lives in sessionStorage only in demo mode. */
(function () {
  'use strict';
  var demo = /[?&]demo=1\b/.test(location.search), page = document.body.getAttribute('data-page'), root = document.getElementById('s2');
  function rd(k, s) { try { return (s ? sessionStorage : localStorage).getItem(k); } catch (e) { return null; } }
  function wr(k, v, s) { try { (s ? sessionStorage : localStorage).setItem(k, v); } catch (e) {} }
  var lang = rd('uno-lang') === 'en' ? 'en' : 'ar', theme = rd('uno-theme') === 'dark' ? 'dark' : 'light';
  function L(a, e) { return lang === 'en' ? e : a; }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var S = { favs: {}, cart: demo && page === 'cart' ? [{ i: 1, q: 1 }, { i: 2, q: 2 }] : [], cmp: [] };
  if (demo) { try { var sv = JSON.parse(rd('s2d', 1) || 'null'); if (sv) S = sv; } catch (e) {} if (!S.cart.length && (page === 'cart' || page === 'checkout')) S.cart = [{ i: 1, q: 1 }, { i: 2, q: 2 }]; }
  function save() { if (demo) wr('s2d', JSON.stringify(S), 1); }
  var U = { sort: 0, cat: 0, view: 'grid', color: 0, ver: 0, qty: 1, tab: 0, gal: 0, step: 0, hero: 0, panel: '', qv: 0, tip: false, zoom: false, bundle: [1, 1, 1], f: { stock: false, brands: [], rating: 0 }, ship: 0, pay: 0 };
  var P = { ar: 'منتج تجريبي ', en: 'Demo product ' };
  function nm(i) { return L(P.ar, P.en) + i; }
  var ST = [['ok', 'متوفر', 'In stock'], ['low', 'كمية محدودة', 'Low stock'], ['ok', 'متوفر', 'In stock'], ['out', 'نفد', 'Out of stock']];
  var BG = [['new', 'جديد', 'New'], ['sale', 'عرض', 'Offer'], ['hot', 'الأكثر طلبا', 'Popular'], ['', '', '']];
  var CATS = [[['راوترات', 'Routers'], [['راوتر منزلي', 'Home router'], ['راوتر مكتبي', 'Office router'], ['موسع شبكة', 'Range extender']]], [['كاميرات', 'Cameras'], [['كاميرا داخلية', 'Indoor camera'], ['كاميرا خارجية', 'Outdoor camera'], ['أنظمة تسجيل', 'Recorders']]], [['شبكات', 'Networking'], [['سويتشات', 'Switches'], ['كابلات', 'Cables'], ['وصلات', 'Connectors']]], [['إكسسوارات', 'Accessories'], [['حوامل', 'Mounts'], ['شواحن', 'Chargers'], ['حافظات', 'Cases']]]];
  var I = {
    home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>', store: '<path d="M4 7h16l-1 4H5zM5 11v9h14v-9M9 20v-5h6v5"/>', fav: '<path d="M12 20s-7-4.5-7-10a4 4 0 017-2.5A4 4 0 0119 10c0 5.5-7 10-7 10z"/>',
    cart: '<path d="M3 4h2l2.5 11h10L20 7H6.5M9 20h.01M17 20h.01"/>', acc: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>', moon: '<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>', box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', cmp: '<path d="M8 3L4 7l4 4M4 7h12M16 21l4-4-4-4M20 17H8"/>', menu: '<path d="M4 6h16M4 12h16M4 18h16"/>', flt: '<path d="M4 5h16M7 12h10M10 19h4"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>', list: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>', chk: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6L12 16.8 6.6 19.6l1.1-6L3.2 9.4l6.1-.8z"/>', truck: '<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19h.01M17 19h.01"/>', shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>', undo: '<path d="M9 7L4 12l5 5M4 12h11a5 5 0 010 10"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', plus: '<path d="M12 5v14M5 12h14"/>', bolt: '<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>'
  };
  function ic(n, c) { return '<svg viewBox="0 0 24 24" aria-hidden="true"' + (c ? ' class="' + c + '"' : '') + '>' + I[n] + '</svg>'; }
  function money() { return '<span class="num">—</span> <small>' + L('ج.م', 'EGP') + '</small>'; }
  function href(p) { return 'store2-' + p + '.html' + (demo ? '?demo=1' : ''); }
  function cnt() { return S.cart.reduce(function (a, c) { return a + c.q; }, 0); }
  function fc() { return Object.keys(S.favs).filter(function (k) { return S.favs[k]; }).length; }
  function img(c) { return '<div class="im ' + (c || '') + '" aria-hidden="true">' + ic('box') + '</div>'; }
  function stars() { return '<span class="stars" role="img" aria-label="' + L('التقييم تجريبي', 'Demo rating') + '">' + [1, 2, 3, 4, 5].map(function (n) { return ic('star', n < 5 ? 'on' : ''); }).join('') + '<small class="num">(—)</small></span>'; }
  function empty(a, b, c) { return '<div class="empty"><img src="assets/robot-uno-3d.webp" alt=""><b>' + esc(a) + '</b><span>' + esc(b) + '</span>' + (c || '') + '</div>'; }
  function dtag() { return demo ? ' <span class="demo">' + L('بيانات تجريبية', 'Demo data') + '</span>' : ''; }
  function head() {
    return '<header class="hd"><div class="wrap"><button class="ib" data-a="panel" data-v="mega" aria-label="' + L('الأقسام', 'Categories') + '" aria-expanded="' + (U.panel === 'mega') + '">' + ic('menu') + '</button>' +
      '<a class="logo" href="' + href('home') + '"><img src="assets/logo-circle.png" alt="" width="36" height="36"><span>' + L('أونو للخدمات التكنولوجية', 'Uno Technology Services') + '</span></a>' +
      '<button class="sr" data-a="panel" data-v="filter">' + ic('search') + '<span>' + L('بحث', 'Search') + '</span></button>' +
      '<button class="ib" data-a="lang" aria-label="' + L('English', 'العربية') + '"><span class="num" style="font-weight:800;font-size:13px">' + L('EN', 'ع') + '</span></button>' +
      '<button class="ib" data-a="theme" aria-label="Theme">' + ic('moon') + '</button>' +
      '<a class="ib only-d" href="' + href('favorites') + '" aria-label="' + L('المفضلة', 'Favorites') + '">' + ic('fav') + '<span class="bd num"' + (fc() ? '' : ' hidden') + '>' + fc() + '</span></a>' +
      '<a class="ib only-d" href="' + href('cart') + '" aria-label="' + L('السلة', 'Cart') + '">' + ic('cart') + '<span class="bd num"' + (cnt() ? '' : ' hidden') + '>' + cnt() + '</span></a></div></header>';
  }
  function mega() {
    if (U.panel !== 'mega') return '';
    return '<div class="scrim" data-a="panel" data-v=""></div><section class="mega" role="dialog" aria-label="' + L('الأقسام', 'Categories') + '"><div class="mh"><b>' + L('الأقسام', 'Categories') + '</b><button class="ib" data-a="panel" data-v="" aria-label="' + L('إغلاق', 'Close') + '">' + ic('x') + '</button></div><div class="mg">' +
      CATS.map(function (c, ci) { return '<div class="mc"><a class="mt" href="' + href('listing') + '">' + ic('box') + esc(L(c[0][0], c[0][1])) + '</a>' + c[1].map(function (s) { return '<a href="' + href('listing') + '">' + esc(L(s[0], s[1])) + '</a>'; }).join('') + '</div>'; }).join('') +
      '<a class="promo" href="' + href('listing') + '"><span class="demo">' + L('تجريبي', 'Demo') + '</span><b>' + L('عروض الأسبوع', 'Weekly offers') + '</b><span>' + L('شكل توضيحي للقسم الترويجي.', 'Illustration of the promo tile.') + '</span></a></div></section>';
  }
  function tabbar() {
    var items = [['home', 'home', L('الرئيسية', 'Home')], ['store', 'listing', L('المتجر', 'Store')], ['fav', 'favorites', L('المفضلة', 'Favorites')], ['cart', 'cart', L('السلة', 'Cart')], ['acc', 'home', L('حسابي', 'Account')]];
    var cur = { home: 'home', listing: 'store', product: 'store', favorites: 'fav', cart: 'cart', checkout: 'cart', confirm: 'cart' }[page];
    return '<nav class="tbar" aria-label="Main">' + items.map(function (x) {
      var b = x[0] === 'cart' && cnt() ? '<span class="bd num">' + cnt() + '</span>' : (x[0] === 'fav' && fc() ? '<span class="bd num">' + fc() + '</span>' : '');
      return '<a class="tb" href="' + href(x[1]) + '"' + (x[0] === cur ? ' aria-current="page"' : '') + '>' + ic(x[0]) + b + '<span>' + esc(x[2]) + '</span></a>';
    }).join('') + '</nav>';
  }
  function bot() {
    var tip = { home: L('ابدأ من العروض أو من الأقسام. اضغط على أي منتج لتفاصيله.', 'Start with the offers or the categories. Open any product for details.'), listing: L('استخدم التصفية والمقارنة عشان توصل أسرع للمنتج المناسب.', 'Use filters and compare to reach the right product faster.'), product: L('قارن المواصفات وراجع سياسة الاسترجاع قبل ما تشتري.', 'Compare specs and check the returns policy before you buy.'), favorites: L('المفضلة بتفضل معاك لحد ما تشيلها.', 'Favorites stay until you remove them.'), cart: L('راجع الكمية وكود الخصم قبل إتمام الطلب.', 'Check quantity and coupon before checkout.'), checkout: L('راجع العنوان وطريقة الشحن قبل التأكيد.', 'Check the address and shipping before you confirm.'), confirm: L('احتفظ برقم الطلب لتتبعه.', 'Keep the order number to track it.') }[page];
    return '<button class="bot" data-a="tip" style="background-image:url(assets/robot-uno-3d.webp)" aria-label="' + L('نصيحة', 'Tip') + '"></button><div class="tip" role="status"' + (U.tip ? '' : ' hidden') + '>' + esc(tip) + '</div>';
  }
  function foot() { return '<div class="foot"><img src="assets/logo-uno-technology.png" alt="Uno Technology Services"></div>'; }
  function card(i, o) {
    o = o || {}; var b = BG[i % 4], s = ST[i % 4], inc = S.cmp.indexOf(i) > -1;
    return '<article class="card ' + (o.list ? 'is-list' : '') + '"><div class="ci-top"><a href="' + href('product') + '" aria-label="' + esc(nm(i)) + '">' + img() + '</a>' +
      (b[0] ? '<span class="bg ' + b[0] + '">' + L(b[1], b[2]) + '</span>' : '') + '<span class="demo tag">' + L('تجريبي', 'Demo') + '</span>' +
      '<div class="acts"><button class="fv" data-a="fav" data-i="' + i + '" aria-pressed="' + !!S.favs[i] + '" aria-label="' + L('المفضلة', 'Favorites') + '">' + ic('fav') + '</button>' +
      '<button class="fv" data-a="qv" data-i="' + i + '" aria-label="' + L('نظرة سريعة', 'Quick view') + '">' + ic('eye') + '</button>' +
      '<button class="fv" data-a="cmp" data-i="' + i + '" aria-pressed="' + inc + '" aria-label="' + L('مقارنة', 'Compare') + '">' + ic('cmp') + '</button></div></div>' +
      '<div class="cb"><span class="br">' + L('ماركة تجريبية', 'Demo brand') + '</span><a href="' + href('product') + '">' + esc(nm(i)) + '</a>' + stars() +
      '<span class="stk ' + s[0] + '">' + L(s[1], s[2]) + '</span><div class="pr">' + money() + '</div>' +
      '<button class="add" data-a="add" data-i="' + i + '"' + (s[0] === 'out' ? ' disabled' : '') + '>' + L('أضف للسلة', 'Add to cart') + '</button></div></article>';
  }
  function row(title, ids, sub) { return '<section class="sec"><div class="sh"><h2>' + esc(title) + '</h2><a href="' + href('listing') + '">' + L('عرض الكل', 'View all') + '</a></div><div class="hs">' + ids.map(function (i) { return card(i); }).join('') + '</div></section>'; }
  /* ---------- pages ---------- */
  function home() {
    if (!demo) return '<div class="wrap"><div class="ph"><h1>' + L('المتجر', 'Store') + '</h1></div>' + empty(L('لا توجد منتجات بعد', 'No products yet'), L('هتظهر العروض والأقسام والمنتجات هنا من إعدادات المتجر.', 'Offers, categories and products show here from the store settings.')) + foot() + '</div>';
    var sl = [[L('عرض تجريبي واحد', 'Demo offer one'), L('نص ترويجي توضيحي للشكل فقط', 'Illustrative promo text for layout only')], [L('وصل حديثا', 'New arrivals'), L('مساحة لحملة جديدة', 'Space for a new campaign')], [L('تحكم من لوحة الإدارة', 'Managed from admin'), L('الصورة والنص والرابط بيتغيروا من الإعدادات', 'Image, text and link change from settings')]];
    var hero = '<section class="hero" aria-roledescription="carousel"><div class="hs-track">' + sl.map(function (s, k) { return '<div class="slide sl' + k + '"><div class="hud"></div><div class="st"><span class="demo">' + L('بيانات تجريبية', 'Demo data') + '</span><h1>' + esc(s[0]) + '</h1><p>' + esc(s[1]) + '</p><a class="add cta" href="' + href('listing') + '">' + L('تسوق الآن', 'Shop now') + '</a></div><img class="rb" src="assets/robot-uno-3d.webp" alt=""></div>'; }).join('') + '</div><div class="dots">' + sl.map(function (s, k) { return '<button data-a="hero" data-i="' + k + '" aria-label="' + (k + 1) + '" aria-pressed="' + (k === U.hero) + '"></button>'; }).join('') + '</div></section>';
    var cats = '<section class="sec"><div class="sh"><h2>' + L('تسوق حسب القسم', 'Shop by category') + '</h2></div><div class="ct">' + CATS.map(function (c) { return '<a class="cat" href="' + href('listing') + '">' + ic('box') + '<b>' + esc(L(c[0][0], c[0][1])) + '</b></a>'; }).join('') + '</div></section>';
    var offers = '<section class="sec"><div class="sh"><h2>' + ic('bolt', 'in') + L('عروض محدودة', 'Limited offers') + '</h2><span class="cd num" aria-label="' + L('العد التنازلي تجريبي', 'Demo countdown') + '">--:--:--</span></div><div class="hs">' + [2, 6, 3, 7].map(function (i) { return card(i); }).join('') + '</div></section>';
    var tr = '<div class="trust3">' + [['truck', L('توصيل', 'Delivery'), L('حسب أسعار الشحن', 'Per shipping rates')], ['undo', L('استرجاع', 'Returns'), L('حسب سياسة المتجر', 'Per store policy')], ['shield', L('ضمان', 'Warranty'), L('حسب بيانات المنتج', 'Per product data')]].map(function (x) { return '<div>' + ic(x[0]) + '<b>' + x[1] + '</b><span>' + x[2] + '</span></div>'; }).join('') + '</div>';
    return '<div class="wrap">' + hero + cats + offers + tr + row(L('الأكثر طلبا', 'Most popular'), [1, 3, 5, 8]) + row(L('وصل حديثا', 'New arrivals'), [4, 5, 6, 7]) +
      '<section class="sec"><div class="sh"><h2>' + L('الماركات', 'Brands') + '</h2></div><div class="brands">' + [1, 2, 3, 4, 5, 6].map(function (k) { return '<span class="brand"><span class="num">B-' + k + '</span></span>'; }).join('') + '</div></section>' + foot() + '</div>';
  }
  function listing() {
    var h = '<div class="wrap"><div class="ph"><div><div class="crumb">' + L('الرئيسية', 'Home') + ' / ' + L('المتجر', 'Store') + '</div><h1>' + L('المتجر', 'Store') + dtag() + '</h1></div></div>';
    if (!demo) return h + empty(L('لا توجد منتجات بعد', 'No products yet'), L('هتظهر المنتجات هنا من إعدادات المتجر. الأسعار والتقييمات بتيجي من البيانات الفعلية.', 'Products show here from the store settings. Prices and ratings come from live data.')) + foot() + '</div>';
    var cs = [L('الكل', 'All')].concat(CATS.map(function (c) { return L(c[0][0], c[0][1]); }));
    h += '<div class="chips">' + cs.map(function (c, i) { return '<button class="chip" data-a="cat" data-i="' + i + '" aria-pressed="' + (i === U.cat) + '">' + esc(c) + '</button>'; }).join('') + '</div>';
    var act = []; if (U.f.stock) act.push(L('المتوفر فقط', 'In stock only')); if (U.f.rating) act.push(L('تقييم 4 فأكثر', 'Rated 4 and up')); U.f.brands.forEach(function (b) { act.push(L('ماركة ', 'Brand ') + b); });
    h += '<div class="tool"><button class="ghost" data-a="panel" data-v="filter">' + ic('flt') + L('تصفية', 'Filter') + (act.length ? ' <span class="bd2 num">' + act.length + '</span>' : '') + '</button>' +
      '<select class="sel" data-a="sort" aria-label="' + L('الترتيب', 'Sort') + '">' + [L('الأحدث', 'Newest'), L('الأقل سعرا', 'Lowest price'), L('الأعلى تقييما', 'Top rated')].map(function (s, i) { return '<option value="' + i + '"' + (i === U.sort ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select>' +
      '<div class="vt"><button class="ib sm" data-a="view" data-v="grid" aria-pressed="' + (U.view === 'grid') + '" aria-label="Grid">' + ic('grid') + '</button><button class="ib sm" data-a="view" data-v="list" aria-pressed="' + (U.view === 'list') + '" aria-label="List">' + ic('list') + '</button></div></div>';
    if (act.length) h += '<div class="chips act">' + act.map(function (a) { return '<span class="chip on">' + esc(a) + '</span>'; }).join('') + '<button class="chip" data-a="reset">' + L('مسح التصفية', 'Clear filters') + '</button></div>';
    var ids = [1, 2, 3, 4, 5, 6, 7, 8].filter(function (i) { return !U.f.stock || ST[i % 4][0] !== 'out'; });
    return h + '<div class="bar"><span><span class="num">' + ids.length + '</span> ' + L('منتجات', 'products') + '</span></div><div class="grid ' + (U.view === 'list' ? 'as-list' : '') + '">' + ids.map(function (i) { return card(i, { list: U.view === 'list' }); }).join('') + '</div>' + foot() + '</div>';
  }
  function product() {
    var h = '<div class="wrap"><div class="ph"><div class="crumb">' + L('الرئيسية', 'Home') + ' / ' + L('المتجر', 'Store') + ' / ' + esc(nm(1)) + '</div>' + dtag() + '</div>';
    if (!demo) return h + empty(L('المنتج غير متاح', 'Product not available'), L('افتح منتج من المتجر عشان تشوف تفاصيله.', 'Open a product from the store to see its details.')) + foot() + '</div>';
    var th = [0, 1, 2, 3].map(function (i) { return '<button data-a="gal" data-i="' + i + '" aria-pressed="' + (i === U.gal) + '" aria-label="' + (i + 1) + '">' + ic('box') + '</button>'; }).join('');
    var opt = function (arr, key) { return arr.map(function (c, i) { return '<button class="opt" data-a="' + key + '" data-i="' + i + '" aria-pressed="' + (i === U[key]) + '">' + esc(c) + '</button>'; }).join(''); };
    var tabs = [L('الوصف', 'Description'), L('المواصفات', 'Specs'), L('التقييمات', 'Reviews')].map(function (c, i) { return '<button role="tab" data-a="tab" data-i="' + i + '" aria-selected="' + (i === U.tab) + '">' + esc(c) + '</button>'; }).join('');
    var rows = [L('المعالج', 'Processor'), L('الذاكرة', 'Memory'), L('الاتصال', 'Connectivity'), L('الأبعاد', 'Dimensions'), L('الضمان', 'Warranty')];
    var spec = '<table class="spec"><tbody>' + rows.map(function (r) { return '<tr><th>' + r + '</th><td>—</td></tr>'; }).join('') + '</tbody></table><p class="note">' + L('المواصفات من خصائص المنتج في لوحة التحكم.', 'Specs come from the product attributes in the admin panel.') + '</p>';
    var tc = [function () { return '<p class="note" style="font-size:14px">' + L('الوصف الحقيقي بيتكتب من لوحة التحكم.', 'The real description is written in the admin panel.') + '</p>'; }, function () { return spec; }, function () { return '<p class="note" style="font-size:14px">' + L('التقييمات المعتمدة بتظهر هنا.', 'Approved reviews show here.') + '</p>'; }][U.tab]();
    var bs = [1, 2, 3].map(function (k, x) { return '<label class="bi"><input type="checkbox" data-a="bundle" data-i="' + x + '"' + (U.bundle[x] ? ' checked' : '') + '><span class="bth">' + ic('box') + '</span><span class="bn">' + esc(nm(k + 1)) + '</span></label>' + (x < 2 ? '<span class="pl">' + ic('plus') + '</span>' : ''); }).join('');
    var s = ST[1];
    h += '<div class="pd"><div class="gal"><button class="main" data-a="zoom" aria-label="' + L('تكبير الصورة', 'Zoom image') + '">' + ic('box') + '<span class="zh">' + ic('search') + L('اضغط للتكبير', 'Tap to zoom') + '</span></button><div class="th">' + th + '</div></div>' +
      '<div class="info"><div class="box hud-box"><div class="row"><span class="br">' + L('ماركة تجريبية', 'Demo brand') + '</span><span class="bg new">' + L('جديد', 'New') + '</span><span class="stk low">' + L(s[1], s[2]) + '</span></div>' +
      '<h1 class="pt">' + esc(nm(1)) + '</h1><div class="row">' + stars() + '<a href="#spec" data-a="tab" data-i="1" class="lnk">' + L('المواصفات', 'Specs') + '</a></div><div class="price">' + money() + '</div></div>' +
      '<div class="box"><h2>' + L('اللون', 'Color') + '</h2><div class="row">' + opt([L('أسود', 'Black'), L('أبيض', 'White'), L('رمادي', 'Gray')], 'color') + '</div><h2 style="margin-top:12px">' + L('النسخة', 'Edition') + '</h2><div class="row">' + opt([L('أساسي', 'Basic'), L('متقدم', 'Advanced')], 'ver') + '</div><h2 style="margin-top:12px">' + L('الكمية', 'Quantity') + '</h2>' +
      '<div class="qty"><button data-a="qm" aria-label="-">−</button><output>' + U.qty + '</output><button data-a="qp" aria-label="+">+</button></div></div>' +
      '<div class="buy"><div class="pr">' + money() + '</div><button class="add" data-a="addp">' + L('أضف للسلة', 'Add to cart') + '</button><button class="ghost" data-a="nop">' + L('اشتري الآن', 'Buy now') + '</button><button class="fv bare" data-a="fav" data-i="1" aria-pressed="' + !!S.favs[1] + '" aria-label="' + L('المفضلة', 'Favorites') + '">' + ic('fav') + '</button></div>' +
      '<div class="trust3 sm">' + [['truck', L('توصيل', 'Delivery'), L('حسب أسعار الشحن', 'Per shipping rates')], ['undo', L('استرجاع', 'Returns'), L('حسب سياسة المتجر', 'Per store policy')], ['shield', L('ضمان', 'Warranty'), L('حسب بيانات المنتج', 'Per product data')]].map(function (x) { return '<div>' + ic(x[0]) + '<b>' + x[1] + '</b><span>' + x[2] + '</span></div>'; }).join('') + '</div></div></div>' +
      '<section class="box" style="margin-top:16px"><h2>' + L('يشترى معه عادة', 'Frequently bought together') + '</h2><div class="bund">' + bs + '<div class="bs"><span class="br">' + L('إجمالي الحزمة', 'Bundle total') + '</span><div class="pr">' + money() + '</div><button class="add" data-a="nop">' + L('أضف الحزمة', 'Add bundle') + '</button></div></div></section>' +
      '<section class="box" id="spec" style="margin-top:16px"><div class="tabs" role="tablist">' + tabs + '</div>' + tc + '</section>' +
      row(L('منتجات مشابهة', 'Similar products'), [2, 3, 4, 5]) + '<p class="note" style="text-align:center">' + L('أزرار العرض فقط، مفيش طلب بيتبعت.', 'Display-only buttons, no order is sent.') + '</p>' + foot() + '</div>';
    return h;
  }
  function favorites() {
    var ids = Object.keys(S.favs).filter(function (k) { return S.favs[k]; }).map(Number);
    var h = '<div class="wrap"><div class="ph"><h1>' + L('المفضلة', 'Favorites') + dtag() + '</h1></div>';
    if (!ids.length) return h + empty(L('مفيش مفضلة', 'No favorites yet'), L('اضغط القلب على أي منتج وهيظهر هنا.', 'Tap the heart on any product and it shows here.'), '<a class="add cta" href="' + href('listing') + '">' + L('ابدأ التسوق', 'Start shopping') + '</a>') + foot() + '</div>';
    return h + '<div class="grid">' + ids.map(function (i) { return card(i); }).join('') + '</div>' + foot() + '</div>';
  }
  function cartItems() {
    return S.cart.map(function (c, k) { return '<div class="ci">' + img() + '<div class="mid"><a class="nl" href="' + href('product') + '">' + esc(nm(c.i)) + '</a><span class="br">' + L('ماركة تجريبية', 'Demo brand') + '</span><div class="row sp"><div class="qty"><button data-a="cm" data-k="' + k + '" aria-label="-">−</button><output>' + c.q + '</output><button data-a="cp" data-k="' + k + '" aria-label="+">+</button></div><span class="pr">' + money() + '</span></div><div><button class="rm" data-a="rm" data-k="' + k + '">' + L('حذف', 'Remove') + '</button></div></div></div>'; }).join('');
  }
  function summary(btn) {
    return '<aside class="box sum"><h2>' + L('ملخص الطلب', 'Order summary') + '</h2><div class="cp"><input placeholder="' + L('كود الخصم', 'Coupon code') + '" aria-label="' + L('كود الخصم', 'Coupon code') + '"><button class="ghost" data-a="nop">' + L('تطبيق', 'Apply') + '</button></div>' +
      [[L('المجموع', 'Subtotal'), ''], [L('الشحن', 'Shipping'), ''], [L('الإجمالي', 'Total'), 't']].map(function (x) { return '<div class="l ' + x[1] + '"><span>' + x[0] + '</span>' + money() + '</div>'; }).join('') + (btn || '') +
      '<p class="note">' + L('الأرقام تتحسب من أسعار المتجر وسياسة الشحن الفعلية، مش من المتصفح.', 'Figures are calculated from the real store prices and shipping rules, not in the browser.') + '</p></aside>';
  }
  function cartV() {
    var h = '<div class="wrap"><div class="ph"><h1>' + L('سلة المشتريات', 'Shopping cart') + dtag() + '</h1></div>';
    if (!S.cart.length) return h + empty(L('السلة فاضية', 'Your cart is empty'), L('ضيف منتجات من المتجر وهتظهر هنا.', 'Add products from the store and they show up here.'), '<a class="add cta" href="' + href('listing') + '">' + L('ابدأ التسوق', 'Start shopping') + '</a>') + foot() + '</div>';
    return h + '<div class="cartpage"><div class="cl">' + cartItems() + '</div>' + summary('<a class="add cta full" href="' + href('checkout') + '">' + L('إتمام الطلب', 'Checkout') + '</a>') + '</div>' + foot() + '</div>';
  }
  function checkout() {
    var steps = [L('العنوان', 'Address'), L('الشحن', 'Shipping'), L('الدفع', 'Payment'), L('المراجعة', 'Review')];
    var st = '<ol class="steps" aria-label="' + L('خطوات الطلب', 'Checkout steps') + '">' + steps.map(function (s, i) { return '<li class="' + (i < U.step ? 'done' : i === U.step ? 'now' : '') + '"' + (i === U.step ? ' aria-current="step"' : '') + '><span class="dot num">' + (i < U.step ? ic('chk') : i + 1) + '</span><b>' + esc(s) + '</b></li>'; }).join('') + '</ol>';
    var f = function (l, ph, w) { return '<label class="fld' + (w ? ' w' : '') + '"><span>' + l + '</span><input placeholder="' + ph + '"></label>'; };
    var body = '';
    if (U.step === 0) body = '<h2>' + L('عنوان التوصيل', 'Delivery address') + '</h2><div class="fg">' + f(L('الاسم', 'Name'), L('اسم تجريبي', 'Demo name')) + f(L('الموبايل', 'Phone'), 'XXXXXXXXXXX') + f(L('المحافظة', 'Governorate'), L('اختر', 'Select')) + f(L('المدينة', 'City'), L('اختر', 'Select')) + f(L('العنوان بالتفصيل', 'Full address'), L('عنوان تجريبي', 'Demo address'), 1) + '</div>';
    else if (U.step === 1) body = '<h2>' + L('طريقة الشحن', 'Shipping method') + '</h2><div class="rd">' + [1, 2].map(function (k, i) { return '<button class="ro" data-a="ship" data-i="' + i + '" aria-pressed="' + (U.ship === i) + '"><span class="rr"></span><span><b>' + L('طريقة شحن تجريبية ', 'Demo shipping ') + k + '</b><small>' + L('المدة والسعر من أسعار الشحن', 'Time and price from shipping rates') + '</small></span><span class="pr">' + money() + '</span></button>'; }).join('') + '</div>';
    else if (U.step === 2) body = '<h2>' + L('طريقة الدفع', 'Payment method') + '</h2><div class="rd">' + [1, 2, 3].map(function (k, i) { return '<button class="ro" data-a="pay" data-i="' + i + '" aria-pressed="' + (U.pay === i) + '"><span class="rr"></span><span><b>' + L('طريقة دفع تجريبية ', 'Demo payment ') + k + '</b><small>' + L('الطرق المفعّلة بتتحدد من الإدارة', 'Enabled methods are set by the admin') + '</small></span></button>'; }).join('') + '</div><p class="note">' + L('مفيش بيانات كارت بتتجمع في النموذج ده.', 'No card details are collected in this prototype.') + '</p>';
    else body = '<h2>' + L('مراجعة الطلب', 'Review order') + '</h2><div class="cl">' + cartItems().replace(/<button class="rm"[^>]*>[^<]*<\/button>/g, '') + '</div>';
    var nav = '<div class="sn">' + (U.step > 0 ? '<button class="ghost" data-a="back">' + L('رجوع', 'Back') + '</button>' : '<a class="ghost lk" href="' + href('cart') + '">' + L('للسلة', 'To cart') + '</a>') + (U.step < 3 ? '<button class="add" data-a="next">' + L('التالي', 'Next') + '</button>' : '<a class="add cta" href="' + href('confirm') + '">' + L('تأكيد الطلب', 'Confirm order') + '</a>') + '</div>';
    return '<div class="wrap"><div class="ph"><h1>' + L('إتمام الطلب', 'Checkout') + dtag() + '</h1></div>' + st + '<div class="cartpage"><section class="box">' + body + nav + '</section>' + summary('') + '</div>' + foot() + '</div>';
  }
  function confirmV() {
    var ts = [L('تم استلام الطلب', 'Order received'), L('قيد التجهيز', 'Preparing'), L('تم الشحن', 'Shipped'), L('تم التسليم', 'Delivered')];
    return '<div class="wrap"><div class="ok-wrap"><div class="okc" aria-hidden="true"><span class="ring"></span>' + ic('chk') + '</div><h1>' + L('تم استلام طلبك', 'Your order is received') + dtag() + '</h1>' +
      '<p class="note" style="font-size:14px">' + L('رقم الطلب', 'Order number') + ': <b class="num">ORD-DEMO</b></p><ol class="tl">' + ts.map(function (x, i) { return '<li class="' + (i === 0 ? 'now' : '') + '"><span class="dot"></span><b>' + esc(x) + '</b></li>'; }).join('') + '</ol>' +
      '<div class="row" style="justify-content:center"><a class="add cta" href="' + href('listing') + '">' + L('متابعة التسوق', 'Continue shopping') + '</a><button class="ghost" data-a="nop">' + L('تتبع الطلب', 'Track order') + '</button></div><p class="note">' + L('صفحة عرض فقط، مفيش طلب اتبعت.', 'Display page only, no order was sent.') + '</p></div>' + foot() + '</div>';
  }
  /* ---------- overlays ---------- */
  function filterSheet() {
    if (U.panel !== 'filter') return '';
    var br = [1, 2, 3].map(function (b) { return '<label class="ck"><input type="checkbox" data-a="brand" data-v="B-' + b + '"' + (U.f.brands.indexOf('B-' + b) > -1 ? ' checked' : '') + '><span>' + L('ماركة تجريبية ', 'Demo brand ') + b + '</span></label>'; }).join('');
    return '<div class="scrim" data-a="panel" data-v=""></div><section class="sheet" role="dialog" aria-label="' + L('بحث وتصفية', 'Search and filter') + '"><div class="mh"><b>' + L('بحث وتصفية', 'Search and filter') + '</b><button class="ib" data-a="panel" data-v="" aria-label="' + L('إغلاق', 'Close') + '">' + ic('x') + '</button></div>' +
      '<label class="fld"><span>' + L('بحث', 'Search') + '</span><input type="search" placeholder="' + L('ابحث بالاسم أو الماركة', 'Search by name or brand') + '"></label>' +
      '<h3>' + L('السعر', 'Price') + '</h3><div class="row"><label class="fld sm"><span>' + L('من', 'From') + '</span><input inputmode="numeric" placeholder="—"></label><label class="fld sm"><span>' + L('إلى', 'To') + '</span><input inputmode="numeric" placeholder="—"></label></div>' +
      '<h3>' + L('التوفر', 'Availability') + '</h3><label class="ck"><input type="checkbox" data-a="stock"' + (U.f.stock ? ' checked' : '') + '><span>' + L('المتوفر فقط', 'In stock only') + '</span></label>' +
      '<h3>' + L('الماركة', 'Brand') + '</h3>' + br + '<h3>' + L('التقييم', 'Rating') + '</h3><label class="ck"><input type="checkbox" data-a="rate"' + (U.f.rating ? ' checked' : '') + '><span>' + L('4 فأكثر', '4 and up') + '</span></label>' +
      '<div class="sn"><button class="ghost" data-a="reset">' + L('مسح', 'Clear') + '</button><button class="add" data-a="panel" data-v="">' + L('عرض النتائج', 'Show results') + '</button></div></section>';
  }
  function quick() {
    if (U.panel !== 'qv') return '';
    var i = U.qv, s = ST[i % 4];
    return '<div class="scrim" data-a="panel" data-v=""></div><section class="modal" role="dialog" aria-label="' + esc(nm(i)) + '"><button class="ib x" data-a="panel" data-v="" aria-label="' + L('إغلاق', 'Close') + '">' + ic('x') + '</button><div class="qvg">' + img('big') + '<div><span class="br">' + L('ماركة تجريبية', 'Demo brand') + '</span><h2>' + esc(nm(i)) + '</h2>' + stars() + ' <span class="stk ' + s[0] + '">' + L(s[1], s[2]) + '</span><div class="price">' + money() + '</div><p class="note">' + L('وصف مختصر من بيانات المنتج.', 'Short description from the product data.') + '</p><div class="row"><button class="add" data-a="add" data-i="' + i + '">' + L('أضف للسلة', 'Add to cart') + '</button><a class="ghost lk" href="' + href('product') + '">' + L('التفاصيل', 'Details') + '</a></div></div></div></section>';
  }
  function compare() {
    var tray = '';
    if (S.cmp.length) tray = '<div class="ctray"><div class="row">' + S.cmp.map(function (i) { return '<span class="chip on">' + esc(nm(i)) + ' <button class="cx" data-a="cmp" data-i="' + i + '" aria-label="' + L('إزالة', 'Remove') + '">' + ic('x') + '</button></span>'; }).join('') + '</div><button class="add" data-a="panel" data-v="cmp"' + (S.cmp.length < 2 ? ' disabled' : '') + '>' + L('قارن', 'Compare') + ' <span class="num">' + S.cmp.length + '</span></button></div>';
    if (U.panel !== 'cmp') return tray;
    var rows = [L('المعالج', 'Processor'), L('الذاكرة', 'Memory'), L('الاتصال', 'Connectivity'), L('السعر', 'Price'), L('التوفر', 'Availability')];
    return tray + '<div class="scrim" data-a="panel" data-v=""></div><section class="modal wide" role="dialog" aria-label="' + L('مقارنة', 'Compare') + '"><button class="ib x" data-a="panel" data-v="" aria-label="' + L('إغلاق', 'Close') + '">' + ic('x') + '</button><h2>' + L('مقارنة المنتجات', 'Product comparison') + '</h2><div class="tw"><table class="spec cmpt"><thead><tr><th></th>' + S.cmp.map(function (i) { return '<th>' + esc(nm(i)) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r, k) { return '<tr><th>' + r + '</th>' + S.cmp.map(function (i) { return '<td>' + (k === 4 ? L(ST[i % 4][1], ST[i % 4][2]) : '—') + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div><p class="note">' + L('الصفوف من خصائص المنتجات، والقيم هنا فاضية في العرض.', 'Rows come from product attributes. Values are blank in this prototype.') + '</p></section>';
  }
  function zoomLayer() {
    if (!U.zoom) return '';
    return '<div class="scrim" data-a="zoom"></div><div class="lb" role="dialog" aria-label="' + L('عرض مكبر', 'Zoomed view') + '"><button class="ib x" data-a="zoom" aria-label="' + L('إغلاق', 'Close') + '">' + ic('x') + '</button><div class="lbi" data-z>' + ic('box') + '</div><p class="note" style="text-align:center">' + L('حرّك المؤشر أو اسحب لتكبير التفاصيل.', 'Move the pointer or drag to inspect details.') + '</p></div>';
  }
  function render() {
    var h = document.documentElement; h.lang = lang; h.dir = lang === 'en' ? 'ltr' : 'rtl'; h.setAttribute('data-theme', theme);
    var pg = { home: home, listing: listing, product: product, favorites: favorites, cart: cartV, checkout: checkout, confirm: confirmV }[page]();
    root.className = 's2' + (page === 'product' && demo ? ' has-buy' : '') + (S.cmp.length ? ' has-cmp' : '');
    root.innerHTML = head() + '<main>' + pg + '</main>' + tabbar() + bot() + compare() + mega() + filterSheet() + quick() + zoomLayer();
    var d = root.querySelector('.sheet,.modal,.mega,.lb'); if (d && !d.contains(document.activeElement)) { var f = d.querySelector('button,input'); if (f) f.focus(); }
  }
  var om = /[?&]open=(mega|filter|qv|cmp|zoom)\b/.exec(location.search); if (demo && om) { if (om[1] === 'zoom') U.zoom = true; else { U.panel = om[1]; U.qv = 2; if (om[1] === 'cmp') S.cmp = [1, 2, 3]; } }
  function toggle(a, v) { var k = a.indexOf(v); if (k > -1) a.splice(k, 1); else a.push(v); }
  root.addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var a = b.getAttribute('data-a'), i = Number(b.getAttribute('data-i')), k = Number(b.getAttribute('data-k')), v = b.getAttribute('data-v'), y = window.scrollY;
    if (a === 'zoom' && U.zoom && e.target.closest('.lb') && !e.target.closest('.x')) return;
    if (b.tagName === 'INPUT') return;
    if (a === 'lang') { lang = lang === 'ar' ? 'en' : 'ar'; wr('uno-lang', lang); }
    else if (a === 'theme') { theme = theme === 'dark' ? 'light' : 'dark'; wr('uno-theme', theme); }
    else if (a === 'tip') U.tip = !U.tip;
    else if (a === 'panel') { U.panel = U.panel === v ? '' : v; }
    else if (a === 'fav') { S.favs[i] = !S.favs[i]; }
    else if (a === 'qv') { U.qv = i; U.panel = 'qv'; }
    else if (a === 'cmp') { if (S.cmp.indexOf(i) > -1) toggle(S.cmp, i); else if (S.cmp.length < 3) S.cmp.push(i); if (!S.cmp.length && U.panel === 'cmp') U.panel = ''; }
    else if (a === 'add' || a === 'addp') { var id = a === 'addp' ? 1 : i, q = a === 'addp' ? U.qty : 1, f = S.cart.filter(function (c) { return c.i === id; })[0]; if (f) f.q += q; else S.cart.push({ i: id, q: q }); if (U.panel === 'qv') U.panel = ''; }
    else if (a === 'cat') U.cat = i; else if (a === 'color') U.color = i; else if (a === 'ver') U.ver = i; else if (a === 'tab') U.tab = i; else if (a === 'gal') U.gal = i; else if (a === 'hero') { U.hero = i; var tr = root.querySelector('.hs-track'); if (tr) tr.scrollTo({ left: (lang === 'en' ? 1 : -1) * i * tr.clientWidth, behavior: 'smooth' }); }
    else if (a === 'view') U.view = v; else if (a === 'reset') U.f = { stock: false, brands: [], rating: 0 };
    else if (a === 'zoom') U.zoom = !U.zoom;
    else if (a === 'qm') U.qty = Math.max(1, U.qty - 1); else if (a === 'qp') U.qty = Math.min(99, U.qty + 1);
    else if (a === 'cm') S.cart[k].q = Math.max(1, S.cart[k].q - 1); else if (a === 'cp') S.cart[k].q = Math.min(99, S.cart[k].q + 1); else if (a === 'rm') S.cart.splice(k, 1);
    else if (a === 'next') U.step = Math.min(3, U.step + 1); else if (a === 'back') U.step = Math.max(0, U.step - 1);
    else if (a === 'ship') U.ship = i; else if (a === 'pay') U.pay = i;
    else return;
    save(); render(); window.scrollTo(0, y);
  });
  root.addEventListener('change', function (e) {
    var t = e.target, a = t.getAttribute('data-a'); if (!a) return;
    if (a === 'sort') U.sort = Number(t.value); else if (a === 'stock') U.f.stock = t.checked; else if (a === 'rate') U.f.rating = t.checked ? 4 : 0; else if (a === 'brand') toggle(U.f.brands, t.getAttribute('data-v')); else if (a === 'bundle') U.bundle[Number(t.getAttribute('data-i'))] = t.checked ? 1 : 0; else return;
    render();
  });
  root.addEventListener('pointermove', function (e) { var z = e.target.closest('[data-z]'); if (z) { var r = z.getBoundingClientRect(); z.style.setProperty('--zx', ((e.clientX - r.left) / r.width * 100) + '%'); z.style.setProperty('--zy', ((e.clientY - r.top) / r.height * 100) + '%'); } });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && (U.panel || U.zoom)) { U.panel = ''; U.zoom = false; render(); } });
  render();
})();
