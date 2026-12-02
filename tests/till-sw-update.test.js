#!/usr/bin/env node
'use strict';
/* Till item 4d (Hossam, Dec 2 via Main): prove the service worker updates cleanly on an installed copy.
   A till that already runs cache version A must move to version B on its own: the browser re-fetches
   sw.js, the new worker installs, precaches the shell, activates and deletes the old cache, and the
   page keeps working offline afterwards. This test plays both sides: it serves sw.js as version A,
   loads pos.html (the "installed copy"), then starts serving version B and reloads, exactly what a
   till sees after a cache-version bump commit ships.
   UNO_SABOTAGE=1 serves a version B whose activate step never deletes old caches - the test must
   then FAIL, which is the fail-without-fix proof that the purge assertion guards the mechanism.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/till-sw-update.test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const ROOT = process.env.UNO_ROOT || path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const poll = async (pg, fn, arg, ms) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await pg.evaluate(fn, arg).catch(() => false)) return true; await sleep(500); }
  return false;
};
const PORT = 19233;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
(async () => {
  const swA = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const m = /var V="([^"]+)"/.exec(swA);
  ok('sw.js carries a cache version', !!m, null);
  if (!m) { console.log('== till sw update: ' + pass + ' passed, ' + fail + ' failed =='); process.exit(1); }
  const vA = m[1], vB = vA + '-next';
  let swB = swA.replace('var V="' + vA + '"', 'var V="' + vB + '"');
  if (process.env.UNO_SABOTAGE) swB = swB.replace('return caches.delete(k)', 'return k'); /* a broken update that never purges */
  let current = swA;
  const srv = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/sw.js') { res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache' }); res.end(current); return; }
    const f = path.join(ROOT, p === '/' ? 'pos.html' : p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
    if (process.env.UNO_LOG) { console.log('REQ', p); res.on('finish', () => console.log('FIN', p)); res.on('close', () => console.log('CLO', p)); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).on('error', (e) => { console.log('STREAMERR', p, e.message); res.end(); }).pipe(res);
  });
  await new Promise((r) => srv.listen(PORT, '127.0.0.1', r));
  let b;
  try {
    b = await chromium.launch();
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG', reducedMotion: 'reduce' });
    const pg = await ctx.newPage(); pg.setDefaultTimeout(15000);
    /* phase 1: the installed copy runs version A */
    await pg.goto('http://127.0.0.1:' + PORT + '/pos.html', { waitUntil: 'load' });
    await poll(pg, async (v) => { if (!navigator.serviceWorker || !navigator.serviceWorker.controller) return false; const ks = await caches.keys(); return ks.indexOf(v) !== -1; }, vA, 25000);
    const phase1 = await pg.evaluate(async (v) => {
      const ks = await caches.keys();
      let entries = 0; if (ks.indexOf(v) !== -1) { const c = await caches.open(v); entries = (await c.keys()).length; }
      return { controlled: !!navigator.serviceWorker.controller, caches: ks, entries };
    }, vA);
    ok('the installed copy is controlled by the worker and holds the old cache with the shell inside',
      !!(phase1 && phase1.controlled && phase1.caches.indexOf(vA) !== -1 && phase1.entries > 20), phase1);

    /* phase 2: the update ships (sw.js now serves version B). Close the page so no client holds the
       old worker, then open the till again - the navigation checks for the update. */
    current = swB;
    await pg.close();
    const pg2 = await ctx.newPage(); pg2.setDefaultTimeout(15000);
    await pg2.goto('http://127.0.0.1:' + PORT + '/pos.html', { waitUntil: 'load' });
    await pg2.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r && r.update()));
    /* the update is done when the new worker is active and the old cache is gone */
    await poll(pg2, async (args) => {
      const r = await navigator.serviceWorker.getRegistration();
      if (!r || !r.active || r.installing || r.waiting) return false;
      const ks = await caches.keys();
      return ks.indexOf(args[1]) !== -1 && ks.indexOf(args[0]) === -1;
    }, [vA, vB], 60000);
    const phase2 = await pg2.evaluate(async (args) => {
      const ks = await caches.keys();
      let entries = 0; if (ks.indexOf(args[1]) !== -1) { const c = await caches.open(args[1]); entries = (await c.keys()).length; }
      const keys = ks.indexOf(args[1]) !== -1 ? (await (await caches.open(args[1])).keys()).map((r) => new URL(r.url).pathname) : [];
      return { caches: ks, entries, keys, controlled: !!navigator.serviceWorker.controller };
    }, [vA, vB]);
    ok('the new version installed and precached the shell', !!(phase2 && phase2.caches.indexOf(vB) !== -1 && phase2.entries > 20), phase2);
    ok('the old cache is purged after activation (no version pile-up)', !!(phase2 && phase2.caches.indexOf(vA) === -1), phase2);

    /* phase 3: offline after the update - the refreshed shell still boots the till */
    await ctx.setOffline(true);
    await pg2.goto('http://127.0.0.1:' + PORT + '/pos.html', { waitUntil: 'load' }).catch(() => {});
    const off = await pg2.evaluate(() => ({ app: !!document.getElementById('appRoot'), grid: !!document.getElementById('grid'), pay: !!document.getElementById('payBtn') })).catch(() => null);
    ok('the updated shell boots offline (page markup served from the new cache)', !!(off && off.app && off.grid && off.pay), off);
    await ctx.setOffline(false);
    await ctx.close();
  } finally { if (b) await b.close(); srv.close(); }
  console.log('== till sw update: ' + pass + ' passed, ' + fail + ' failed =='); setTimeout(() => process.exit(fail ? 1 : 0), 200);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
