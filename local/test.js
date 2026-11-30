#!/usr/bin/env node
'use strict';
/* M1 smoke test: exercises the local backend end to end. */
const B = 'http://127.0.0.1:8787';
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, extra == null ? '' : JSON.stringify(extra)); }
}
async function login(email, pw) {
  const r = await fetch(B + '/auth/v1/token?grant_type=password', { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  const d = await r.json();
  if (!r.ok) throw new Error('login failed ' + JSON.stringify(d));
  return d.access_token;
}
async function rpc(tok, name, p) {
  const r = await fetch(B + '/rest/v1/rpc/' + name, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p }) });
  const d = await r.json();
  return { ok: r.ok, status: r.status, d };
}
async function get(tok, path) {
  const r = await fetch(B + '/rest/v1/' + path, { headers: { Authorization: 'Bearer ' + tok } });
  return r.json();
}
(async () => {
  const bad = await fetch(B + '/auth/v1/token?grant_type=password', { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'cashier@uno.local', password: 'wrong' }) });
  ok('login rejects bad password', bad.status === 400);

  const tok = await login('cashier@uno.local', 'Cashier123!');
  const mtok = await login('manager@uno.local', 'Manager123!');
  const me = await (await fetch(B + '/auth/v1/user', { headers: { Authorization: 'Bearer ' + tok } })).json();
  ok('auth user endpoint', me.email === 'cashier@uno.local');

  const prods = await get(tok, 'products?select=id,name_ar,price,scale_code&active=eq.true&order=name_ar.asc&limit=100');
  ok('REST products list', Array.isArray(prods) && prods.length === 16, prods.length);

  let r = await rpc(tok, 'pos_sale', { items: [{ product_id: 'p-water', qty: 1, unit_price: 10 }], payments: [{ method: 'cash', amount: 10 }] });
  ok('sale blocked without shift', !r.ok && /افتح وردية/.test(r.d.message || ''), r.d);

  r = await rpc(tok, 'pos_shift_open', { cash: 500, idem: 't-shift-1' });
  ok('shift open', r.ok && r.d.shift_id, r.d);
  const r2 = await rpc(tok, 'pos_shift_open', { cash: 500, idem: 't-shift-1' });
  ok('shift open idempotent replay', r2.ok && r2.d.replay === true && r2.d.shift_id === r.d.shift_id, r2.d);

  const sale1 = await rpc(tok, 'pos_sale', { idem: 't-sale-1',
    items: [
      { product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 2, unit_price: 10 },
      { product_id: 'p-cheese', warehouse_id: 'wh-1', description: 'جبنة رومي', qty: 0.5, unit_price: 240 }],
    payments: [{ method: 'cash', amount: 200 }] });
  ok('sale with weighted item + change', sale1.ok && sale1.d.total === 140 && sale1.d.change === 60, sale1.d);
  const rep = await rpc(tok, 'pos_sale', { idem: 't-sale-1', items: [], payments: [] });
  ok('sale idempotent replay (no double book)', rep.ok && rep.d.replay === true && rep.d.number === sale1.d.number, rep.d);

  const stock = await get(tok, 'core_stock_levels?product_id=eq.p-cheese&warehouse_id=eq.wh-1');
  ok('weighted stock decremented kg (25-0.5)', stock[0] && stock[0].qty === 24.5, stock);

  const cap = await rpc(tok, 'pos_sale', { items: [{ product_id: 'p-oil', qty: 1, unit_price: 65 }], discount: 20,
    payments: [{ method: 'cash', amount: 45 }] });
  ok('cashier discount >10% blocked with DISC_CAP', !cap.ok && /DISC_CAP/.test(cap.d.message || ''), cap.d);

  const pin = await rpc(tok, 'verify_manager_pin', { p_pin: '1234' });
  ok('manager PIN verify issues token', pin.ok && pin.d.token && pin.d.expires_in === 300, pin.d);
  const wrongPin = await rpc(tok, 'verify_manager_pin', { p_pin: '9999' });
  ok('wrong PIN rejected', !wrongPin.ok && /رمز المدير غير صحيح/.test(wrongPin.d.message || ''), wrongPin.d);

  const cap2 = await rpc(tok, 'pos_sale', { items: [{ product_id: 'p-oil', warehouse_id: 'wh-1', description: 'زيت', qty: 1, unit_price: 65 }],
    discount: 20, manager_token: pin.d.token, payments: [{ method: 'cash', amount: 45 }] });
  ok('discount over cap allowed with manager token', cap2.ok && cap2.d.total === 45, cap2.d);
  const cap3 = await rpc(tok, 'pos_sale', { items: [{ product_id: 'p-oil', qty: 1, unit_price: 65 }], discount: 20,
    manager_token: pin.d.token, payments: [{ method: 'cash', amount: 45 }] });
  ok('manager token single-use (second sale blocked)', !cap3.ok && /DISC_CAP/.test(cap3.d.message || ''), cap3.d);

  const docs = await get(tok, 'core_sales_docs?id=eq.' + sale1.d.id + '&select=*');
  const lines = await get(tok, 'core_sales_lines?doc_id=in.(' + sale1.d.id + ')');
  ok('REST doc + lines readable', docs[0] && docs[0].status === 'paid' && lines.length === 2, docs[0] && docs[0].status);

  const mshift = await rpc(mtok, 'pos_shift_open', { cash: 500, idem: 't-mshift-1' });
  ok('manager shift open', mshift.ok && mshift.d.shift_id, mshift.d);

  const ret = await rpc(mtok, 'pos_return', { idem: 't-ret-1', doc_id: sale1.d.id, reason: 'defect',
    refund_method: 'cash', lines: [{ line_id: lines[0].id, qty: 1, restock: 'stock' }] });
  ok('manager returns one water (refund 10 cash)', ret.ok && ret.d.total === 10 && ret.d.refund_cash === 10, ret.d);
  const retRep = await rpc(mtok, 'pos_return', { idem: 't-ret-1', doc_id: sale1.d.id, reason: 'defect', lines: [] });
  ok('return idempotent replay', retRep.ok && retRep.d.replay === true && retRep.d.number === ret.d.number, retRep.d);
  const retDeny = await rpc(tok, 'pos_return', { doc_id: sale1.d.id, reason: 'defect', refund_method: 'cash',
    lines: [{ line_id: lines[0].id, qty: 1 }] });
  ok('cashier return denied (manager perm)', !retDeny.ok && /المرتجعات/.test(retDeny.d.message || ''), retDeny.d);

  const stock2 = await get(tok, 'core_stock_levels?product_id=eq.p-water&warehouse_id=eq.wh-1');
  ok('restock put the water back (98+1)', stock2[0] && stock2[0].qty === 99, stock2);

  const exp = await rpc(tok, 'pos_shift_expected', {});
  ok('cashier shift expected = 500+140+45', exp.ok && exp.d.expected === 685 && exp.d.sales_count === 2, exp.d);

  const full = await rpc(mtok, 'pos_return', { doc_id: cap2.d.id, reason: 'change_mind', refund_method: 'cash',
    lines: [{ line_id: (await get(mtok, 'core_sales_lines?doc_id=in.(' + cap2.d.id + ')'))[0].id, qty: 1, restock: 'stock' }] });
  ok('full return blocked without void perm (FULL_RETURN)', !full.ok && /FULL_RETURN/.test(full.d.message || ''), full.d);

  const cm = await rpc(tok, 'pos_cash_move', { type: 'pay_out', amount: 50, reason: 'توصيل', idem: 't-cm-1' });
  ok('cash move pay_out 50 (685-50=635)', cm.ok && cm.d.expected === 635, cm.d);
  const cmOver = await rpc(tok, 'pos_cash_move', { type: 'pay_out', amount: 99999, reason: 'x' });
  ok('cash move over drawer blocked', !cmOver.ok && /النقدية الموجودة/.test(cmOver.d.message || ''), cmOver.d);

  const closeBad = await rpc(tok, 'pos_shift_close', { counted: 100 });
  ok('close with big diff needs note', !closeBad.ok && /الفرق كبير/.test(closeBad.d.message || ''), closeBad.d);
  const close = await rpc(tok, 'pos_shift_close', { counted: 635, note: 'مطابق' });
  ok('cashier shift close balanced', close.ok && close.d.diff === 0 && close.d.count === 2, close.d);
  const mclose = await rpc(mtok, 'pos_shift_close', { counted: 490, note: 'مطابق' });
  ok('manager shift close (500-10 refund)', mclose.ok && mclose.d.diff === 0, mclose.d);

  console.log('\n== M1 smoke: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
