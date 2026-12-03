#!/usr/bin/env node
'use strict';
/* Visible text must never show markup. pos2-held drew "0.00 <i/>ج.م<i>" in its phone dock because markup was
   written with textContent. Loads every app screen (not the blog or store marketing pages) at phone and desktop
   width and fails on any visible tag-like text or entity.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/no-literal-markup.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright'); const serve = require('./serve');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nlm-')), PORT = 19105, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 'shop.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' }); await sleep(2400);
  try {
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); const b = await chromium.launch();
    const pages = fs.readdirSync(ROOT).filter((f) => /^(pos|pos2-|erp|erp2-|staff|staff2-|settings|app|admin|account|holds|returns|warranty|quote)/.test(f) && /\.html$/.test(f)).sort();
    for (const [mode, w, h, m] of [['phone', 390, 844, true], ['desktop', 1440, 900, false]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', isMobile: m, hasTouch: m });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_sa_onb', '1'); localStorage.setItem('uno_pos_tour', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3500, email: adm.user.email, uid: adm.user.id, signed_at: Date.now() });
      const bad = [];
      const one = async (pg) => {
        const p = await ctx.newPage(); try { await p.goto('http://127.0.0.1:' + stat.port + '/' + pg, { waitUntil: 'load', timeout: 12000 }); await p.waitForTimeout(1500); } catch (e) {}
        const hits = await p.evaluate(() => { const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const t = n.textContent; const par = n.parentElement; if (!par || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|CODE|PRE)$/.test(par.tagName)) continue; if (/<\/?[a-z][a-z0-9]*\/?>|&(amp|lt|gt|nbsp|quot);/i.test(t)) out.push(t.trim().slice(0, 60)); } return out; });
        if (hits.length) bad.push(pg + ': ' + hits[0]);
        await p.close();
      };
      for (let k = 0; k < pages.length; k += 8) await Promise.all(pages.slice(k, k + 8).map(one));
      ok(mode + ': no screen shows literal markup (' + pages.length + ' pages)', bad.length === 0, bad);
      await ctx.close();
    }
    await b.close();
  } finally { srv.kill(); }
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
