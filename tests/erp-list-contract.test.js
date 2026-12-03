#!/usr/bin/env node
'use strict';
/* ERP screen 1: the list arrives once and then stays still.
   - first paint: rows rise in a short stagger and end fully visible
   - every later render (row selection, theme, language) must NOT replay the entrance
   - a row answers the pointer with a background beat and a leading accent, no lift
   - reduced motion: rows are visible at once
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/erp-list-contract.test.js */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 600)); } };
const PAGES = ['erp2-products.html', 'erp2-contacts.html', 'erp2-quotes.html', 'erp2-suppliers.html', 'erp2-expenses.html', 'erp2-contracts.html'];

(async () => {
  for (const f of PAGES) {
    const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
    ok(f + ' loads the motion layer', /uno-motion\.css/.test(html) && /uno-motion\.js/.test(html));
    ok(f + ' marks rows for one entrance only', /firstPaint/.test(html) && /UnoMotion\.reveal\(root\)/.test(html));
  }

  const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8');
  const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
  const b = await chromium.launch();
  try {
    for (const [w, h, nm0] of [[1440, 900, 'desktop'], [390, 844, 'phone']]) {
     for (const page of PAGES) {
      const nm = nm0 + ' ' + page.replace('erp2-', '').replace('.html', '');
      const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG' });
      const p = await ctx.newPage(); p.setDefaultTimeout(8000);
      await p.goto('http://127.0.0.1:' + stat.port + '/' + page + '?demo=1', { waitUntil: 'load' });
      await p.waitForSelector('.u-tbl-cases tbody tr', { timeout: 8000 });
      const first = await p.evaluate(() => {
        const rows = Array.from(document.querySelectorAll('.u-tbl-cases tbody tr'));
        return { n: rows.length, marked: rows.filter((r) => r.classList.contains('um-reveal')).length,
          ready: rows.filter((r) => r.hasAttribute('data-um-ready')).length };
      });
      ok(nm + ': the first paint marks every row for the entrance', first.n > 0 && first.marked === first.n, first);
      await p.waitForTimeout(500);
      const settled = await p.evaluate(() => Array.from(document.querySelectorAll('.u-tbl-cases tbody tr'))
        .every((r) => parseFloat(getComputedStyle(r).opacity) > 0.95));
      ok(nm + ': every row is fully visible once the entrance is done', settled);

      /* selecting a row re-renders the whole shell: the entrance must not run again */
      await p.locator('.u-tbl-cases tbody tr').nth(1).click();
      await p.waitForTimeout(250);
      const after = await p.evaluate(() => {
        const rows = Array.from(document.querySelectorAll('.u-tbl-cases tbody tr'));
        return { marked: rows.filter((r) => r.classList.contains('um-reveal')).length, total: rows.length,
          selected: rows.filter((r) => r.classList.contains('is-sel')).length };
      });
      ok(nm + ': a re-render does not replay the entrance', after.marked === 0 && after.selected === 1, after);

      /* hover: a background beat, and no transform on the row. Park the pointer first, or the
         click above leaves it over the table and both readings come back identical. */
      await p.mouse.move(2, 2); await p.waitForTimeout(250);
      const hover = await p.evaluate(() => {
        const tr = document.querySelectorAll('.u-tbl-cases tbody tr')[2];
        const td = tr.querySelector('td');
        return { bg: getComputedStyle(td).backgroundColor, tf: getComputedStyle(tr).transform,
          dur: getComputedStyle(tr).transitionDuration };
      });
      await p.locator('.u-tbl-cases tbody tr').nth(2).hover();
      await p.waitForTimeout(220);
      const hov = await p.evaluate(() => {
        const tr = document.querySelectorAll('.u-tbl-cases tbody tr')[2];
        const td = tr.querySelector('td');
        return { bg: getComputedStyle(td).backgroundColor, shadow: getComputedStyle(td).boxShadow, tf: getComputedStyle(tr).transform };
      });
      ok(nm + ': hover changes the row background', hover.bg !== hov.bg, { before: hover.bg, after: hov.bg });
      ok(nm + ': hover adds a leading accent and does not lift the row', /inset/.test(hov.shadow) && (hov.tf === 'none' || hov.tf === 'matrix(1, 0, 0, 1, 0, 0)'), hov);
      ok(nm + ': the row background moves on the shared duration', /0\.16s|160ms/.test(hover.dur), hover.dur);
      await ctx.close();
     }
    }

    /* reduced motion: no waiting for an entrance */
    const ctx2 = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG', reducedMotion: 'reduce' });
    const p2 = await ctx2.newPage(); p2.setDefaultTimeout(8000);
    await p2.goto('http://127.0.0.1:' + stat.port + '/erp2-products.html?demo=1', { waitUntil: 'load' });
    await p2.waitForSelector('.u-tbl-cases tbody tr', { timeout: 8000 });
    const rm = await p2.evaluate(() => Array.from(document.querySelectorAll('.u-tbl-cases tbody tr'))
      .every((r) => parseFloat(getComputedStyle(r).opacity) > 0.95));
    ok('reduced motion: rows are visible immediately', rm);
    await ctx2.close();
  } finally { await b.close(); }
  console.log('== erp list contract: ' + pass + ' passed, ' + fail + ' failed ==');
  setTimeout(() => process.exit(fail ? 1 : 0), 200);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
