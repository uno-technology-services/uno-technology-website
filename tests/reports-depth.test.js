#!/usr/bin/env node
'use strict';
/* Reports depth: erp_sales_daily and erp_item_profit against a spawned local server with real sales. */
const { spawn } = require('child_process');
const path = require('path'), os = require('os');
const PORT = 18798, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'depth-' + process.pid + '.db');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
const login = async (e, p) => (await (await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
const rpc = async (t, n, p) => { const r = await fetch(URL_ + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) }); return { s: r.status, d: await r.json() }; };
(async () => {
  await new Promise((r) => setTimeout(r, 1500));
  try {
    const mgr = await login('manager@uno.local', 'Manager123!'), cash = await login('cashier@uno.local', 'Cashier123!');
    await rpc(cash, 'pos_shift_open', { cash: 500, idem: 'd-shift' });
    const sale = (idem, items, pay) => rpc(cash, 'pos_sale', { idem, items, payments: pay });
    const s1 = await sale('d1', [{ product_id: 'p-rice', warehouse_id: 'wh-1', description: 'أرز', qty: 2, unit_price: 38 }], [{ method: 'cash', amount: 76 }]);
    const s2 = await sale('d2', [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 1, unit_price: 10 },
      { product_id: 'p-rice', warehouse_id: 'wh-1', description: 'أرز', qty: 1, unit_price: 38 }], [{ method: 'card', amount: 48 }]);
    ok('two sales booked', s1.s === 200 && s2.s === 200, [s1.d, s2.d]);
    const line = (await (await fetch(URL_ + '/rest/v1/core_sales_lines?select=id,qty&doc_id=eq.' + s1.d.id, { headers: { Authorization: 'Bearer ' + mgr } })).json())[0];
    ok('manager opens his own drawer for the refund', (await rpc(mgr, 'pos_shift_open', { cash: 200, idem: 'd-mgr-shift' })).s === 200);
    const r1 = await rpc(mgr, 'pos_return', { idem: 'd-ret', doc_id: s1.d.id, refund_method: 'cash', reason: 'defect',
      lines: [{ line_id: line.id, qty: 1 }] });
    ok('one rice returned for cash', r1.s === 200, r1.d);
    const d = await rpc(mgr, 'erp_sales_daily', {});
    ok('daily report answers', d.s === 200, d.d);
    const t = d.d.totals || {};
    ok('daily report counts two invoices today', t.invoices === 2, t);
    ok('daily report gross is 124.00', Math.abs(t.total - 124) < 0.01, t.total);
    ok('daily report splits cash and card', Math.abs(t.cash - 76) < 0.01 && Math.abs(t.card - 48) < 0.01, { cash: t.cash, card: t.card });
    ok('daily report carries VAT and a basket', t.vat > 0 && Math.abs(t.basket - 62) < 0.01, { vat: t.vat, basket: t.basket });
    ok('daily report has one row for today', d.d.rows.length === 1 && d.d.rows[0].day === new Date().toLocaleDateString('en-CA', { timeZone: process.env.UNO_TZ || 'Africa/Cairo' }), d.d.rows);
    ok('daily report subtracts the return from net sales', Math.abs(t.returns - 38) < 0.01 && Math.abs(t.net_sales - (t.total - 38)) < 0.01, { returns: t.returns, net: t.net_sales, total: t.total });

    const ip = await rpc(mgr, 'erp_item_profit', {});
    ok('item profitability answers', ip.s === 200, ip.d);
    const rice = (ip.d.items || []).find((x) => x.product_id === 'p-rice'), water = (ip.d.items || []).find((x) => x.product_id === 'p-water');
    ok('rice appears with 3 sold', rice && Math.abs(rice.qty - 3) < 0.0001, rice);
    ok('rice carries the returned quantity and value', rice && Math.abs(rice.returned_qty - 1) < 0.0001 && rice.returned_value > 30, rice);
    ok("rice revenue is net of VAT and of the returned unit", rice && rice.revenue > 60 && rice.revenue < 72, rice && rice.revenue);
    ok("rice cost is two units after the return", rice && Math.abs(rice.cogs - 2 * 28.5) < 0.02, rice && rice.cogs);
    ok('rice margin and percent are consistent', rice && Math.abs(rice.margin - (rice.revenue - rice.cogs)) < 0.02 && rice.margin_pct > 0 && rice.margin_pct < 100, rice);
    ok('water appears with 1 sold and a positive margin', water && Math.abs(water.qty - 1) < 0.0001 && water.margin > 0, water);
    ok('totals add up to the rows', Math.abs(ip.d.totals.revenue - (rice.revenue + water.revenue)) < 0.02, ip.d.totals);
    ok('items are sorted by margin, biggest first', ip.d.items.length < 2 || ip.d.items[0].margin >= ip.d.items[1].margin);

    ok('cashier cannot read the daily report', (await rpc(cash, 'erp_sales_daily', {})).s === 400);
    ok('cashier cannot read item profitability', (await rpc(cash, 'erp_item_profit', {})).s === 400);
    const empty = await rpc(mgr, 'erp_sales_daily', { from: '2020-01-01', to: '2020-01-31' });
    ok('an empty range returns no rows and zero totals', empty.s === 200 && empty.d.rows.length === 0 && empty.d.totals.total === 0, empty.d.totals);
  } finally { srv.kill(); }
  console.log('\n== reports depth: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); srv.kill(); process.exit(1); });
