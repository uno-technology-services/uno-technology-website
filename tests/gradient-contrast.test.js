#!/usr/bin/env node
'use strict';
/* Text on a gradient fill: the plain contrast scan cannot read a computed colour from a gradient, so it skipped them.
   Here the text is hidden, the control is screenshotted, and the worst pixel under the text's own box is compared with the
   text colour (4.5:1; 3:1 for large bold text). Covers every app screen plus the POS pay sheet, at phone and desktop width.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/gradient-contrast.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright'); const serve = require('./serve');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 3000)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function scanGradients(p) {
  await p.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 8000 }).catch(() => {});
  const n = await p.evaluate(() => {
    const st = document.createElement('style'); st.textContent = '[data-gc], [data-gc] * { color: transparent !important; text-shadow: none !important; -webkit-text-fill-color: transparent !important; transition: none !important; animation: none !important; }'; document.head.appendChild(st);
    let k = 0; document.querySelectorAll('button, a.btn, [role=button], a, .btn').forEach((e) => {
      if (!e.offsetParent || e.disabled || e.getAttribute('aria-disabled') === 'true' || !(e.textContent || '').trim()) return; if (!/gradient/.test(getComputedStyle(e).backgroundImage)) return; e.setAttribute('data-gcid', String(k++));
    }); return k;
  });
  const bad = [];
  for (let i = 0; i < n; i++) {
    const info = await p.evaluate((i) => {
      document.getAnimations().forEach((a) => { try { a.finish(); } catch (x) {} });
      const e = document.querySelector('[data-gcid="' + i + '"]'); e.scrollIntoView({ block: 'center', inline: 'center' });
      const cs = getComputedStyle(e); const r = document.createRange(); r.selectNodeContents(e); const tr = r.getBoundingClientRect(); const er = e.getBoundingClientRect();
      const top = document.elementFromPoint(er.x + er.width / 2, er.y + er.height / 2); if (!top || !(e === top || e.contains(top))) return { covered: true };
      return { k: e.className.toString().slice(0, 40), bi: cs.backgroundImage.slice(0, 90), t: (e.textContent || '').trim().slice(0, 28), color: cs.color, px: parseFloat(cs.fontSize), w: parseInt(cs.fontWeight, 10), er: [er.x, er.y, er.width, er.height], tr: [tr.x, tr.y, tr.width, tr.height] };
    }, i);
    if (info.covered || info.er[2] < 2 || info.er[1] < 0 || info.er[1] + info.er[3] > 4000) continue;
    await p.evaluate((i) => document.querySelector('[data-gcid="' + i + '"]').setAttribute('data-gc', '1'), i); await p.waitForTimeout(80);
    /* re-read the geometry right before the shot: under parallel page load a late font swap can relayout
       between the first read and the screenshot, and a stale clip samples page background (cr ~1 flake). */
    const fresh = await p.evaluate((i) => { const e = document.querySelector('[data-gcid="' + i + '"]'); if (!e) return { gone: true }; const r = document.createRange(); r.selectNodeContents(e); const tr = r.getBoundingClientRect(); const er = e.getBoundingClientRect(); const top = document.elementFromPoint(er.x + er.width / 2, er.y + er.height / 2); return { covered: !(top && (e === top || e.contains(top))), er: [er.x, er.y, er.width, er.height], tr: [tr.x, tr.y, tr.width, tr.height] }; }, i);
    if (fresh.gone || fresh.covered) continue;
    const vp = p.viewportSize(); const x0 = Math.max(0, Math.floor(fresh.er[0])), y0 = Math.max(0, Math.floor(fresh.er[1]));
    const wd = Math.min(vp.width - x0, Math.ceil(fresh.er[2])), ht = Math.min(vp.height - y0, Math.ceil(fresh.er[3]));
    let buf = null; try { buf = await p.screenshot({ clip: { x: x0, y: y0, width: wd, height: ht } }); } catch (e) {}
    await p.evaluate((i) => document.querySelector('[data-gcid="' + i + '"]').removeAttribute('data-gc'), i);
    if (!buf) continue;
    const cr = await p.evaluate(async ([b64, color, tx, ty, tw, th, x0, y0]) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0); const sx = img.width / Math.max(1, Math.round(img.width)); 
      const lum = (r, gg, b) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(gg) + 0.0722 * f(b); };
      const m = color.match(/[\d.]+/g).map(Number); const lt = lum(m[0], m[1], m[2]);
      const rx = Math.max(0, Math.floor(tx - x0)), ry = Math.max(0, Math.floor(ty - y0)), rw = Math.min(img.width - rx, Math.ceil(tw)), rh = Math.min(img.height - ry, Math.ceil(th));
      if (rw < 1 || rh < 1) return null; const d = g.getImageData(rx, ry, rw, rh).data; let worst = 99;
      for (let q = 0; q < d.length; q += 4) { const lp = lum(d[q], d[q + 1], d[q + 2]); const v = (Math.max(lt, lp) + 0.05) / (Math.min(lt, lp) + 0.05); if (v < worst) worst = v; }
      return worst;
    }, [buf.toString('base64'), info.color, fresh.tr[0], fresh.tr[1], fresh.tr[2], fresh.tr[3], x0, y0]);
    if (cr == null) continue;
    const big = info.px >= 24 || (info.px >= 18.66 && info.w >= 700);
    if (cr < (big ? 3 : 4.5)) bad.push({ k: info.k, bi: info.bi, t: info.t, cr: +cr.toFixed(2), color: info.color, px: info.px });
  }
  return { n, bad };
}
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-')), PORT = 19111, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 'shop.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' }, body: JSON.stringify({ p: { cash: 500, idem: 'gc-1' } }) });
    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); const b = await chromium.launch();
    const only = process.env.GC_PAGES ? process.env.GC_PAGES.split(',') : null;
    const pages = (only || fs.readdirSync(ROOT).filter((f) => /^(pos|pos2-|erp|erp2-|staff|staff2-|settings|app|admin|account|holds|returns|warranty|quote)/.test(f) && /\.html$/.test(f))).sort();
    for (const [mode, w, h, m] of [['phone', 390, 844, true], ['desktop', 1440, 900, false]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', isMobile: m, hasTouch: m });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); if (x.dark) { localStorage.setItem('theme', 'dark'); localStorage.setItem('uno-theme', 'dark'); } } catch (e) {} }, { dark: process.env.GC_THEME === 'dark', access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
      const bad = []; let total = 0;
      const one = async (pg) => { const p = await ctx.newPage(); try { await p.goto('http://127.0.0.1:' + stat.port + '/' + pg, { waitUntil: 'load' }); await p.waitForTimeout(1000); const r = await scanGradients(p); total += r.n; r.bad.forEach((x) => bad.push(pg + ' ' + JSON.stringify(x))); } catch (e) {} await p.close(); };
      for (let k = 0; k < pages.length; k += 6) await Promise.all(pages.slice(k, k + 6).map(one));
      ok(mode + ': gradient-filled controls are readable (' + total + ' sampled on ' + pages.length + ' screens)', bad.length === 0, bad);
      if (!only) {
        const p = await ctx.newPage(); await p.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await p.waitForTimeout(1500);
        const sk = p.locator('#tour-skip'); await sk.waitFor({ timeout: 4000 }).catch(() => {}); if (await sk.count()) await sk.click().catch(() => {}); await p.waitForTimeout(300);
        await p.locator('button.tile:not(.is-oos)').first().click(); await p.waitForTimeout(400); await p.locator(m ? '#payBtnM' : '#payBtn').click(); await p.waitForTimeout(800);
        const r = await scanGradients(p); ok(mode + ': pos pay sheet gradient controls are readable (' + r.n + ' sampled)', r.bad.length === 0, r.bad);
      }
      await ctx.close();
    }
    await b.close();
  } finally { srv.kill(); }
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
