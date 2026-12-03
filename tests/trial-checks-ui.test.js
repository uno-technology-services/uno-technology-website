#!/usr/bin/env node
'use strict';
/* What the trial balance's checks actually say on screen, in both states. A red chip that reads "cash matches
   treasuries and drawers" beside a warning icon tells a shopkeeper two opposite things, and a bare balance does
   not say how far off it is. Green quotes the balance; red says it does not match and quotes the gap.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/trial-checks-ui.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { DatabaseSync } = require('node:sqlite');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
const DB = path.join(os.tmpdir(), 'tchk-' + process.pid + '.db'), PORT = 18941, API = 'http://127.0.0.1:' + PORT;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const run = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).run(...a); } finally { d.close(); } };
const q1 = (sql, ...a) => { const d = new DatabaseSync(DB); try { return d.prepare(sql).get(...a); } finally { d.close(); } };
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const login = async (e, p) => (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
const rpc = async (t, n, p) => { const r = await fetch(API + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p }) }); let d = null; try { d = await r.json(); } catch (e) {} return { s: r.status, d }; };

(async () => {
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 1600));
  const browser = await chromium.launch();
  try {
    const cash = await login('cashier@uno.local', 'Cashier123!'), adm = await login('admin@uno.local', 'Admin123!');
    await rpc(cash, 'pos_shift_open', { cash: 200, idem: 'tchk-open' });
    await rpc(cash, 'pos_sale', { idem: 'tchk-s1', items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 3, unit_price: 10 }], payments: [{ method: 'cash', amount: 30 }] });
    const ex = await rpc(cash, 'pos_shift_expected');
    const expected = ex.d.expected != null ? ex.d.expected : ex.d.expected_cash;
    await rpc(cash, 'pos_shift_close', { counted: Number(expected) - 2, note: 'عجز 2' });

    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
    const sess = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();

    const chips = async (mode, w, h) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', deviceScaleFactor: mode === 'mobile' ? 2 : 1, isMobile: mode === 'mobile', hasTouch: mode === 'mobile' });
      await ctx.addInitScript((s) => { try { localStorage.setItem('uno_sess', JSON.stringify(s)); } catch (e) {} }, { access_token: sess.access_token, refresh_token: sess.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3500, email: sess.user.email, uid: sess.user.id, signed_at: Date.now() });
      const p = await ctx.newPage();
      await p.goto('http://127.0.0.1:' + stat.port + '/erp.html#erp/accounting/accounting.trial', { waitUntil: 'load' });
      await p.waitForSelector('.uerp .page', { timeout: 20000 });
      await p.waitForTimeout(2300);
      const out = await p.evaluate(() => [...document.querySelectorAll('.u2tb-check')].map((e) => ({ text: (e.innerText || '').replace(/\s+/g, ' ').trim(), bad: e.classList.contains('is-bad'), good: e.classList.contains('is-ok') })));
      await ctx.close();
      return out;
    };

    for (const [mode, w, h] of [['mobile', 390, 844], ['desktop', 1440, 900]]) {
      const green = await chips(mode, w, h);
      const cashChip = green.find((c) => /النقد/.test(c.text)) || {};
      ok(mode + ': with the drawer and the books agreeing, the cash chip is green', cashChip.good === true && cashChip.bad === false, cashChip);
      ok(mode + ': and it says it matches, quoting the balance', /مطابق للخزائن والدرج/.test(cashChip.text) && !/مش مطابق/.test(cashChip.text) && !/فرق/.test(cashChip.text), cashChip);

      /* cash leaves the books with nothing behind it */
      const cashAcct = q1("select account_id a from account_roles where role_key='ar_cash_main'").a;
      const other = q1('select id from accounts where id<>? order by code limit 1', cashAcct).id;
      run("insert into journal_entries(id,no,entry_date,entry_kind,memo_ar,status,total_debit,total_credit,posted_at) values(?,?,?,?,?,'posted',?,?,datetime('now'))", 'je-ui-red', 'UIRED-1', today(), 'manual', 'نقد بلا مستند', 2, 2);
      run('insert into journal_lines(id,entry_id,line_no,account_id,debit,credit,description_ar) values(?,?,?,?,?,?,?)', 'je-ui-red-1', 'je-ui-red', 1, other, 2, 0, 'نقد');
      run('insert into journal_lines(id,entry_id,line_no,account_id,debit,credit,description_ar) values(?,?,?,?,?,?,?)', 'je-ui-red-2', 'je-ui-red', 2, cashAcct, 0, 2, 'نقد');
      const red = await chips(mode, w, h);
      const redChip = red.find((c) => /النقد/.test(c.text)) || {};
      ok(mode + ': a cash mismatch shows as red', redChip.bad === true && redChip.good === false, redChip);
      ok(mode + ': the red chip says it does not match', /مش مطابق/.test(redChip.text), redChip);
      ok(mode + ': and quotes the gap, not the balance', /فرق 2\.00/.test(redChip.text), redChip);

      /* corrected */
      run("insert into journal_entries(id,no,entry_date,entry_kind,memo_ar,status,total_debit,total_credit,posted_at) values(?,?,?,?,?,'posted',?,?,datetime('now'))", 'je-ui-back', 'UIBACK-1', today(), 'manual', 'إرجاع النقد', 2, 2);
      run('insert into journal_lines(id,entry_id,line_no,account_id,debit,credit,description_ar) values(?,?,?,?,?,?,?)', 'je-ui-back-1', 'je-ui-back', 1, cashAcct, 2, 0, 'نقد');
      run('insert into journal_lines(id,entry_id,line_no,account_id,debit,credit,description_ar) values(?,?,?,?,?,?,?)', 'je-ui-back-2', 'je-ui-back', 2, other, 0, 2, 'نقد');
      const fixed = await chips(mode, w, h);
      const fixedChip = fixed.find((c) => /النقد/.test(c.text)) || {};
      ok(mode + ': correcting it turns the chip green and back to the matching wording',
        fixedChip.good === true && /مطابق للخزائن والدرج/.test(fixedChip.text) && !/مش مطابق/.test(fixedChip.text), fixedChip);
      await new Promise((r) => setTimeout(r, 100));
      run("delete from journal_lines where entry_id in ('je-ui-red','je-ui-back')");
      run("delete from journal_entries where id in ('je-ui-red','je-ui-back')");
    }
  } catch (e) { fail++; console.log('FAIL threw', e && e.message); }
  await browser.close().catch(() => {});
  try { srv.kill(); } catch (e) {}
  for (const x of ['', '-journal', '-wal', '-shm', '.secret']) try { fs.unlinkSync(DB + x); } catch (e) {}
  console.log('\n== trial checks ui: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
