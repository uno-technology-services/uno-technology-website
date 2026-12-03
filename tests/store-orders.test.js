#!/usr/bin/env node
'use strict';
/* Storefront cart-to-order and admin order handling: an anonymous shopper places an order priced
   by the server from the live catalog, stock leaves the shelf once, a repeated submit replays,
   a mid-cart price change charges the new price, out of stock refuses cleanly, and the admin
   cancel puts the stock back. Run: node tests/store-orders.test.js */
const { spawn } = require('child_process');
const path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
const PORT = 18910, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'store-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
let srv;
const start = () => { srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' }); return new Promise((r) => setTimeout(r, 1200)); };
const stop = () => { try { srv.kill(); } catch (e) {} return new Promise((r) => setTimeout(r, 300)); };
const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
async function login(email, pw) {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  return (await r.json()).access_token;
}
/* the shopper calls with the anon key only, never a session */
async function rpcAnon(name, p) {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: 'test-key', Authorization: 'Bearer test-key' }, body: JSON.stringify({ p }) });
  return { s: r.status, d: await r.json() };
}
async function rpc(tok, name, p) {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p }) });
  return { s: r.status, d: await r.json() };
}
const q1 = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).get(...a); } finally { d.close(); } };
const run = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).run(...a); } finally { d.close(); } };
const stock = (pid) => q1('select qty from core_stock_levels where product_id=? and warehouse_id=\'wh-1\'', pid).qty;
/* the total the shopper's page would show right now: catalog prices plus the shop's shipping rate, read straight from the database */
const shown = (items) => { const ship = q1('select store_flat_shipping v from core_pos_settings').v || 0; return Math.round((items.reduce((a, i) => a + q1('select price from products where id=?', i.variant_id).price * i.qty, 0) + ship) * 100) / 100; };
const ORDER = (items, idem, extra) => rpcAnon('store_order_create', Object.assign({
  expected_total: shown(items),
  idem, items,
  customer: { name: 'عميل المتجر', phone: '01001234567' },
  delivery: { method: 'home', governorate: 'القاهرة', city: 'مدينة نصر', address: '١٢ شارع عباس العقاد' },
  payment: { method: 'cod' }, coupon: '', lang: 'ar'
}, extra || {}));

