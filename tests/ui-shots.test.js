#!/usr/bin/env node
'use strict';
/* The shop's screens on a phone and on a desktop: screenshot every decisive view at 390x844 and 1440x900,
   and check the things a shopkeeper notices first - something running off the side of the screen, text that
   never arrives, an uncaught error. Screenshots land in /downloads/ui-shots for a human to look at.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/ui-shots.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const serve = require('./serve');

const ROOT = path.join(__dirname, '..');
const DB = path.join(os.tmpdir(), 'ui-' + process.pid + '.db');
const PORT = 18817, API = 'http://127.0.0.1:' + PORT;
const OUT = '/downloads/ui-shots';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };

/* url, label, and - for the ERP shell - the screen id and its heading. The shell quietly falls back to a
   default screen when a hash names a screen it does not know, so a wrong id used to be screenshotted as if it
   were the requested screen and every assertion still passed. The id and the heading are both checked now. */
const VIEWS = [
  ['pos2-shift.html', 'till shift'],
  ['pos.html', 'till'],
  ['staff2-home.html', 'staff home'],
  ['staff2-jobs.html', 'staff jobs'],
  ['erp.html#erp/purchasing/purchasing.invoices', 'ERP invoices', 'purchasing.invoices', 'فواتير الموردين'],
  ['erp.html#erp/purchasing/purchasing.suppliers', 'ERP suppliers', 'purchasing.suppliers', 'الموردون'],
  ['erp.html#erp/inventory/inventory.ledger', 'ERP stock ledger', 'inventory.ledger', 'حركات المخزون'],
  ['erp.html#erp/accounting/accounting.trial', 'ERP trial balance', 'accounting.trial', 'ميزان المراجعة'],
  ['erp2-stock.html', 'ERP stock screen'],
  /* the storefront reads its catalogue from the live site, which this harness blocks on purpose: what is
     photographed here is its offline state, and the label says so rather than claiming a verified storefront */
  ['store2-home.html', 'storefront (offline state)', null, 'المتجر غير متصل']
];
const SIZES = [[390, 844, 'mobile'], [1440, 900, 'desktop']];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 1800));
  const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
  const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
  const browser = await chromium.launch();
  try {
    const sess = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    for (const [w, h, mode] of SIZES) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', deviceScaleFactor: mode === 'mobile' ? 2 : 1, isMobile: mode === 'mobile', hasTouch: mode === 'mobile' });
      const store = { access_token: sess.access_token, refresh_token: sess.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3500, email: sess.user.email, uid: sess.user.id, signed_at: Date.now() };
      await ctx.addInitScript((s) => { try { localStorage.setItem('uno_sess', JSON.stringify(s)); } catch (e) {} }, store);
      await ctx.route('**/*', (route) => { const host = new URL(route.request().url()).hostname; return (host === '127.0.0.1' || host === 'localhost') ? route.continue() : route.abort(); });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String((e && e.message) || e)));
      for (const [url, label, screenId, heading] of VIEWS) {
        errors.length = 0;
        await page.goto('http://127.0.0.1:' + stat.port + '/' + url, { waitUntil: 'load' });
        await page.waitForTimeout(1600);
        const name = url.split('#')[0].replace('.html', '') + (url.includes('#') ? '-' + url.split('/').pop() : '') + '-' + mode + '.png';
        await page.screenshot({ path: path.join(OUT, name), fullPage: false });
        const layout = await page.evaluate(() => {
          const vw = window.innerWidth;
          const docW = Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0);
          let wide = 0, widest = null;
          for (const el of document.querySelectorAll('body *')) {
            const r = el.getBoundingClientRect();
            /* an element parked entirely outside the viewport is a closed drawer, not an overflow; only
               something that actually reaches past the edge while being on screen counts */
            if (!(r.width > 0 && r.height > 0)) continue;
            if (r.left >= vw || r.right <= 0) continue;
            if (getComputedStyle(el).visibility === 'hidden') continue;
            if (r.right > vw + 2) { wide++; if (!widest || r.width > widest.w) widest = { w: Math.round(r.width), right: Math.round(r.right), tag: el.tagName + '.' + String(el.className || '').slice(0, 40) }; }
          }
          const txt = (document.body ? document.body.innerText : '').trim();
          /* text that is present but smaller than 11px is unreadable on a phone */
          let tiny = 0;
          for (const el of document.querySelectorAll('body *')) {
            if (!el.childNodes.length) continue;
            const hasText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 2);
            if (!hasText) continue;
            const fs = parseFloat(getComputedStyle(el).fontSize);
            if (fs && fs < 11) tiny++;
          }
          return { vw, docW, wide, widest, len: txt.length, tiny, sample: txt.slice(0, 60) };
        });
        if (heading && !screenId) {
          const body = await page.evaluate(() => document.body.innerText || '');
          ok(mode + ' ' + label + ': shows what its label claims', body.indexOf(heading) >= 0, { want: heading });
        }
        if (screenId) {
          const shown = await page.evaluate(() => ({ hash: location.hash, head: (document.querySelector('.uerp h1') || {}).textContent || '', body: document.body.innerText || '' }));
          ok(mode + ' ' + label + ': the shell stayed on the screen that was asked for', shown.hash.indexOf(screenId) >= 0, { want: screenId, hash: shown.hash });
          ok(mode + ' ' + label + ': the screen shows its own heading',
            shown.head.indexOf(heading) >= 0 || (shown.hash.indexOf(screenId) >= 0 && shown.body.indexOf(heading) >= 0), { want: heading, head: shown.head.slice(0, 40) });
        }
        ok(mode + ' ' + label + ': rendered text', layout.len > 20, layout);
        ok(mode + ' ' + label + ': no uncaught error', errors.filter((e) => !/401|Unauthorized|Failed to fetch|ERR_FAILED/i.test(e)).length === 0, errors.slice(0, 2));
        ok(mode + ' ' + label + ': nothing runs off the side of the screen', layout.docW <= layout.vw + 2 && layout.wide === 0,
          { docW: layout.docW, vw: layout.vw, wide: layout.wide, widest: layout.widest });
        ok(mode + ' ' + label + ': text is at least 11px', layout.tiny === 0, { tiny: layout.tiny });
        console.log('   shot: ' + path.join(OUT, name));
      }
      await ctx.close();
    }
  } catch (e) {
    fail++; console.log('FAIL threw', e && e.message);
  } finally {
    await browser.close().catch(() => {});
    try { srv.kill(); } catch (e) {}
    try { stat.server.close(); } catch (e) {}
    for (const x of ['', '-journal', '-wal', '-shm', '.secret']) try { fs.unlinkSync(DB + x); } catch (e) {}
    console.log('\n== ui shots: ' + pass + ' passed, ' + fail + ' failed ==');
    process.exit(fail ? 1 : 0);
  }
})();
