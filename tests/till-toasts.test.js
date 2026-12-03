#!/usr/bin/env node
'use strict';
/* Till item 4a-2 (Hossam, Dec 2): notification stacking on phone and tablet.
   - at most three toasts visible; a new one retires the oldest toast without an action button
     (an undo the cashier may still need is never retired)
   - on screens up to 1023px the stack hangs under the top bar, clear of the pay dock and the grid
   - desktop keeps its corner but gets the same cap
   UNO_ROOT overrides the tree under test (used to prove the test fails on the tree before the fix).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/till-toasts.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const ROOT = process.env.UNO_ROOT || path.join(__dirname, '..'); const serve = require(path.join(ROOT, 'tests', 'serve'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const PORT = 19212, API = 'http://127.0.0.1:' + PORT;
(async () => {
  const src = fs.readFileSync(path.join(ROOT, 'assets', 'pos.js'), 'utf8');
  /* screen 6: the stack itself lives in the shared layer now, so this checks the wiring and the
     behaviour is proven in the browser below (cap, action toasts, placement) */
  ok('the till toast delegates to the shared stack', /UnoMotion\.toast\(opts\)/.test(src) && /mount:\s*host/.test(src), null);
  const lib = fs.readFileSync(path.join(ROOT, 'assets', 'uno-motion.js'), 'utf8');
  ok('the shared stack retires only a toast that carries no action', /hasAttribute\('data-action'\)/.test(lib) && /live\(\)\.length >= 3/.test(lib), null);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cto-'));
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  let b;
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' }, body: JSON.stringify({ p: { cash: 500, idem: 'to-1' } }) });
    const cfg = fs.readFileSync(ROOT + '/assets/config.js', 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); b = await chromium.launch();
    for (const [w, h, m, nm] of [[390, 844, true, 'phone'], [768, 1024, true, 'tablet'], [1440, 900, false, 'desktop']]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', isMobile: m, hasTouch: m, reducedMotion: 'reduce' });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
      const pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
      await pg.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await pg.waitForTimeout(2500);
      const sk = pg.locator('#tour-skip'); if (await sk.count()) await sk.click().catch(() => {});
      /* five rapid adds: the pile this item fixes */
      for (const id of ['p-water', 'p-soda', 'p-yogurt', 'p-bread', 'p-chips']) {
        await pg.locator('.tile[data-id="' + id + '"]').click({ timeout: 4000 }).catch(() => {});
        await pg.waitForTimeout(60);
      }
      const n = await pg.evaluate(() => document.querySelectorAll('#toasts .um-toast:not(.is-out)').length);
      ok(nm + ': rapid scanning piles at most three toasts (found ' + n + ')', n > 0 && n <= 3, n);
      const geo = await pg.evaluate(() => {
        const host = document.getElementById('toasts'); if (!host || !host.children.length) return null;
        const r = host.getBoundingClientRect();
        const q = document.getElementById('searchInput'), gh = document.querySelector('.stage .grid-head');
        return { top: Math.round(r.top), midY: Math.round(r.top + r.height / 2), vh: window.innerHeight,
          searchBot: q ? Math.round(q.getBoundingClientRect().bottom) : null,
          chipsBot: gh ? Math.round(gh.getBoundingClientRect().bottom) : null };
      });
      if (w < 1024) {
        ok(nm + ': the stack hangs in the top half of the screen', !!(geo && geo.top >= 0 && geo.midY < geo.vh / 2), geo);
        /* item 3 (Hossam, Dec 2): never over the search bar or the filter chips */
        ok(nm + ': the stack clears the search bar and the filter chips row', !!(geo && geo.searchBot != null && geo.chipsBot != null && geo.top >= geo.searchBot - 1 && geo.top >= geo.chipsBot - 1), geo);
      }
      await ctx.close();
    }
    /* an undo toast survives while plain ones retire (tablet) */
    const ctx = await b.newContext({ viewport: { width: 768, height: 1024 }, locale: 'ar-EG', isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
    const pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
    await pg.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await pg.waitForTimeout(2500);
    const undo = await pg.evaluate(() => {
      toast('اتحذف من الفاتورة', 'ok', 60000, { label: 'تراجع', fn: function () {} });
      for (let i = 0; i < 4; i++) toast('صنف ' + i, 'ok', 60000);
      const host = document.getElementById('toasts');
      return { total: host.querySelectorAll('.um-toast:not(.is-out)').length, undoAlive: !!host.querySelector('.um-toast[data-action]') };
    });
    ok('an undo toast survives while plain toasts retire around it', undo.undoAlive && undo.total <= 3, undo);
    await ctx.close();
  } finally { if (b) await b.close(); srv.kill(); }
  console.log('== till toasts: ' + pass + ' passed, ' + fail + ' failed =='); setTimeout(() => process.exit(fail ? 1 : 0), 200);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
