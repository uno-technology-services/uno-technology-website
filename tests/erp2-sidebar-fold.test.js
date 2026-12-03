#!/usr/bin/env node
'use strict';
/* erp2 sidebar: the nav is taller than a 900px desktop window (scrollHeight ~953 vs ~669 visible), so on pages
   whose active item sits low in the nav order (products, stock, ...) the highlighted entry was below the fold.
   uno2-a11y.js now scrolls the active item into the nav's own visible area after every render.
   This loads every erp2 screen at 1440x900 and asserts the active nav link is fully inside the nav's visible
   box, both on first render and after a forced re-render (theme toggle rebuilds the whole shell).
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/erp2-sidebar-fold.test.js */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright'); const serve = require('./serve');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 3000)); } };
(async () => {
  const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8');
  const stat = await serve.start(ROOT, { '/assets/config.js': cfg }); const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
  const pages = fs.readdirSync(ROOT).filter((f) => /^erp2-.*\.html$/.test(f)).sort();
  const measure = () => {
    const nav = document.querySelector('.u-nav'), on = document.querySelector('.u-nav a.is-on');
    if (!nav || !on) return { missing: true };
    const nr = nav.getBoundingClientRect(), r = on.getBoundingClientRect();
    return { linkTop: Math.round(r.top), linkBottom: Math.round(r.bottom), navTop: Math.round(nr.top), navBottom: Math.round(nr.bottom), vh: innerHeight,
      ok: r.top >= nr.top - 1 && r.bottom <= nr.bottom + 1 && r.bottom <= innerHeight + 1 && r.top >= -1 };
  };
  const bad = [];
  const one = async (pg) => {
    const p = await ctx.newPage();
    try {
      await p.goto('http://127.0.0.1:' + stat.port + '/' + pg + '?demo=1', { waitUntil: 'load' });
      await p.waitForSelector('.u-nav a.is-on', { timeout: 8000 });
      await p.waitForTimeout(300);
      const a = await p.evaluate(measure);
      if (!a.ok) { bad.push(pg + ' first render ' + JSON.stringify(a)); return; }
      await p.click('[data-theme]'); await p.waitForTimeout(400);
      const c = await p.evaluate(measure);
      if (!c.ok) { bad.push(pg + ' after re-render ' + JSON.stringify(c)); return; }
      await p.click('[data-theme]'); await p.waitForTimeout(200);
    } catch (e) { bad.push(pg + ' error ' + e.message); }
    await p.close();
  };
  for (let k = 0; k < pages.length; k += 6) await Promise.all(pages.slice(k, k + 6).map(one));
  ok('erp2 active nav item fully visible at 1440x900 on all ' + pages.length + ' screens, first render and after re-render', bad.length === 0, bad);
  await ctx.close(); await b.close();
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
