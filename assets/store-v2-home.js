/* Uno store v2 home: Orbit hero, category dock and deals, all from store_search (real rows). Own code, no third party. */
(function (w) {
  'use strict';
  function lang() { return document.documentElement.lang === 'en' ? 'en' : 'ar'; }
  function T(a, e) { return lang() === 'en' ? e : a; }
  function el(t, c, h) { var n = document.createElement(t); if (c) n.className = c; if (h != null) n.innerHTML = h; return n; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pick(o) { return o ? (o[lang()] || o.ar || o.en || '') : ''; }
  function url(id) { return 'store.html?page=product&id=' + encodeURIComponent(id); }
  function mount(host) {
    var I = w.UnoI18n, API = w.UnoStoreAPI; if (!host || !I || !API) return;
    host.className = 'uh'; host.innerHTML = '';
    API.store_search({ q: '', sort: 'relevance', page: 1, per_page: 200 }).then(function (d) {
      var items = (d && d.items) || [], cats = (d && d.facets && d.facets.categories) || [];
      if (!items.length) { host.hidden = true; return; }
      var deals = items.filter(function (p) { return p.old_price && p.old_price > p.price && p.stock !== 0; }).sort(function (a, b) { return (b.old_price - b.price) / b.old_price - (a.old_price - a.price) / a.old_price; }).slice(0, 4);
      var show = deals.length ? deals : items.slice(0, 4), hero = show[0];
      var hs = el('section', 'uh-hero');
      hs.innerHTML = '<div><span class="uh-k">' + T('مختارات المتجر', 'Store picks') + '</span><h2>' + T('كل ما تحتاجه شبكتك وكاميراتك في مكان واحد', 'Everything your network and cameras need, in one place') + '</h2><p>' + T('تصفح أجهزة الشبكات وكاميرات المراقبة ونقاط البيع وإكسسوارات الكمبيوتر.', 'Browse networking gear, CCTV cameras, point of sale and computer accessories.') + '</p><div class="uh-cta"><a class="uh-btn p" href="#us-pg" id="uh-go">' + T('تصفح المنتجات', 'Browse products') + '</a></div></div>' +
        '<div class="uh-vis"><span class="uh-orb"></span><img class="uh-pv" src="' + esc(hero.image) + '" alt="' + esc(pick(hero.name)) + '" decoding="async">' + (hero.demo ? '<span class="uh-demo">' + T('تجريبي', 'DEMO') + '</span>' : '') + '<span class="uh-bot"><img src="assets/robot-uno-3d.webp" alt="" loading="lazy"></span></div>';
      host.appendChild(hs);
      if (cats.length) {
        var s1 = el('section', 'uh-sec'); s1.innerHTML = '<h3>' + T('تسوق حسب الفئة', 'Shop by category') + '</h3><nav class="uh-dock" aria-label="' + T('الفئات', 'Categories') + '">' + cats.map(function (c) { return '<a class="uh-cat" href="store.html?cat=' + encodeURIComponent(c.v||c.slug||'') + '">' + esc(c.name?pick(c.name):pick(c)) + '<em>' + I.num(c.count) + '</em></a>'; }).join('') + '</nav>';
        host.appendChild(s1);
      }
      var s2 = el('section', 'uh-sec'); s2.innerHTML = '<h3>' + (deals.length ? T('أفضل الخصومات', 'Best discounts') : T('منتجات مختارة', 'Featured products')) + '</h3><div class="uh-grid">' + show.map(function (p) {
        var pc = p.old_price && p.old_price > p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
        return '<a class="uh-card" href="' + url(p.id) + '"><span class="im"><img src="' + esc(p.image) + '" alt="" loading="lazy" decoding="async"></span>' + (pc ? '<span class="uh-off">' + T('خصم ', '-') + I.num(pc) + '%</span>' : '') + (p.demo ? '<span class="uh-dt">' + T('تجريبي', 'DEMO') + '</span>' : '') + '<span class="bd"><span class="nm">' + esc(pick(p.name)) + '</span><span class="pr"><b>' + I.money(p.price) + '</b>' + (pc ? '<s>' + I.money(p.old_price) + '</s>' : '') + '</span></span></a>';
      }).join('') + '</div>';
      host.appendChild(s2);
      var g = document.getElementById('uh-go'); if (g) g.onclick = function (e) { var t = document.getElementById('us-pg'); if (t) { e.preventDefault(); t.scrollIntoView({ behavior: 'smooth' }); } };
    }).catch(function () { host.hidden = true; });
  }
  w.UnoStoreHome = { mount: mount };
})(window);
