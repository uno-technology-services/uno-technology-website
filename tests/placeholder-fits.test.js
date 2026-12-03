#!/usr/bin/env node
'use strict';
/* A placeholder that does not fit its field is cut off mid-phrase (pos2-price at phone width lost the start of
   "امسح الباركود أو اكتب اسم الصنف"). Measures each visible text input's placeholder in the input's own font against
   its inner width, on the POS screens, at phone and desktop width, in Arabic.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/placeholder-fits.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright'); const serve = require('./serve');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phf-')), PORT = 19106, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 'shop.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' }); await sleep(2400);
  try {
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); const b = await chromium.launch();
    const pages = ['pos2-price.html', 'pos2-held.html', 'pos2-returns.html', 'pos2-pay.html', 'pos2-eod.html', 'pos2-shift.html', 'settings.html'];
    for (const [mode, w, h, m] of [['phone', 390, 844, true], ['desktop', 1440, 900, false]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', isMobile: m, hasTouch: m });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3500, email: adm.user.email, uid: adm.user.id, signed_at: Date.now() });
      const bad = [];
      await Promise.all(pages.map(async (pg) => {
        const p = await ctx.newPage(); await p.goto('http://127.0.0.1:' + stat.port + '/' + pg, { waitUntil: 'load' }); await p.waitForTimeout(1800);
        const r = await p.evaluate(() => [...document.querySelectorAll('input[placeholder], textarea[placeholder]')].filter((e) => e.offsetParent && e.getBoundingClientRect().width > 0).map((e) => {
          const cs = getComputedStyle(e); const s = document.createElement('span'); s.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font:' + cs.font + ';letter-spacing:' + cs.letterSpacing; s.textContent = e.placeholder; document.body.appendChild(s);
          const need = s.getBoundingClientRect().width; s.remove(); const inner = e.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
          return { id: e.id || e.name || '', ph: e.placeholder.slice(0, 30), need: Math.round(need), inner: Math.round(inner) };
        }).filter((x) => x.need > x.inner + 1));
        r.forEach((x) => bad.push(pg + ' ' + JSON.stringify(x))); await p.close();
      }));
      ok(mode + ': every visible placeholder fits its field', bad.length === 0, bad);
      await ctx.close();
    }
    await b.close();
  } finally { srv.kill(); }
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
