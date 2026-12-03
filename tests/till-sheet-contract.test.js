#!/usr/bin/env node
'use strict';
/* Till screen 5: sheets leave the way the system leaves - quicker than they arrive, settling out in
   place, with the cursor handed back to the control that opened them. A sheet that opens while another
   is still leaving must survive that close.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/till-sheet-contract.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const ROOT = process.env.UNO_ROOT || path.join(__dirname, '..');
const serve = require(path.join(ROOT, 'tests', 'serve'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const PORT = 19217, API = 'http://127.0.0.1:' + PORT;

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-'));
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], {
    env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore'
  });
  let b;
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' })
    })).json();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' },
      body: JSON.stringify({ p: { cash: 500, idem: 'sc-1' } })
    });
    const cfg = fs.readFileSync(ROOT + '/assets/config.js', 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
    b = await chromium.launch();

    const open = async (reducedMotion) => {
      const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG', isMobile: true, hasTouch: true, reducedMotion });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} },
        { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
      const p = await ctx.newPage(); p.setDefaultTimeout(8000);
      await p.route('**/rpc/pos_offline_shift_held*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ held_count: 0, held_total: 0 }]) }));
      await p.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await p.waitForTimeout(2500);
      const skip = p.locator('#tour-skip'); if (await skip.count()) await skip.click().catch(() => {});
      return { ctx, p };
    };

    /* ---------- A. a close is animated, then the panel is gone ---------- */
    let { ctx, p } = await open('no-preference');
    await p.locator('button.tile:not(.is-oos)').nth(0).click(); await p.waitForTimeout(400);
    await p.locator('#payBtnM').click(); await p.waitForTimeout(600);
    ok('sheet is open', await p.locator('#sheetHost .sheet.is-open').count() === 1);
    await p.keyboard.press('Escape'); await p.waitForTimeout(40);
    ok('closing leaves the panel in the DOM to animate out', await p.locator('#sheetHost .sheet.is-closing').count() === 1);
    const leaving = await p.evaluate(() => {
      const s = document.querySelector('#sheetHost .sheet.is-closing');
      if (!s) return null;
      const cs = getComputedStyle(s);
      return { op: parseFloat(cs.opacity), dur: cs.transitionDuration, enter: getComputedStyle(document.documentElement).getPropertyValue('--uno-dur-sheet').trim() };
    });
    ok('the leaving panel is already fading', leaving && leaving.op < 1, leaving);
    ok('leaving is quicker than arriving', leaving && parseFloat(leaving.dur) < 0.32, leaving);
    await p.waitForTimeout(400);
    ok('the panel is removed once it has left', await p.locator('#sheetHost .sheet').count() === 0);
    ok('the scrim is closed', await p.evaluate(() => !document.getElementById('scrim').classList.contains('is-open')));

    /* ---------- B. focus comes back to the control that opened the sheet ---------- */
    await p.locator('#payBtnM').focus(); await p.waitForTimeout(100);
    await p.locator('#payBtnM').click(); await p.waitForTimeout(600);
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    ok('focus returns to the opener', await p.evaluate(() => document.activeElement && document.activeElement.id === 'payBtnM'),
      await p.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.tagName)));

    /* ---------- C. a sheet opened while another is leaving survives ---------- */
    await p.keyboard.press('F3'); await p.waitForTimeout(500);          /* held invoices */
    const firstTitle = await p.evaluate(() => (document.querySelector('#sheetTitle') || {}).textContent);
    await p.keyboard.press('Escape'); await p.waitForTimeout(30);
    await p.keyboard.press('F6'); await p.waitForTimeout(500);          /* search & scan, right after */
    await p.waitForTimeout(400);
    ok('a sheet opened during a close is still there after the close timer',
      await p.locator('#sheetHost .sheet.is-open').count() === 1,
      { firstTitle, now: await p.evaluate(() => (document.querySelector('#sheetTitle') || {}).textContent) });
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await ctx.close();

    /* ---------- D. reduced motion: the close is immediate ---------- */
    ({ ctx, p } = await open('reduce'));
    await p.keyboard.press('F6'); await p.waitForTimeout(400);
    ok('sheet opens under reduced motion', await p.locator('#sheetHost .sheet').count() === 1);
    await p.keyboard.press('Escape'); await p.waitForTimeout(60);
    ok('under reduced motion the panel is gone at once', await p.locator('#sheetHost .sheet').count() === 0);
    await ctx.close();
  } finally { if (b) await b.close(); srv.kill(); }
  console.log('== till sheet contract: ' + pass + ' passed, ' + fail + ' failed ==');
  setTimeout(() => process.exit(fail ? 1 : 0), 200);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
