#!/usr/bin/env node
'use strict';
/* Till visual hierarchy (phase 3a): slim shift strip on desktop and hidden on phone, price is the loudest tile text and is ink not orange, stock is quiet text, grand total and pay button dominate the cart
   at 390 (phone) and 1440 (desktop). Switch inputs inside labelled rows are excluded (the label row is the target).
   UNO_ROOT overrides the tree under test (used to prove the test fails on the tree before the fix).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/till-targets.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const ROOT = process.env.UNO_ROOT || path.join(__dirname, '..'); const serve = require(path.join(ROOT, 'tests', 'serve'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const PORT = 19207, API = 'http://127.0.0.1:' + PORT;
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-'));
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  let b;
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' }, body: JSON.stringify({ p: { cash: 500, idem: 'tt-1' } }) });
    const cfg = fs.readFileSync(ROOT + '/assets/config.js', 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); b = await chromium.launch();
    for (const [w, h, m, nm] of [[390, 844, true, 'phone'], [1440, 900, false, 'desktop']]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', isMobile: m, hasTouch: m, reducedMotion: 'reduce' });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
      const p = await ctx.newPage(); p.setDefaultTimeout(8000);
      await p.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await p.waitForTimeout(2500);
      const sk = p.locator('#tour-skip'); if (await sk.count()) await sk.click().catch(() => {});
      const tiles = p.locator('button.tile:not(.is-oos)'); await tiles.nth(0).click(); await tiles.nth(1).click(); await tiles.nth(1).click(); await p.waitForTimeout(500);
      await p.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch (x) {} }));
      const m2 = await p.evaluate(() => { const c = (s) => { const e = document.querySelector(s); if (!e || !e.offsetParent) return null; const cs = getComputedStyle(e), r = e.getBoundingClientRect(); return { fs: parseFloat(cs.fontSize), col: cs.color, bg: cs.backgroundColor, h: Math.round(r.height), pad: cs.paddingInlineStart, br: cs.borderRadius }; }; return { kpi: c('.pos2-kpis'), price: c('.tile .t-price'), name: c('.tile .t-name'), stock: c('.tile .t-stock:not(.is-low)'), grand: c('.tot-row.is-grand .v'), pay: c(window.innerWidth < 1024 ? '#payBtnM' : '#payBtn') }; });
      if (!m) { ok(nm + ': kpi strip is slim on desktop (<= 80px)', m2.kpi && m2.kpi.h <= 80, m2.kpi); ok(nm + ': grand total is at least 28px', m2.grand && m2.grand.fs >= 28, m2.grand); ok(nm + ': pay button is at least 64px tall', m2.pay && m2.pay.h >= 64, m2.pay); } else { ok(nm + ': kpi strip hidden on phone', m2.kpi === null, m2.kpi); }
      ok(nm + ': tile price is at least 20px and larger than the name', m2.price && m2.price.fs >= 20 && m2.price.fs > m2.name.fs, [m2.price, m2.name]);
      ok(nm + ': tile price is ink, not orange', m2.price && m2.price.col !== 'rgb(246, 90, 0)' && m2.price.col !== 'rgb(217, 78, 0)', m2.price);
      ok(nm + ': stock text is not a filled pill', m2.stock && (m2.stock.bg === 'rgba(0, 0, 0, 0)' || m2.stock.bg === 'transparent'), m2.stock);
      await ctx.close();
    }
  } finally { if (b) await b.close(); srv.kill(); }
  console.log('== till hierarchy: ' + pass + ' passed, ' + fail + ' failed =='); setTimeout(() => process.exit(fail ? 1 : 0), 200);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
