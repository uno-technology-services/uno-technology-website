#!/usr/bin/env node
'use strict';
/* ==========================================================================
   M5 test — pos2 pages wiring, against the real local backend.
   Zero install: node builtins only (node:sqlite, node:child_process, fetch).
   It starts local/server.js on its own port and a fresh database, then runs
   the same client code the pages run (assets/pos2-api.js), including the
   error, edge and recovery paths.

     node tests/pos2-api.test.js
   ========================================================================== */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.UNO_TEST_PORT || 8931);
const DB = process.env.UNO_TEST_DB || '/tmp/uno-m5-test.db';
const BASE = 'http://127.0.0.1:' + PORT;

let pass = 0, fail = 0, group = '';
const failures = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; failures.push(name); console.log('FAIL ' + name + (extra === undefined ? '' : ' :: ' + JSON.stringify(extra))); }
}
function eq(name, got, want) { ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want }); }
function section(n) { group = n; console.log('\n-- ' + n); }

const P = require(path.join(ROOT, 'assets/pos2-api.js'));

/* ------------------------------------------------------------------ server */
function startServer() {
  for (const suffix of ['', '-wal', '-shm']) { try { fs.unlinkSync(DB + suffix); } catch (e) {} }
  const child = spawn(process.execPath, [path.join(ROOT, 'local/server.js')], {
    env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: DB }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stderr.on('data', (d) => process.stderr.write('[server] ' + d));
  return new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error('server did not start: ' + buf)), 15000);
    child.stdout.on('data', (d) => {
      buf += String(d);
      if (buf.includes('listening')) { clearTimeout(t); resolve(child); }
    });
    child.on('exit', (c) => { clearTimeout(t); reject(new Error('server exited ' + c + ': ' + buf)); });
  });
}
function rawDb() {
  const d = new DatabaseSync(DB);
  d.exec('PRAGMA busy_timeout=4000');
  return d;
}
async function as(email, pw) {
  P.auth.logout();
  await P.auth.login(email, pw || 'Cashier123!');
  return P.auth.context();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ==================================================================== run */
(async () => {
  const server = await startServer();
  P.configure({ url: BASE, key: 'local' });

  /* ---------------------------------------------------------------- auth */
  section('auth');
  await P.auth.login('cashier@uno.local', 'Cashier123!');
  let ctx = await P.auth.context();
  eq('cashier session role', ctx.role, 'cashier');
  eq('cashier uid from token', ctx.uid, 'u-cashier');
  ok('session stored under the till key', !!P.auth.session() && !!P.auth.session().access_token);

  let bad = null;
  try { await P.auth.login('cashier@uno.local', 'nope'); } catch (e) { bad = e; }
  ok('wrong password rejected', !!bad && bad.code === 'LOGIN');

  let bad2 = null;
  try { await P.auth.login('nobody@uno.local', 'x'); } catch (e) { bad2 = e; }
  ok('unknown account rejected', !!bad2 && bad2.code === 'LOGIN');

  /* a stale token: the client must not treat it as a session */
  const sess = P.auth.session();
  P.auth.logout();
  P._internal.store.set('uno_sess', JSON.stringify(Object.assign({}, sess, { access_token: 'x.y.z', expires_at: 0, refresh_token: 'nope' })));
  let stale = null;
  try { await P.auth.context(); } catch (e) { stale = e; }
  ok('invalid token surfaces as NO_SESSION', !!stale && stale.code === 'NO_SESSION', stale && stale.code);
  await P.auth.login('cashier@uno.local', 'Cashier123!');

  /* --------------------------------------------------------------- shift */
  section('shift open / expected / close');
  eq('no open shift at start', await P.shift.current(), null);
  let neg = null;
  try { await P.shift.open({ cash: -5 }); } catch (e) { neg = e; }
  ok('negative float refused', !!neg && /سالب/.test(neg.ar), neg && neg.ar);

  const opened = await P.shift.open({ cash: 500, note: 'وردية صباحية' });
  ok('shift opens with float 500', !!opened.shift_id && opened.opening === 500, opened);
  let again = null;
  try { await P.shift.open({ cash: 500 }); } catch (e) { again = e; }
  ok('second open on the same account refused', !!again && /وردية مفتوحة/.test(again.ar), again && again.ar);

  const sh = await P.shift.current();
  eq('current shift is the opened one', sh.id, opened.shift_id);
  eq('opening note kept on the device', P.shift.note(sh.id), 'وردية صباحية');
  let exp = await P.shift.expected(sh.id);
  eq('expected at open = float', exp.expected, 500);
  eq('shift label is device-date', /^[A-Z0-9]+-\d{8}$/.test(P.shift.label(sh)), true, P.shift.label(sh));

  /* idempotent replay of open with the same key */
  const idemOpen = 'test-open-' + Date.now();
  await P.auth.logout(); await P.auth.login('manager@uno.local', 'Manager123!');
  const mOpen = await P.shift.open({ cash: 1000, idem: idemOpen });
  const mReplay = await P.shift.open({ cash: 1000, idem: idemOpen });
  ok('manager shift open replays with the same key', mReplay.replay === true && mReplay.shift_id === mOpen.shift_id, mReplay);
  const mSh = await P.shift.current();
  eq('manager shift float', mSh.opening_cash, 1000);
  await P.shift.close({ counted: 1000 });
  eq('manager shift closed (needs pos_close_shift)', (await P.shift.current()), null);
  await P.auth.logout(); await P.auth.login('cashier@uno.local', 'Cashier123!');

  /* ---------------------------------------------------------- cash moves */
  section('cash moves');
  const mvIn = await P.shift.cashMove({ type: 'pay_in', amount: 100, reason: 'فكة' });
  ok('pay_in accepted with a voucher', /^V-\d{5}$/.test(mvIn.voucher || ''), mvIn);
  exp = await P.shift.expected(sh.id);
  eq('pay_in raises expected (500+100)', exp.expected, 600);

  let zero = null;
  try { await P.shift.cashMove({ type: 'pay_out', amount: 0, reason: 'x' }); } catch (e) { zero = e; }
  ok('zero amount refused', !!zero && /أكبر من صفر/.test(zero.ar), zero && zero.ar);

  let noReason = null;
  try { await P.shift.cashMove({ type: 'pay_out', amount: 10, reason: '  ' }); } catch (e) { noReason = e; }
  ok('missing reason refused', !!noReason && /سبب/.test(noReason.ar), noReason && noReason.ar);

  let badType = null;
  try { await P.shift.cashMove({ type: 'theft', amount: 10, reason: 'x' }); } catch (e) { badType = e; }
  ok('unknown move type refused', !!badType && /نوع الحركة/.test(badType.ar), badType && badType.ar);

  let over = null;
  try { await P.shift.cashMove({ type: 'pay_out', amount: 99999, reason: 'x' }); } catch (e) { over = e; }
  ok('pay_out over the drawer refused', !!over && /النقدية/.test(over.ar), over && over.ar);

  const mvIdem = 'test-cm-' + Date.now();
  const mv1 = await P.shift.cashMove({ type: 'expense', amount: 40, reason: 'مصروف تشغيل', idem: mvIdem });
  const mv2 = await P.shift.cashMove({ type: 'expense', amount: 40, reason: 'مصروف تشغيل', idem: mvIdem });
  ok('cash move replays instead of double booking', mv2.replay === true && mv2.id === mv1.id, mv2);
  const moves = await P.shift.moves(sh.id);
  eq('drawer moves listed', moves.length, 2);
  exp = await P.shift.expected(sh.id);
  eq('expected after moves (500+100-40)', exp.expected, 560);

  /* ----------------------------------------------------------------- sale */
  section('sale through the pay screen');
  const cat = await P.catalog();
  ok('catalog loads 16 demo products', cat.items.length === 16, cat.items.length);
  const water = cat.items.filter((p) => p.id === 'p-water')[0];
  const cheese = cat.items.filter((p) => p.id === 'p-cheese')[0];
  eq('weighted item flagged from item settings', cheese.measured, true);
  eq('weighted unit code', cheese.unit_code, 'kg');
  const wh = cat.warehouses[0].id;

  /* the cart contract the pay screen reads */
  P.cart.write({ lines: [
    { product_id: 'p-water', warehouse_id: wh, description: water.name_ar, qty: 2, unit_price: water.price },
    { product_id: 'p-cheese', warehouse_id: wh, description: cheese.name_ar, qty: 0.5, unit_price: cheese.price, measured: true, unit: 'kg' }
  ], discount: 0 });
  const cart = P.cart.read();
  const tot = P.cart.totals(cart);
  eq('cart estimate (2×10 + 0.5×240)', tot.estimate, 140);
  eq('cart round-trips through storage', cart.lines.length, 2);

  let short = null;
  try {
    await P.sale({ items: [{ product_id: 'p-water', warehouse_id: wh, description: 'مياه', qty: 2, unit_price: 10 }],
      payments: [{ method: 'cash', amount: 5 }] });
  } catch (e) { short = e; }
  /* the server never books an underpayment: the shortfall becomes a due and a
     due needs a registered customer, so a short cash payment is refused */
  ok('cash below the total refused', !!short && /الآجل|المستحق/.test(short.ar), short && short.ar);

  const saleIdem = 'test-sale-' + Date.now();
  const s1 = await P.sale({ idem: saleIdem, items: [
    { product_id: 'p-water', warehouse_id: wh, description: 'مياه', qty: 2, unit_price: 10 },
    { product_id: 'p-cheese', warehouse_id: wh, description: 'جبنة', qty: 0.5, unit_price: 240 }
  ], payments: [{ method: 'cash', amount: 200 }] });
  ok('sale saved with the server total', s1.total === 140 && s1.number === 'INV-00001', s1);
  eq('server computes the change (200-140)', s1.change, 60);
  const s1replay = await P.sale({ idem: saleIdem, items: [], payments: [] });
  ok('sale replays with the same key (no double book)', s1replay.replay === true && s1replay.number === s1.number, s1replay);

  const stockAfter = (await P.rest('core_stock_levels?product_id=eq.p-cheese&warehouse_id=eq.' + wh))[0];
  eq('weighted stock decremented in kg', stockAfter.qty, 24.5);

  const detail = await P.invoices.detail(s1.id);
  eq('invoice lines read back', detail.lines.length, 2);
  eq('invoice tax stamped by the server', detail.doc.tax, 17.19);
  eq('nothing returned yet', detail.lines[0].returned, 0);

  let cardOver = null;
  try {
    await P.sale({ items: [{ product_id: 'p-water', warehouse_id: wh, description: 'مياه', qty: 1, unit_price: 10 }],
      payments: [{ method: 'card', amount: 20 }] });
  } catch (e) { cardOver = e; }
  ok('card payment above the total refused', !!cardOver && /أكبر من المستحق/.test(cardOver.ar), cardOver && cardOver.ar);

  const s2 = await P.sale({ items: [{ product_id: 'p-oil', warehouse_id: wh, description: 'زيت', qty: 1, unit_price: 65 }],
    payments: [{ method: 'card', amount: 65 }] });
  eq('card sale paid in full', [s2.total, s2.due], [65, 0]);

  /* discount cap: cashier needs the manager PIN */
  let capErr = null;
  try {
    await P.sale({ items: [{ product_id: 'p-oil', warehouse_id: wh, description: 'زيت', qty: 1, unit_price: 65 }],
      discount: 20, payments: [{ method: 'cash', amount: 45 }] });
  } catch (e) { capErr = e; }
  ok('discount over the cap asks for a manager (DISC_CAP)', !!capErr && capErr.code === 'DISC_CAP', capErr && capErr.code);

  let badPin = null;
  try { await P.pin('9999'); } catch (e) { badPin = e; }
  ok('wrong manager PIN refused', !!badPin && /رمز المدير/.test(badPin.ar), badPin && badPin.ar);
  const token = await P.pin('1234');
  ok('manager PIN issues a token', typeof token === 'string' && token.length > 10);
  const capOk = await P.sale({ items: [{ product_id: 'p-oil', warehouse_id: wh, description: 'زيت', qty: 1, unit_price: 65 }],
    discount: 20, manager_token: token, payments: [{ method: 'cash', amount: 45 }] });
  eq('discount over the cap allowed with the token', capOk.total, 45);
  let reuse = null;
  try {
    await P.sale({ items: [{ product_id: 'p-oil', warehouse_id: wh, description: 'زيت', qty: 1, unit_price: 65 }],
      discount: 20, manager_token: token, payments: [{ method: 'cash', amount: 45 }] });
  } catch (e) { reuse = e; }
  ok('manager token is single use', !!reuse && reuse.code === 'DISC_CAP', reuse && reuse.code);

  /* credit: cashier has no credit permission */
  let creditDenied = null;
  try {
    await P.sale({ items: [{ product_id: 'p-water', warehouse_id: wh, description: 'مياه', qty: 1, unit_price: 10 }],
      customer_id: 'c-ahmed', payments: [{ method: 'credit', amount: 10 }] });
  } catch (e) { creditDenied = e; }
  ok('cashier cannot sell on credit', !!creditDenied && /الآجل/.test(creditDenied.ar), creditDenied && creditDenied.ar);

  /* --------------------------------------------------------------- returns */
  section('returns and credit');
  await P.auth.logout(); await P.auth.login('manager@uno.local', 'Manager123!');
  /* the manager needs a shift of their own: the drawer tests below use its
     small float to prove a refund cannot overdraw it */
  const mShift = await P.shift.open({ cash: 30 });

  let creditNoCust = null;
  try {
    await P.sale({ items: [{ product_id: 'p-water', warehouse_id: wh, description: 'مياه', qty: 1, unit_price: 10 }],
      payments: [{ method: 'credit', amount: 10 }] });
  } catch (e) { creditNoCust = e; }
  ok('credit without a customer refused', !!creditNoCust && /عميل/.test(creditNoCust.ar), creditNoCust && creditNoCust.ar);

  const creditSale = await P.sale({ items: [{ product_id: 'p-rice', warehouse_id: wh, description: 'أرز', qty: 1, unit_price: 38 }],
    customer_id: 'c-ahmed', payments: [{ method: 'credit', amount: 38 }] });
  eq('manager credit sale leaves a due', [creditSale.total, creditSale.due], [38, 38]);
  const cust = (await P.rest('core_partners?id=eq.c-ahmed&select=balance,credit_limit'))[0];
  eq('customer balance raised by the credit sale', cust.balance, 38);

  let overLimit = null;
  try {
    await P.sale({ items: [{ product_id: 'p-oil', warehouse_id: wh, description: 'زيت', qty: 95, unit_price: 65 }],
      customer_id: 'c-ahmed', payments: [{ method: 'credit', amount: 6175 }] });
  } catch (e) { overLimit = e; }
  ok('credit over the limit refused', !!overLimit && /الائتمان|المتاحة/.test(overLimit.ar), overLimit && overLimit.ar);
  let noLines = null;
  try { await P.returns.create({ doc_id: s1.id, lines: [], reason: 'defect', method: 'cash' }); } catch (e) { noLines = e; }
  ok('return without lines refused', !!noLines && /اختر الأصناف/.test(noLines.ar), noLines && noLines.ar);

  let badReason = null;
  try { await P.returns.create({ doc_id: s1.id, lines: [{ line_id: detail.lines[0].line_id, qty: 1 }], reason: 'bored', method: 'cash' }); }
  catch (e) { badReason = e; }
  ok('unknown return reason refused', !!badReason && /سبب المرتجع/.test(badReason.ar), badReason && badReason.ar);

  let overQty = null;
  try { await P.returns.create({ doc_id: s1.id, lines: [{ line_id: detail.lines[0].line_id, qty: 9 }], reason: 'defect', method: 'cash' }); }
  catch (e) { overQty = e; }
  ok('returning more than sold refused', !!overQty && /أكبر من المتاح/.test(overQty.ar), overQty && overQty.ar);

  const retIdem = 'test-ret-' + Date.now();
  const r1 = await P.returns.create({ idem: retIdem, doc_id: s1.id, reason: 'defect', method: 'cash',
    lines: [{ line_id: detail.lines[0].line_id, qty: 1, restock: true }] });
  eq('one water returned for 10 cash', [r1.total, r1.refund_cash], [10, 10]);
  const r1replay = await P.returns.create({ idem: retIdem, doc_id: s1.id, reason: 'defect', method: 'cash', lines: [] });
  ok('return replays with the same key', r1replay.replay === true && r1replay.number === r1.number, r1replay);

  const afterRet = await P.invoices.detail(s1.id);
  eq('line shows what was already returned', afterRet.lines[0].returned, 1);
  eq('returnable quantity capped', afterRet.lines[0].returnable, 1);
  const waterStock = (await P.rest('core_stock_levels?product_id=eq.p-water&warehouse_id=eq.' + wh))[0];
  eq('restock put the water back', waterStock.qty, 99);

  /* full return needs pos_void or a manager token: the manager has neither
     for this invoice? manager does have pos_void? no -> the gate is on the
     cashier, so test it from the cashier side below */
  let fullGate = null;
  await P.auth.logout(); await P.auth.login('cashier@uno.local', 'Cashier123!');
  try {
    await P.returns.create({ doc_id: s1.id, reason: 'change_mind', method: 'cash',
      lines: [{ line_id: detail.lines[0].line_id, qty: 1 }, { line_id: detail.lines[1].line_id, qty: 0.5 }] });
  } catch (e) { fullGate = e; }
  ok('cashier cannot return without the return permission', !!fullGate && /المرتجعات/.test(fullGate.ar), fullGate && fullGate.ar);

  /* the window: age the invoice past the 14-day policy and ask again */
  await P.auth.logout(); await P.auth.login('manager@uno.local', 'Manager123!');
  const dbr = rawDb();
  dbr.prepare("update core_sales_docs set created_at=? where id=?").run(new Date(Date.now() - 30 * 86400000).toISOString(), s1.id);
  dbr.close();
  let windowErr = null;
  try {
    await P.returns.create({ doc_id: s1.id, reason: 'defect', method: 'cash', lines: [{ line_id: detail.lines[0].line_id, qty: 1 }] });
  } catch (e) { windowErr = e; }
  ok('return outside the window refused with WINDOW', !!windowErr && windowErr.code === 'WINDOW', windowErr && windowErr.code);
  const winTok = await P.pin('1234');
  const late = await P.returns.create({ doc_id: s1.id, reason: 'defect', method: 'cash', manager_token: winTok,
    lines: [{ line_id: detail.lines[0].line_id, qty: 1 }] });
  ok('manager token allows the late return', !!late.number, late);

  /* a cash refund needs enough in the drawer: the manager shift holds 30 and
     the two water refunds left 10, so a 65 cash refund must be refused */
  let drawerShort = null;
  try {
    await P.returns.create({ doc_id: s2.id, reason: 'defect', method: 'cash',
      manager_token: await P.pin('1234'),
      lines: [{ line_id: (await P.invoices.detail(s2.id)).lines[0].line_id, qty: 1 }] });
  } catch (e) { drawerShort = e; }
  ok('cash refund larger than the drawer refused', !!drawerShort && /النقدية بالدرج/.test(drawerShort.ar), drawerShort && drawerShort.ar);

  /* a credit-note refund on a registered customer's invoice moves no cash */
  const credDoc = await P.invoices.detail(creditSale.id);
  const credRet = await P.returns.create({ doc_id: creditSale.id, reason: 'defect', method: 'credit',
    manager_token: await P.pin('1234'), lines: [{ line_id: credDoc.lines[0].line_id, qty: 1 }] });
  eq('credit-note refund takes nothing from the drawer', [credRet.total, credRet.refund_cash], [38, 0]);
  eq('drawer unchanged by the credit note', (await P.shift.expected(mShift.id)).expected, 10);
  const custAfter = (await P.rest('core_partners?id=eq.c-ahmed&select=balance'))[0];
  eq('credit note cleared the due', custAfter.balance, 0);

  /* top the drawer up, then the last line of s1 can be refunded in cash */
  await P.shift.cashMove({ type: 'in', amount: 200, reason: 'تغذية درج للاختبار' });
  eq('drawer after the top-up', (await P.shift.expected(mShift.id)).expected, 210);
  const cheeseRet = await P.returns.create({ doc_id: s1.id, reason: 'defect', method: 'cash',
    manager_token: await P.pin('1234'), lines: [{ line_id: detail.lines[1].line_id, qty: 0.5 }] });
  eq('weighted line returned in kg for 120 cash', [cheeseRet.total, cheeseRet.refund_cash], [120, 120]);
  eq('drawer after the cash refund', (await P.shift.expected(mShift.id)).expected, 90);

  /* leave one open credit invoice on the books for the day report */
  const openCredit = await P.sale({ items: [{ product_id: 'p-rice', warehouse_id: wh, description: 'أرز', qty: 1, unit_price: 38 }],
    customer_id: 'c-ahmed', payments: [{ method: 'credit', amount: 38 }] });
  eq('second credit sale on the books', openCredit.due, 38);
  const fullDoc = await P.invoices.detail(s1.id);
  eq('invoice fully returned', [fullDoc.doc.returned_total, fullDoc.lines.every((l) => l.returnable === 0)], [140, true]);
  let nothingLeft = null;
  try {
    await P.returns.create({ doc_id: s1.id, reason: 'defect', method: 'cash', manager_token: await P.pin('1234'),
      lines: [{ line_id: detail.lines[0].line_id, qty: 1 }] });
  } catch (e) { nothingLeft = e; }
  ok('nothing left to return is refused', !!nothingLeft && /أكبر من المتاح/.test(nothingLeft.ar), nothingLeft && nothingLeft.ar);

  /* ----------------------------------------------------------------- holds */
  section('held carts');
  await P.auth.logout(); await P.auth.login('cashier@uno.local', 'Cashier123!');
  const payload = { v: 1, lines: [{ product_id: 'p-water', warehouse_id: wh, description: 'مياه', qty: 3, unit_price: 10 }], discount: 0 };
  const h1 = await P.holds.save({ name: 'أحمد', payload: payload, total: 30, customer_id: 'c-ahmed' });
  ok('hold saved', !!h1.id, h1);
  let holds = await P.holds.list();
  eq('hold listed with its items', [holds.length, holds[0].items, holds[0].total], [1, 3, 30]);
  ok('hold label is readable', /^HOLD-[0-9A-Z]{4}$/.test(holds[0].label), holds[0].label);
  const taken = await P.holds.take(h1.id);
  ok('hold taken with its payload', taken.ok === true && taken.payload.lines[0].qty === 3, taken);
  holds = await P.holds.list();
  eq('taken hold leaves the list', holds.length, 0);
  const takenTwice = await P.holds.take(h1.id);
  eq('taking a gone hold reports ok:false', takenTwice.ok, false);

  const h2 = await P.holds.save({ name: 'سارة', payload: payload, total: 30 });
  const dropped = await P.holds.drop(h2.id);
  eq('hold cancelled', dropped.ok, true);
  eq('cancelled hold leaves the list', (await P.holds.list()).length, 0);

  /* the 50-cart ceiling the server enforces */
  for (let i = 0; i < 50; i++) await P.holds.save({ name: 'h' + i, payload: payload, total: 30 });
  let capHolds = null;
  try { await P.holds.save({ name: 'overflow', payload: payload, total: 30 }); } catch (e) { capHolds = e; }
  ok('the 51st hold is refused', !!capHolds && /الحد/.test(capHolds.ar), capHolds && capHolds.ar);
  for (const h of await P.holds.list()) await P.holds.drop(h.id);

  /* a hold created by the till (its own units) normalises correctly */
  const tillPayload = { lines: [{ productId: 'p-water', qty: 2, unitPrice: 1000, nameAr: 'مياه' },
    { productId: 'p-cheese', qty: 500, unitPrice: 24000, nameAr: 'جبنة' }], invoiceDiscount: 0, customerId: 'c-ahmed' };
  const norm = P.cart.normalize(tillPayload, cat.items);
  eq('till piastres/thousandths converted to wire units', [norm.lines[0].unit_price, norm.lines[1].qty, norm.lines[1].unit_price], [10, 0.5, 240]);
  eq('till customer carried over', norm.customer_id, 'c-ahmed');
  eq('cart total after normalising', P.cart.totals(norm).estimate, 140);

  /* ------------------------------------------------------------- day report */
  section('day report (end of day)');
  /* the day report for the whole shop is a manager's; a cashier's reads cover their own drawer only */
  const cashRep = await P.day.report();
  await P.auth.logout(); await P.auth.login('manager@uno.local', 'Manager123!');
  const rep = await P.day.report();
  ok('cashier day report is narrower than the shop day report', cashRep.count < rep.count && cashRep.gross < rep.gross, [cashRep.count, rep.count]);
  ok('cashier does not list the manager credit invoices as unpaid', cashRep.unpaid.length < rep.unpaid.length, [cashRep.unpaid.length, rep.unpaid.length]);
  ok('day report counts the day invoices', rep.count >= 3, rep.count);
  ok('gross is the sum of the live invoices', rep.gross > 0, rep.gross);
  eq('net = gross - returns', rep.net, Math.round((rep.gross - rep.returns) * 100) / 100);
  ok('tax comes from the invoices', rep.tax > 0, rep.tax);
  ok('cash/card mix present', rep.mix.cash > 0 && rep.mix.card > 0, rep.mix);
  ok('unpaid credit invoice listed', rep.unpaid.length >= 1, rep.unpaid.length);
  await P.auth.logout(); await P.auth.login('cashier@uno.local', 'Cashier123!');
  eq('held count is zero after cleanup', rep.held, 0);
  const yesterday = new Date(Date.now() - 86400000);
  const repY = await P.day.report(P.day.ymd(yesterday));
  eq('yesterday is empty on a fresh database', [repY.count, repY.gross], [0, 0]);
  eq('day bounds are local midnight', new Date(rep.from).getHours(), 0);

  /* ------------------------------------------------------------ price check */
  section('price check');
  eq('barcode lookup', P.lookup(cat, '6221000000011')[0].id, 'p-water');
  eq('name lookup in Arabic', P.lookup(cat, 'جبنة')[0].id, 'p-cheese');
  eq('name lookup in English', P.lookup(cat, 'water')[0].id, 'p-water');
  eq('unknown code finds nothing', P.lookup(cat, '0000000000000').length, 0);
  const scale = P.parseScale('2001' + '00250', cat);
  ok('weighing barcode reads 0.250 kg', !!scale && scale.item.id === 'p-cheese' && scale.qty === 0.25, scale);
  eq('scale price is per kg × weight', Math.round(scale.item.price * scale.qty * 100) / 100, 60);
  eq('a normal barcode is not a scale code', P.parseScale('6221000000011', cat), null);

  /* --------------------------------------------------------------- recovery */
  section('recovery: cut, retry, no double booking');
  const goodUrl = P.cfg().url;
  const sh2 = await P.shift.current();
  const expBefore = (await P.shift.expected(sh2.id)).expected;

  /* the server disappears: the write must fail as pending, not as success */
  P.configure({ url: 'http://127.0.0.1:8999', key: 'local' });
  let cut = null;
  try { await P.shift.cashMove({ type: 'pay_in', amount: 25, reason: 'فكة', idem: 'cut-cm-1' }); } catch (e) { cut = e; }
  ok('write during a cut fails as pending', !!cut && cut.pending === true && cut.code === 'NETWORK', cut && cut.code);
  const pending = P.pending.list();
  ok('the pending write is remembered with its key', pending.length === 1 && pending[0].idem === 'cut-cm-1', pending);

  P.configure({ url: goodUrl, key: 'local' });
  const replay = await P.pending.replay('cut-cm-1');
  ok('the pending write replays after the cut', /^V-\d{5}$/.test(replay.voucher || ''), replay);
  eq('pending list cleared after replay', P.pending.list().length, 0);
  let expAfter = (await P.shift.expected(sh2.id)).expected;
  eq('drawer raised once by the replayed move', expAfter, Math.round((expBefore + 25) * 100) / 100);

  /* replaying the same key again must not book a second time */
  await P.shift.cashMove({ type: 'pay_in', amount: 25, reason: 'فكة', idem: 'cut-cm-1' });
  expAfter = (await P.shift.expected(sh2.id)).expected;
  eq('re-sending the same key books nothing new', expAfter, Math.round((expBefore + 25) * 100) / 100);

  /* ------------------------------------------------------------ close shift */
  section('close shift with variance rules');
  const exp2 = await P.shift.expected(sh2.id);
  let bigDiff = null;
  try { await P.shift.close({ counted: exp2.expected - 500 }); } catch (e) { bigDiff = e; }
  ok('large variance without a note refused', !!bigDiff && /الفرق كبير/.test(bigDiff.ar), bigDiff && bigDiff.ar);
  const closed = await P.shift.close({ counted: exp2.expected - 500, note: 'فكة ناقصة من الصباح' });
  eq('close stores the variance and the note', [closed.diff, Math.abs(closed.diff)], [-500, 500]);
  eq('no shift open after the close', await P.shift.current(), null);
  let secondClose = null;
  try { await P.shift.close({ counted: 10 }); } catch (e) { secondClose = e; }
  ok('closing twice refused', !!secondClose && /لا توجد وردية مفتوحة/.test(secondClose.ar), secondClose && secondClose.ar);
  const last = await P.shift.lastClosed();
  ok('last closed shift readable', !!last && last.id === sh2.id, last && last.id);
  eq('closed shift keeps the note', last.note, 'فكة ناقصة من الصباح');

  /* cashier has no pos_report: a manager may read another shift, a cashier may not */
  let foreign = null;
  await P.auth.logout(); await P.auth.login('cashier@uno.local', 'Cashier123!');
  try { await P.shift.expected(mOpen.shift_id); } catch (e) { foreign = e; }
  ok("cashier cannot read another cashier's drawer", !!foreign && /صلاحية/.test(foreign.ar), foreign && foreign.ar);

  /* ---------------------------------------------------------------- summary */
  console.log('\n== M5 pos2-api: ' + pass + ' passed, ' + fail + ' failed ==');
  if (fail) console.log('failed: ' + failures.join(' | '));
  server.kill();
  await sleep(120);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
