#!/usr/bin/env node
'use strict';
/* The type split is Alexandria for Arabic, Inter for Latin and digits. Two places broke it: core.html resolved to
   IBM Plex Sans Arabic and pos.html's kbd hints and .mono tiles fell back to a system monospace.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/font-stack.test.js */
const { chromium } = require('playwright'); const serve = require('./serve');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
(async () => {
  const stat = await serve.start(require('path').join(__dirname, '..'), {}); const b = await chromium.launch();
  for (const pg of ['core.html', 'pos.html', 'settings.html', 'pos2-shift.html', 'erp.html']) {
    const p = await b.newPage(); await p.goto('http://127.0.0.1:' + stat.port + '/' + pg, { waitUntil: 'load' }); await p.waitForTimeout(1500);
    const r = await p.evaluate(() => {
      const probe = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = '1 ا'; document.body.appendChild(e); const f = getComputedStyle(e).fontFamily; e.remove(); return f; };
      return { body: getComputedStyle(document.body).fontFamily, mono: probe('span', 'mono'), kbd: probe('kbd'), numMono: probe('span', 'num-mono') };
    });
    const first = (f) => f.split(',')[0].replace(/["']/g, '').trim();
    const good = (f) => /^(Uno Inter|Uno Alexandria|Alexandria)$/.test(first(f));
    ok(pg + ': body font is Inter/Alexandria', good(r.body), r.body);
    ok(pg + ': .mono, .num-mono and kbd are not a system monospace', good(r.mono) && good(r.numMono) && good(r.kbd), r);
    ok(pg + ': no IBM Plex anywhere in the stack before Alexandria', !/Plex/.test(r.body.split(/Alexandria/)[0]), r.body);
    await p.close();
  }
  await b.close(); console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
