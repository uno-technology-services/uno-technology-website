#!/usr/bin/env node
'use strict';
/* The storefront's demo state, which was unreachable.
   store2-home.html links the staging store-adapter, which sets window.UNO_STORE and then fails against a local
   server with no store backend. store2.js checked that global before it looked at ?demo=1, so the demo adapter
   never loaded and the storefront sat on "المتجر غير متصل" with a big empty grid even when the URL asked for
   the demo. Two assertions: ?demo=1 paints the shop, and a plain visit still shows the offline state, so the
   demo can never quietly become the live storefront.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/store-demo.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
const DB = path.join(os.tmpdir(), 'sdm-' + process.pid + '.db'), PORT = 18944, API = 'http://127.0.0.1:' + PORT;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };

(async () => {
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB, UNO_BACKUP_EVERY_MINUTES: '0' }), stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 1800));
  const browser = await chromium.launch();
  try {
    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
    const look = async (url) => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG', deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      const p = await ctx.newPage();
      const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
      await p.goto('http://127.0.0.1:' + stat.port + '/' + url, { waitUntil: 'load' });
      await p.waitForTimeout(3000);
      const r = await p.evaluate(() => {
        const t = document.body.innerText || '';
        return { text: t.slice(0, 400), offline: /غير متصل|غير متاحة الآن/.test(t), sections: /تسوق حسب القسم|عروض/.test(t), demoChip: /بيانات تجريبية/.test(t), nodes: document.querySelectorAll('#s2 *').length };
      });
      await ctx.close();
      return Object.assign(r, { errs });
    };

    const demo = await look('store2-home.html?demo=1');
    ok('storefront with ?demo=1 does not sit on the offline card', !demo.offline, demo);
    ok('storefront with ?demo=1 paints the shop sections', demo.sections, demo);
    ok('storefront with ?demo=1 labels the data as demo', demo.demoChip, demo);
    ok('storefront with ?demo=1 renders a real page, not an empty shell', demo.nodes > 40, demo);
    ok('storefront with ?demo=1 throws no page errors', demo.errs.length === 0, demo.errs);

    const plain = await look('store2-home.html');
    ok('a plain storefront visit still shows the offline state, not demo products', plain.offline && !plain.demoChip, plain);
  } finally {
    await browser.close(); srv.kill();
  }
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
