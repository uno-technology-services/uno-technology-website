'use strict';
/* Storefront orders on the local server: the shopper is anonymous, the server prices everything
   from the live catalog at submit time, stock leaves the shelf when the order lands and comes
   back when an admin cancels, and a repeated submit (double tap, retry, refresh) replays the
   first order instead of booking a second. Error prefixes match the storefront's known list so
   the page can show the server's own words. */
module.exports = function install(deps) {
  const { db, r2, uuid, nn, raise, hasPerm, audit, tx, nextDocNumber, stockMove, COMPANY, rateHit } = deps;
  const R = {};

  const PHONE_RE = /^[0-9+\s-]{7,16}$/;
  const defWh = () => (db.prepare("select id from core_branches where kind='warehouse' and active=1 order by name_ar limit 1").get() || {}).id;
  const shipFlat = () => {
    const r = db.prepare('select store_flat_shipping v from core_pos_settings where company_id=?').get(COMPANY);
    return r && r.v != null ? Number(r.v) : null;
  };
  const totals = (id) => {
    const o = db.prepare('select subtotal,shipping,discount,total from store_orders where id=?').get(id);
    return { subtotal: o.subtotal, shipping: o.shipping, discount: o.discount, total: o.total };
  };
  const lines = (id) => db.prepare('select product_id,name,qty,unit_price,amount from store_order_lines where order_id=?').all(id);

  R.store_order_create = (ctx, p) => tx(() => {
    /* global and per-phone throttles: the endpoint is public */
    if (!rateHit('store-order', 30, 600000)) raise('محاولات طلب كثيرة، انتظر قليلًا');
    const idem = nn(p.idem);
    if (idem) {
      const ex = db.prepare('select id, number from store_orders where idem_key=? and company_id=?').get(idem, COMPANY);
      if (ex) return { ok: true, number: ex.number, totals: totals(ex.id), items: lines(ex.id), replay: true };
    }
    const cust = p.customer || {}, del = p.delivery || {}, pay = p.payment || {};
    const name = String(cust.name || '').trim().slice(0, 120);
    const phone = String(cust.phone || '').trim();
    if (!name) raise('الاسم مطلوب');
    if (!PHONE_RE.test(phone)) raise('رقم الموبايل غير صحيح');
    if (!rateHit('store-order:' + phone, 5, 600000)) raise('محاولات طلب كثيرة، انتظر قليلًا');
    const address = String(del.address || '').trim().slice(0, 300);
    const gov = String(del.governorate || '').trim().slice(0, 60);
    const city = String(del.city || '').trim().slice(0, 60);
    if (!address || !gov) raise('العنوان مطلوب');
    if (String(pay.method || 'cod') !== 'cod') raise('طريقة الدفع غير متاحة');
    if (nn(p.coupon)) raise('تم استهلاك كود الخصم');
    const ship = shipFlat();
    if (ship == null) raise('الشحن لهذه المحافظة غير متاح حاليًا');

    const items = Array.isArray(p.items) ? p.items : [];
    if (!items.length || items.length > 50) raise('السلة غير صالحة');
    const wh = defWh();
    const seen = new Set();
    let sub = 0;
    const rows = [];
    for (const it of items) {
      const pid = nn(it.variant_id);
      const qty = Number(it.qty);
      if (!pid || seen.has(pid)) raise('السلة غير صالحة');
      seen.add(pid);
      if (!(qty > 0) || qty > 999) raise('الكمية غير صالحة');
      const prod = db.prepare('select * from products where id=?').get(pid);
      /* the local catalog is all demo seed by design; "available" here means a real, active row */
      if (!prod || !prod.active) raise('منتج غير متاح');
      if (!(prod.price > 0)) raise('منتج غير متاح');
      if (wh) {
        const avail = (db.prepare('select qty from core_stock_levels where product_id=? and warehouse_id=?').get(pid, wh) || {}).qty || 0;
        if (qty > avail) raise('الكمية غير متوفرة (' + prod.name_ar + ')');
      }
      /* priced now, from the catalog row - whatever the shopper saw earlier is not an input */
      const amt = r2(qty * prod.price);
      sub = r2(sub + amt);
      rows.push({ pid, qty, price: prod.price, amt, name: prod.name_ar });
    }
    const total = r2(sub + ship);
    /* the shopper confirms the total they saw. If the catalog price or the shipping moved since, nothing is booked and no stock
       moves: the server answers with the new figures and a fresh confirmation is needed. A request with no confirmed total is
       refused, so no order is ever placed at a figure the shopper did not see. */
    const seenTotal = p.expected_total == null || p.expected_total === '' ? NaN : Number(p.expected_total);
    if (!Number.isFinite(seenTotal)) raise('أكّد إجمالي الطلب أولًا');
    if (r2(seenTotal) !== total) {
      return { ok: false, changed: true, totals: { subtotal: sub, shipping: ship, discount: 0, total },
        items: rows.map((r) => ({ product_id: r.pid, name: r.name, qty: r.qty, unit_price: r.price, amount: r.amt })) };
    }
    const number = nextDocNumber('ORD-', 'core_store_order_seq', 'store_orders');
    const id = uuid();
    db.prepare('insert into store_orders(id,number,status,customer_name,customer_phone,governorate,city,address,ship_method,pay_method,coupon,subtotal,shipping,discount,total,idem_key,company_id,user_id) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(id, number, 'new', name, phone, gov, city, address, 'home', 'cod', '', sub, ship, 0, total, idem, COMPANY, ctx && ctx.uid);
    for (const r of rows) {
      db.prepare('insert into store_order_lines(id,order_id,product_id,name,qty,unit_price,amount) values(?,?,?,?,?,?,?)')
        .run(uuid(), id, r.pid, r.name, r.qty, r.price, r.amt);
      if (wh) stockMove(r.pid, wh, 'sale', -r.qty, number, 'store order ' + number, ctx && ctx.uid);
    }
    audit(ctx || { uid: null, role: 'anon' }, 'store_order_create', 'store_order', number, { total, items: rows.length, phone: phone.slice(0, 4) + '***' });
    return { ok: true, number, totals: { subtotal: sub, shipping: ship, discount: 0, total }, items: lines(id) };
  });

  /* the flat home-delivery rate the shop has set (or the labelled demo seed in demo mode); no rate means checkout stays closed */
  R.store_shipping_rates = (ctx, a) => {
    const v = shipFlat();
    if (v == null) return { available: false, rates: [] };
    return { available: true, rates: [{ id: 'flat', name_ar: 'توصيل للمنزل', name_en: 'Home delivery', price: v }] };
  };
  R.store_shipping_set = (ctx, p) => tx(() => {
    if (!hasPerm(ctx, 'inventory.adjust_manual')) raise('ليس لديك صلاحية تعديل الشحن');
    const v = Number(p.rate);
    if (p.rate == null || p.rate === '' || !Number.isFinite(v) || v < 0 || v > 10000) raise('سعر الشحن غير صحيح');
    db.prepare('update core_pos_settings set store_flat_shipping=?, store_flat_shipping_demo=0 where company_id=?').run(r2(v), COMPANY);
    audit(ctx, 'store_shipping_set', 'settings', COMPANY, { rate: r2(v) });
    return { ok: true, rate: r2(v) };
  });

  R.store_order_track = (ctx, a) => {
    const no = nn(a && a.order_no), phone = String((a && a.phone) || '').trim();
    if (!no) raise('السلة غير صالحة');
    const o = db.prepare('select * from store_orders where number=? and company_id=?').get(no, COMPANY);
    if (!o || !phone || o.customer_phone !== phone) raise('رقم الموبايل غير صحيح');
    return { ok: true, number: o.number, status: o.status, items: lines(o.id), totals: totals(o.id) };
  };

  R.store_orders_list = (ctx, a) => {
    if (!hasPerm(ctx, 'inventory.view')) raise('ليس لديك صلاحية');
    const status = nn(a && a.status);
    const rows = status
      ? db.prepare('select * from store_orders where company_id=? and status=? order by created_at desc limit 200').all(COMPANY, status)
      : db.prepare('select * from store_orders where company_id=? order by created_at desc limit 200').all(COMPANY);
    return rows.map((o) => ({ id: o.id, number: o.number, status: o.status, customer: o.customer_name, phone: o.customer_phone,
      governorate: o.governorate, city: o.city, address: o.address, total: o.total, created_at: o.created_at, items: lines(o.id) }));
  };

  R.store_order_cancel = (ctx, p) => tx(() => {
    if (!hasPerm(ctx, 'inventory.adjust_manual')) raise('ليس لديك صلاحية إلغاء الطلبات');
    const o = db.prepare('select * from store_orders where id=? and company_id=?').get(nn(p.id), COMPANY);
    if (!o) raise('الطلب غير موجود');
    if (o.status === 'cancelled') raise('الطلب ملغي بالفعل');
    if (o.status !== 'new' && o.status !== 'confirmed') raise('لا يمكن إلغاء طلب في حالة ' + o.status, 'STATE');
    const wh = defWh();
    for (const l of db.prepare('select * from store_order_lines where order_id=?').all(o.id))
      if (wh && l.product_id) stockMove(l.product_id, wh, 'return', l.qty, o.number, 'cancel store order ' + o.number, ctx.uid);
    db.prepare("update store_orders set status='cancelled' where id=?").run(o.id);
    audit(ctx, 'store_order_cancel', 'store_order', o.number, {});
    return { ok: true, number: o.number, status: 'cancelled' };
  });

  return { R };
};
