/* store-adapter v2 (STAGING, not linked): window.UNO_STORE for store2.js v3, backed by the real store RPCs.
   Never invents data: a product is returned only when it is real (not demo), has a price > 0 and an image.
   Cart is kept in its own key (uno_cart2, array of {id, qty, variant}); the live store's uno_cart is untouched.
   placeOrder is called only from the shopper's own submit. The server refuses demo products and unset shipping. */
(function () {
  'use strict';
  var c = window.UNO_CFG, CK = 'uno_cart2';
  function tok() { try { var s = JSON.parse(localStorage.getItem('uno_cs') || 'null'); if (s && s.access_token && (!s.expires_at || s.expires_at * 1000 > Date.now() + 30000)) return s.access_token; } catch (e) {} return c.key; }
  var ARG = { store_search: 'a', store_shipping_rates: 'a', store_coupon_check: 'a', store_order_create: 'p', store_variants_get: 'a', store_order_track: 'a' };
  function rpc(fn, a) {
    var body = {}; if (ARG[fn]) body[ARG[fn]] = a || {};
    return fetch(c.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: c.key, Authorization: 'Bearer ' + tok() }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) { var e = new Error((j && (j.message || j.error)) || 'request failed'); e.status = r.status; throw e; } return j; }); });
  }
  function real(p) { return p && !p.demo && Number(p.price) > 0 && (p.image || (p.images && p.images.length)); }
  function brandName(b) { return b && (b.en || b.ar) ? (b.ar || b.en) : ''; }
  function map(p) {
    var st = Number(p.stock), hasOld = p.old_price != null && Number(p.old_price) > Number(p.price);
    var o = {
      id: p.id, slug: p.slug, name_ar: (p.name && p.name.ar) || '', name_en: (p.name && p.name.en) || '',
      brand: brandName(p.brand), price: Number(p.price), old_price: hasOld ? Number(p.old_price) : null, stock: st,
      images: p.images && p.images.length ? p.images : (p.image ? [p.image] : []), specs: p.specs || [],
      category: p.category ? p.category.slug : '', rating: p.rating == null ? null : Number(p.rating),
      description_ar: (p.desc && p.desc.ar) || '', description_en: (p.desc && p.desc.en) || '', variants: []
    };
    if (p.created_at) o.created_at = p.created_at;
    return o;
  }
  function vmap(v) { return { id: v.id, name_ar: (v.label && v.label.ar) || v.label_ar || '', name_en: (v.label && v.label.en) || v.label_en || '', price: Number(v.price), stock: Number(v.stock) }; }
  function withVariants(x) {
    return rpc('store_variants_get', { product_id: x.id }).then(function (r) {
      var vs = (r && r.variants) || [];
      /* a single default variant (id = product id) is not an option the shopper chooses */
      x.variants = vs.length > 1 || (vs.length === 1 && String(vs[0].id) !== String(x.id)) ? vs.map(vmap) : [];
      return x;
    }).catch(function () { return x; });
  }
  var KNOWN_ERR = ['رقم الموبايل غير صحيح','محاولات طلب كثيرة','الاسم مطلوب','العنوان مطلوب','السلة غير صالحة','الشحن لهذه المحافظة','الكمية غير متوفرة','الكمية غير صالحة','الحد الأقصى','منتج غير متاح','طريقة الدفع غير متاحة','الخدمة متوقفة مؤقتًا','الاستلام من الفرع غير متاح','تم استهلاك كود الخصم'];
  function readCart() { try { var a = JSON.parse(localStorage.getItem(CK) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function writeCart(a) { try { localStorage.setItem(CK, JSON.stringify(a)); } catch (e) {} }
  function sub() {
    var cart = readCart(); if (!cart.length) return Promise.resolve(0);
    var ids = cart.map(function (i) { return i.variant || i.id; });
    return rpc('store_variants_get', { variant_ids: ids }).then(function (r) {
      var m = {}; ((r && r.variants) || []).forEach(function (v) { m[v.id] = Number(v.price) || 0; });
      return cart.reduce(function (s, i) { return s + (m[i.variant || i.id] || 0) * (Number(i.qty) || 0); }, 0);
    });
  }
  window.UNO_STORE = {
    version: 2, live: true,
    settings: function () {
      return rpc('store_meta').then(function (m) {
        return {
          currency_ar: 'ج.م', currency_en: 'EGP',
          governorates: (m.governorates || []).map(function (g) { return { id: g.id, name_ar: g.name && g.name.ar, name_en: g.name && g.name.en, available: !!g.available }; }),
          payment_methods: (m.payment_methods || []).map(function (x) { return { id: x.code, name_ar: x.name && x.name.ar, name_en: x.name && x.name.en }; }),
          policies: m.policies || {}
        };
      });
    },
    categories: function () {
      return rpc('store_search', { q: '', limit: 1 }).then(function (r) {
        return ((r.facets && r.facets.categories) || []).map(function (x) { return { id: x.slug, name_ar: x.name && x.name.ar, name_en: x.name && x.name.en, children: [] }; });
      });
    },
    getProducts: function (o) {
      o = o || {}; var f = o.filters || {};
      var sortMap = { newest: 'newest', price_asc: 'price_asc', price_desc: 'price_desc', rating: 'rating' };
      return rpc('store_search', { q: o.q || '', sort: sortMap[o.sort] || 'relevance', page: 1, limit: 60, categories: o.category ? [o.category] : [], brands: f.brands || [], price_min: f.minPrice, price_max: f.maxPrice, in_stock: !!f.inStock })
        .then(function (r) { var items = (r.items || []).filter(real).map(map); return { items: items, total: items.length }; });
    },
    getProduct: function (id) {
      return rpc('store_search', { q: '', limit: 100 }).then(function (r) {
        var f = (r.items || []).filter(function (p) { return (p.id === id || p.slug === id) && real(p); })[0];
        return f ? withVariants(map(f)) : null;
      });
    },
    cart: {
      get: function () { return readCart(); },
      set: function (items) { writeCart((items || []).filter(function (i) { return i && i.id && Number(i.qty) > 0; }).map(function (i) { var o = { id: i.id, qty: Math.min(Number(i.qty), 20) }; if (i.variant) o.variant = i.variant; return o; })); },
      clear: function () { writeCart([]); }
    },
    shipping: function (gov) {
      return rpc('store_shipping_rates', { governorate: gov }).then(function (r) {
        if (!r || !r.available) return { options: [] };
        return { options: (r.rates || []).map(function (x) { return { id: x.id, name_ar: x.name_ar, name_en: x.name_en, price: Number(x.price), eta_ar: '', eta_en: '' }; }) };
      });
    },
    coupon: function (code) {
      return sub().then(function (s) { return rpc('store_coupon_check', { code: code, subtotal: s }); }).then(function (r) {
        return { valid: !!(r && r.valid), discount: r && r.discount, message_ar: r && r.error ? r.error : '' };
      }).catch(function () { return { valid: false, discount: 0 }; });
    },
    placeOrder: function (p) {
      /* one key per checkout attempt chain: a double tap, a retry or a refresh re-sends the same
         key and the server replays the first order instead of booking a second */
      var idem = '';
      try {
        idem = sessionStorage.getItem('uno_order_idem') || '';
        if (!idem) { idem = 'ord-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('uno_order_idem', idem); }
      } catch (e) {}
      var body = {
        idem: idem || undefined,
        items: (p.items || []).map(function (i) { return { variant_id: i.variant || i.id, qty: i.qty }; }),
        customer: { name: p.customer && p.customer.name, phone: p.customer && p.customer.phone },
        delivery: { method: 'home', governorate: p.address && p.address.governorate, city: p.address && p.address.city, address: p.address && p.address.line },
        payment: { method: p.payment_id || 'cod' }, coupon: p.coupon || '', lang: p.lang || 'ar'
      };
      /* the shopper confirms the total their page rendered; the server books only at that figure */
      if (p.expected_total != null && isFinite(Number(p.expected_total))) body.expected_total = Math.round(Number(p.expected_total) * 100) / 100;
      return rpc('store_order_create', body).then(function (r) { if (r && r.changed) { var nt = r.totals && isFinite(Number(r.totals.total)) ? Number(r.totals.total) : null; return { ok: false, changed: true, totals: r.totals || null, error: nt == null ? 'تغيّر إجمالي الطلب. راجع الطلب وأكّد من جديد.' : 'تغيّر السعر أو الشحن. الإجمالي الجديد ' + nt + ' ج.م. راجع طلبك وأكّد من جديد.' }; } if (r && r.ok) { try { sessionStorage.removeItem('uno_order_idem'); sessionStorage.setItem('uno_last_order', JSON.stringify({ no: String(r.number), totals: r.totals || null, items: r.items || [], t: Date.now() })); } catch (e) {} return { ok: true, order_no: r.number }; } return { ok: false, error: 'order_failed' }; })
        .catch(function (e) { var m = e && e.message ? String(e.message) : ''; return { ok: false, error: KNOWN_ERR.some(function (k) { return m.indexOf(k) === 0; }) ? m : 'order_failed' }; });
    }
  };
})();
