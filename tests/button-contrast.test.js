#!/usr/bin/env node
'use strict';
/* Text on a button must be readable. The shared orange fill was darkened to #C24600 for white text, but pos.html
   (pay sheet: "تأكيد ودفع", "تقسيم الدفع") kept its own dark text colour, giving 3.45:1. The shared .btn rule now sets the
   text colour with the fill. Scans every visible button with an opaque background on all app screens (and on the pos
   pay sheet, opened with an open shift and one item in the cart) for contrast under 4.5:1 (3:1 for large bold text).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/button-contrast.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright'); const serve = require('./serve');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 4000)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const scan = () => {
  const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  const bad = [];
  document.querySelectorAll('button, a.btn, [role=button]').forEach((e) => {
    if (!e.offsetParent || e.disabled || e.getAttribute('aria-disabled') === 'true') return;
    const cs = getComputedStyle(e); const t = (e.textContent || '').trim(); if (!t) return;
    const bg = cs.backgroundColor; const am = bg.match(/[\d.]+/g).map(Number); if (am.length > 3 && am[3] < 0.95) return; if (/rgba\(0, 0, 0, 0\)/.test(bg)) return;
    if (parseFloat(cs.opacity) < 1) return;
    const a = lum(cs.color), d = lum(bg); const cr = (Math.max(a, d) + 0.05) / (Math.min(a, d) + 0.05);
    const px = parseFloat(cs.fontSize), big = px >= 24 || (px >= 18.66 && parseInt(cs.fontWeight, 10) >= 700);
    if (cr < (big ? 3 : 4.5)) bad.push({ k: e.className.toString().slice(0, 40), t: t.slice(0, 24), cr: +cr.toFixed(2), c: cs.color, bg });
  });
  return bad;
};
/* Deterministic sampling: colours are read only after fonts are ready and every running transition or animation is finished,
   so a button caught mid-fade under load can no longer read as low contrast. */
const settle = async (p) => { await p.evaluate(async () => { try { await document.fonts.ready; } catch (e) {} for (let i = 0; i < 3; i++) { document.getAnimations().forEach((a) => { try { a.finish(); } catch (x) {} }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); } }); };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-')), PORT = 19108, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 'shop.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' }, body: JSON.stringify({ p: { cash: 500, idem: 'bc-1' } }) });
    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); const b = await chromium.launch();
    const pages = fs.readdirSync(ROOT).filter((f) => /^(pos|pos2-|erp|erp2-|staff|staff2-|settings|app|admin|account|holds|returns|warranty|quote)/.test(f) && /\.html$/.test(f)).sort();
    for (const [mode, w, h, m] of [['phone', 390, 844, true], ['desktop', 1440, 900, false]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', isMobile: m, hasTouch: m });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
      const bad = [];
      const one = async (pg) => { const p = await ctx.newPage(); try { await p.goto('http://127.0.0.1:' + stat.port + '/' + pg, { waitUntil: 'load' }); await p.waitForTimeout(900); await settle(p); (await p.evaluate(scan)).forEach((x) => bad.push(pg + ' ' + JSON.stringify(x))); } catch (e) {} await p.close(); };
      for (let k = 0; k < pages.length; k += 12) await Promise.all(pages.slice(k, k + 12).map(one));
      ok(mode + ': buttons on ' + pages.length + ' screens are readable', bad.length === 0, bad);
      const p = await ctx.newPage(); await p.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await p.waitForTimeout(1500);
      const sk = p.locator('#tour-skip'); await sk.waitFor({ timeout: 4000 }).catch(() => {}); if (await sk.count()) await sk.click().catch(() => {}); await p.waitForTimeout(300); await p.locator('button.tile:not(.is-oos)').first().click(); await p.waitForTimeout(400); await p.locator(m ? '#payBtnM' : '#payBtn').click(); await p.waitForTimeout(800); await settle(p);
      const r = await p.evaluate(scan); ok(mode + ': pos pay sheet buttons are readable', r.length === 0, r);
      await ctx.close();
    }
    await b.close();
  } finally { srv.kill(); }
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
