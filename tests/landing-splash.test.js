#!/usr/bin/env node
'use strict';
/* First paint must be a branded splash, never the bare SEO shell. The splash lives inside #app so the
   renderer wipes it, has a JS-failure timeout that reveals the shell, and noscript support. The offline
   shell must precache the landing's own assets so flaky mobile never gets HTML with no CSS.
   Run: node tests/landing-splash.test.js */
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(R, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(R, 'sw.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n); } };
ok('a branded splash is the first thing in #app', /<main id="app"><div id="u3splash"/.test(html.replace(/\s+/g, ' ')) || /<main id="app">\s*<div[^>]*id="u3splash"/.test(html));
ok('the splash carries the Uno logo', /id="u3splash"[\s\S]{0,300}logo-uno-technology\.png/.test(html));
ok('splash colors are inline-critical (white bg, orange accent, no black text)', /<style>[\s\S]{0,1200}#u3splash\{[^}]*background:#fff/i.test(html) && !/#u3splash[\s\S]{0,400}color:#000/.test(html));
ok('the SEO shell stays in the DOM but visually hidden (crawlable)', /class="u3-seo"/.test(html) && /\.u3-seo\{[^}]*(clip|absolute|hidden)/.test(html));
ok('a timeout reveals the shell if the engine never renders', /setTimeout\(function\(\)\{[^}]*u3splash[^}]*\},\s*\d{4,5}\)/.test(html.replace(/\s+/g, ' ')) || /setTimeout\([\s\S]{0,400}u3splash[\s\S]{0,200}(6000|7000|8000|9000|10000)\)/.test(html));
ok('noscript hides the splash and shows the shell', /<noscript><style>[\s\S]{0,200}#u3splash\{display:none\}[\s\S]{0,300}<\/style><\/noscript>|<noscript>[\s\S]{0,300}#u3splash\{display:none/.test(html.replace(/\s+/g, ' ')));
for (const a of ['assets/u3.css', 'assets/u3-chat.css', 'assets/uno-chat-base.css', 'assets/site3.js', 'assets/content.js', 'services.html', 'projects.html', 'about.html', 'contact.html'])
  ok('offline shell precaches ' + a, sw.includes('"' + a + '"'));
ok('the splash markup never shows the bare h1 before paint', html.indexOf('id="u3splash"') < html.indexOf('<h1>'));
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
