#!/usr/bin/env node
'use strict';
/* A button with no text, no aria-label, no title and no named icon is an empty circle to a sighted user and nothing to a
   screen reader (staff2-scan camera button was one: its label was only set after a language re-render).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/button-names.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright'); const serve = require('./serve');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 4000)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const scan = () => [...document.querySelectorAll('button, [role=button], a.btn')].filter((e) => e.offsetParent && e.getBoundingClientRect().width > 0 && !e.hasAttribute('hidden')).filter((e) => {
  const named = (e.textContent || '').trim() || e.getAttribute('aria-label') || e.getAttribute('title') || e.getAttribute('aria-labelledby') || e.querySelector('img[alt]:not([alt=""])') || e.querySelector('svg title');
  return !named;
}).map((e) => ({ id: e.id, k: e.className.toString().slice(0, 40), a: e.getAttribute('data-act') || '' }));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-')), PORT = 19110, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 'shop.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); const b = await chromium.launch();
    const pages = fs.readdirSync(ROOT).filter((f) => /^(pos|pos2-|erp|erp2-|staff|staff2-|settings|app|admin|account|holds|returns|warranty|quote)/.test(f) && /\.html$/.test(f)).sort();
    for (const [mode, w, h, m] of [['phone', 390, 844, true], ['desktop', 1440, 900, false]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', isMobile: m, hasTouch: m });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
      const bad = [];
      const one = async (pg) => { const p = await ctx.newPage(); try { await p.goto('http://127.0.0.1:' + stat.port + '/' + pg, { waitUntil: 'load' }); await p.waitForTimeout(1200); (await p.evaluate(scan)).forEach((x) => bad.push(pg + ' ' + JSON.stringify(x))); } catch (e) {} await p.close(); };
      for (let k = 0; k < pages.length; k += 12) await Promise.all(pages.slice(k, k + 12).map(one));
      ok(mode + ': every visible button has a label or accessible name (' + pages.length + ' screens)', bad.length === 0, bad);
      await ctx.close();
    }
    await b.close();
  } finally { srv.kill(); }
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