(async () => {
  await start();
  try {
    const mt = await login('manager@uno.local', 'Manager123!');
    const ct = await login('cashier@uno.local', 'Cashier123!');

    /* the happy path: server prices the cart, stock leaves the shelf once */
    const water0 = stock('p-water'), rice0 = stock('p-rice');
    const o1 = await ORDER([{ variant_id: 'p-water', qty: 3 }, { variant_id: 'p-rice', qty: 2 }], 'so-1');
    ok('an anonymous shopper places an order', o1.s === 200 && o1.d.ok === true && /^ORD-\d{5}$/.test(o1.d.number || ''), o1);
    ok('the server priced it from the catalog (3x10 + 2x38 + 50 shipping = 156)', o1.d.totals && o1.d.totals.subtotal === 106 && o1.d.totals.shipping === 50 && o1.d.totals.total === 156, o1.d.totals);
    ok('stock left the shelf', stock('p-water') === water0 - 3 && stock('p-rice') === rice0 - 2, { water: stock('p-water'), rice: stock('p-rice') });

    /* a repeated submit is the same order, not a second one */
    const o1b = await ORDER([{ variant_id: 'p-water', qty: 3 }, { variant_id: 'p-rice', qty: 2 }], 'so-1');
    ok('the duplicate submit replays the first order', o1b.s === 200 && o1b.d.number === o1.d.number && o1b.d.replay === true, o1b.d);
    ok('stock moved once only', stock('p-water') === water0 - 3 && q1('select count(*) c from store_orders').c === 1, { water: stock('p-water'), orders: q1('select count(*) c from store_orders').c });

    /* a price change between cart and submit charges the live price */
    run("update products set price=12 where id='p-water'");
    const o2 = await ORDER([{ variant_id: 'p-water', qty: 1 }], 'so-2');
    ok('a mid-cart price change charges the new price (12 + 50 = 62)', o2.s === 200 && o2.d.totals.total === 62, o2.d);
    run("update products set price=10 where id='p-water'");

    /* out of stock at pay: nothing is booked, nothing moves */
    const oil0 = stock('p-oil');
    const o3 = await ORDER([{ variant_id: 'p-oil', qty: oil0 + 1 }], 'so-3');
    ok('more than the shelf holds is refused', o3.s === 400 && /الكمية غير متوفرة/.test(o3.d.message || ''), o3);
    ok('no order row and no stock move for the refusal', q1("select count(*) c from store_orders where idem_key='so-3'").c === 0 && stock('p-oil') === oil0);

    /* field validation carries the storefront's known prefixes */
    const badPhone = await ORDER([{ variant_id: 'p-water', qty: 1 }], 'so-4', { customer: { name: 'عميل', phone: 'abc' } });
    ok('a bad phone is refused in the shopper\'s words', badPhone.s === 400 && /^رقم الموبايل غير صحيح/.test(badPhone.d.message || ''), badPhone.d);
    const noName = await ORDER([{ variant_id: 'p-water', qty: 1 }], 'so-5', { customer: { name: ' ', phone: '01001234567' } });
    ok('a missing name is refused', noName.s === 400 && /^الاسم مطلوب/.test(noName.d.message || ''), noName.d);
    const noAddr = await ORDER([{ variant_id: 'p-water', qty: 1 }], 'so-6', { delivery: { method: 'home', governorate: '', city: '', address: '' } });
    ok('a missing address is refused', noAddr.s === 400 && /^العنوان مطلوب/.test(noAddr.d.message || ''), noAddr.d);
    const empty = await ORDER([], 'so-7');
    ok('an empty cart is refused', empty.s === 400 && /^السلة غير صالحة/.test(empty.d.message || ''), empty.d);
    const coupon = await ORDER([{ variant_id: 'p-water', qty: 1 }], 'so-8', { coupon: 'SAVE10' });
    ok('a coupon the local store does not know is refused, not silently dropped', coupon.s === 400 && /^تم استهلاك كود الخصم/.test(coupon.d.message || ''), coupon.d);

    /* tracking needs the order number and the phone it was placed with */
    const t1 = await rpcAnon('store_order_track', { order_no: o1.d.number, phone: '01001234567' });
    ok('the shopper tracks with number + phone', t1.s === 200 && t1.d.status === 'new' && t1.d.items.length === 2, t1.d);
    const t2 = await rpcAnon('store_order_track', { order_no: o1.d.number, phone: '01099999999' });
    ok('another phone cannot read the order', t2.s === 400, t2);

    /* the admin side: list and cancel with restock */
    const listAnon = await rpcAnon('store_orders_list', {});
    ok('the order list is not public', listAnon.s === 401, listAnon);
    const listCashier = await rpc(ct, 'store_orders_list', {});
    ok('a cashier cannot list orders', listCashier.s === 400 && /صلاحية/.test(listCashier.d.message || ''), listCashier.d);
    const list = await rpc(mt, 'store_orders_list', {});
    ok('the manager lists the orders with their lines', list.s === 200 && list.d.length === 2 && list.d[0].items.length >= 1, list.d && list.d.length);
    const oid = list.d.filter((o) => o.number === o1.d.number)[0].id;
    const cancelCashier = await rpc(ct, 'store_order_cancel', { id: oid });
    ok('a cashier cannot cancel', cancelCashier.s === 400, cancelCashier.d);
    const cancel = await rpc(mt, 'store_order_cancel', { id: oid });
    ok('the manager cancels', cancel.s === 200 && cancel.d.status === 'cancelled', cancel.d);
    ok('the stock came back', stock('p-water') === water0 - 1 && stock('p-rice') === rice0, { water: stock('p-water'), rice: stock('p-rice') });
    const cancel2 = await rpc(mt, 'store_order_cancel', { id: oid });
    ok('cancelling twice is refused', cancel2.s === 400 && /ملغي/.test(cancel2.d.message || ''), cancel2.d);
    ok('the tracked order shows its cancellation', (await rpcAnon('store_order_track', { order_no: o1.d.number, phone: '01001234567' })).d.status === 'cancelled');

    /* parallel requests: the last units go to exactly as many orders as there are units, the same key books once, a cancel restocks once */
    run("update core_stock_levels set qty=3 where product_id='p-oil' and warehouse_id='wh-1'");
    const race = await Promise.all(Array.from({ length: 8 }, (_, i) => ORDER([{ variant_id: 'p-oil', qty: 1 }], 'race-' + i, { customer: { name: 'عميل ' + i, phone: '010012345' + (10 + i) } })));
    const won = race.filter((r) => r.d && r.d.ok === true).length;
    ok('8 parallel orders for 3 units book exactly 3', won === 3 && stock('p-oil') === 0, { won, left: stock('p-oil') });
    ok('the 5 that lost were refused cleanly (no 500)', race.filter((r) => !(r.d && r.d.ok)).every((r) => r.s === 400), race.map((r) => r.s));
    const same = await Promise.all(Array.from({ length: 6 }, () => ORDER([{ variant_id: 'p-water', qty: 1 }], 'race-same', { customer: { name: 'عميل س', phone: '01009998877' } })));
    ok('6 parallel submits with one key make one order', new Set(same.map((r) => r.d && r.d.number)).size === 1 && q1("select count(*) c from store_orders where idem_key='race-same'").c === 1, same.map((r) => r.s + ' ' + JSON.stringify(r.d).slice(0, 80)));
    const w1 = stock('p-water'), rid = same[0].d.id || q1("select id from store_orders where idem_key='race-same'").id;
    const cs = await Promise.all(Array.from({ length: 5 }, () => rpc(mt, 'store_order_cancel', { id: rid })));
    ok('5 parallel cancels restock once', cs.filter((r) => r.s === 200).length === 1 && stock('p-water') === w1 + 1, { ok: cs.filter((r) => r.s === 200).length, w1, now: stock('p-water') });
  } finally {
    await stop();
  }
  console.log(fail ? 'FAILURES: ' + fail : '== store orders: ' + pass + ' passed, 0 failed ==');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
