/* store2 v3: storefront UI on a data adapter. The UI never invents data: every field comes from window.UNO_STORE.
   Interface (each method may return a value or a Promise):
     settings() -> {currency_ar, currency_en, low_stock, governorates[], payment_methods[], banners[], promo, trust[], brands[], demo}
     categories() -> [{id, name_ar, name_en, children[]}]
     getProducts({category, q, sort: newest|price_asc|price_desc|rating, filters:{inStock,onSale,brands[],minRating,minPrice,maxPrice}}) -> {items[], total, facets?}
     getProduct(id) -> {id, name_ar, name_en, brand, price, old_price, stock, images[], specs, rating?, category, description_ar/en, variants[], bundle[], created_at, is_new}
     cart.get() / cart.set(items) / cart.clear()   items: {id, qty, variant}
     shipping(governorate) -> {options:[{id, name_ar, name_en, price, eta_ar, eta_en}]}
     coupon(code) -> {valid, discount, message_ar, message_en}
     placeOrder(payload) -> {ok, order_no, error}      track(order_no) -> {status}  (optional)
   Without a real adapter, ?demo=1 loads assets/store2-demo.js. No eval, no network of its own, no secrets. */
(function () {
  'use strict';
  var qs = new URLSearchParams(location.search), demo = qs.get('demo') === '1';
  var page = document.body.getAttribute('data-page'), root = document.getElementById('s2');
  function rd(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function wr(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  var lang = rd('uno-lang') === 'en' ? 'en' : 'ar', theme = rd('uno-theme') === 'dark' ? 'dark' : 'light';
  function L(a, e) { return lang === 'en' ? e : a; }   function pl(n) { n = Number(n) || 0; if (lang === 'en') return n === 1 ? 'product' : 'products'; return n === 1 ? 'منتج' : n === 2 ? 'منتجان' : (n >= 3 && n <= 10) ? 'منتجات' : 'منتج'; }   function payline() { var govs = (ST && ST.governorates) || [], pays = (ST && ST.payment_methods) || [], parts = []; if (pays.length) parts.push(L('الدفع: ', 'Payment: ') + pays.map(function (m) { return esc(tx(m, 'name')); }).join(' / ')); var ps = {}, dmin = 0, dmax = 0; govs.forEach(function (g) { if (g && g.available !== false && has(g.price)) { ps[Number(g.price)] = 1; var d0 = Number(g.days_min) || 0, d1 = Number(g.days_max) || 0; if (d0 && (!dmin || d0 < dmin)) dmin = d0; if (d1 > dmax) dmax = d1; } }); var ks = Object.keys(ps); if (ks.length === 1) parts.push(L('شحن ', 'Shipping ') + money(Number(ks[0])) + L(' لكل المحافظات', ' to all governorates') + (dmax ? ' (' + (dmin || dmax) + '-' + dmax + ' ' + L('أيام', 'days') + ')' : '')); return parts.length ? '<p class="note payline">' + parts.join(' · ') + '</p>' : ''; }   function bootload() { return '<div class="bootload" role="status"><span class="spin"></span><p>' + L('جاري تحميل المتجر...', 'Loading the store...') + '</p></div>'; }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nm(o) { return o ? (lang === 'en' ? (o.name_en || o.name_ar) : (o.name_ar || o.name_en)) || '' : ''; }
  function tx(o, k) { return o ? (lang === 'en' ? (o[k + '_en'] || o[k + '_ar']) : (o[k + '_ar'] || o[k + '_en'])) || '' : ''; }
  function safe(u) { u = String(u || ''); return /^(https:\/\/|\/(?!\/)|\.\/|assets\/)/.test(u) ? u : ''; }
  function has(v) { return v !== undefined && v !== null && v !== ''; }
  function p(v) { return Promise.resolve(v); }
  /* adapter and state */
  var A = null, ST = {}, CATS = [], PC = {}, FAV = [], bootErr = false;
  try { FAV = JSON.parse(rd('uno-store-fav') || '[]'); } catch (e) { FAV = []; }
  var U = { sort: 'newest', cat: qs.get('cat') || '', q: qs.get('q') || '', f: { inStock: false, brands: [], minRating: 0, minPrice: null, maxPrice: null }, view: 'grid', gal: 0, variant: '', qty: 1, tab: 0, step: 0, hero: 0, panel: '', qv: '', tip: false, zoom: false, bundle: {}, form: { name: '', phone: '', gov: '', city: '', address: '' }, shipId: '', payId: '', coupon: '', disc: 0, couponMsg: '', ships: [], err: '', busy: false, cmp: [] };
  var D = { list: [], total: 0, facets: null, product: null, rel: [], bund: [], cart: [], loading: true, error: false, order: null, track: null };
  var I = {
    home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>', store: '<path d="M4 7h16l-1 4H5zM5 11v9h14v-9M9 20v-5h6v5"/>', fav: '<path d="M12 20s-7-4.5-7-10a4 4 0 017-2.5A4 4 0 0119 10c0 5.5-7 10-7 10z"/>',
    cart: '<path d="M3 4h2l2.5 11h10L20 7H6.5M9 20h.01M17 20h.01"/>', acc: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>', moon: '<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>', box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', cmp: '<path d="M8 3L4 7l4 4M4 7h12M16 21l4-4-4-4M20 17H8"/>', menu: '<path d="M4 6h16M4 12h16M4 18h16"/>', flt: '<path d="M4 5h16M7 12h10M10 19h4"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>', list: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>', chk: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6L12 16.8 6.6 19.6l1.1-6L3.2 9.4l6.1-.8z"/>', truck: '<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19h.01M17 19h.01"/>', shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>', undo: '<path d="M9 7L4 12l5 5M4 12h11a5 5 0 010 10"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', plus: '<path d="M12 5v14M5 12h14"/>', bolt: '<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>',
    /* one icon per category, so five categories stop reading as five identical cubes */
    net: '<rect x="3" y="14" width="18" height="6" rx="2"/><path d="M7 17h.01M10 17h.01M12 14V9M12 9a5 5 0 015-5M12 9a5 5 0 00-5-5"/>',
    cam: '<rect x="2.5" y="6" width="13" height="8" rx="2"/><path d="M15.5 9.5L21 7v8l-5.5-2.5M6 14v6"/>',
    pos: '<rect x="4" y="3" width="16" height="10" rx="2"/><path d="M9 17h6M12 13v4M7.5 7h6"/>',
    pc: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M7 14h10"/>',
    print: '<path d="M7 8V3.5h10V8M7 17H4.5A1.5 1.5 0 013 15.5V10h18v5.5A1.5 1.5 0 0119.5 17H17M7 13h10v7.5H7z"/>',
    chev: '<path d="M15 5l-7 7 7 7"/>'
  };
  function ic(n, c) { return '<svg viewBox="0 0 24 24" aria-hidden="true"' + (c ? ' class="' + c + '"' : '') + '>' + (I[n] || I.box) + '</svg>'; }
  /* A category carries its own icon and its own plate art. Every card used to draw the same cube, which is
     the thing that made the store read as a placeholder (Hossam, Dec 4). Matched on the category id the
     adapter returns (networking, cameras, pos, accessories, printing) and on the Arabic/English name, so a
     new category added in admin still lands on a sensible icon. */
  function catKey(c) {
    if (!c) return '';
    /* a product carries its category slug; a category carries its own id. Read the slug first, or a product's
       own id ('d') would be matched instead of the category it belongs to. */
    var s = String((c.category || c.slug || c.id || '') + ' ' + (c.name_ar || '') + ' ' + (c.name_en || '')).toLowerCase();
    if (/networking|network|شبك|router|راوتر|switch|سويتش/.test(s)) return 'net';
    if (/camera|cctv|كامير|مراقب/.test(s)) return 'cam';
    if (/\bpos\b|point of sale|نقاط|بيع|كاشير/.test(s)) return 'pos';
    if (/print|طبع|ورق|حبر|ink|toner|مستلزمات/.test(s)) return 'print';
    if (/accessor|إكسسوار|اكسسوار|computer|كمبيوتر|لابتوب|laptop/.test(s)) return 'pc';
    return 'box';
  }
  function catIcon(c) { return catKey(c); }
  function catArt(c) {
    var k = catKey(c), ART = { net: 'assets/pimg-net.svg', cam: 'assets/pimg-cam.svg', pos: 'assets/pimg-pos.svg', print: 'assets/pimg-print.svg', pc: 'assets/pimg-acc.svg' };
    if (ART[k]) return ART[k];
    /* No category to read (a product filed under nothing, or a demo record): pick a plate from the same set by
       the product's own id, so a grid of them is varied instead of the same cube eight times. Decorative only -
       a product with a real photo still shows the photo. */
    var s = String((c && (c.id || c.name_ar || '')) || ''), h = 0, set = [ART.net, ART.cam, ART.pos, ART.pc, ART.print];
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return set[Math.abs(h) % set.length];
  }
  /* A photo that fails to load (slow hosting, a deleted file) used to leave an empty grey slot. Put the
     category art there instead, once per slot. */
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (!t || t.tagName !== 'IMG' || !t.closest) return;
    var host = t.closest('.s2 .im');
    if (!host || host.getAttribute('data-fell')) return;
    host.setAttribute('data-fell', '1');
    var a = host.getAttribute('data-art');
    if (t.parentNode) t.parentNode.removeChild(t);
    if (a) { host.classList.add('im-fell'); host.style.backgroundImage = 'url("' + a + '")'; }
    else host.innerHTML = ic('box');
  }, true);
  function cur() { return lang === 'en' ? (ST.currency_en || '') : (ST.currency_ar || ''); }
  function fmt(n) { try { return new Intl.NumberFormat(lang === 'ar' ? 'en-EG' : 'en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n); } catch (e) { return String(n); } }
  function money(n) { return has(n) && isFinite(n) ? '<span class="num">' + fmt(n) + '</span> <small>' + esc(cur()) + '</small>' : ''; }
  var CP = { home: '/store', listing: '/store/listing', product: '/store/product', cart: '/store/cart', checkout: '/store/checkout', confirm: '/store/confirm', favorites: '/store/favorites', account: '/account.html', track: '/store/track' };
  function href(pg, o) { var q = []; o = o || {}; for (var k in o) if (has(o[k])) q.push(k + '=' + encodeURIComponent(o[k])); if (demo) q.push('demo=1'); return (CP[pg] || '/store') + (q.length ? '?' + q.join('&') : ''); }
  function linkTo(l) { l = String(l || ''); return /^[a-z0-9-]+$/.test(l) ? href(l) : (safe(l) || href('listing')); }
  /* data helpers (all derived from product data) */
  function isNew(x) { return x.is_new === true || (x.created_at && Date.now() - Date.parse(x.created_at) < 30 * 864e5 && Date.now() >= Date.parse(x.created_at)); }
  function onSale(x) { return has(x.old_price) && has(x.price) && x.old_price > x.price; }
  function stockState(x) { if (!has(x.stock)) return ''; var low = has(ST.low_stock) ? ST.low_stock : 5; return x.stock <= 0 ? 'out' : x.stock <= low ? 'low' : 'ok'; }
  function varOf(x, id) { return (x.variants || []).filter(function (v) { return String(v.id) === String(id); })[0] || null; }
  function priceOf(x, vid) { var v = varOf(x, vid); return v && has(v.price) ? v.price : x.price; }
  function remember(list) { (list || []).forEach(function (x) { if (x && x.id != null) PC[x.id] = x; }); }
  function fav(id) { return FAV.indexOf(id) > -1; }
  function saveFav() { wr('uno-store-fav', JSON.stringify(FAV)); }
  function cartItems() { try { var c = A.cart.get(); return Array.isArray(c) ? c : []; } catch (e) { return []; } }
  function cartCount() { return D.cart.reduce(function (a, c) { return a + (Number(c.qty) || 0); }, 0); }
  function prod(id) { return PC[id] || null; }
  /* loading */
  var token = 0;
  function loadScript(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
  function ensure() {
    /* ?demo=1 has to win over a linked adapter. store2-home links the staging store-adapter, which sets
       window.UNO_STORE and then fails against a local server with no store backend, so checking the global
       first meant the demo adapter never loaded and the storefront sat on "store not connected" even with
       ?demo=1 in the URL. The demo script keeps its own guard so a real adapter is never overwritten. */
    if (demo) return loadScript('assets/store2-demo.js?v=1');
    if (window.UNO_STORE) return p();
    return Promise.reject(new Error('no adapter'));
  }
  function loadCommon() {
    return Promise.all([p(A.settings ? A.settings() : {}), p(A.categories ? A.categories() : [])]).then(function (r) { ST = r[0] || {}; CATS = r[1] || []; D.cart = cartItems(); });
  }
  function getList(q) { return p(A.getProducts(q)).then(function (r) { var it = Array.isArray(r) ? r : (r && r.items) || []; remember(it); return { items: it, total: (r && r.total != null) ? r.total : it.length, facets: r && r.facets }; }); }
  function getMany(ids) { return Promise.all(ids.map(function (id) { return PC[id] ? PC[id] : p(A.getProduct(id)).then(function (x) { if (x) PC[x.id] = x; return x; }).catch(function () { return null; }); })); }
  function loadPage() {
    var t = ++token, job = p(); D.loading = true; D.error = false; render();
    if (page === 'home') job = Promise.all([getList({ sort: 'rating' }), getList({ sort: 'newest' }), getList({ filters: { onSale: true } })]).then(function (r) { D.pop = r[0].items.slice(0, 8); D.sel = r[1].items.slice(0, 8); D.fresh = r[1].items.filter(isNew).slice(0, 8); D.offers = r[2].items.filter(onSale).slice(0, 8); });
    else if (page === 'listing') job = getList({ category: U.cat || undefined, q: U.q || undefined, sort: U.sort, filters: U.f }).then(function (r) { D.list = r.items; D.total = r.total; D.facets = r.facets; });
    else if (page === 'product') job = (qs.get('id') ? p(qs.get('id')) : (demo ? getList({}).then(function (r) { return r.items[0] && r.items[0].id; }) : p(null))).then(function (id) { return id ? p(A.getProduct(id)) : null; }).then(function (x) {
      D.product = x; if (!x) return; remember([x]); U.variant = x.variants && x.variants.length ? x.variants[0].id : ''; U.bundle = {};
      return Promise.all([getList({ category: x.category }).then(function (r) { D.rel = r.items.filter(function (y) { return y.id !== x.id; }).slice(0, 4); }), getMany(x.bundle || []).then(function (b) { D.bund = b.filter(Boolean); D.bund.forEach(function (y) { U.bundle[y.id] = true; }); })]);
    });
    else if (page === 'favorites') job = getMany(FAV).then(function (r) { D.favp = r.filter(Boolean); });
    else if (page === 'cart' || page === 'checkout') job = getMany(D.cart.map(function (c) { return c.id; }));
    else if (page === 'confirm') { D.order = qs.get('order'); job = D.order && A.track ? p(A.track(D.order)).then(function (r) { D.track = r; }).catch(function () { }) : p(); }
    job.then(function () { if (t !== token) return; D.loading = false; render(); }).catch(function () { if (t !== token) return; D.loading = false; D.error = true; render(); });
  }
  /* components */
  function ph(x, u) {
    if (u && /assets\/pimg-[a-z]+\.svg$/.test(u)) { var nn = nm(x); if (x.name && typeof x.name === 'object') nn += ' ' + (x.name.ar || '') + ' ' + (x.name.en || ''); nn = String(nn).toLowerCase(); if (/فلاش|flash|usb/.test(nn)) u = 'assets/pimg-flash.svg'; else if (/ورق|paper/.test(nn)) u = 'assets/pimg-paper.svg'; else if (/حبر|تونر|ink|toner/.test(nn)) u = 'assets/pimg-ink.svg'; } return u;
  }
  function img(x, c) {
    var u = ph(x, x && x.images && safe(x.images[0])), art = catArt(x);
    return '<div class="im ' + (c || '') + '"' + (art ? ' data-art="' + esc(art) + '"' : '') + '>' +
      (u ? '<img src="' + esc(u) + '" alt="' + esc(nm(x)) + '" loading="lazy">'
        : art ? '<img src="' + esc(art) + '" alt="' + esc(nm(x)) + '" loading="lazy">'
          : ic(catIcon(x))) + '</div>';
  }
  function stars(r) {
    if (!has(r) || !isFinite(r)) return '';
    var n = Math.round(Math.max(0, Math.min(5, r)));
    return '<span class="stars" role="img" aria-label="' + esc(r) + ' / 5">' + [1, 2, 3, 4, 5].map(function (k) { return ic('star', k <= n ? 'on' : ''); }).join('') + '<small class="num">' + esc(Math.round(r * 10) / 10) + '</small></span>';
  }
  function dlg(cls, label, inner) { return '<dialog class="ov ' + cls + '" aria-label="' + esc(label) + '">' + inner + '</dialog>'; }
  function empty(a, b, c) { return '<div class="empty"><img src="assets/robot-uno-3d.webp" alt=""><b>' + esc(a) + '</b><span>' + esc(b) + '</span>' + (c || '') + '</div>'; }
  function dtag() { return ST.demo ? ' <span class="demo">' + L('بيانات تجريبية', 'Demo data') + '</span>' : ''; }
  function skeleton(n) { var s = ''; for (var i = 0; i < n; i++) s += '<div class="card sk" aria-hidden="true"><div class="im"></div><div class="cb"><span class="skl"></span><span class="skl s"></span></div></div>'; return '<div class="grid" role="status" aria-label="' + L('جاري التحميل', 'Loading') + '">' + s + '</div>'; }
  function errBox() { return empty(L('تعذر تحميل البيانات', 'Could not load data'), L('تحقق من الاتصال وحاول مرة أخرى.', 'Check your connection and try again.'), '<button class="add cta" data-a="retry">' + L('إعادة المحاولة', 'Retry') + '</button>'); }
  function badges(x) {
    if (onSale(x)) return '<span class="bg sale">' + L('عرض', 'Offer') + ' <span class="num">-' + Math.round((1 - x.price / x.old_price) * 100) + '%</span></span>';
    return isNew(x) ? '<span class="bg new">' + L('جديد', 'New') + '</span>' : '';
  }
  function stockChip(x) { var s = stockState(x); return s ? '<span class="stk ' + s + '">' + (s === 'out' ? L('نفد', 'Out of stock') : s === 'low' ? L('كمية محدودة', 'Low stock') : L('متوفر', 'In stock')) + '</span>' : ''; }
  function priceBlock(x) { if (!has(x.price)) return ''; return '<div class="pr">' + money(x.price) + (onSale(x) ? ' <s class="op">' + money(x.old_price) + '</s>' : '') + '</div>'; }
  function card(x, o) {
    o = o || {}; var out = stockState(x) === 'out', multi = x.variants && x.variants.length > 1, inc = U.cmp.indexOf(x.id) > -1, id = esc(x.id);
    return '<article class="card ' + (o.list ? 'is-list' : '') + '"><div class="ci-top"><a href="' + href('product', { id: x.id }) + '" aria-label="' + esc(nm(x)) + '">' + img(x) + '</a>' + badges(x) + (x.demo ? '<span class="demo tag">' + L('تجريبي', 'Demo') + '</span>' : '') +
      '<div class="acts"><button class="fv" data-a="fav" data-id="' + id + '" aria-pressed="' + fav(x.id) + '" aria-label="' + L('المفضلة', 'Favorites') + '">' + ic('fav') + '</button>' +
      '<button class="fv" data-a="qv" data-id="' + id + '" aria-label="' + L('نظرة سريعة', 'Quick view') + '">' + ic('eye') + '</button>' +
      '<button class="fv" data-a="cmp" data-id="' + id + '" aria-pressed="' + inc + '" aria-label="' + L('مقارنة', 'Compare') + '">' + ic('cmp') + '</button></div></div>' +
      '<div class="cb">' + (x.brand ? '<span class="br">' + esc(x.brand) + '</span>' : '') + '<a href="' + href('product', { id: x.id }) + '">' + esc(nm(x)) + '</a>' + stars(x.rating) + stockChip(x) + priceBlock(x) +
      (multi ? '<a class="add lk" href="' + href('product', { id: x.id }) + '">' + L('اختر الخيارات', 'Choose options') + '</a>' : '<button class="add" data-a="add" data-id="' + id + '"' + (out ? ' disabled' : '') + '>' + L('أضف للسلة', 'Add to cart') + '</button>') + '</div></article>';
  }
  function row(title, list) { if (!list || !list.length) return ''; return '<section class="sec"><div class="sh"><h2>' + esc(title) + '</h2><a href="' + href('listing') + '">' + L('عرض الكل', 'View all') + '</a></div><div class="hs">' + list.map(function (x) { return card(x); }).join('') + '</div></section>'; }
  function trust(list, sm) {
    if (!list || !list.length) return '';
    return '<div class="trust3' + (sm ? ' sm' : '') + '">' + list.map(function (t) { return '<div>' + ic(t.icon) + '<b>' + esc(tx(t, 'title')) + '</b><span>' + esc(tx(t, 'text')) + '</span></div>'; }).join('') + '</div>';
  }
  /* chrome */
  function head() {
    return '<header class="hd"><div class="wrap"><button class="ib" data-a="panel" data-v="mega" aria-label="' + L('الأقسام', 'Categories') + '" aria-expanded="' + (U.panel === 'mega') + '">' + ic('menu') + '</button>' +
      '<a class="logo" href="' + href('home') + '"><img src="assets/logo-circle.png" alt="" width="36" height="36"><span>' + L('أونو للخدمات التكنولوجية', 'Uno Technology Services') + '</span></a>' +
      '<button class="sr" data-a="panel" data-v="filter">' + ic('search') + '<span>' + L('بحث', 'Search') + '</span></button>' +
      '<button class="ib" data-a="lang" aria-label="' + L('English', 'العربية') + '"><span class="num" style="font-weight:800;font-size:13px">' + L('EN', 'ع') + '</span></button>' +
      '<button class="ib" data-a="theme" aria-label="Theme">' + ic('moon') + '</button>' +
      '<a class="ib only-d" href="' + href('favorites') + '" aria-label="' + L('المفضلة', 'Favorites') + '">' + ic('fav') + '<span class="bd num"' + (FAV.length ? '' : ' hidden') + '>' + FAV.length + '</span></a>' +
      '<a class="ib only-d" href="' + href('cart') + '" aria-label="' + L('السلة', 'Cart') + '">' + ic('cart') + '<span class="bd num"' + (cartCount() ? '' : ' hidden') + '>' + cartCount() + '</span></a></div></header>';
  }
  function mega() {
    if (U.panel !== 'mega') return '';
    var pr = ST.promo;
    return dlg('mega', L('الأقسام', 'Categories'), '<div class="mh"><b>' + L('الأقسام', 'Categories') + '</b><button class="ib" data-a="panel" data-v="" aria-label="' + L('إغلاق', 'Close') + '">' + ic('x') + '</button></div><div class="mg">' + '<a class="mt" href="' + CP.track + '">' + ic('truck') + L('تتبع طلبك', 'Track your order') + ic('chev', 'ch') + '</a>' +
      CATS.map(function (c) { return '<div class="mc"><a class="mt" href="' + href('listing', { cat: c.id }) + '">' + ic(catIcon(c)) + esc(nm(c)) + '</a>' + (c.children || []).map(function (s) { return '<a href="' + href('listing', { cat: s.id }) + '">' + esc(nm(s)) + '</a>'; }).join('') + '</div>'; }).join('') +
      (pr ? '<a class="promo" href="' + linkTo(pr.link) + '"><b>' + esc(tx(pr, 'title')) + '</b><span>' + esc(tx(pr, 'text')) + '</span></a>' : '') + '</div>');
  }
  function tabbar() {
    var items = [['home', 'home', L('الرئيسية', 'Home')], ['store', 'listing', L('المتجر', 'Store')], ['fav', 'favorites', L('المفضلة', 'Favorites')], ['cart', 'cart', L('السلة', 'Cart')], ['acc', 'account', L('حسابي', 'Account')]];
    var cur2 = { home: 'home', listing: 'store', product: 'store', favorites: 'fav', cart: 'cart', checkout: 'cart', confirm: 'cart' }[page];
    return '<nav class="tbar" aria-label="Main">' + items.map(function (x) {
      var b = x[0] === 'cart' && cartCount() ? '<span class="bd num">' + cartCount() + '</span>' : (x[0] === 'fav' && FAV.length ? '<span class="bd num">' + FAV.length + '</span>' : '');
      return '<a class="tb" href="' + href(x[1]) + '"' + (x[0] === cur2 ? ' aria-current="page"' : '') + '>' + ic(x[0]) + b + '<span>' + esc(x[2]) + '</span></a>';
    }).join('') + '</nav>';
  }
  /* The robot is a fixed 46px button, so whatever scrolls beneath it gets covered - on a phone it sat on the
     payment line under the cart total, the summary heading on checkout and a product card on the home page.
     It stays as the brand face, but it steps aside when the spot it occupies carries words: after every
     scroll it looks at what is actually under its centre and hides itself when that is text or a control,
     then comes back when the spot is empty. */
  function watchBot() {
    var b = document.querySelector('.s2 .bot'); if (!b || b.dataset.watched) return; b.dataset.watched = '1';
    var raf = 0;
    /* the bubble is fixed, so any spot on a phone can have a card under it. Try the parking spots in order -
       just above the tab bar first, then higher - and keep the first one whose centre is free of words or
       controls. Only when every spot is busy does the robot step aside for a moment. */
    var SPOTS = ['calc(104px + env(safe-area-inset-bottom))', 'calc(168px + env(safe-area-inset-bottom))', 'calc(232px + env(safe-area-inset-bottom))'];
    function busyAt(x, y) {
      var under = null;
      (document.elementsFromPoint ? document.elementsFromPoint(x, y) : [document.elementFromPoint(x, y)]).some(function (e) {
        if (!e || e.closest('.bot') || e.closest('.tip')) return false;
        under = e; return true;
      });
      if (!under) return false;
      var own = [].slice.call(under.childNodes).some(function (n) { return n.nodeType === 3 && n.textContent.trim().length > 1; });
      return own || /^(BUTTON|A|INPUT|SELECT|TEXTAREA|LABEL|IMG|svg)$/i.test(under.tagName) ||
        (under.closest && !!under.closest('a,button,label,input'));
    }
    function look() {
      raf = 0;
      var r = b.getBoundingClientRect();
      if (!r.width) return;
      var cx = r.left + r.width / 2, free = false;
      for (var i = 0; i < SPOTS.length; i++) {
        b.style.bottom = SPOTS[i];
        var rr = b.getBoundingClientRect();
        /* sample the whole circle, not just its centre: a label clipped at the edge still counts as covered */
        var pts = [[cx, rr.top + rr.height / 2], [rr.left + 9, rr.top + rr.height / 2], [rr.right - 9, rr.top + rr.height / 2],
          [cx, rr.top + 9], [cx, rr.bottom - 9]];
        if (!pts.some(function (pt) { return busyAt(pt[0], pt[1]); })) { free = true; break; }
      }
      b.classList.toggle('is-away', !free);
      b.classList.toggle('is-parked', free && i > 0);
    }
    function kick() { if (!raf) raf = requestAnimationFrame(look); }
    addEventListener('scroll', kick, { passive: true });
    addEventListener('resize', kick);
    kick();
  }
  function bot() {
    var tip = { home: L('ابدأ من العروض أو من الأقسام. اضغط على أي منتج لتفاصيله.', 'Start with the offers or the categories. Open any product for details.'), listing: L('استخدم التصفية والمقارنة عشان توصل أسرع للمنتج المناسب.', 'Use filters and compare to reach the right product faster.'), product: L('قارن المواصفات وراجع سياسة الاسترجاع قبل ما تشتري.', 'Compare specs and check the returns policy before you buy.'), favorites: L('المفضلة بتفضل معاك لحد ما تشيلها.', 'Favorites stay until you remove them.'), cart: L('راجع الكمية وكود الخصم قبل إتمام الطلب.', 'Check quantity and coupon before checkout.'), checkout: L('راجع العنوان وطريقة الشحن قبل التأكيد.', 'Check the address and shipping before you confirm.'), confirm: L('احتفظ برقم الطلب لتتبعه.', 'Keep the order number to track it.') }[page];
    return '<button class="bot" data-a="tip" style="background-image:url(assets/robot-uno-3d.webp)" aria-label="' + L('نصيحة', 'Tip') + '"></button><div class="tip" role="status"' + (U.tip ? '' : ' hidden') + '>' + esc(tip) + '</div>';
  }
  function foot() { return '<div class="foot"><img src="assets/logo-uno-technology.png" alt="Uno Technology Services"></div>'; }
  /* pages */
  function home() {
    var h = '<div class="wrap"><h1 class="vh">' + L('أونو للخدمات التكنولوجية', 'Uno Technology Services') + '</h1>';
    if (D.loading) return h + skeleton(4) + '</div>';
    if (D.error) return h + errBox() + '</div>';
    var bn = ST.banners || [];
    if (!bn.length && CATS.length) h += '<section class="hero"><div class="hs-track"><div class="slide sll"><div class="hud"></div><div class="st"><h2 class="ht">' + L('متجر أونو', 'Uno Store') + '</h2><p>' + esc(CATS.slice(0, 4).map(function (c) { return nm(c); }).join(L('، ', ', '))) + '</p><a class="add cta" href="' + href('listing') + '">' + L('تسوق الآن', 'Shop now') + '</a></div></div></div></section>';
    if (bn.length) h += '<section class="hero" aria-roledescription="carousel"><div class="hs-track">' + bn.map(function (s, k) { var im = s.image && safe(s.image); return '<div class="slide sl' + (k % 3) + '"><div class="hud"></div><div class="st">' + (ST.demo ? '<span class="demo">' + L('بيانات تجريبية', 'Demo data') + '</span>' : '') + '<h2 class="ht">' + esc(tx(s, 'title')) + '</h2>' + (tx(s, 'text') ? '<p>' + esc(tx(s, 'text')) + '</p>' : '') + (s.link ? '<a class="add cta" href="' + linkTo(s.link) + '">' + L('تسوق الآن', 'Shop now') + '</a>' : '') + '</div>' + (im ? '<img class="rb" src="' + esc(im) + '" alt="">' : '') + '</div>'; }).join('') + '</div>' +
      (bn.length > 1 ? '<div class="dots">' + bn.map(function (s, k) { return '<button data-a="hero" data-i="' + k + '" aria-label="' + (k + 1) + '" aria-pressed="' + (k === U.hero) + '"></button>'; }).join('') + '</div>' : '') + '</section>';
    if (CATS.length) h += '<section class="sec"><div class="sh"><h2>' + L('تسوق حسب القسم', 'Shop by category') + '</h2></div><div class="ct">' + CATS.map(function (c) { return '<a class="cat" href="' + href('listing', { cat: c.id }) + '">' + ic(catIcon(c)) + '<b>' + esc(nm(c)) + '</b></a>'; }).join('') + '</div></section>';
    if (D.offers && D.offers.length) h += '<section class="sec"><div class="sh"><h2>' + ic('bolt', 'in') + L('عروض', 'Offers') + '</h2></div><div class="hs">' + D.offers.map(function (x) { return card(x); }).join('') + '</div></section>';
    h += trust(ST.trust) + row(L('من منتجاتنا', 'From our products'), D.sel) + row(L('الأعلى تقييما', 'Top rated'), (D.pop || []).filter(function (x) { return has(x.rating); })) + row(L('وصل حديثا', 'New arrivals'), D.fresh);
    if (ST.brands && ST.brands.length) h += '<section class="sec"><div class="sh"><h2>' + L('الماركات', 'Brands') + '</h2></div><div class="brands">' + ST.brands.map(function (b) { return '<a class="brand" href="' + href('listing', { q: b }) + '">' + esc(b) + '</a>'; }).join('') + '</div></section>';
    if (h.indexOf('class="hero"') < 0 && h.indexOf('class="sec"') < 0) h += empty(L('لا توجد منتجات بعد', 'No products yet'), L('هتظهر العروض والأقسام والمنتجات هنا من إعدادات المتجر.', 'Offers, categories and products show here from the store settings.'));
    return h + foot() + '</div>';
  }
  function activeFilters() {
    var a = []; if (U.f.inStock) a.push(L('المتوفر فقط', 'In stock only')); if (U.f.minRating) a.push(L('تقييم 4 فأكثر', 'Rated 4 and up'));
    if (has(U.f.minPrice)) a.push(L('من ', 'From ') + fmt(U.f.minPrice)); if (has(U.f.maxPrice)) a.push(L('إلى ', 'To ') + fmt(U.f.maxPrice)); U.f.brands.forEach(function (b) { a.push(b); }); if (U.q) a.push('"' + U.q + '"'); return a;
  }
  function listing() {
    var h = '<div class="wrap"><div class="ph"><div><div class="crumb">' + L('الرئيسية', 'Home') + ' / ' + L('المتجر', 'Store') + '</div><h1>' + L('المتجر', 'Store') + dtag() + '</h1></div></div>';
    h += '<div class="chips"><button class="chip" data-a="cat" data-id="" aria-pressed="' + (!U.cat) + '">' + L('الكل', 'All') + '</button>' + CATS.map(function (c) { return '<button class="chip" data-a="cat" data-id="' + esc(c.id) + '" aria-pressed="' + (U.cat === String(c.id)) + '">' + esc(nm(c)) + '</button>'; }).join('') + '</div>';
    var act = activeFilters();
    h += '<div class="tool"><button class="ghost" data-a="panel" data-v="filter">' + ic('flt') + L('تصفية', 'Filter') + (act.length ? ' <span class="bd2 num">' + act.length + '</span>' : '') + '</button>' +
      '<select class="sel" data-a="sort" aria-label="' + L('الترتيب', 'Sort') + '">' + [['newest', L('الأحدث', 'Newest')], ['price_asc', L('الأقل سعرا', 'Lowest price')], ['price_desc', L('الأعلى سعرا', 'Highest price')], ['rating', L('الأعلى تقييما', 'Top rated')]].map(function (s) { return '<option value="' + s[0] + '"' + (s[0] === U.sort ? ' selected' : '') + '>' + esc(s[1]) + '</option>'; }).join('') + '</select>' +
      '<div class="vt"><button class="ib sm" data-a="view" data-v="grid" aria-pressed="' + (U.view === 'grid') + '" aria-label="Grid">' + ic('grid') + '</button><button class="ib sm" data-a="view" data-v="list" aria-pressed="' + (U.view === 'list') + '" aria-label="List">' + ic('list') + '</button></div></div>';
    if (act.length) h += '<div class="chips act">' + act.map(function (a) { return '<span class="chip on">' + esc(a) + '</span>'; }).join('') + '<button class="chip" data-a="reset">' + L('مسح التصفية', 'Clear filters') + '</button></div>';
    if (D.loading) return h + skeleton(6) + '</div>';
    if (D.error) return h + errBox() + '</div>';
    if (!D.list.length) return h + empty(act.length ? L('لا توجد نتائج', 'No results') : L('لا توجد منتجات بعد', 'No products yet'), act.length ? L('جرّب تغيير التصفية.', 'Try changing the filters.') : L('هتظهر المنتجات هنا من إعدادات المتجر.', 'Products show here from the store settings.'), act.length ? '<button class="add cta" data-a="reset">' + L('مسح التصفية', 'Clear filters') + '</button>' : '') + foot() + '</div>';
    return h + '<div class="bar"><span><span class="num">' + D.total + '</span> ' + pl(D.total) + '</span></div><div class="grid ' + (U.view === 'list' ? 'as-list' : '') + '">' + D.list.map(function (x) { return card(x, { list: U.view === 'list' }); }).join('') + '</div>' + foot() + '</div>';
  }
  function specRows(x) {
    var s = x.specs; if (!s) return [];
    if (Array.isArray(s)) return s.map(function (r) { return [tx(r, 'name') || r.name || '', r.value]; }).filter(function (r) { return r[0] && has(r[1]); });
    return Object.keys(s).filter(function (k) { return has(s[k]); }).map(function (k) { return [k, s[k]]; });
  }
  function product() {
    var x = D.product, h = '<div class="wrap">';
    if (D.loading) return h + skeleton(2) + '</div>';
    if (D.error) return h + errBox() + '</div>';
    if (!x) return h + empty(L('المنتج غير متاح', 'Product not available'), L('افتح منتج من المتجر عشان تشوف تفاصيله.', 'Open a product from the store to see its details.'), '<a class="add cta" href="' + href('listing') + '">' + L('للمتجر', 'To the store') + '</a>') + foot() + '</div>';
    var imgs = (x.images || []).map(safe).filter(Boolean).map(function (u) { return ph(x, u); }), g = imgs[U.gal] || '', out = stockState(x) === 'out', pr = priceOf(x, U.variant), vs = x.variants || [];
    h += '<div class="ph"><div class="crumb">' + L('الرئيسية', 'Home') + ' / ' + L('المتجر', 'Store') + ' / ' + esc(nm(x)) + '</div>' + dtag() + '</div><div class="pd"><div class="gal"><button class="main" data-a="zoom" ' + (g ? '' : 'disabled ') + 'aria-label="' + L('تكبير الصورة', 'Zoom image') + '">' + (g ? '<img src="' + esc(g) + '" alt="' + esc(nm(x)) + '">' : (catArt(x) ? '<img src="' + esc(catArt(x)) + '" alt="' + esc(nm(x)) + '">' : ic(catIcon(x)))) + (g ? '<span class="zh">' + ic('search') + L('اضغط للتكبير', 'Tap to zoom') + '</span>' : '') + '</button>' +
      (imgs.length > 1 ? '<div class="th">' + imgs.map(function (u, i) { return '<button data-a="gal" data-i="' + i + '" aria-pressed="' + (i === U.gal) + '" aria-label="' + (i + 1) + '"><img src="' + esc(u) + '" alt="" loading="lazy"></button>'; }).join('') + '</div>' : '') + '</div>';
    h += '<div class="info"><div class="box hud-box"><div class="row">' + (x.brand ? '<span class="br">' + esc(x.brand) + '</span>' : '') + badges(x) + stockChip(x) + '</div><h1 class="pt">' + esc(nm(x)) + '</h1>' + (has(x.rating) ? '<div class="row">' + stars(x.rating) + '</div>' : '') +
      (has(pr) ? '<div class="price">' + money(pr) + (onSale(x) ? ' <s class="op">' + money(x.old_price) + '</s>' : '') + '</div>' : '') + '</div>';
    if (vs.length || !out) h += '<div class="box">' + (vs.length ? '<h2>' + L('الخيارات', 'Options') + '</h2><div class="row">' + vs.map(function (v) { return '<button class="opt" data-a="variant" data-id="' + esc(v.id) + '" aria-pressed="' + (String(v.id) === String(U.variant)) + '"' + (has(v.stock) && v.stock <= 0 ? ' disabled' : '') + '>' + esc(nm(v)) + '</button>'; }).join('') + '</div>' : '') +
      '<h2' + (vs.length ? ' style="margin-top:12px"' : '') + '>' + L('الكمية', 'Quantity') + '</h2><div class="qty"><button data-a="qm" aria-label="-">−</button><output>' + U.qty + '</output><button data-a="qp" aria-label="+">+</button></div></div>';
    h += '<div class="buy">' + (has(pr) ? '<div class="pr">' + money(pr) + '</div>' : '') + '<button class="add" data-a="addp" ' + (out ? 'disabled' : '') + '>' + (out ? L('نفد', 'Out of stock') : L('أضف للسلة', 'Add to cart')) + '</button>' + (out ? '' : '<button class="ghost" data-a="buynow">' + L('اشتري الآن', 'Buy now') + '</button>') + '<button class="fv bare" data-a="fav" data-id="' + esc(x.id) + '" aria-pressed="' + fav(x.id) + '" aria-label="' + L('المفضلة', 'Favorites') + '">' + ic('fav') + '</button></div>' + trust(ST.trust, 1) + payline() + '</div></div>';
    if (D.bund.length) {
      var all = [x].concat(D.bund), chosen = all.filter(function (y) { return y.id === x.id || U.bundle[y.id]; }), tot = chosen.every(function (y) { return has(y.price); }) ? chosen.reduce(function (a, y) { return a + y.price; }, 0) : null;
      h += '<section class="box" style="margin-top:16px"><h2>' + L('يشترى معه عادة', 'Frequently bought together') + '</h2><div class="bund">' + all.map(function (y, k) { return (k ? '<span class="pl">' + ic('plus') + '</span>' : '') + '<label class="bi">' + (k ? '<input type="checkbox" data-a="bundle" data-id="' + esc(y.id) + '"' + (U.bundle[y.id] ? ' checked' : '') + '>' : '<span style="height:20px"></span>') + '<span class="bth">' + (y.images && safe(y.images[0]) ? '<img src="' + esc(safe(y.images[0])) + '" alt="">' : (catArt(y) ? '<img src="' + esc(catArt(y)) + '" alt="">' : ic(catIcon(y)))) + '</span><span class="bn">' + esc(nm(y)) + '</span></label>'; }).join('') +
        '<div class="bs">' + (has(tot) ? '<span class="br">' + L('إجمالي الحزمة', 'Bundle total') + '</span><div class="pr">' + money(tot) + '</div>' : '') + '<button class="add" data-a="addbundle">' + L('أضف الحزمة', 'Add bundle') + '</button></div></div></section>';
    }
    var sp = specRows(x), desc = tx(x, 'description'), tabs = [];
    if (desc) tabs.push([L('الوصف', 'Description'), '<p class="note" style="font-size:14px;line-height:1.9">' + esc(desc) + '</p>']);
    if (sp.length) tabs.push([L('المواصفات', 'Specs'), '<table class="spec"><tbody>' + sp.map(function (r) { return '<tr><th>' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</tbody></table>']);
    if (tabs.length) { var t = Math.min(U.tab, tabs.length - 1); h += '<section class="box" id="spec" style="margin-top:16px"><div class="tabs" role="tablist">' + tabs.map(function (b, i) { return '<button role="tab" data-a="tab" data-i="' + i + '" aria-selected="' + (i === t) + '">' + esc(b[0]) + '</button>'; }).join('') + '</div>' + tabs[t][1] + '</section>'; }
    h += row(L('منتجات مشابهة', 'Similar products'), D.rel);
    return h + foot() + '</div>';
  }
  function favorites() {
    var h = '<div class="wrap"><div class="ph"><h1>' + L('المفضلة', 'Favorites') + dtag() + '</h1></div>';
    if (D.loading) return h + skeleton(4) + '</div>';
    var l = (D.favp || []).filter(function (x) { return fav(x.id); });
    if (!l.length) return h + empty(L('مفيش مفضلة', 'No favorites yet'), L('اضغط القلب على أي منتج وهيظهر هنا.', 'Tap the heart on any product and it shows here.'), '<a class="add cta" href="' + href('listing') + '">' + L('ابدأ التسوق', 'Start shopping') + '</a>') + foot() + '</div>';
    return h + '<div class="grid">' + l.map(function (x) { return card(x); }).join('') + '</div>' + foot() + '</div>';
  }
  function lines() { return D.cart.map(function (c, k) { var x = prod(c.id); return { c: c, k: k, x: x, v: x && varOf(x, c.variant), pr: x ? priceOf(x, c.variant) : null }; }); }
  function cartItemsHtml(edit) {
    return lines().map(function (r) {
      if (!r.x) return '<div class="ci">' + img(null) + '<div class="mid"><b>' + L('منتج غير متاح', 'Unavailable product') + '</b><div>' + (edit ? '<button class="rm" data-a="rm" data-k="' + r.k + '">' + L('حذف', 'Remove') + '</button>' : '') + '</div></div></div>';
      return '<div class="ci">' + img(r.x) + '<div class="mid"><a class="nl" href="' + href('product', { id: r.x.id }) + '">' + esc(nm(r.x)) + '</a>' + (r.v ? '<span class="br">' + esc(nm(r.v)) + '</span>' : (r.x.brand ? '<span class="br">' + esc(r.x.brand) + '</span>' : '')) + '<div class="row sp">' +
        (edit ? '<div class="qty"><button data-a="cm" data-k="' + r.k + '" aria-label="-">−</button><output>' + r.c.qty + '</output><button data-a="cp" data-k="' + r.k + '" aria-label="+">+</button></div>' : '<span class="br">×<span class="num">' + r.c.qty + '</span></span>') + (has(r.pr) ? '<span class="pr">' + money(r.pr * r.c.qty) + '</span>' : '') + '</div>' + (edit ? '<div><button class="rm" data-a="rm" data-k="' + r.k + '">' + L('حذف', 'Remove') + '</button></div>' : '') + '</div></div>';
    }).join('');
  }
  function totals() {
    var ls = lines().filter(function (r) { return r.x; }), ok = ls.length && ls.every(function (r) { return has(r.pr); });
    var sub = ok ? ls.reduce(function (a, r) { return a + r.pr * r.c.qty; }, 0) : null, sh = null, o = U.ships.filter(function (s) { return String(s.id) === String(U.shipId); })[0];
    if (o && has(o.price)) sh = o.price;
    var disc = U.disc && has(sub) ? Math.min(U.disc, sub) : 0;
    return { sub: sub, disc: disc, sh: sh, tot: has(sub) ? sub - disc + (sh || 0) : null };
  }
  function summary(btn, withShip) {
    var t = totals(), l = function (a, v, c) { return has(v) ? '<div class="l ' + (c || '') + '"><span>' + a + '</span><span>' + (c === 'd' ? '−' : '') + money(v) + '</span></div>' : ''; };
    return '<aside class="box sum"><h2>' + L('ملخص الطلب', 'Order summary') + '</h2><div class="cp"><input data-f="coupon" value="' + esc(U.coupon) + '" placeholder="' + L('كود الخصم', 'Coupon code') + '" aria-label="' + L('كود الخصم', 'Coupon code') + '"><button class="ghost" data-a="coupon">' + L('تطبيق', 'Apply') + '</button></div>' + (U.couponMsg ? '<p class="note" role="status">' + esc(U.couponMsg) + '</p>' : '') +
      l(L('المجموع', 'Subtotal'), t.sub) + (t.disc ? l(L('الخصم', 'Discount'), t.disc, 'd') : '') + (withShip ? l(L('الشحن', 'Shipping'), t.sh) : '') + l(L('الإجمالي', 'Total'), t.tot, 't') + payline() + (withShip ? '' : '<p class="note">' + L('الشحن يُحسب في خطوة الدفع.', 'Shipping is added at checkout.') + '</p>') + (btn || '') + '</aside>';
  }
  function cartV() {
    var h = '<div class="wrap"><div class="ph"><h1>' + L('سلة المشتريات', 'Shopping cart') + dtag() + '</h1></div>';
    if (D.loading) return h + skeleton(2) + '</div>';
    if (!D.cart.length) return h + empty(L('السلة فاضية', 'Your cart is empty'), L('ضيف منتجات من المتجر وهتظهر هنا.', 'Add products from the store and they show up here.'), '<a class="add cta" href="' + href('listing') + '">' + L('ابدأ التسوق', 'Start shopping') + '</a>') + foot() + '</div>';
    return h + '<div class="cartpage"><div class="cl">' + cartItemsHtml(true) + '</div>' + summary('<a class="add cta full" href="' + href('checkout') + '">' + L('إتمام الطلب', 'Checkout') + '</a>', false) + '</div>' + foot() + '</div>';
  }
  function checkout() {
    var h = '<div class="wrap"><div class="ph"><h1>' + L('إتمام الطلب', 'Checkout') + dtag() + '</h1></div>';
    if (D.loading) return h + skeleton(2) + '</div>';
    if (!D.cart.length) return h + empty(L('السلة فاضية', 'Your cart is empty'), L('ضيف منتجات قبل إتمام الطلب.', 'Add products before checkout.'), '<a class="add cta" href="' + href('listing') + '">' + L('ابدأ التسوق', 'Start shopping') + '</a>') + foot() + '</div>';
    var steps = [L('العنوان', 'Address'), L('الشحن', 'Shipping'), L('الدفع', 'Payment'), L('المراجعة', 'Review')];
    var st = '<ol class="steps" aria-label="' + L('خطوات الطلب', 'Checkout steps') + '">' + steps.map(function (s, i) { return '<li class="' + (i < U.step ? 'done' : i === U.step ? 'now' : '') + '"' + (i === U.step ? ' aria-current="step"' : '') + '><span class="dot num">' + (i < U.step ? ic('chk') : i + 1) + '</span><b>' + esc(s) + '</b></li>'; }).join('') + '</ol>';
    var bad = function (k) { return U.err && U.errField === k ? ' aria-invalid="true" aria-describedby="s2err"' : ''; };    var bcls = function (k) { return U.err && U.errField === k ? ' bad' : ''; };
    var f = function (k, l, w, type) { return '<label class="fld' + (w ? ' w' : '') + '"><span>' + l + '</span><input class="fldin' + bcls(k) + '" data-f="' + k + '" value="' + esc(U.form[k]) + '"' + (type ? ' type="' + type + '"' : '') + bad(k) + ' autocomplete="' + (AC[k] || 'off') + '"></label>'; };
    var AC = { name: 'name', phone: 'tel', gov: 'address-level1', city: 'address-level2', address: 'street-address' };
    var sel = function (k, l, arr) { return '<label class="fld"><span>' + l + '</span><select class="sel' + bcls(k) + '" data-f="' + k + '" data-a="sel"' + bad(k) + ' autocomplete="' + (AC[k] || 'off') + '"><option value="">' + L('اختر', 'Select') + '</option>' + arr.map(function (g) { return '<option value="' + esc(g.id) + '"' + (String(U.form[k]) === String(g.id) ? ' selected' : '') + '>' + esc(nm(g)) + '</option>'; }).join('') + '</select></label>'; };
    var body = '', govs = ST.governorates || [], pays = ST.payment_methods || [];    var gname = ''; govs.forEach(function (g) { if (String(g.id) === String(U.form.gov)) gname = tx(g, 'name') || g.id; });
    if (U.step === 0) body = '<h2>' + L('عنوان التوصيل', 'Delivery address') + '</h2><div class="fg">' + f('name', L('الاسم', 'Name')) + f('phone', L('الموبايل', 'Phone'), 0, 'tel') + (govs.length ? sel('gov', L('المحافظة', 'Governorate'), govs) : f('gov', L('المحافظة', 'Governorate'))) + f('city', L('المدينة', 'City')) + f('address', L('العنوان بالتفصيل', 'Full address'), 1) + '</div>';
    else if (U.step === 1) body = '<h2>' + L('طريقة الشحن', 'Shipping method') + '</h2>' + (U.ships.length ? '<div class="rd">' + U.ships.map(function (s) { return '<button class="ro" data-a="ship" data-id="' + esc(s.id) + '" aria-pressed="' + (String(U.shipId) === String(s.id)) + '"><span class="rr"></span><span><b>' + esc(nm(s)) + '</b>' + (tx(s, 'eta') ? '<small>' + esc(tx(s, 'eta')) + '</small>' : '') + '</span>' + (has(s.price) ? '<span class="pr">' + money(s.price) + '</span>' : '') + '</button>'; }).join('') + '</div>' : '<p class="note" style="font-size:14px">' + L('لا توجد طرق شحن لهذه المحافظة.', 'No shipping methods for this governorate.') + '</p>');
    else if (U.step === 2) body = '<h2>' + L('طريقة الدفع', 'Payment method') + '</h2>' + (pays.length ? '<div class="rd">' + pays.map(function (m) { return '<button class="ro" data-a="pay" data-id="' + esc(m.id) + '" aria-pressed="' + (String(U.payId) === String(m.id)) + '"><span class="rr"></span><span><b>' + esc(nm(m)) + '</b>' + (tx(m, 'text') ? '<small>' + esc(tx(m, 'text')) + '</small>' : '') + '</span></button>'; }).join('') + '</div>' : '<p class="note" style="font-size:14px">' + L('لا توجد طرق دفع مفعّلة.', 'No payment methods enabled.') + '</p>');
    else body = '<h2>' + L('مراجعة الطلب', 'Review order') + '</h2><div class="cl">' + cartItemsHtml(false) + '</div><p class="note" style="font-size:13.5px">' + esc(U.form.name) + ' · <span class="num">' + esc(U.form.phone) + '</span><br>' + esc(U.form.address) + (U.form.city ? '، ' + esc(U.form.city) : '') + (gname ? ' - ' + esc(gname) : '') + '</p>';
    var nav = (U.err ? '<p class="err" id="s2err" role="alert" tabindex="-1">' + esc(U.err) + '</p>' : '') + '<div class="sn">' + (U.step > 0 ? '<button class="ghost" data-a="back">' + L('رجوع', 'Back') + '</button>' : '<a class="ghost lk" href="' + href('cart') + '">' + L('للسلة', 'To cart') + '</a>') + (U.step < 3 ? '<button class="add" data-a="next">' + L('التالي', 'Next') + '</button>' : '<button class="add" data-a="place"' + (U.busy ? ' disabled' : '') + '>' + (U.busy ? L('جاري الإرسال', 'Sending') : L('تأكيد الطلب', 'Confirm order')) + '</button>') + '</div>';
    return h + st + '<div class="cartpage"><section class="box">' + body + nav + '</section>' + summary('', true) + '</div>' + foot() + '</div>';
  }
  function goTrack() { var el = root.querySelector('[data-f="trackNo"]'); var tv = el ? el.value.trim() : ''; if (/^\d{1,12}$/.test(tv)) location.href = href('confirm', { order: tv }); }
  function confirmV() {
    if (!D.order) return '<div class="wrap"><div class="card" style="padding:18px;max-width:520px;margin:24px auto"><h1 style="margin:0 0 10px">' + L('تتبع طلبك', 'Track your order') + '</h1><form data-tf="track"><label class="fld"><span>' + L('رقم الطلب', 'Order number') + '</span><input inputmode="numeric" data-f="trackNo" value="" autocomplete="off"></label><div class="row" style="margin-top:10px"><button class="add cta" type="submit" data-a="track">' + L('تتبع', 'Track') + '</button></div></form></div>' + foot() + '</div>';
    var h = '<div class="wrap"><div class="ok-wrap"><div class="okc" aria-hidden="true"><span class="ring"></span>' + ic('chk') + '</div><h1>' + L('تم استلام طلبك', 'Your order is received') + dtag() + '</h1>';
    if (D.order) h += '<p class="note" style="font-size:14px">' + L('رقم الطلب', 'Order number') + ': <b class="num">' + esc(D.order) + '</b></p>';
    if (D.track && D.track.status) {
      var keys = ['received', 'preparing', 'shipped', 'delivered'], ts = [L('تم استلام الطلب', 'Order received'), L('قيد التجهيز', 'Preparing'), L('تم الشحن', 'Shipped'), L('تم التسليم', 'Delivered')], at = Math.max(0, keys.indexOf(D.track.status));
      h += '<ol class="tl">' + ts.map(function (x, i) { return '<li class="' + (i === at ? 'now' : '') + '"><span class="dot"></span><b>' + esc(x) + '</b></li>'; }).join('') + '</ol>';
    }
    var lo = null; try { lo = JSON.parse(sessionStorage.getItem('uno_last_order') || 'null'); } catch (e) { lo = null; }
    if (lo && String(lo.no) === String(D.order) && lo.totals) {
      h += '<div class="card" style="padding:14px;text-align:start;margin:10px 0">' + (lo.items || []).map(function (i) { return '<div class="row" style="justify-content:space-between"><span>' + esc(i.name_ar) + ' x' + esc(i.qty) + '</span><span>' + money(Number(i.price) * Number(i.qty)) + '</span></div>'; }).join('') +
        '<hr><div class="row" style="justify-content:space-between"><span>' + L('المجموع', 'Subtotal') + '</span><span>' + money(Number(lo.totals.subtotal)) + '</span></div>' +
        '<div class="row" style="justify-content:space-between"><span>' + L('الشحن', 'Shipping') + '</span><span>' + money(Number(lo.totals.shipping)) + '</span></div>' +
        '<div class="row" style="justify-content:space-between"><b>' + L('الإجمالي', 'Total') + '</b><b>' + money(Number(lo.totals.total)) + '</b></div></div>';
    }
    return h + '<div class="row" style="justify-content:center"><a class="add cta" href="' + href('listing') + '">' + L('متابعة التسوق', 'Continue shopping') + '</a></div></div>' + foot() + '</div>';
  }
  /* overlays */
  function filterSheet() {
    if (U.panel !== 'filter') return '';
    var br = (D.facets && D.facets.brands) || (ST.brands || []), rat = D.list.some(function (x) { return has(x.rating); });
    return dlg('sheet', L('بحث وتصفية', 'Search and filter'), '<div class="mh"><b>' + L('بحث وتصفية', 'Search and filter') + '</b><button class="ib" data-a="panel" data-v="" aria-label="' + L('إغلاق', 'Close') + '">' + ic('x') + '</button></div>' +
      '<label class="fld"><span>' + L('بحث', 'Search') + '</span><input type="search" data-f="q" value="' + esc(U.q) + '" placeholder="' + L('ابحث بالاسم أو الماركة', 'Search by name or brand') + '"></label>' +
      '<h3>' + L('السعر', 'Price') + '</h3><div class="row"><label class="fld sm"><span>' + L('من', 'From') + '</span><input inputmode="numeric" data-f="minPrice" value="' + esc(has(U.f.minPrice) ? U.f.minPrice : '') + '"></label><label class="fld sm"><span>' + L('إلى', 'To') + '</span><input inputmode="numeric" data-f="maxPrice" value="' + esc(has(U.f.maxPrice) ? U.f.maxPrice : '') + '"></label></div>' +
      '<h3>' + L('التوفر', 'Availability') + '</h3><label class="ck"><input type="checkbox" data-a="stock"' + (U.f.inStock ? ' checked' : '') + '><span>' + L('المتوفر فقط', 'In stock only') + '</span></label>' +
      (br.length ? '<h3>' + L('الماركة', 'Brand') + '</h3>' + br.map(function (b) { return '<label class="ck"><input type="checkbox" data-a="brand" data-id="' + esc(b) + '"' + (U.f.brands.indexOf(b) > -1 ? ' checked' : '') + '><span>' + esc(b) + '</span></label>'; }).join('') : '') +
      (rat ? '<h3>' + L('التقييم', 'Rating') + '</h3><label class="ck"><input type="checkbox" data-a="rate"' + (U.f.minRating ? ' checked' : '') + '><span>' + L('4 فأكثر', '4 and up') + '</span></label>' : '') +
      '<div class="sn"><button class="ghost" data-a="reset">' + L('مسح', 'Clear') + '</button><button class="add" data-a="apply">' + L('عرض النتائج', 'Show results') + '</button></div>');
  }
  function quick() {
    var x = U.panel === 'qv' ? prod(U.qv) : null; if (!x) return '';
    var multi = x.variants && x.variants.length > 1, out = stockState(x) === 'out';
    return dlg('modal', nm(x), '<button class="ib x" data-a="panel" data-v="" aria-label="' + L('إغلاق', 'Close') + '">' + ic('x') + '</button><div class="qvg">' + img(x, 'big') + '<div>' + (x.brand ? '<span class="br">' + esc(x.brand) + '</span>' : '') + '<h2>' + esc(nm(x)) + '</h2>' + stars(x.rating) + ' ' + stockChip(x) + (has(x.price) ? '<div class="price">' + money(x.price) + (onSale(x) ? ' <s class="op">' + money(x.old_price) + '</s>' : '') + '</div>' : '') +
      (tx(x, 'description') ? '<p class="note">' + esc(tx(x, 'description')) + '</p>' : '') + '<div class="row">' + (multi ? '' : '<button class="add" data-a="add" data-id="' + esc(x.id) + '"' + (out ? ' disabled' : '') + '>' + L('أضف للسلة', 'Add to cart') + '</button>') + '<a class="ghost lk" href="' + href('product', { id: x.id }) + '">' + L('التفاصيل', 'Details') + '</a></div></div></div>');
  }
  function compare() {
    var list = U.cmp.map(prod).filter(Boolean), tray = '';
    if (list.length) tray = '<div class="ctray"><div class="row">' + list.map(function (x) { return '<span class="chip on">' + esc(nm(x)) + ' <button class="cx" data-a="cmp" data-id="' + esc(x.id) + '" aria-label="' + L('إزالة', 'Remove') + '">' + ic('x') + '</button></span>'; }).join('') + '</div><button class="add" data-a="panel" data-v="cmp"' + (list.length < 2 ? ' disabled' : '') + '>' + L('قارن', 'Compare') + ' <span class="num">' + list.length + '</span></button></div>';
    if (U.panel !== 'cmp' || list.length < 2) return tray;
    var keys = [], seen = {}; list.forEach(function (x) { specRows(x).forEach(function (r) { if (!seen[r[0]]) { seen[r[0]] = 1; keys.push(r[0]); } }); });
    var rows = []; if (list.some(function (x) { return has(x.price); })) rows.push([L('السعر', 'Price'), function (x) { return has(x.price) ? money(x.price) : '—'; }]);
    if (list.some(function (x) { return has(x.stock); })) rows.push([L('التوفر', 'Availability'), function (x) { var s = stockState(x); return s ? esc(s === 'out' ? L('نفد', 'Out of stock') : s === 'low' ? L('كمية محدودة', 'Low stock') : L('متوفر', 'In stock')) : '—'; }]);
    if (list.some(function (x) { return has(x.rating); })) rows.push([L('التقييم', 'Rating'), function (x) { return has(x.rating) ? '<span class="num">' + esc(x.rating) + '</span>' : '—'; }]);
    keys.forEach(function (k) { rows.push([esc(k), function (x) { var r = specRows(x).filter(function (y) { return y[0] === k; })[0]; return r ? esc(r[1]) : '—'; }]); });
    return tray + dlg('modal wide', L('مقارنة', 'Compare'), '<button class="ib x" data-a="panel" data-v="" aria-label="' + L('إغلاق', 'Close') + '">' + ic('x') + '</button><h2>' + L('مقارنة المنتجات', 'Product comparison') + '</h2><div class="tw"><table class="spec cmpt"><thead><tr><th></th>' + list.map(function (x) { return '<th>' + esc(nm(x)) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr><th>' + r[0] + '</th>' + list.map(function (x) { return '<td>' + r[1](x) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>');
  }
  function zoomLayer() {
    var x = D.product, u = x && x.images && ph(x, safe(x.images[U.gal]));
    if (!U.zoom || !u) return '';
    return dlg('lb', L('عرض مكبر', 'Zoomed view'), '<button class="ib x" data-a="zoom" aria-label="' + L('إغلاق', 'Close') + '">' + ic('x') + '</button><div class="lbi" data-z><img src="' + esc(u) + '" alt="' + esc(nm(x)) + '"></div><p class="note" style="text-align:center">' + L('حرّك المؤشر أو اسحب لتكبير التفاصيل.', 'Move the pointer or drag to inspect details.') + '</p>');
  }
  function render() {
    var h = document.documentElement; document.title = ({ home: L('الرئيسية', 'Home'), listing: L('المتجر', 'Store'), product: L('المنتج', 'Product'), favorites: L('المفضلة', 'Favorites'), cart: L('السلة', 'Cart'), checkout: L('إتمام الطلب', 'Checkout'), confirm: L('تأكيد الطلب', 'Order confirmation') }[page] || document.title) + ' · ' + L('أونو', 'Uno'); h.lang = lang; h.dir = lang === 'en' ? 'ltr' : 'rtl'; h.setAttribute('data-theme', theme);
    if (!A) { root.className = 's2'; root.innerHTML = bootErr ? '<main><div class="wrap">' + (function () { var on = null; try { on = new URLSearchParams(location.search).get('order'); } catch (e) { on = null; } var rt = '<a class="add cta" href="' + esc(location.href) + '">' + L('إعادة المحاولة', 'Try again') + '</a>'; if (on && /^\d{1,12}$/.test(on)) return empty(L('تم استلام طلبك', 'Your order is received'), L('رقم الطلب: ', 'Order number: ') + on + ' . ' + L('تعذر تحميل بقية البيانات الآن.', 'The rest of the page could not load right now.'), rt); return empty(L('المتجر غير متصل', 'Store not connected'), L('بيانات المتجر غير متاحة الآن.', 'Store data is not available right now.'), rt); })() + foot() + '</div></main>' : '<main><div class="wrap">' + bootload() + foot() + '</div></main>'; return; }
    var act = document.activeElement, keepF = act && act.getAttribute && act.getAttribute('data-f'), pos = act && act.selectionStart;
    var pg = { home: home, listing: listing, product: product, favorites: favorites, cart: cartV, checkout: checkout, confirm: confirmV }[page]();
    root.className = 's2' + (page === 'product' && D.product ? ' has-buy' : '') + (U.cmp.length ? ' has-cmp' : '');
    root.innerHTML = '<a class="skip" href="' + location.pathname + '#main">' + L('انتقل إلى المحتوى', 'Skip to content') + '</a>' + head() + '<main id="main" tabindex="-1">' + pg + '</main>' + tabbar() + bot() + compare() + mega() + filterSheet() + quick() + zoomLayer();
    watchBot();
    var d = root.querySelector('dialog.ov');
    root.querySelectorAll('dialog.ov').forEach(function (x) { try { x.showModal(); } catch (e) { x.setAttribute('open', ''); } });
    document.body.classList.toggle('s2-lock', !!d);
    if (!d && U.retSel) { var re = root.querySelectorAll(U.retSel)[U.retIdx || 0] || root.querySelector(U.retSel); U.retSel = ''; if (re) { re.focus(); return; } }
    if (U.focusF) { var ef = U.focusF === '_' ? root.querySelector('#s2err') : root.querySelector('[data-f="' + U.focusF + '"]'); U.focusF = ''; if (ef) { ef.focus(); return; } }
    if (keepF) { var el = root.querySelector('[data-f="' + keepF + '"]'); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) {} } }
    else if (d && !d.contains(document.activeElement)) { var f = d.querySelector('button,input'); if (f) f.focus(); }
  }
  function toggle(a, v) { var k = a.indexOf(v); if (k > -1) a.splice(k, 1); else a.push(v); }
  function addCart(id, qty, variant) {
    var c = cartItems(), f = c.filter(function (r) { return r.id === id && String(r.variant || '') === String(variant || ''); })[0];
    if (f) f.qty += qty; else { var r = { id: id, qty: qty }; if (variant) r.variant = variant; c.push(r); }
    return p(A.cart.set(c)).then(function () { D.cart = cartItems(); });
  }
  function setCart(c) { return p(A.cart.set(c)).then(function () { D.cart = cartItems(); return getMany(D.cart.map(function (r) { return r.id; })); }); }
  function shipLoad() { U.ships = []; U.shipId = ''; if (!U.form.gov || !A.shipping) return p(); return p(A.shipping(U.form.gov)).then(function (r) { U.ships = (r && r.options) || []; }).catch(function () { U.ships = []; }); }
  function applyF() { var mn = parseFloat(U.f.minPrice), mx = parseFloat(U.f.maxPrice); U.f.minPrice = isFinite(mn) ? mn : null; U.f.maxPrice = isFinite(mx) ? mx : null; }
  function closeAll() { U.panel = ''; U.zoom = false; render(); }
  root.addEventListener('cancel', function (e) { e.preventDefault(); closeAll(); }, true);
  root.addEventListener('click', function (e) {
    if (e.target.tagName === 'DIALOG') { var rc = e.target.getBoundingClientRect(); if (e.clientX < rc.left || e.clientX > rc.right || e.clientY < rc.top || e.clientY > rc.bottom) closeAll(); return; }
    var b = e.target.closest('[data-a]'); if (!b || b.tagName === 'INPUT' || b.tagName === 'SELECT') return;
    U.retIdx = 0; var a = b.getAttribute('data-a'), id = b.getAttribute('data-id'), i = Number(b.getAttribute('data-i')), k = Number(b.getAttribute('data-k')), v = b.getAttribute('data-v'), y = window.scrollY, again = false;
    if (a === 'zoom' && U.zoom && e.target.closest('.lb') && !e.target.closest('.x')) return;
    if (a === 'lang') { lang = lang === 'ar' ? 'en' : 'ar'; wr('uno-lang', lang); }
    else if (a === 'theme') { theme = theme === 'dark' ? 'light' : 'dark'; wr('uno-theme', theme); }
    else if (a === 'retry') { loadPage(); return; }
    else if (a === 'track') { e.preventDefault(); goTrack(); return; }
    else if (a === 'tip') U.tip = !U.tip;
    else if (a === 'panel') { U.panel = U.panel === v ? '' : v; if (v) U.retSel = '[data-a="panel"][data-v="' + v + '"]'; U.retIdx = Array.prototype.indexOf.call(root.querySelectorAll(U.retSel), b); }
    else if (a === 'fav') { toggle(FAV, id); saveFav(); if (page === 'favorites') loadPage(); }
    else if (a === 'qv') { U.qv = id; U.panel = 'qv'; U.retSel = '[data-a="qv"][data-id="' + id + '"]'; }
    else if (a === 'cmp') { if (U.cmp.indexOf(id) > -1) toggle(U.cmp, id); else if (U.cmp.length < 3) U.cmp.push(id); if (U.cmp.length < 2 && U.panel === 'cmp') U.panel = ''; }
    else if (a === 'add') { addCart(id, 1, '').then(function () { if (U.panel === 'qv') U.panel = ''; render(); }); return; }
    else if (a === 'addp' || a === 'buynow') { var x = D.product; addCart(x.id, U.qty, U.variant).then(function () { if (a === 'buynow') location.href = href('checkout'); else render(); }); return; }
    else if (a === 'addbundle') { var x2 = D.product, chain = addCart(x2.id, 1, U.variant); D.bund.forEach(function (z) { if (U.bundle[z.id]) chain = chain.then(function () { return addCart(z.id, 1, ''); }); }); chain.then(render); return; }
    else if (a === 'cat') { U.cat = id; U.q = ''; again = true; }
    else if (a === 'variant') U.variant = id; else if (a === 'tab') U.tab = i; else if (a === 'gal') U.gal = i;
    else if (a === 'hero') { U.hero = i; var tr = root.querySelector('.hs-track'); if (tr) tr.scrollTo({ left: (lang === 'en' ? 1 : -1) * i * tr.clientWidth, behavior: 'smooth' }); }
    else if (a === 'view') U.view = v;
    else if (a === 'reset') { U.f = { inStock: false, brands: [], minRating: 0, minPrice: null, maxPrice: null }; U.q = ''; again = true; }
    else if (a === 'apply') { applyF(); U.panel = ''; if (page !== 'listing') { location.href = href('listing', { q: U.q }); return; } again = true; }
    else if (a === 'zoom') { U.zoom = !U.zoom; if (U.zoom) U.retSel = '[data-a="zoom"]'; }
    else if (a === 'qm') U.qty = Math.max(1, U.qty - 1); else if (a === 'qp') U.qty = Math.min(99, U.qty + 1);
    else if (a === 'cm' || a === 'cp' || a === 'rm') { var c = cartItems(); if (a === 'rm') c.splice(k, 1); else c[k].qty = Math.max(1, Math.min(99, c[k].qty + (a === 'cp' ? 1 : -1))); setCart(c).then(render); return; }
    else if (a === 'coupon') {
      var code = ((root.querySelector('[data-f="coupon"]') || {}).value || '').trim(); U.coupon = code;
      if (!code || !A.coupon) { U.disc = 0; U.couponMsg = ''; }
      else { p(A.coupon(code)).then(function (r) { r = r || {}; U.disc = r.valid ? Number(r.discount) || 0 : 0; U.couponMsg = tx(r, 'message') || (r.valid ? L('تم تطبيق الكود', 'Code applied') : L('الكود غير صحيح', 'Invalid code')); render(); }).catch(function () { U.disc = 0; U.couponMsg = L('تعذر التحقق من الكود', 'Could not check the code'); render(); }); return; }
    }
    else if (a === 'next') {
      U.err = '';
      if (U.step === 0) {
        var m = ['name', 'phone', 'gov', 'address'].filter(function (q2) { return !String(U.form[q2]).trim(); });
        if (m.length) { U.err = L('أكمل الاسم والموبايل والمحافظة والعنوان.', 'Fill in name, phone, governorate and address.'); U.errField = m[0]; U.focusF = m[0]; }
        else if (!/^[0-9+\s-]{7,16}$/.test(U.form.phone.trim())) { U.err = L('رقم الموبايل غير صحيح.', 'The phone number is not valid.'); U.errField = 'phone'; U.focusF = 'phone'; }
        else { shipLoad().then(function () { U.step = 1; render(); window.scrollTo(0, y); }); return; }
      }
      else if (U.step === 1) { if (!U.shipId && U.ships.length) { U.err = L('اختر طريقة الشحن.', 'Choose a shipping method.'); U.errField = '_'; U.focusF = '_'; } else U.step = 2; }
      else if (U.step === 2) { if (!U.payId && (ST.payment_methods || []).length) { U.err = L('اختر طريقة الدفع.', 'Choose a payment method.'); U.errField = '_'; U.focusF = '_'; } else U.step = 3; }
    }
    else if (a === 'back') { U.step = Math.max(0, U.step - 1); U.err = ''; }
    else if (a === 'ship') U.shipId = id; else if (a === 'pay') U.payId = id;
    else if (a === 'place') {
      if (U.busy) return; U.busy = true; U.err = '';
      var pt = totals();
      var payload = { items: D.cart.map(function (r) { var o = { id: r.id, qty: r.qty }; if (r.variant) o.variant = r.variant; return o; }), customer: { name: U.form.name.trim(), phone: U.form.phone.trim() }, address: { governorate: U.form.gov, city: U.form.city.trim(), line: U.form.address.trim() }, shipping_id: U.shipId, payment_id: U.payId, coupon: U.disc ? U.coupon.trim() : '', lang: lang, expected_total: has(pt.tot) ? Math.round(pt.tot * 100) / 100 : undefined };
      var fail = function (r) { U.busy = false; U.err = (r && (tx(r, 'error') || (typeof r.error === 'string' ? r.error : ''))) || L('تعذر إتمام الطلب. حاول مرة أخرى.', 'Could not place the order. Please try again.'); render(); };
      p(A.placeOrder(payload)).then(function (r) {
        if (r && r.ok) { U.busy = false; p(A.cart.clear()).then(function () { location.href = href('confirm', { order: r.order_no }); }); return; }
        if (r && r.changed) {
          /* a price or the shipping rate moved under the shopper: nothing was booked. Drop the cached
             products and shipping so the page re-renders the fresh figures before the next confirmation. */
          D.cart.forEach(function (c) { delete PC[c.id]; });
          U.busy = false; U.err = (typeof r.error === 'string' && r.error) || L('تغيّر إجمالي الطلب. راجع الطلب وأكّد من جديد.', 'The order total changed. Review the order and confirm again.');
          shipLoad().then(function () { loadPage(); });
          return;
        }
        fail(r);
      }).catch(function () { fail(null); });
      render(); return;
    }
    else return;
    render(); window.scrollTo(0, y); if (again) loadPage();
  });
  root.addEventListener('submit', function (e) { if (e.target && e.target.getAttribute && e.target.getAttribute('data-tf') === 'track') { e.preventDefault(); goTrack(); } });
  root.addEventListener('input', function (e) {
    var t = e.target, f = t.getAttribute && t.getAttribute('data-f'); if (!f) return;
    if (f === 'q') U.q = t.value; else if (f === 'minPrice' || f === 'maxPrice') U.f[f] = t.value; else if (f === 'coupon') U.coupon = t.value; else if (t.tagName === 'INPUT' && Object.prototype.hasOwnProperty.call(U.form, f)) U.form[f] = t.value;
  });
  root.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.getAttribute && e.target.getAttribute('data-f') === 'q') { applyF(); U.panel = ''; if (page !== 'listing') { location.href = href('listing', { q: U.q }); return; } loadPage(); } });
  root.addEventListener('change', function (e) {
    var t = e.target, a = t.getAttribute('data-a'), f = t.getAttribute('data-f');
    if (a === 'sort') { U.sort = t.value; loadPage(); }
    else if (a === 'sel') { U.form[f] = t.value; if (f === 'gov') { U.ships = []; U.shipId = ''; } render(); }
    else if (a === 'stock') { U.f.inStock = t.checked; applyF(); loadPage(); }
    else if (a === 'rate') { U.f.minRating = t.checked ? 4 : 0; applyF(); loadPage(); }
    else if (a === 'brand') { toggle(U.f.brands, t.getAttribute('data-id')); applyF(); loadPage(); }
    else if (a === 'bundle') { U.bundle[t.getAttribute('data-id')] = t.checked; render(); }
  });
  root.addEventListener('pointermove', function (e) { var z = e.target.closest('[data-z]'); if (z) { var r = z.getBoundingClientRect(); z.style.setProperty('--zx', ((e.clientX - r.left) / r.width * 100) + '%'); z.style.setProperty('--zy', ((e.clientY - r.top) / r.height * 100) + '%'); } });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && (U.panel || U.zoom)) { U.panel = ''; U.zoom = false; render(); } });
  /* boot */
  render();
  setTimeout(function () { if (!A && !bootErr) { bootErr = true; render(); } }, 15000);
  ensure().then(function () { A = window.UNO_STORE; return loadCommon().catch(function () { return new Promise(function (r) { setTimeout(r, 700); }).then(loadCommon); }); }).then(function () {
    var om = demo && /^(mega|filter|qv|cmp|zoom)$/.exec(qs.get('open') || '');
    if (!om) return;
    if (om[0] === 'zoom') U.zoom = true; else U.panel = om[0];
    if (om[0] === 'qv' || om[0] === 'cmp') return getList({}).then(function (r) { U.qv = r.items[1] && r.items[1].id; U.cmp = r.items.slice(0, 3).map(function (x) { return x.id; }); });
  }).then(function () { loadPage(); }).catch(function () { A = null; bootErr = true; render(); });
})();
