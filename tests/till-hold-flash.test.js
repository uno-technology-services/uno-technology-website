#!/usr/bin/env node
'use strict';
/* Till screen 4: the change figure beats when it moves (and only then), a scan that lands or misses
   says so with one sweep, and the shift close needs a press-and-hold instead of a click.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/till-hold-flash.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const ROOT = process.env.UNO_ROOT || path.join(__dirname, '..');
const serve = require(path.join(ROOT, 'tests', 'serve'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const PORT = 19212, API = 'http://127.0.0.1:' + PORT;

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hf-'));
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
      body: JSON.stringify({ p: { cash: 500, idem: 'hf-1' } })
    });
    const cfg = fs.readFileSync(ROOT + '/assets/config.js', 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
    b = await chromium.launch();
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG', isMobile: true, hasTouch: true });
    await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} },
      { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
    const p = await ctx.newPage(); p.setDefaultTimeout(8000);
    /* the local test server has no held-cash RPC; the shift close only needs it to answer, not to hold anything */
    await p.route('**/rpc/pos_offline_shift_held*', (route) => route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify([{ held_count: 0, held_total: 0 }])
    }));
    await p.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await p.waitForTimeout(2500);
    const skip = p.locator('#tour-skip'); if (await skip.count()) await skip.click().catch(() => {});

    /* ---------- A. the change figure beats only when it moves ---------- */
    await p.locator('button.tile:not(.is-oos)').nth(0).click(); await p.waitForTimeout(400);
    await p.locator('#payBtnM').click(); await p.waitForTimeout(600);
    ok('pay sheet is open', await p.locator('#confirmPay').count() === 1);
    const valCls = () => p.evaluate(() => { const v = document.querySelector('.change-box .val'); return v ? v.className : null; });
    ok('no beat on the first render of the sheet', !(await valCls() || '').includes('um-pop'), await valCls());
    await p.locator('[data-act="pad"][data-k="5"]').click(); await p.waitForTimeout(150);
    ok('typing a tender beats the change figure', (await valCls() || '').includes('um-pop'), await valCls());
    /* a re-render that does not move the number must stay quiet */
    await p.locator('[data-act="method"][data-m="card"]').click(); await p.waitForTimeout(150);
    ok('a re-render with the same figure does not beat', !(await valCls() || '').includes('um-pop'), await valCls());
    /* crossing from short to enough is its own beat */
    await p.locator('[data-act="quick"]').first().click(); await p.waitForTimeout(200);
    ok('the flip from short to enough beats', (await valCls() || '').includes('um-pop'), await valCls());

    /* ---------- B. a scan that misses sweeps the card that explains it ---------- */
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await p.keyboard.type('6220000000001', { delay: 4 }); await p.keyboard.press('Enter'); await p.waitForTimeout(700);
    ok('an unknown barcode opens the scan sheet', await p.locator('#scanMiss').count() === 1);
    ok('the miss card sweeps', (await p.evaluate(() => { const m = document.getElementById('scanMiss'); return m ? m.className : null; }) || '').includes('um-flash'));

    /* ---------- C. shift close needs a press-and-hold ---------- */
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await p.keyboard.press('F6'); await p.waitForTimeout(500);
    await p.locator('#sheetHost [data-act="more"]').first().click(); await p.waitForTimeout(500);
    await p.locator('#sheetHost [data-id="shift"]').first().click(); await p.waitForTimeout(1200);
    const hold = p.locator('[data-hold="shift-close"]');
    ok('the close shift button is armed as a hold control', await hold.count() === 1);
    ok('the hold control is announced in the sheet', (await p.locator('#sheetBody').innerText()).includes('مطولاً'));
    /* make the button usable: count the drawer, then reveal the variance as a manager */
    await p.locator('[data-act="count"][data-d="500"]').fill('100');  /* 100 x 500 = the 500.00 float exactly, so no variance note is needed */ await p.waitForTimeout(500);
    const reveal = p.locator('[data-act="shift-reveal"]'); if (await reveal.count()) { await reveal.click(); await p.waitForTimeout(500); }
    ok('close shift button is enabled once the drawer is counted', await hold.isEnabled());

    await hold.click(); await p.waitForTimeout(700);
    ok('a plain click does not close the shift', await p.locator('[data-act="open-shift"]').count() === 0);

    const box = await hold.boundingBox();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.mouse.down(); await p.waitForTimeout(300);
    ok('holding shows its progress', await p.evaluate(() => {
      const n = document.querySelector('[data-hold="shift-close"]');
      return n ? n.getAttribute('data-um-holding') === 'true' && parseFloat(getComputedStyle(n).getPropertyValue('--um-hold') || '0') > 0.1 : false;
    }));
    ok('holding marks the control itself', await p.evaluate(() => {
      const n = document.querySelector('[data-hold="shift-close"]');
      const cs = getComputedStyle(n);
      return cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1;
    }));
    await p.waitForTimeout(900); await p.mouse.up(); await p.waitForTimeout(900);
    ok('a completed hold closes the shift and opens the Z report', await p.locator('[data-act="open-shift"]').count() === 1);
    await ctx.close();
  } finally { if (b) await b.close(); srv.kill(); }
  console.log('== till hold + flash: ' + pass + ' passed, ' + fail + ' failed ==');
  setTimeout(() => process.exit(fail ? 1 : 0), 200);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
