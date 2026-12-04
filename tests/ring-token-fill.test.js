#!/usr/bin/env node
'use strict';
/* Hossam (Dec 1): buttons are the brand #F65A00 with dark ink, everywhere. #C24100 (--orink) is a text and
   focus-ring token, never a fill. The store hero CTA, the add button, pressed chips, badges, the step dot
   and the skip link were filled with it. Checked on computed values, not class names.
   Allowed exception, kept on purpose: the .slide hero banner gradients end in #C24100 (a dark banner surface that
   carries white text, not a button).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/ring-token-fill.test.js */
const path = require('path');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const PAGES = ['store2-home.html', 'store2-listing.html', 'store2-product.html', 'store2-cart.html', 'store2-checkout.html', 'store2-confirm.html', 'store2-favorites.html', 'index.html', 'services.html', 'tools.html', 'contact.html', 'about.html', 'blog.html', 'projects.html'];
(async () => {
  const browser = await chromium.launch();
  const st = await serve.start(ROOT, {});
  const offenders = new Set();
  for (const pg of PAGES) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'ar-EG' });
    const p = await ctx.newPage();
    await p.goto('http://127.0.0.1:' + st.port + '/' + pg, { waitUntil: 'load' });
    await p.waitForTimeout(1200);
    const r = await p.evaluate(() => {
      const out = [], re = /(#c24100|rgb\(194,\s*65,\s*0\)|var\(--orink\))/i;
      const walk = (rules, sheet) => { for (const x of rules) { if (x.cssRules && !x.selectorText) { walk(x.cssRules, sheet); continue; } if (!x.style) continue;
        const bg = x.style.getPropertyValue('background') + ' ' + x.style.getPropertyValue('background-color');
        if (re.test(bg) && !/gradient/.test(bg)) out.push(x.selectorText); } };
      for (const s of document.styleSheets) { try { walk(s.cssRules, s.href); } catch (e) {} }
      return out;
    });
    r.forEach((s) => offenders.add(s));
    if (pg === 'store2-home.html') {
      for (const theme of ['light', 'dark']) {
      const cs = await p.evaluate((theme) => {
        if (theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark'); else document.documentElement.removeAttribute('data-theme');
        const host = document.createElement('div'); host.className = 's2'; document.body.prepend(host);
        const mk = (tag, cls, attrs) => { const e = document.createElement(tag); e.className = cls; Object.entries(attrs || {}).forEach(([k, v]) => e.setAttribute(k, v)); e.textContent = '1'; host.appendChild(e); return e; };
        const items = { 'hero CTA (.add.cta)': mk('a', 'add cta', { href: '#' }), 'add button (.add)': mk('button', 'add'), 'pressed chip': mk('button', 'chip', { 'aria-pressed': 'true' }), 'cart badge (.bd)': mk('span', 'bd'), 'badge (.bd2)': mk('span', 'bd2') };
        const lum = (c) => { const a = c.match(/\d+/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
        const o = {};
        for (const [k, e] of Object.entries(items)) { const c = getComputedStyle(e); const l1 = lum(c.backgroundColor), l2 = lum(c.color); o[k] = { bg: c.backgroundColor, ink: c.color, ratio: +((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2) }; }
        host.remove();
        return o;
      }, theme);
      for (const [k, v] of Object.entries(cs)) {
        ok(theme + ' ' + k + ': fill computes to rgb(246, 90, 0)', v.bg === 'rgb(246, 90, 0)', v);
        ok(theme + ' ' + k + ': ink is the dark token rgb(28, 37, 48)', v.ink === 'rgb(28, 37, 48)', v);
        ok(theme + ' ' + k + ': pair clears 4.5:1 (' + v.ratio + ')', v.ratio >= 4.5, v);
      }
      }
    }
    await ctx.close();
  }

  /* every state of the filled controls: rest, :hover, :active, :focus-visible, light and dark, each >= 4.5:1 with its own ink */
  const lumOf = (c) => { const a = c.match(/\d+/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
  for (const theme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'ar-EG' });
    const p = await ctx.newPage();
    await p.goto('http://127.0.0.1:' + st.port + '/store2-home.html', { waitUntil: 'load' });
    await p.waitForTimeout(1200);
    await p.evaluate((theme) => {
      if (theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
      const host = document.createElement('div'); host.className = 's2'; host.style.cssText = 'position:fixed;top:0;left:0;z-index:99999;background:#fff;padding:8px;display:flex;gap:12px';
      host.innerHTML = '<a class="add cta" id="p1" href="#x">1</a><button class="add" id="p2">2</button><button class="chip" id="p3" aria-pressed="true">3</button>';
      host.addEventListener('click', (e) => e.preventDefault(), true);
      document.body.prepend(host);
    }, theme);
    for (const id of ['p1', 'p2', 'p3']) {
      const read = () => p.evaluate((id) => { const c = getComputedStyle(document.getElementById(id)); return { bg: c.backgroundColor, ink: c.color }; }, id);
      const states = {};
      await p.mouse.move(300, 700); states.rest = await read();
      await p.hover('#' + id); states.hover = await read();
      await p.mouse.down(); states.active = await read(); await p.mouse.up();
      await p.mouse.move(300, 700);
      await p.keyboard.press('Tab'); await p.evaluate((id) => document.getElementById(id).focus(), id); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab');
      states.focus = await read();
      for (const [name, v] of Object.entries(states)) {
        const l1 = lumOf(v.bg), l2 = lumOf(v.ink), ratio = +((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2);
        ok(theme + ' #' + id + ' ' + name + ': ' + v.bg + ' on ' + v.ink + ' = ' + ratio + ' >= 4.5', ratio >= 4.5, v);
      }
    }
    await ctx.close();
  }
  const list = [...offenders];
  ok('no rule fills a surface with the ring token (' + PAGES.length + ' pages)', list.length === 0, list);
  await browser.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
