#!/usr/bin/env node
'use strict';
/* Money-logic depth probes, second pass: credit-payment amounts must match the computed due,
   refunds must come back net of the bill discount, sequential returns must land exactly on the
   invoice total, split-payment change comes out of the cash part only, credit returns reduce the
   customer balance instead of the drawer, weighted items return by fraction, and a held cart
   saved twice stays one cart. Run: node tests/money-depth.test.js */
const { spawn } = require('child_process');
const path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
const PORT = 18900, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'money-' + process.pid + '.db');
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
async function rpc(tok, name, p) {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p }) });
  return { s: r.status, d: await r.json() };
}
const q = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).all(...a); } finally { d.close(); } };
const q1 = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).get(...a); } finally { d.close(); } };
const run = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).run(...a); } finally { d.close(); } };

(async () => {
  await start();
  let exp = 500; /* running drawer expectation: opening float, then every cash movement */
  try {
    const mt = await login('manager@uno.local', 'Manager123!');
    ok('manager signs in', !!mt);
    const shift = await rpc(mt, 'pos_shift_open', { cash: 500, idem: 'md-shift' });
    ok('drawer opens with 500', shift.s === 200, shift);
    const expected = async () => (await rpc(mt, 'pos_shift_expected', {})).d.expected;
    const pin = await rpc(mt, 'verify_manager_pin', { p_pin: '1234' });
    const mgrTok = pin.d && pin.d.token;
    ok('manager PIN issues a token', typeof mgrTok === 'string' && mgrTok.length > 10, pin.d);

    /* A. line discount and bill discount add up for the cap */
    const capTry = await rpc(mt, 'pos_sale', { idem: 'md-a1', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 10, unit_price: 10, discount: 6 }], discount: 5, payments: [{ method: 'cash', amount: 89 }] });
    ok('line 6 + bill 5 on 100 is over the cap (DISC_CAP)', capTry.s === 400 && /DISC_CAP/.test(capTry.d.message || ''), capTry);
    const capOk = await rpc(mt, 'pos_sale', { idem: 'md-a2', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 10, unit_price: 10, discount: 6 }], discount: 5, manager_token: mgrTok, payments: [{ method: 'cash', amount: 89 }] });
    ok('the same sale goes through with the manager token', capOk.s === 200 && capOk.d.total === 89, capOk);
    if (capOk.s === 200) exp = r2(exp + 89);

    /* B. a stated credit amount that does not match the computed due must be refused */
    run("update core_partners set balance=0 where id='c-ahmed'");
    const mismatch = await rpc(mt, 'pos_sale', { idem: 'md-b1', customer_id: 'c-ahmed', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 10, unit_price: 10 }], payments: [{ method: 'cash', amount: 50 }, { method: 'credit', amount: 25 }] });
    ok('credit amount below the remainder is refused (CREDIT_MISMATCH)', mismatch.s === 400 && /CREDIT_MISMATCH/.test(mismatch.d.message || ''), mismatch);
    const overCredit = await rpc(mt, 'pos_sale', { idem: 'md-b2', customer_id: 'c-ahmed', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 10, unit_price: 10 }], payments: [{ method: 'cash', amount: 50 }, { method: 'credit', amount: 60 }] });
    ok('credit amount above the remainder is refused (CREDIT_MISMATCH)', overCredit.s === 400 && /CREDIT_MISMATCH/.test(overCredit.d.message || ''), overCredit);
    const matchCredit = await rpc(mt, 'pos_sale', { idem: 'md-b3', customer_id: 'c-ahmed', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 10, unit_price: 10 }], payments: [{ method: 'cash', amount: 50 }, { method: 'credit', amount: 50 }] });
    ok('credit amount equal to the remainder sells', matchCredit.s === 200 && matchCredit.d.due === 50, matchCredit);
    if (matchCredit.s === 200) exp = r2(exp + 50);

    /* C. a refund on a discounted bill comes back net, not gross */
    const disc = await rpc(mt, 'pos_sale', { idem: 'md-c1', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 2, unit_price: 10 }], discount: 2, payments: [{ method: 'cash', amount: 18 }] });
    ok('discounted sale saved at 18', disc.s === 200 && disc.d.total === 18, disc);
    if (disc.s === 200) exp = r2(exp + 18);
    const cLine = q1('select id from core_sales_lines where doc_id=?', disc.d.id);
    const cRet = await rpc(mt, 'pos_return', { idem: 'md-c2', doc_id: disc.d.id, reason: 'wrong_item', refund_method: 'cash', lines: [{ line_id: cLine.id, qty: 1, restock: 'stock' }] });
    ok('half the discounted bill refunds 9 net, not 10 gross', cRet.s === 200 && cRet.d.refund_cash === 9, cRet.d);
    if (cRet.s === 200) exp = r2(exp - 9);

    /* D. sequential returns land exactly on the invoice total (rounding clamp) */
    /* catalog prices 10 + 38 + 65 = 113, discount 10 -> 103; per-line net refunds round to
       9.12 + 34.64 + 59.25 = 103.01, so the last return must clamp to 59.24 */
    const drift = await rpc(mt, 'pos_sale', { idem: 'md-d1', items: [
      { product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 1, unit_price: 10 },
      { product_id: 'p-rice', warehouse_id: 'wh-1', description: 'أرز', qty: 1, unit_price: 38 },
      { product_id: 'p-oil', warehouse_id: 'wh-1', description: 'زيت', qty: 1, unit_price: 65 }
    ], discount: 10, payments: [{ method: 'cash', amount: 103 }] });
    ok('odd-ratio sale saved at 103', drift.s === 200 && drift.d.total === 103, drift);
    if (drift.s === 200) exp = r2(exp + 103);
    let dSum = 0;
    if (drift.s === 200) {
      const dLines = q('select id from core_sales_lines where doc_id=? order by sort', drift.d.id);
      for (let i = 0; i < dLines.length; i++) {
        /* the last line completes the invoice: the full-return gate wants a manager token */
        const tk = i === dLines.length - 1 ? (await rpc(mt, 'verify_manager_pin', { p_pin: '1234' })).d.token : undefined;
        const r = await rpc(mt, 'pos_return', { idem: 'md-d2-' + i, doc_id: drift.d.id, reason: 'change_mind', refund_method: 'cash', manager_token: tk, lines: [{ line_id: dLines[i].id, qty: 1, restock: 'stock' }] });
        ok('line ' + (i + 1) + ' of 3 returns', r.s === 200, r);
        if (r.s === 200) dSum = r2(dSum + r.d.refund_cash);
      }
      ok('the three refunds add up to exactly 103', dSum === 103, dSum);
      ok('the invoice shows exactly its total returned', Math.abs(q1('select returned_total from core_sales_docs where id=?', drift.d.id).returned_total - 103) < 0.005, q1('select returned_total from core_sales_docs where id=?', drift.d.id));
      exp = r2(exp - dSum);
    }

    /* E. split payment: overpay comes back out of the cash part only */
    const split = await rpc(mt, 'pos_sale', { idem: 'md-e1', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 10, unit_price: 10 }], payments: [{ method: 'cash', amount: 50 }, { method: 'card', amount: 60 }] });
    ok('cash 50 + card 60 on 100 sells with 10 change', split.s === 200 && split.d.change === 10 && split.d.paid === 100, split);
    ok('the doc stores the 10 change', split.s === 200 && Math.abs(q1('select change_due from core_sales_docs where id=?', split.d.id).change_due - 10) < 0.005);
    ok('only 40 net cash hit the payments table', split.s === 200 && Math.abs(q1("select amount from core_payments where doc_id=? and method='cash'", split.d.id).amount - 40) < 0.005);
    if (split.s === 200) exp = r2(exp + 40);

    /* F. returns against credit: debt dies before cash moves, credit notes park on the customer */
    run("update core_partners set balance=0 where id='c-ahmed'");
    const cred = await rpc(mt, 'pos_sale', { idem: 'md-f1', customer_id: 'c-ahmed', items: [{ product_id: 'p-rice', warehouse_id: 'wh-1', description: 'أرز', qty: 1, unit_price: 38 }], payments: [{ method: 'credit', amount: 38 }] });
    ok('credit sale of 38 leaves 38 due', cred.s === 200 && cred.d.due === 38, cred);
    const fLine = q1('select id from core_sales_lines where doc_id=?', cred.d.id);
    const fTok = (await rpc(mt, 'verify_manager_pin', { p_pin: '1234' })).d.token;
    const fRet = await rpc(mt, 'pos_return', { idem: 'md-f2', doc_id: cred.d.id, reason: 'defect', refund_method: 'cash', manager_token: fTok, lines: [{ line_id: fLine.id, qty: 1, restock: 'stock' }] });
    ok('return on an unpaid credit sale reduces the debt first, no cash moves', fRet.s === 200 && fRet.d.due_reduced === 38 && fRet.d.refund_cash === 0, fRet.d);
    ok('the customer balance is back to zero', Math.abs(q1("select balance from core_partners where id='c-ahmed'").balance) < 0.005, q1("select balance from core_partners where id='c-ahmed'"));
    const paidSale = await rpc(mt, 'pos_sale', { idem: 'md-f3', customer_id: 'c-ahmed', items: [{ product_id: 'p-oil', warehouse_id: 'wh-1', description: 'زيت', qty: 1, unit_price: 65 }], payments: [{ method: 'cash', amount: 65 }] });
    ok('paid cash sale of 65', paidSale.s === 200, paidSale);
    if (paidSale.s === 200) exp = r2(exp + 65);
    const pLine = q1('select id from core_sales_lines where doc_id=?', paidSale.d.id);
    const cnTok = (await rpc(mt, 'verify_manager_pin', { p_pin: '1234' })).d.token;
    const cnRet = await rpc(mt, 'pos_return', { idem: 'md-f4', doc_id: paidSale.d.id, reason: 'defect', refund_method: 'credit', manager_token: cnTok, lines: [{ line_id: pLine.id, qty: 1, restock: 'stock' }] });
    ok('credit-note return on a paid invoice parks 65 on the customer', cnRet.s === 200 && cnRet.d.credit_note === 65 && cnRet.d.refund_cash === 0, cnRet.d);
    ok('the customer carries -65', Math.abs(q1("select balance from core_partners where id='c-ahmed'").balance + 65) < 0.005, q1("select balance from core_partners where id='c-ahmed'"));

    /* G. a weighted item returns by fraction */
    const cheeseStock = q1("select qty from core_stock_levels where product_id='p-cheese' and warehouse_id='wh-1'").qty;
    const cheese = await rpc(mt, 'pos_sale', { idem: 'md-g1', items: [{ product_id: 'p-cheese', warehouse_id: 'wh-1', description: 'جبنة', qty: 1, unit_price: 240 }], payments: [{ method: 'cash', amount: 240 }] });
    ok('a kilo of cheese sells at 240', cheese.s === 200 && cheese.d.total === 240, cheese);
    if (cheese.s === 200) exp = r2(exp + 240);
    const gLine = q1('select id from core_sales_lines where doc_id=?', cheese.d.id);
    const gRet = await rpc(mt, 'pos_return', { idem: 'md-g2', doc_id: cheese.d.id, reason: 'wrong_price', refund_method: 'cash', lines: [{ line_id: gLine.id, qty: 0.5, restock: 'stock' }] });
    ok('half a kilo refunds 120', gRet.s === 200 && gRet.d.refund_cash === 120, gRet.d);
    ok('half a kilo is back in stock', Math.abs(q1("select qty from core_stock_levels where product_id='p-cheese' and warehouse_id='wh-1'").qty - (cheeseStock - 0.5)) < 0.005, q1("select qty from core_stock_levels where product_id='p-cheese' and warehouse_id='wh-1'"));
    if (gRet.s === 200) exp = r2(exp - 120);

    /* H. a held cart saved twice is one cart */
    const holdPayload = { v: 1, lines: [{ product_id: 'p-water', warehouse_id: 'wh-1', qty: 1, unit_price: 10 }] };
    const h1 = await rpc(mt, 'pos_hold_save', { idem: 'md-h1', name: 'زبون', payload: holdPayload, total: 10 });
    const h2 = await rpc(mt, 'pos_hold_save', { idem: 'md-h1', name: 'زبون', payload: holdPayload, total: 10 });
    ok('the same hold twice replays', h1.s === 200 && h2.s === 200 && h2.d.replay === true, { h1: h1.d, h2: h2.d });
    ok('one hold row only', q1("select count(*) c from core_hold_carts where client_ref='md-h1'").c === 1);

    /* drawer arithmetic agrees with the server */
    const srvExp = await expected();
    ok('the drawer matches every movement above', Math.abs(srvExp - exp) < 0.01, { server: srvExp, tracked: exp });
  } finally {
    await stop();
  }
  console.log(fail ? 'FAILURES: ' + fail : 'ALL PASS (' + pass + ')');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
