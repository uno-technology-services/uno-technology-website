#!/usr/bin/env node
'use strict';
/* Checkout price confirmation. The shopper confirms the total their page shows. If a catalog price or the shipping rate moved
   before they submit, the server books nothing and moves no stock; it answers with the new figures, and only a fresh
   confirmation places one order. A repeated submit never duplicates. A request with no confirmed total is refused. In live mode
   (UNO_STORE_MODE=live) there is no 50 EGP demo shipping: with no rate set the order is blocked until the shop sets its own.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/store-price-confirm.test.js */
const { spawn } = require('child_process');
const path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
const PORT = 18911, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'storepc-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 500)); } };
let srv;
const start = (env) => { srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB, UNO_BACKUP_EVERY_MINUTES: '0' }, env || {}), stdio: 'ignore' }); return new Promise((r) => setTimeout(r, 1300)); };
const stop = () => { try { srv.kill(); } catch (e) {} return new Promise((r) => setTimeout(r, 400)); };
const q1 = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).get(...a); } finally { d.close(); } };
const run = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).run(...a); } finally { d.close(); } };
const stock = (pid) => q1("select qty from core_stock_levels where product_id=? and warehouse_id='wh-1'", pid).qty;
const orders = () => q1('select count(*) c from store_orders').c;
const moves = () => q1("select count(*) c from core_stock_moves where source_type='sale' or kind='sale'").c;
async function login(email, pw) { return (await (await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) })).json()).access_token; }
async function call(name, p, tok) { const h = { 'Content-Type': 'application/json', apikey: 'test-key', Authorization: 'Bearer ' + (tok || 'test-key') }; const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: h, body: JSON.stringify({ p }) }); return { s: r.status, d: await r.json() }; }
let n = 0;
const ORDER = (items, extra) => call('store_order_create', Object.assign({ idem: 'pc-' + (++n), items, customer: { name: 'عميل', phone: '0100123' + String(1000 + n) }, delivery: { method: 'home', governorate: 'القاهرة', city: 'مدينة نصر', address: '١٢ شارع' }, payment: { method: 'cod' }, coupon: '' }, extra || {}));

