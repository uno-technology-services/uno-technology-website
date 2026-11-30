const { spawn } = require('child_process');
const path = require('path'), os = require('os');
const PORT = 18802, URL_ = 'http://127.0.0.1:' + PORT, DB = path.join(os.tmpdir(), 'bench-' + process.pid + '.db');
const srv = spawn('node', [path.join(__dirname, '..', 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
const login = async (e, p) => (await (await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
const rpc = async (t, n, p) => { const r = await fetch(URL_ + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: p || {} }) }); return { s: r.status, d: await r.json() }; };
const time = async (label, fn) => { const t = Date.now(); const r = await fn(); console.log(label.padEnd(34), (Date.now() - t) + ' ms'); return r; };
(async () => {
  await new Promise((r) => setTimeout(r, 1500));
  const adm = await login('admin@uno.local', 'Admin123!');
  const cash = await login('cashier@uno.local', 'Cashier123!');
  await rpc(cash, 'pos_shift_open', { cash: 100, idem: 'b-shift' });
  const N = Number(process.argv[2] || 500);
  let t = Date.now();
  for (let i = 0; i < N; i++) {
    await rpc(cash, 'pos_sale', { idem: 'b-' + i, items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 1, unit_price: 10 }], payments: [{ method: 'cash', amount: 10 }] });
    if (i === 99) console.log('first 100 sales'.padEnd(34), (Date.now() - t) + ' ms');
  }
  console.log((N + ' sales total').padEnd(34), (Date.now() - t) + ' ms');
  await time('erp_pnl (all)', () => rpc(adm, 'erp_pnl', { range: 'all' }));
  await time('erp_trial_balance', () => rpc(adm, 'erp_trial_balance'));
  await time('erp_stock_balances', () => rpc(adm, 'erp_stock_balances'));
  await time('erp_stock_ledger page 100', () => rpc(adm, 'erp_stock_ledger', { page_size: 100 }));
  await time('erp_journal_list (all)', () => rpc(adm, 'erp_journal_list', { range: 'all' }));
  await time('erp_purchase_list', () => rpc(adm, 'erp_purchase_list', {}));
  await time('pos_shift_expected', () => rpc(cash, 'pos_shift_expected'));
  await time('REST core_sales_docs 1000', async () => (await fetch(URL_ + '/rest/v1/core_sales_docs?select=id,number,total&limit=1000', { headers: { Authorization: 'Bearer ' + adm } })).json());
  await time('erp_trial_balance again', () => rpc(adm, 'erp_trial_balance'));
  srv.kill();
  try { require('fs').unlinkSync(DB); } catch (e) {}
})();
