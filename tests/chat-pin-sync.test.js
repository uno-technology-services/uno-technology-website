#!/usr/bin/env node
'use strict';
/* assets/uno-chat.js injects chat-r1.css itself. Its pin must equal the pin the pages link, or a browser that
   cached the old file never gets a chat CSS fix on pages that only get the stylesheet through the script
   (404.html has no stylesheet link of its own). Also checks that uno-chat.js is pinned the same everywhere.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/chat-pin-sync.test.js */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
(async () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const want = (html.match(/assets\/chat-r1\.css\?v=\d+/) || [''])[0];
  const inJs = (fs.readFileSync(path.join(ROOT, 'assets', 'uno-chat.js'), 'utf8').match(/assets\/chat-r1\.css\?v=\d+/) || [''])[0];
  ok('uno-chat.js pins chat-r1.css as the pages do (' + want + ')', want !== '' && inJs === want, { want, inJs });
  const pins = new Set();
  for (const f of fs.readdirSync(ROOT).filter((x) => x.endsWith('.html'))) { const m = fs.readFileSync(path.join(ROOT, f), 'utf8').match(/uno-chat\.js\?v=\d+/g); (m || []).forEach((x) => pins.add(x)); }
  ok('every page pins uno-chat.js the same (' + [...pins].join(',') + ')', pins.size === 1, [...pins]);
  const browser = await chromium.launch();
  const stat = await serve.start(ROOT, {});
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'ar-EG' });
  const p = await ctx.newPage();
  const seen = [];
  p.on('request', (r) => { if (/chat-r1\.css/.test(r.url())) seen.push(r.url().replace(/^http:\/\/127\.0\.0\.1:\d+\//, '')); });
  await p.goto('http://127.0.0.1:' + stat.port + '/404.html', { waitUntil: 'load' });
  await p.waitForTimeout(2500);
  ok('404.html requests chat-r1.css with the page pin', seen.length > 0 && seen.every((u) => u === want), { seen, want });
  await browser.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
