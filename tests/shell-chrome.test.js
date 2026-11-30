#!/usr/bin/env node
'use strict';
/* The chrome around a screen: the staff avatar chip, the fixed bottom nav, and the skip link.
   Three things that looked fine to a layout check and wrong to an eye: the chip took charAt(0) of
   "المدير العام" and drew a bare alef stroke that reads as a Latin I; the fixed bottom nav sits over the
   last card unless the scrolling column reserves room for it; and the skip link, parked at top:-64px with a
   68px box, leaked a 4px orange strip along the top edge of every screen that loads the a11y helper.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/shell-chrome.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
const DB = path.join(os.tmpdir(), 'sav-' + process.pid + '.db'), PORT = 18943, API = 'http://127.0.0.1:' + PORT;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };

(async () => {
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB, UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 1800));
  const browser = await chromium.launch();
  try {
    const sess = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@uno.local', password: 'Admin123!' }) })).json();
    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
    const open = async (url, w, h, mobile) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
      await ctx.addInitScript((s) => { try { localStorage.setItem('uno_sess', JSON.stringify(s)); localStorage.setItem('uno.pos.tour.v1', '1'); } catch (e) {} }, { access_token: sess.access_token, refresh_token: sess.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3500, email: sess.user.email, uid: sess.user.id, signed_at: Date.now() });
      const p = await ctx.newPage();
      await p.goto('http://127.0.0.1:' + stat.port + '/' + url, { waitUntil: 'load' });
      await p.waitForTimeout(2200);
      return { ctx, p };
    };

    // 1. the chip: one Arabic letter, the article stripped, not the bare alef
    for (const page of ['staff2-home.html', 'staff2-me.html']) {
      const { ctx, p } = await open(page, 390, 844, true);
      const r = await p.evaluate(() => {
        const el = document.getElementById('initials');
        const t = el ? el.textContent.trim() : null;
        return { t, cp: t ? t.codePointAt(0) : 0, len: t ? t.length : 0, fam: el ? getComputedStyle(el).fontFamily : '' };
      });
      ok(page + ' avatar chip shows م for "المدير العام"', r.t === 'م', r);
      ok(page + ' avatar chip is not the bare alef (ا) that reads as a Latin I', r.cp !== 0x0627, r);
      ok(page + ' avatar chip is a single character', r.len === 1, r);
      await ctx.close();
    }

    // 2. the fixed bottom nav must not cover the last card once the column is scrolled to its end
    const { ctx, p } = await open('staff2-home.html', 390, 844, true);
    const nav = await p.evaluate(() => {
      const n = document.querySelector('.sa-nav'), b = document.querySelector('.sa-body');
      return { navPos: n ? getComputedStyle(n).position : null, navTop: n ? n.getBoundingClientRect().top : null, bodyPad: b ? getComputedStyle(b).paddingBottom : null };
    });
    ok('staff home bottom nav is fixed on a phone', nav.navPos === 'fixed', nav);
    ok('staff home scrolling column reserves space for the nav', parseFloat(nav.bodyPad) >= 80, nav);
    await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await p.waitForTimeout(350);
    const bot = await p.evaluate(() => {
      const n = document.querySelector('.sa-nav'), b = document.querySelector('.sa-body');
      const k = b.lastElementChild;
      return { navTop: Math.round(n.getBoundingClientRect().top), lastBottom: Math.round(k.getBoundingClientRect().bottom), cls: k.className, scrollY: Math.round(scrollY) };
    });
    ok('staff home last card ends above the nav when scrolled to the bottom', bot.lastBottom <= bot.navTop - 8, bot);
    await ctx.close();

    // 3. the skip link is fully off-screen until it is focused, then lands inside the viewport
    for (const page of ['staff2-home.html', 'erp2-stock.html']) {
      const { ctx, p } = await open(page, 390, 844, true);
      const hidden = await p.evaluate(() => {
        const a = document.querySelector('a.uno-skip');
        if (!a) return null;
        const b = a.getBoundingClientRect();
        return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height), vh: innerHeight };
      });
      ok(page + ' has a skip link', !!hidden, hidden);
      ok(page + ' skip link paints nothing before focus (bottom <= 0)', hidden && hidden.bottom <= 0, hidden);
      const focused = await p.evaluate(() => {
        const a = document.querySelector('a.uno-skip');
        a.focus();
        const b = a.getBoundingClientRect();
        return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height), vh: innerHeight };
      });
      ok(page + ' skip link is fully visible when focused', focused.top >= 0 && focused.bottom <= focused.vh && focused.h >= 44, focused);
      await ctx.close();
    }
  } finally {
    await browser.close(); srv.kill();
  }
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
