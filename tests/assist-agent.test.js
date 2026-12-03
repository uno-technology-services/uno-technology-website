#!/usr/bin/env node
'use strict';
/* The admin sub-assistant's write path against the real local backend. Spawns local/server.js on a
   temp db and drives it the way assist.html does: create products with an opening quantity, change a
   price, draft a quote, issue it, draft an invoice and issue it, and prove the refusals hold.
   Run: node tests/assist-agent.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const PORT = 18821, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'assist-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
const login = async (email, pw) => {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  return (await r.json()).access_token;
};
const rpc = async (tok, name, p) => {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p: p || {} }) });
  return { s: r.status, d: await r.json() };
};
const rest = async (tok, q) => {
  const r = await fetch(URL_ + '/rest/v1/' + q, { headers: { Authorization: 'Bearer ' + tok } });
  return { s: r.status, d: await r.json() };
};

(async () => {
  await new Promise((r) => setTimeout(r, 1400));
  try {
    const mgr = await login('manager@uno.local', 'Manager123!');
    const cash = await login('cashier@uno.local', 'Cashier123!');

    /* ---------------------------------------------------------- conversation */
    const th = await rpc(mgr, 'assist_thread_create', { title: '' });
    ok('thread created', th.s === 200 && /^thr-/.test(th.d.id), th.d);
    const m1 = await rpc(mgr, 'assist_msg_add', { thread: th.d.id, role: 'user', text: 'ضيف منتج كابل HDMI 2 متر سعر 150 و20 قطعة' });
    ok('user message stored', m1.s === 200 && m1.d.ok === true, m1.d);
    await rpc(mgr, 'assist_msg_add', { thread: th.d.id, role: 'bot', text: 'جاهز للإضافة', card: { type: 'products', items: [{ name: 'كابل HDMI 2 متر', price: 150, qty: 20 }] } });
    const msgs = await rpc(mgr, 'assist_msgs', { thread: th.d.id });
    ok('thread reads back both turns with the draft card', msgs.s === 200 && msgs.d.length === 2 && msgs.d[1].card.items.length === 1, msgs.d);
    const threads = await rpc(mgr, 'assist_threads');
    ok('thread list names itself after the first request', threads.s === 200 && threads.d.length === 1 && /كابل/.test(threads.d[0].title), threads.d);
    const foreign = await rpc(cash, 'assist_msgs', { thread: th.d.id });
    ok('another user cannot read the manager thread', foreign.s === 400, foreign.d);

    /* ------------------------------------------------------------- products */
    const add = await rpc(mgr, 'assist_products_apply', { idem: 'a1', items: [
      { name: 'كابل HDMI 2 متر', price: 150, qty: 20, cost: 95, category: 'كابلات' },
      { name: 'شاحن 25 وات', price: 200, qty: 10 }
    ] });
    ok('two products created', add.s === 200 && add.d.count === 2 && add.d.created[0].id, add.d);
    const pid = add.d.created[0].id;
    const p1 = await rest(mgr, 'products?id=eq.' + pid + '&select=*');
    ok('catalogue row is real and not demo', p1.d[0] && p1.d[0].name_ar === 'كابل HDMI 2 متر' && Number(p1.d[0].price) === 150 && p1.d[0].is_demo === 0, p1.d);
    const st = await rest(mgr, 'core_stock_levels?product_id=eq.' + pid + '&select=qty');
    ok('opening quantity landed in stock', st.d[0] && Number(st.d[0].qty) === 20, st.d);
    const led = await rpc(mgr, 'erp_stock_ledger', { product_id: pid });
    ok('opening movement is in the ledger, not typed over it', led.s === 200 && led.d.rows.length === 1 && led.d.rows[0].qty === 20, led.d);
    const cat = await rest(mgr, 'categories?select=name_ar');
    ok('category created from the request', cat.d.some((c) => c.name_ar === 'كابلات'), cat.d);

    const again = await rpc(mgr, 'assist_products_apply', { idem: 'a1', items: [{ name: 'كابل HDMI 2 متر', price: 150, qty: 20 }] });
    ok('same idempotency key replays instead of adding again', again.s === 200 && again.d.replay === true && again.d.count === 2, again.d);
    const dup = await rpc(mgr, 'assist_products_apply', { idem: 'a2', items: [{ name: 'كابل HDMI 2 متر', price: 150, qty: 1 }] });
    ok('a product already in the catalogue is refused', dup.s === 400 && /موجود/.test(dup.d.message), dup.d);
    const badPrice = await rpc(mgr, 'assist_products_apply', { idem: 'a3', items: [{ name: 'منتج بلا سعر', price: 'abc' }] });
    ok('a non-numeric price is refused', badPrice.s === 400, badPrice.d);
    const noPerm = await rpc(cash, 'assist_products_apply', { idem: 'a4', items: [{ name: 'منتج الكاشير', price: 10 }] });
    ok('cashier cannot add products', noPerm.s === 400 && /صلاحية/.test(noPerm.d.message), noPerm.d);

    /* ---------------------------------------------------------------- price */
    const pr = await rpc(mgr, 'assist_price_apply', { idem: 'p1', items: [{ product_id: pid, price: 175 }] });
    ok('price changed', pr.s === 200 && pr.d.changed[0].from === 150 && pr.d.changed[0].to === 175, pr.d);
    const p2 = await rest(mgr, 'products?id=eq.' + pid + '&select=price');
    ok('catalogue carries the new price', Number(p2.d[0].price) === 175, p2.d);

    /* ---------------------------------------------------------------- quote */
    const q = await rpc(mgr, 'assist_doc_apply', { idem: 'q1', kind: 'quote',
      customer: { name: 'شركة النور', phone: '01000000002' },
      lines: [{ product_id: pid, qty: 2 }, { description: 'تركيب وضبط', qty: 1, price: 300 }] });
    ok('quote drafted with server totals', q.s === 200 && q.d.status === 'draft' && q.d.number === null && q.d.totals.total > 0, q.d);
    ok('quote total = 2x175 + 300 (VAT included in the price)', q.d.totals.total === 650, q.d.totals);
    ok('quote linked to the existing customer', q.d.partner_id === 'c-nour', q.d.partner_id);
    const qi = await rpc(mgr, 'assist_doc_issue', { doc_id: q.d.doc_id });
    ok('quote issued with a simple number', qi.s === 200 && /^QUO-\d{5}$/.test(qi.d.number), qi.d);
    const qrow = await rest(mgr, 'core_sales_docs?id=eq.' + q.d.doc_id + '&select=status,total,number');
    ok('issued quote is issued, not draft', qrow.d[0].status === 'issued' && qrow.d[0].number === qi.d.number, qrow.d);
    const q2 = await rpc(mgr, 'assist_doc_issue', { doc_id: q.d.doc_id });
    ok('issuing twice is refused', q2.s === 400 && /draft/.test(q2.d.message), q2.d);

    /* -------------------------------------------------------------- invoice */
    const inv = await rpc(mgr, 'assist_doc_apply', { idem: 'i1', kind: 'invoice',
      customer: { name: 'أحمد محمود' }, lines: [{ product_id: pid, qty: 3 }] });
    ok('invoice drafted', inv.s === 200 && inv.d.kind === 'invoice' && inv.d.totals.total === 525, inv.d);
    const stockBefore = (await rest(mgr, 'core_stock_levels?product_id=eq.' + pid + '&select=qty')).d[0].qty;
    const ii = await rpc(mgr, 'assist_doc_issue', { doc_id: inv.d.doc_id });
    ok('invoice issued as INV-', ii.s === 200 && /^INV-\d{5}$/.test(ii.d.number), ii.d);
    const stockAfter = (await rest(mgr, 'core_stock_levels?product_id=eq.' + pid + '&select=qty')).d[0].qty;
    ok('issuing the invoice moved 3 out of stock', Number(stockBefore) - Number(stockAfter) === 3, { stockBefore, stockAfter });

    const free = await rpc(mgr, 'assist_doc_apply', { idem: 'i2', kind: 'invoice', customer: { name: 'سارة' }, lines: [{ description: 'شغل يد', qty: 1 }] });
    ok('a free line without a price is refused, not filled with 0', free.s === 400 && /سعر/.test(free.d.message), free.d);
    const cashInv = await rpc(cash, 'assist_doc_apply', { idem: 'i3', kind: 'invoice', customer: { name: 'x' }, lines: [{ description: 'x', qty: 1, price: 5 }] });
    ok('cashier cannot draft invoices from the assistant', cashInv.s === 400 && /صلاحية/.test(cashInv.d.message), cashInv.d);

    /* --------------------------------------------------------------- trail */
    const acts = await rpc(mgr, 'assist_actions', { limit: 20 });
    const kinds = acts.d.map((a) => a.action);
    ok('every write left an audit line', acts.s === 200 && kinds.includes('assist.product_add') && kinds.includes('assist.price_set') &&
      kinds.includes('assist.doc_issue'), kinds);

    /* a manager who has no assistant.view but has the work perms still cannot open the chat */
    const c2 = await rpc(cash, 'assist_actions');
    ok('cashier cannot read the assistant trail', c2.s === 400 && /صلاحية/.test(c2.d.message), c2.d);
  } catch (e) {
    fail++;
    console.log('FAIL exception', e && e.message);
  } finally {
    srv.kill();
    try { fs.unlinkSync(DB); } catch (e) {}
    console.log('\n' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
  }
})();
