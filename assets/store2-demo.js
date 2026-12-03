/* store2-demo: demo adapter for the storefront prototype. Loaded only with ?demo=1 and only when no real window.UNO_STORE exists.
   Implements the same interface the real adapter must provide. All values are placeholders and the data is flagged demo. Nothing is written anywhere except sessionStorage for the demo cart. */
(function () {
  'use strict';
  /* never replace a real adapter - unless the page asked for the demo with ?demo=1 */
  if (window.UNO_STORE && new URLSearchParams(location.search).get('demo') !== '1') return;
  var CK = 'uno_cart_demo';
  var cats = [
    { id: 'c1', name_ar: 'راوترات', name_en: 'Routers', children: [{ id: 'c1a', name_ar: 'راوتر منزلي', name_en: 'Home router' }, { id: 'c1b', name_ar: 'راوتر مكتبي', name_en: 'Office router' }, { id: 'c1c', name_ar: 'موسع شبكة', name_en: 'Range extender' }] },
    { id: 'c2', name_ar: 'كاميرات', name_en: 'Cameras', children: [{ id: 'c2a', name_ar: 'كاميرا داخلية', name_en: 'Indoor camera' }, { id: 'c2b', name_ar: 'كاميرا خارجية', name_en: 'Outdoor camera' }, { id: 'c2c', name_ar: 'أنظمة تسجيل', name_en: 'Recorders' }] },
    { id: 'c3', name_ar: 'شبكات', name_en: 'Networking', children: [{ id: 'c3a', name_ar: 'سويتشات', name_en: 'Switches' }, { id: 'c3b', name_ar: 'كابلات', name_en: 'Cables' }, { id: 'c3c', name_ar: 'وصلات', name_en: 'Connectors' }] },
    { id: 'c4', name_ar: 'إكسسوارات', name_en: 'Accessories', children: [{ id: 'c4a', name_ar: 'حوامل', name_en: 'Mounts' }, { id: 'c4b', name_ar: 'شواحن', name_en: 'Chargers' }, { id: 'c4c', name_ar: 'حافظات', name_en: 'Cases' }] }
  ];
  var now = Date.now();
  function mk(n, o) {
    var p = { id: 'demo-' + n, name_ar: 'منتج تجريبي ' + n, name_en: 'Demo product ' + n, demo: true, images: [] };
    for (var k in o) p[k] = o[k];
    return p;
  }
  var specsA = { 'المعالج': 'قيمة تجريبية', 'الذاكرة': 'قيمة تجريبية', 'الاتصال': 'قيمة تجريبية' };
  var specsB = [{ name_ar: 'المعالج', name_en: 'Processor', value: 'Demo value' }, { name_ar: 'الاتصال', name_en: 'Connectivity', value: 'Demo value' }, { name_ar: 'الضمان', name_en: 'Warranty', value: 'Demo value' }];
  var items = [
    mk(1, { brand: 'ماركة تجريبية 1', price: 100, stock: 3, category: 'c1', created_at: new Date(now - 5 * 864e5).toISOString(), rating: 4.5, specs: specsB, description_ar: 'وصف تجريبي قصير.', description_en: 'Short demo description.', variants: [{ id: 'v1', name_ar: 'أسود', name_en: 'Black' }, { id: 'v2', name_ar: 'أبيض', name_en: 'White' }], bundle: ['demo-2', 'demo-4'] }),
    mk(2, { brand: 'ماركة تجريبية 1', price: 100, old_price: 130, stock: 40, category: 'c1', rating: 4, specs: specsB }),
    mk(3, { brand: 'ماركة تجريبية 2', price: 120, stock: 0, category: 'c2', specs: specsB }),
    mk(4, { brand: 'ماركة تجريبية 2', price: 90, stock: 25, category: 'c2', created_at: new Date(now - 3 * 864e5).toISOString() }),
    mk(5, { price: 70, stock: 12, category: 'c3', specs: specsA }),
    mk(6, { brand: 'ماركة تجريبية 3', price: 60, old_price: 80, stock: 2, category: 'c3', rating: 3.5 }),
    mk(7, { brand: 'ماركة تجريبية 3', price: 50, stock: 30, category: 'c4' }),
    mk(8, { brand: 'ماركة تجريبية 1', price: 40, stock: 18, category: 'c4', rating: 5, specs: specsA })
  ];
  function catOf(id) { var r = []; cats.forEach(function (c) { if (c.id === id) r = r.concat(c.children.map(function (x) { return x.id; }), [id]); c.children.forEach(function (s) { if (s.id === id) r.push(id); }); }); return r; }
  function by(id) { return items.filter(function (p) { return p.id === id; })[0] || null; }
  function readCart() { try { var v = sessionStorage.getItem(CK); if (v) return JSON.parse(v); } catch (e) {} return null; }
  function writeCart(a) { try { sessionStorage.setItem(CK, JSON.stringify(a)); } catch (e) {} }
  window.UNO_STORE = {
    isDemo: true,
    settings: function () {
      return {
        demo: true, currency_ar: 'ج.م', currency_en: 'EGP', low_stock: 5,
        governorates: [{ id: 'g1', name_ar: 'محافظة تجريبية 1', name_en: 'Demo governorate 1' }, { id: 'g2', name_ar: 'محافظة تجريبية 2', name_en: 'Demo governorate 2' }],
        payment_methods: [{ id: 'p1', name_ar: 'طريقة دفع تجريبية 1', name_en: 'Demo payment 1' }, { id: 'p2', name_ar: 'طريقة دفع تجريبية 2', name_en: 'Demo payment 2' }],
        banners: [{ title_ar: 'عرض تجريبي واحد', title_en: 'Demo offer one', text_ar: 'نص ترويجي توضيحي للشكل فقط', text_en: 'Illustrative promo text for layout only', link: 'listing' }, { title_ar: 'وصل حديثا', title_en: 'New arrivals', text_ar: 'مساحة لحملة جديدة', text_en: 'Space for a new campaign', link: 'listing' }, { title_ar: 'تحكم من لوحة الإدارة', title_en: 'Managed from admin', text_ar: 'الصورة والنص والرابط من الإعدادات', text_en: 'Image, text and link come from settings', link: 'listing' }],
        promo: { title_ar: 'عروض الأسبوع', title_en: 'Weekly offers', text_ar: 'شكل توضيحي للقسم الترويجي.', text_en: 'Illustration of the promo tile.', link: 'listing' },
        trust: [{ icon: 'truck', title_ar: 'توصيل', title_en: 'Delivery', text_ar: 'حسب أسعار الشحن', text_en: 'Per shipping rates' }, { icon: 'undo', title_ar: 'استرجاع', title_en: 'Returns', text_ar: 'حسب سياسة المتجر', text_en: 'Per store policy' }, { icon: 'shield', title_ar: 'ضمان', title_en: 'Warranty', text_ar: 'حسب بيانات المنتج', text_en: 'Per product data' }],
        brands: ['ماركة تجريبية 1', 'ماركة تجريبية 2', 'ماركة تجريبية 3']
      };
    },
    categories: function () { return cats; },
    getProducts: function (q) {
      q = q || {}; var f = q.filters || {}, r = items.slice();
      if (q.category) { var ids = catOf(q.category); r = r.filter(function (p) { return ids.indexOf(p.category) > -1; }); }
      if (q.q) { var s = String(q.q).toLowerCase(); r = r.filter(function (p) { return (p.name_ar + ' ' + p.name_en + ' ' + (p.brand || '')).toLowerCase().indexOf(s) > -1; }); }
      var facets = { brands: [] }; r.forEach(function (p) { if (p.brand && facets.brands.indexOf(p.brand) < 0) facets.brands.push(p.brand); });
      if (f.inStock) r = r.filter(function (p) { return p.stock > 0; });
      if (f.onSale) r = r.filter(function (p) { return p.old_price > p.price; });
      if (f.brands && f.brands.length) r = r.filter(function (p) { return f.brands.indexOf(p.brand) > -1; });
      if (f.minRating) r = r.filter(function (p) { return p.rating >= f.minRating; });
      if (f.minPrice != null) r = r.filter(function (p) { return p.price >= f.minPrice; });
      if (f.maxPrice != null) r = r.filter(function (p) { return p.price <= f.maxPrice; });
      if (q.sort === 'price_asc') r.sort(function (a, b) { return a.price - b.price; });
      else if (q.sort === 'price_desc') r.sort(function (a, b) { return b.price - a.price; });
      else if (q.sort === 'rating') r.sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); });
      else if (q.sort === 'newest') r.sort(function (a, b) { return Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0); });
      return Promise.resolve({ items: r, total: r.length, facets: facets });
    },
    getProduct: function (id) { return Promise.resolve(by(id)); },
    cart: {
      get: function () {
        var c = readCart();
        if (!c) { c = /store2-(cart|checkout)/.test(location.pathname) ? [{ id: 'demo-1', qty: 1, variant: 'v1' }, { id: 'demo-2', qty: 2 }] : []; writeCart(c); }
        return c;
      },
      set: function (a) { writeCart(a); return a; },
      clear: function () { writeCart([]); }
    },
    shipping: function (gov) { return Promise.resolve(gov ? { options: [{ id: 's1', name_ar: 'شحن تجريبي 1', name_en: 'Demo shipping 1', price: 40, eta_ar: 'مدة تجريبية', eta_en: 'Demo time' }, { id: 's2', name_ar: 'شحن تجريبي 2', name_en: 'Demo shipping 2', price: 60 }] } : { options: [] }); },
    coupon: function (code) { return Promise.resolve(String(code).toUpperCase() === 'DEMO' ? { valid: true, discount: 10, message_ar: 'كوبون تجريبي مطبّق', message_en: 'Demo coupon applied' } : { valid: false, message_ar: 'الكود غير صحيح', message_en: 'Invalid code' }); },
    placeOrder: function () { return Promise.resolve({ ok: true, order_no: 'ORD-DEMO' }); },
    track: function () { return Promise.resolve({ status: 'received' }); }
  };
})();