(async () => {
  await start();
  try {
    const mt = await login('manager@uno.local', 'Manager123!'), ct = await login('cashier@uno.local', 'Cashier123!');
    const rates = await call('store_shipping_rates', { governorate: 'القاهرة' });
    ok('demo mode: the rate screen returns the 50 EGP demo seed', rates.d.available === true && rates.d.rates[0].price === 50, rates.d);
    const price0 = q1("select price from products where id='p-water'").price;
    const A = price0 * 2 + 50;                                   /* the total the page rendered */
    const items = [{ variant_id: 'p-water', qty: 2 }];

    /* 1. a line price moves before submit */
    run("update products set price=price+5 where id='p-water'");
    const s0 = stock('p-water'), m0 = moves(), o0 = orders();
    const r1 = await ORDER(items, { expected_total: A, idem: 'pc-fix-1' });
    const B = (price0 + 5) * 2 + 50;
    ok('changed price: nothing is booked, the new total comes back', r1.s === 200 && r1.d.ok === false && r1.d.changed === true && r1.d.totals.total === B && !r1.d.number, r1);
    ok('changed price: no order row and no stock movement', orders() === o0 && stock('p-water') === s0 && moves() === m0, { o: orders(), s: stock('p-water'), m: moves() });
    const r2_ = await ORDER(items, { expected_total: B, idem: 'pc-fix-1' });
    ok('a fresh confirmation places the order at the new total', r2_.d.ok === true && r2_.d.totals.total === B && orders() === o0 + 1 && stock('p-water') === s0 - 2, r2_.d);
    const r3 = await ORDER(items, { expected_total: A, idem: 'pc-fix-1' });
    ok('a replay returns the same order and books nothing more', r3.d.ok === true && r3.d.replay === true && r3.d.number === r2_.d.number && orders() === o0 + 1 && stock('p-water') === s0 - 2, r3.d);
    const r3b = await ORDER(items, { expected_total: B, idem: 'pc-fix-1' });
    ok('a replay with the confirmed total is the same order too', r3b.d.number === r2_.d.number && orders() === o0 + 1);

    /* 2. the shipping rate moves before submit */
    const s1 = stock('p-water'), m1 = moves(), o1 = orders();
    ok('a cashier cannot change the shipping rate', (await call('store_shipping_set', { rate: 80 }, ct)).s === 400);
    ok('a bad shipping rate is refused', (await call('store_shipping_set', { rate: -1 }, mt)).s === 400 && (await call('store_shipping_set', { rate: 'abc' }, mt)).s === 400);
    ok('the manager sets shipping to 80', (await call('store_shipping_set', { rate: 80 }, mt)).d.rate === 80);
    const r4 = await ORDER(items, { expected_total: B, idem: 'pc-ship-1' });
    const C = (price0 + 5) * 2 + 80;
    ok('changed shipping: nothing booked, new total returned', r4.d.ok === false && r4.d.changed === true && r4.d.totals.shipping === 80 && r4.d.totals.total === C && orders() === o1 && stock('p-water') === s1 && moves() === m1, r4);
    const r5 = await ORDER(items, { expected_total: C, idem: 'pc-ship-1' });
    ok('fresh confirmation places the order with the new shipping', r5.d.ok === true && r5.d.totals.shipping === 80 && orders() === o1 + 1, r5.d);

    /* 3. no confirmed total is no order */
    for (const [nm, v] of [['missing', undefined], ['empty', ''], ['text', 'abc'], ['null', null]]) {
      const x = await ORDER(items, v === undefined ? { expected_total: undefined } : { expected_total: v });
      ok(nm + ' expected_total is refused with a message, no order', x.s === 400 && /أكّد إجمالي/.test(x.d.message || '') && orders() === o1 + 1, x);
    }
    ok('a rounding-level difference (1 piastre) still counts as changed', (await ORDER(items, { expected_total: C + 0.01 })).d.changed === true);
    ok('a total that matches to the piastre is accepted', (await ORDER(items, { expected_total: C })).d.ok === true);
  } finally { await stop(); }

  /* 4. live mode: the demo seed is removed and shipping blocks the order until the shop sets a rate */
  await start({ UNO_STORE_MODE: 'live' });
  try {
    const mt = await login('manager@uno.local', 'Manager123!');
    const live = await call('store_shipping_rates', { governorate: 'القاهرة' });
    ok('live mode: no demo rate (the earlier 50 seed is gone; the 80 the shop set stays)', live.d.available === true && live.d.rates[0].price === 80, live.d);
    run("update core_pos_settings set store_flat_shipping=NULL, store_flat_shipping_demo=0");
    await stop(); await start({ UNO_STORE_MODE: 'live' });
    const mt2 = await login('manager@uno.local', 'Manager123!');
    const none = await call('store_shipping_rates', { governorate: 'القاهرة' });
    ok('live mode with no rate set: shipping is unavailable', none.d.available === false && none.d.rates.length === 0, none.d);
    const s = stock('p-water'), o = orders(), m = moves();
    const blocked = await ORDER([{ variant_id: 'p-water', qty: 1 }], { expected_total: 21 + 50 });
    ok('live mode with no rate: the order is blocked, not priced with 50', blocked.s === 400 && /الشحن/.test(blocked.d.message || '') && orders() === o && stock('p-water') === s && moves() === m, blocked);
    ok('live mode: shipping set by the shop opens checkout', (await call('store_shipping_set', { rate: 35 }, mt2)).d.rate === 35);
    const price = q1("select price from products where id='p-water'").price;
    const open = await ORDER([{ variant_id: 'p-water', qty: 1 }], { expected_total: price + 35 });
    ok('live mode: order places at the shop rate', open.d.ok === true && open.d.totals.shipping === 35, open.d);
  } finally { await stop(); }

  /* 5. a database that only ever had the seed: switching to live removes it */
  run("update core_pos_settings set store_flat_shipping=50, store_flat_shipping_demo=1");
  await start({ UNO_STORE_MODE: 'live' });
  try {
    ok('a seeded-only rate is cleared in live mode', q1('select store_flat_shipping v from core_pos_settings').v === null, q1('select store_flat_shipping v, store_flat_shipping_demo d from core_pos_settings'));
  } finally { await stop(); }
  console.log(fail ? 'FAILURES: ' + fail : '== store price confirm: ' + pass + ' passed, 0 failed ==');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
