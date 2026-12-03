#!/usr/bin/env node
'use strict';
/* Till phase 3b: top bar pills are neutral (no orange CTA), empty cart is calm and the disabled pay button is neutral, pay screen has one loud action (confirm), split is a ghost, remaining box is neutral, no horizontal scroll or clipped dialog in any state at 390/768/1024/1440. UNO_ROOT overrides the tree under test
   at 390 (phone) and 1440 (desktop). Switch inputs inside labelled rows are excluded (the label row is the target).
   UNO_ROOT overrides the tree under test (used to prove the test fails on the tree before the fix).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/till-targets.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const ROOT = process.env.UNO_ROOT || path.join(__dirname, '..'); const serve = require(path.join(ROOT, 'tests', 'serve'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const PORT = 19208, API = 'http://127.0.0.1:' + PORT;
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 't3-'));
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  let b;
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' }, body: JSON.stringify({ p: { cash: 500, idem: 't3-1' } }) });
    const cfg = fs.readFileSync(ROOT + '/assets/config.js', 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); b = await chromium.launch();
    const solid = (c) => c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent';
    const orange = (c) => /^rgb\(2(46|55), (90|12\d|1\d\d), \d+\)$/.test(c || '') && /^rgb\(2(46|55),/.test(c);
    for (const [w, h, m, nm] of [[390, 844, true, 'phone'], [768, 1024, true, 'tablet'], [1024, 768, true, 'tablet-landscape'], [1440, 900, false, 'desktop']]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', isMobile: m, hasTouch: m, reducedMotion: 'reduce' });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
      const p = await ctx.newPage(); p.setDefaultTimeout(8000);
      await p.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await p.waitForTimeout(2500);
      const sk = p.locator('#tour-skip'); if (await sk.count()) await sk.click().catch(() => {});
      const fin = () => p.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch (x) {} }));
      const hs = () => p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      const css = (sel, props) => p.evaluate(([s, ps]) => { const e = document.querySelector(s); if (!e) return null; const cs = getComputedStyle(e), r = e.getBoundingClientRect(), o = { h: Math.round(r.height), w: Math.round(r.width) }; ps.forEach((k) => (o[k] = cs[k])); return o; }, [sel, props]);
      await fin();
      ok(nm + ': no horizontal scroll, empty cart', !(await hs()));
      const tour = await css('#tourPill', ['backgroundColor']), shift = await css('#shiftPill', ['backgroundColor']);
      ok(nm + ': tour button is not an orange CTA', !tour || !orange(tour.backgroundColor), tour);
      ok(nm + ': shift pill is a neutral status, not orange', shift && !orange(shift.backgroundColor), shift);
      const payE = await css(w < 1024 ? '#payBtnM' : '#payBtn', ['backgroundColor']);
      ok(nm + ': empty cart pay button is neutral (disabled)', payE && !orange(payE.backgroundColor), payE);
      if (w >= 1024) { const e = await css('.cart-lines .empty .e-ico', []); ok(nm + ': empty-state mascot is compact (<= 110px)', !e || e.w <= 110, e); }
      if (nm === 'tablet') { const g = await css('#grid', ['gridTemplateColumns']); ok(nm + ': grid has 3 columns', g && g.gridTemplateColumns.split(' ').length === 3, g); }
      const tiles = p.locator('button.tile:not(.is-oos)'); await tiles.nth(0).click(); await tiles.nth(1).click(); await p.waitForTimeout(400); await fin();
      ok(nm + ': no horizontal scroll, full cart', !(await hs()));
      await p.locator(w < 1024 ? '#payBtnM' : '#payBtn').click(); await p.waitForTimeout(800); await fin();
      ok(nm + ': no horizontal scroll, pay screen', !(await hs()));
      const sh = await css('.sheet', []); ok(nm + ': pay sheet fits inside the viewport', sh && sh.w <= w + 1 && sh.h <= h + 1, sh);
      const due = await css('.due-amount', ['fontSize']), conf = await css('#confirmPay', ['backgroundColor']), split = await css('.sheet .btn.is-sm', ['backgroundColor']);
      ok(nm + ': due amount is at least 40px', due && parseFloat(due.fontSize) >= 40, due);
      ok(nm + ': confirm is the loud action (orange, >= 56px)', conf && orange(conf.backgroundColor) && conf.h >= 56, conf);
      ok(nm + ': split button is a ghost, not orange', !split || !orange(split.backgroundColor), split);
      const chg = await css('.change-box', ['backgroundColor']); ok(nm + ': remaining box has no tinted fill', chg && !/rgba?\(2[34]\d, 2[0-3]\d, 2[0-3]\d/.test('x') && chg.backgroundColor !== 'rgb(255, 236, 236)' && !/^rgba?\(\d+, \d+, \d+, 0\.[0-3]/.test(chg.backgroundColor), chg);
      const on = await css('.method.is-on', ['boxShadow']); ok(nm + ': selected method uses the orange ring', on && /246, 90, 0/.test(on.boxShadow), on);
      const sw = await p.evaluate(() => { const s = document.querySelector('.sheet'); const bad = [...s.querySelectorAll('button')].filter((e) => e.offsetParent && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1)); return bad.length; }); ok(nm + ': no pay-screen button is clipped off screen', sw === 0, sw);
      await ctx.close();
    }
  } finally { if (b) await b.close(); srv.kill(); }
  console.log('== till 3b: ' + pass + ' passed, ' + fail + ' failed =='); setTimeout(() => process.exit(fail ? 1 : 0), 200);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
