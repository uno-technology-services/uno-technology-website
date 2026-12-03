#!/usr/bin/env node
'use strict';
/* Keyboard-only and screen-reader pass on the POS till, the pos2 screens and the staff2 pages:
   every visible focusable element has an accessible name, Tab walks the page without a trap,
   every stop shows a focus ring, and the skip link / main landmark exist.
   Run: node tests/a11y-keyboard.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const serve = require('./serve');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const PAGES = ['pos.html', 'pos2-shift.html', 'pos2-pay.html', 'pos2-returns.html', 'pos2-held.html', 'pos2-eod.html', 'pos2-price.html',
  'staff2-home.html', 'staff2-jobs.html', 'staff2-job.html', 'staff2-chats.html', 'staff2-me.html', 'staff2-report.html', 'staff2-scan.html', 'store-orders.html'];

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'a11y-'));
  const PORT = 19171, API = 'http://127.0.0.1:' + PORT;
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: String(PORT), UNO_DB: path.join(tmp, 'shop.db'), UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  let browser;
  try {
    await sleep(1500);
    const adm = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    await fetch(API + '/rest/v1/rpc/pos_shift_open', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adm.access_token, apikey: 'test-key' }, body: JSON.stringify({ p: { cash: 500, idem: 'a11y-1' } }) });
    /* a few store orders so the admin orders screen has rows and cancel buttons to walk.
       checkout requires the confirmed total: price from the catalog plus the shipping rate */
    const anonH = { 'Content-Type': 'application/json', apikey: 'test-key', Authorization: 'Bearer test-key' };
    /* the confirmed total: catalog price plus the shipping rate, read from the test database */
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(tmp, 'shop.db'));
    const unit = db.prepare("select price from products where id='p-water'").get().price;
    const shipRate = Number(db.prepare("select store_flat_shipping r from core_pos_settings where company_id='local-company'").get().r) || 0;
    db.close();
    for (let i = 0; i < 3; i++)
      await fetch(API + '/rest/v1/rpc/store_order_create', { method: 'POST', headers: anonH, body: JSON.stringify({ p: { idem: 'a11y-so-' + i, items: [{ variant_id: 'p-water', qty: 1 }], customer: { name: 'عميل', phone: '0100123456' + i }, delivery: { method: 'home', governorate: 'القاهرة', city: 'x', address: 'y' }, payment: { method: 'cod' }, coupon: '', lang: 'ar', expected_total: Math.round((unit + shipRate) * 100) / 100 } }) });
    const cfg = fs.readFileSync(ROOT + '/assets/config.js', 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
    browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
    await ctx.addInitScript((x) => { try { localStorage.setItem('uno_sess', JSON.stringify(x)); } catch (e) {} }, { access_token: adm.access_token, refresh_token: adm.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000 });
    for (const pg of PAGES) {
      const p = await ctx.newPage();
      try {
        await p.goto('http://127.0.0.1:' + stat.port + '/' + pg, { waitUntil: 'load' });
        await p.waitForTimeout(2500);
        await p.evaluate(() => { document.getAnimations().forEach((a) => { try { a.finish(); } catch (x) {} }); const b2 = document.querySelector('.boot'); if (b2) b2.remove(); });

        const names = await p.evaluate(() => {
          const out = { unnamed: [], skip: false, main: false };
          const glyph = (t) => !t || /^[\s\p{So}\p{Sk}\p{Sm}×✕✖+−\-–—⋯…▶◀▲▼<>|/\\]*$/u.test(t);
          const skipA = document.querySelector('a.uno-skip');
          out.skip = !!skipA && /^#/.test(skipA.getAttribute('href') || '');
          out.main = !!(document.querySelector('main') || document.querySelector('[role=main]'));
          document.querySelectorAll('button, a[href], [role=button]').forEach((el, i) => {
            const rc = el.getBoundingClientRect(); if (!(rc.width > 0 && rc.height > 0)) return;
            if (getComputedStyle(el).visibility === 'hidden') return;
            const t = (el.textContent || '').trim();
            if ((glyph(t) || (el.querySelector('svg,img') && t.length < 3)) && !el.getAttribute('aria-label') && !el.getAttribute('title') && !el.getAttribute('aria-labelledby'))
              out.unnamed.push('btn:' + (el.id || el.className.toString().split(' ')[0] || '#' + i));
          });
          document.querySelectorAll('input, select, textarea').forEach((el, i) => {
            const t = el.type || ''; if (t === 'hidden' || t === 'submit' || t === 'button' || t === 'file') return;
            const rc = el.getBoundingClientRect(); if (!(rc.width > 0 && rc.height > 0)) return;
            if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) return;
            if (el.id && document.querySelector('label[for="' + el.id + '"]')) return;
            if (el.closest('label')) return;
            out.unnamed.push('field:' + (el.id || el.className.toString().split(' ')[0] || '#' + i));
          });
          return out;
        });
        ok(pg + ': every visible button has a name', names.unnamed.filter((x) => x.indexOf('btn:') === 0).length === 0, names.unnamed);
        ok(pg + ': every visible field has a label', names.unnamed.filter((x) => x.indexOf('field:') === 0).length === 0, names.unnamed);
        ok(pg + ': skip link and main landmark', names.skip && names.main, names);

        await p.evaluate(() => { document.body.focus(); });
        const keys = []; let trapped = false, ringless = [];
        for (let i = 0; i < 120; i++) {
          await p.keyboard.press('Tab'); await p.waitForTimeout(12);
          const s = await p.evaluate(() => {
            const el = document.activeElement; if (!el || el.tagName === 'BODY') return null;
            const rc = el.getBoundingClientRect(); const cs = getComputedStyle(el);
            return { key: el.tagName + '#' + el.id + '.' + (el.getAttribute('aria-label') || el.getAttribute('placeholder') || (el.textContent || '').trim().slice(0, 20)),
              ring: (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none' };
          });
          if (!s) break;
          keys.push(s.key);
          if (!s.ring) ringless.push(s.key);
          /* a real trap: the same short cycle repeats three times */
          if (keys.length >= 12) {
            const tail = keys.slice(-12);
            if (tail[8] === tail[10] && tail[9] === tail[11] && tail[4] === tail[8] && tail[5] === tail[9] && tail[0] === tail[4]) { trapped = true; break; }
          }
        }
        ok(pg + ': Tab walks at least 5 stops without a trap', keys.length >= 5 && !trapped, { stops: keys.length, trapped });
        ok(pg + ': every stop shows a focus ring', ringless.length === 0, ringless.slice(0, 5));
      } catch (e) { ok(pg + ': loads', false, String(e).slice(0, 150)); }
      await p.close();
    }
    await ctx.close();
  } finally {
    try { if (browser) await browser.close(); } catch (e) {}
    srv.kill();
  }
  console.log(fail ? '== a11y keyboard: ' + pass + ' passed, ' + fail + ' failed ==' : '== a11y keyboard: ' + pass + ' passed, 0 failed ==');
  process.exit(fail ? 1 : 0);
})();
