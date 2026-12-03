#!/usr/bin/env node
'use strict';
/* The WhatsApp route: a request forwarded from the chat is executed by
   local/assist-cli.js through the same RPCs the page uses. This proves the two
   routes land in the same catalogue, the same thread and the same audit trail.
   Run: node tests/assist-cli.test.js */
const { spawn, execFile } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const PORT = 18823, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'assist-cli-' + process.pid + '.db');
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
/* the CLI as a caller would run it, with a clean env so nothing leaks in */
const cli = (args, env) => new Promise((resolve) => {
  execFile('node', [path.join(__dirname, '..', 'local', 'assist-cli.js')].concat(args), {
    env: Object.assign({}, process.env, { UNO_API: URL_ }, env || {}), timeout: 30000
  }, (err, stdout, stderr) => resolve({ code: err ? (err.code || 1) : 0, out: String(stdout || ''), err: String(stderr || '') }));
});

(async () => {
  await new Promise((r) => setTimeout(r, 1400));
  try {
    const mgr = await login('manager@uno.local', 'Manager123!');
    const cash = await login('cashier@uno.local', 'Cashier123!');

    const add = await cli(['ضيف منتج كابل HDMI 2 متر سعر 150 و20 قطعة', '--json']);
    const addJson = JSON.parse(add.out);
    ok('a chat request adds the product', add.code === 0 && addJson.ok === true && addJson.created[0].name === 'كابل HDMI 2 متر', add);
    ok('the product is really in the catalogue', (await fetch(URL_ + '/rest/v1/products?name_ar=eq.' + encodeURIComponent('كابل HDMI 2 متر') + '&select=id', { headers: { Authorization: 'Bearer ' + mgr } }).then((r) => r.json())).length === 1);

    const price = await cli(['خلي سعر كابل HDMI 2 متر 175', '--json']);
    ok('a chat request changes the price', price.code === 0 && JSON.parse(price.out).changed[0].to === 175, price);

    const quote = await cli(['اعمل عرض سعر لشركة النور: كابل HDMI 2 متر 2، تركيب وضبط سعر 300', '--issue', '--json']);
    const qJson = JSON.parse(quote.out);
    ok('a quote is drafted and issued from the chat', quote.code === 0 && /^QUO-/.test(qJson.doc.number) && qJson.doc.totals.total > 0, quote);
    const inv = await cli(['فاتورة لأحمد محمود: كابل HDMI 2 متر 3', '--issue', '--html', path.join(os.tmpdir(), 'inv-' + process.pid + '.html'), '--json']);
    const iJson = JSON.parse(inv.out);
    ok('an invoice is drafted and issued from the chat', inv.code === 0 && /^INV-/.test(iJson.doc.number), inv);
    ok('the invoice prints to a sheet', fs.existsSync(iJson.html) && /كابل HDMI/.test(fs.readFileSync(iJson.html, 'utf8')), iJson.html);

    const find = await cli(['بكام الكابل؟', '--json']);
    ok('a price question reads the catalogue back', find.code === 0 && JSON.parse(find.out).rows.length >= 1, find);

    const unknown = await cli(['فاتورة لمحمد: حاجة غريبة', '--json']);
    ok('an unknown item is refused instead of swapped for another product', unknown.code === 2 && JSON.parse(unknown.out).ok === false, unknown);

    const cashAdd = await cli(['ضيف منتج كارت شاشة سعر 900', '--json'], { UNO_ASSIST_EMAIL: 'cashier@uno.local', UNO_ASSIST_PASSWORD: 'Cashier123!' });
    ok('the cashier cannot add products through the chat', cashAdd.code === 2 && /صلاحية/.test(cashAdd.out), cashAdd);

    /* both routes share one history: the thread the CLI wrote is the page's thread */
    const threads = await rpc(mgr, 'assist_threads');
    ok('the chat requests opened threads the page can list', threads.s === 200 && threads.d.length >= 4, threads.d && threads.d.length);
    const th = threads.d[0].id;
    const msgs = await rpc(mgr, 'assist_msgs', { thread: th });
    ok('the thread keeps the request and the answer', msgs.s === 200 && msgs.d.length >= 2 && msgs.d[0].role === 'user', msgs.d);

    const acts = await rpc(mgr, 'assist_actions', { limit: 30 });
    const kinds = acts.d.map((a) => a.action);
    ok('every route writes the same audit trail', acts.s === 200 && kinds.includes('assist.product_add') && kinds.includes('assist.doc_issue') && kinds.includes('assist.price_set'), kinds);
    const cashActs = await rpc(cash, 'assist_actions');
    ok('the audit trail stays behind the assistant permission', cashActs.s === 400, cashActs.d);
  } catch (e) {
    fail++; console.log('FAIL crashed', e && e.message);
  }
  srv.kill();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
