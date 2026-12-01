#!/usr/bin/env node
'use strict';
/* The POS open-shift dialog showed "إلغاء" as dark text on a dark orange fill. Root cause: uno-type2.css filled every
   .btn orange except .alt and .ghost, while the POS names its variants .is-ghost, .is-danger and .is-ok.
   Checks the real dialog at phone and desktop width: secondary is transparent with readable text, primary keeps white on orange.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/pos-dialog-buttons.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright'); const serve = require('./serve');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pdb-')), PORT = 19103, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 'shop.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' }); await sleep(2400);
  try {
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); const b = await chromium.launch();
    for (const [mode, w, h, m] of [['phone', 390, 844, true], ['desktop', 1440, 900, false]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', isMobile: m, hasTouch: m });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3500, email: adm.user.email, uid: adm.user.id, signed_at: Date.now() });
      const p = await ctx.newPage(); await p.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await p.waitForTimeout(2800);
      const r = await p.evaluate(() => { const g = (sel) => { const e = document.querySelector(sel); if (!e) return null; const s = getComputedStyle(e); return { t: e.textContent.trim(), color: s.color, bg: s.backgroundColor }; }; const dlg = document.querySelector('.btn.is-ghost'); const host = dlg && dlg.closest('[role=dialog], .modal, .sheet, dialog, div'); return { ghost: g('.btn.is-ghost'), primary: g('.btn.is-primary'), surface: host ? getComputedStyle(host).backgroundColor : null }; });
      ok(mode + ': the dialog is open with both buttons', r.ghost && r.primary, r);
      ok(mode + ': the secondary button is not filled orange', r.ghost && /rgba\(0, 0, 0, 0\)|transparent/.test(r.ghost.bg), r.ghost);
      ok(mode + ': the primary button keeps white text on orange at 4.5:1 or better', r.primary && contrast(r.primary.color, r.primary.bg) >= 4.5, r.primary);
      ok(mode + ': the secondary label is readable on the dialog (4.5:1)', r.ghost && contrast(r.ghost.color, /rgba\(0, 0, 0, 0\)/.test(r.surface || '') ? 'rgb(255,255,255)' : r.surface) >= 4.5, r);
      await p.screenshot({ path: '/downloads/ui-shots/pos-dialog-' + mode + '.png' }); await ctx.close();
    }
    await b.close();
  } finally { srv.kill(); }
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
