#!/usr/bin/env node
'use strict';
/* Till item 4a-1 (Hossam, Dec 2): real product photos on tiles with a designed fallback.
   - products.image exists (schema + seed), demo photos point at files that ship in the repo
   - the till catalog read carries the image field
   - the tile painter swaps to the photo only after it loads (offline-missing photo keeps the fallback)
   - on the rendered till: a photo tile fills the thumb and hides the category icon;
     a product without a photo keeps the pastel thumb + category icon (the designed fallback)
   UNO_ROOT overrides the tree under test (used to prove the test fails on the tree before the fix).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/till-images.test.js */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const ROOT = process.env.UNO_ROOT || path.join(__dirname, '..'); const serve = require(path.join(ROOT, 'tests', 'serve'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const PORT = 19210, API = 'http://127.0.0.1:' + PORT;
(async () => {
  const schema = fs.readFileSync(path.join(ROOT, 'local', 'schema.sql'), 'utf8');
  ok('schema declares products.image', /CREATE TABLE IF NOT EXISTS products\([\s\S]*?image TEXT[\s\S]*?\);/.test(schema), null);

  let rows = [], dberr = null;
  try {
    const { DatabaseSync } = require('node:sqlite');
    const tmpdb = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'img-')), 's.db');
    const db = new DatabaseSync(tmpdb);
    db.exec(fs.readFileSync(path.join(ROOT, 'local', 'schema.sql'), 'utf8'));
    db.exec(fs.readFileSync(path.join(ROOT, 'local', 'seed.sql'), 'utf8'));
    rows = db.prepare('select id, image from products where image is not null').all();
    db.close();
  } catch (e) { dberr = String(e && e.message || e); }
  const missing = rows.filter((r) => !fs.existsSync(path.join(ROOT, r.image))).map((r) => r.id + ':' + r.image);
  ok('seeded demo catalogue carries photos (6 expected) and every referenced file ships', !dberr && rows.length === 6 && missing.length === 0, { count: rows.length, missing, dberr });

  const live = fs.readFileSync(path.join(ROOT, 'assets', 'pos-live.js'), 'utf8');
  ok('till catalog read asks for the image column and maps it through', /is_demo,image&active/.test(live) && /image:\s*p\.image/.test(live), null);
  const painter = fs.readFileSync(path.join(ROOT, 'assets', 'pos2-till.js'), 'utf8');
  ok('tile painter swaps to the photo only after it loads', /new Image\(\)/.test(painter) && /pre\.onload/.test(painter), null);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cimg-'));
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 's.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  let b;
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' }, body: JSON.stringify({ p: { cash: 500, idem: 'img-1' } }) });
    const cfg = fs.readFileSync(ROOT + '/assets/config.js', 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); b = await chromium.launch();
    for (const [w, h, m, nm] of [[390, 844, true, 'phone'], [1440, 900, false, 'desktop']]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', isMobile: m, hasTouch: m, reducedMotion: 'reduce' });
      await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); localStorage.setItem('uno_tour_done', '1'); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
      const pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
      await pg.goto('http://127.0.0.1:' + stat.port + '/pos.html', { waitUntil: 'load' }); await pg.waitForTimeout(2500);
      const sk = pg.locator('#tour-skip'); if (await sk.count()) await sk.click().catch(() => {});
      await pg.waitForSelector('.tile[data-id="p-milk"]', { timeout: 8000 }).catch(() => {});
      await pg.waitForSelector('.tile[data-id="p-milk"] .mono.has-img', { timeout: 6000 }).catch(() => {});
      for (const pid of ['p-cheese', 'p-rice', 'p-biscuit', 'p-juice', 'p-croissant']) {
        await pg.waitForSelector('.tile[data-id="' + pid + '"] .mono.has-img', { timeout: 6000 }).catch(() => {});
      }
      const milk = await pg.evaluate(() => {
        const mono = document.querySelector('.tile[data-id="p-milk"] .mono');
        if (!mono) return null;
        const cs = getComputedStyle(mono), before = getComputedStyle(mono, '::before');
        return { hasImg: mono.classList.contains('has-img'), bg: cs.backgroundImage, icon: before.content };
      });
      ok(nm + ': a product with a photo fills the tile thumb', !!(milk && milk.hasImg && /products\/p-milk\.jpg/.test(milk.bg)), milk);
      ok(nm + ': the photo tile hides the fallback category icon', !!(milk && milk.icon === 'none'), milk && milk.icon);
      const six = await pg.evaluate(() => {
        return ['p-milk', 'p-cheese', 'p-rice', 'p-biscuit', 'p-juice', 'p-croissant'].map((id) => {
          const mono = document.querySelector('.tile[data-id="' + id + '"] .mono');
          if (!mono) return { id: id, tile: false };
          const cs = getComputedStyle(mono);
          return { id: id, tile: true, hasImg: mono.classList.contains('has-img'), own: cs.backgroundImage.indexOf('products/' + id + '.jpg') !== -1 };
        });
      });
      const misplaced = six.filter((r) => !r.tile || !r.hasImg || !r.own);
      ok(nm + ': each of the six photos lands on its own product tile', misplaced.length === 0, misplaced.length ? misplaced : null);
      const soda = await pg.evaluate(() => {
        const mono = document.querySelector('.tile[data-id="p-soda"] .mono');
        if (!mono) return null;
        const before = getComputedStyle(mono, '::before');
        return { hasImg: mono.classList.contains('has-img'), iconBg: before.backgroundImage.slice(0, 40) };
      });
      ok(nm + ': a product without a photo keeps the designed fallback (category icon, no photo class)', !!(soda && !soda.hasImg && /^url\("data:image\/svg/.test(soda.iconBg)), soda);
      await ctx.close();
    }
  } finally { if (b) await b.close(); srv.kill(); }
  console.log('== till images: ' + pass + ' passed, ' + fail + ' failed =='); setTimeout(() => process.exit(fail ? 1 : 0), 200);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
