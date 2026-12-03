#!/usr/bin/env node
'use strict';
/* Every stage page that shows rows under ?demo=1 must say the rows are demo data.
   Three of the nineteen (CRM, complaints, fiscal years) rendered five, four and three rows with no label at
   all, which is the one thing demo data must never do. This sweeps the whole erp2 set at phone width: rows
   imply the chip, no page errors, and nothing overflows sideways.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/stage-demo-label.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
const DB = path.join(os.tmpdir(), 'sdl-' + process.pid + '.db'), PORT = 18946, API = 'http://127.0.0.1:' + PORT;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };

(async () => {
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB, UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 1800));
  const browser = await chromium.launch();
  try {
    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
    const pages = fs.readdirSync(ROOT).filter((f) => /^erp2-.*\.html$/.test(f)).sort();
    ok('the stage set is there to sweep', pages.length >= 15, pages.length);
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG', deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    let errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 90)));
    for (const f of pages) {
      errs = [];
      await p.goto('http://127.0.0.1:' + stat.port + '/' + f + '?demo=1', { waitUntil: 'load' });
      await p.waitForTimeout(1400);
      const r = await p.evaluate(() => {
        const t = document.body.innerText || '';
        return { rows: document.querySelectorAll('table tbody tr').length, chip: /بيانات تجريبية|DEMO data/.test(t), len: t.length, docW: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth), vw: innerWidth };
      });
      ok(f + ' throws no page errors', errs.length === 0, errs);
      ok(f + ' renders content under ?demo=1', r.len > 120, r);
      ok(f + ' labels demo rows as demo', r.rows === 0 || r.chip, r);
      ok(f + ' fits the phone width', r.docW === r.vw, r);
    }
    await ctx.close();
  } finally {
    await browser.close(); srv.kill();
  }
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
