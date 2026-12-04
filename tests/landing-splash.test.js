#!/usr/bin/env node
'use strict';
/* First paint must be a branded splash, never the bare SEO shell. v3: the splash is a body-level
   overlay (survives the #app render so it can fade out), carries the REAL 3D Uno mascot
   (assets/uno-pose-support.webp, preloaded + fetchpriority=high, with a tiny inlined blurred
   placeholder so the slot is never empty), splash text rendered in Alexandria from first paint
   via minimal inlined base64 subsets (Arabic + Latin, weight 700), a JS-eased progress bar,
   AR/EN aware text, reduced-motion support, a u3:render event hook from site3.js for the
   fade-out, an 8s fallback that reveals the shell if the engine never renders, and noscript
   support. The offline shell must precache the landing's own assets.
   Run: node tests/landing-splash.test.js */
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(R, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(R, 'sw.js'), 'utf8');
const site3 = fs.readFileSync(path.join(R, 'assets/site3.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n); } };
const norm = html.replace(/\s+/g, ' ');
ok('the splash is a body-level overlay before #app (survives render for the fade-out)', /<body[^>]*>\s*<div id="u3splash"/.test(html) && html.indexOf('id="u3splash"') < html.indexOf('<main id="app">'));
/* Dec 4 2026: the inlined placeholder used to be a 25x37 webp stretched behind the robot. On a white splash it
   painted a grey-white rectangle around the mascot - the first thing anyone saw of Uno. The slot is reserved by
   the wrap's own width/height and the img carries width/height, so first paint still never shifts; nothing is
   drawn behind the robot. */
ok('the splash carries the real 3D mascot (uno-pose webp) and reserves its slot by size, not a stretched bitmap', /<div class="u3-splash-botwrap"[^>]*><img class="u3-splash-bot" src="assets\/uno-pose-support\.webp"[^>]*fetchpriority="high"/.test(html) && /\.u3-splash-botwrap\{[^}]*width:\d+px[^}]*height:\d+px/.test(html) && /<img class="u3-splash-bot"[^>]*width="\d+" height="\d+"/.test(html) && !/\.u3-splash-botwrap\{[^}]*background:url\(data:image/.test(html));
ok('the mascot is preloaded so first paint never waits on it', /<link rel="preload" as="image" href="assets\/uno-pose-support\.webp" fetchpriority="high">/.test(html));
ok('splash text renders in Alexandria from first paint (inlined minimal woff2 subsets)', (html.match(/@font-face\{font-family:'Alexandria Splash'/g) || []).length === 2 && /data:font\/woff2;base64,/.test(html) && /font-family:'Alexandria Splash',Alexandria,Inter/.test(html));
ok('the Arabic subset covers Arabic, the Latin subset covers Latin and the ellipsis', /unicode-range:U\+0600-06FF/.test(html) && /unicode-range:U\+0000-00FF,U\+2000-206F/.test(html));
ok('Arabic brand text never gets letter-spacing (joins stay intact); EN keeps the tracking', !/(^|\n)\.u3-splash-name\{[^}]*letter-spacing/.test(html) && /\[data-lang=en\] \.u3-splash-name\{letter-spacing:\.02em\}/.test(html));
ok('the mascot animates subtly (bob + orange glow)', /@keyframes u3bob/.test(html) && /@keyframes u3glow/.test(html));
ok('splash colors are inline-critical (white bg, orange accent, no black background)', /<style>[\s\S]{0,12000}#u3splash\{[^}]*background:#fff/i.test(html) && html.indexOf('#u3splash{') < html.indexOf('<link rel="stylesheet"') && !/#u3splash\{[^}]*background:#(000|1|2)/i.test(html));
ok('a progress bar gives a smooth progress feel', /u3-splash-bar/.test(html) && /88-p\)\*/.test(norm) && /width='100%'|width="100%"/.test(html));
ok('the splash is AR/EN aware', /data-ar/.test(html) && /data-en/.test(html) && /data-lang/.test(html) && /uno_lang|get\('lang'\)/.test(html));
ok('the splash fades out when the engine renders (u3:render)', /addEventListener\('u3:render'/.test(html) && /is-done/.test(html) && /transition:opacity/.test(html));
ok('site3.js dispatches u3:render after painting #app', /function u3rendered\(\)/.test(site3) && (site3.match(/innerHTML=o;u3rendered\(\);/g) || []).length >= 5);
ok('reduced motion disables mascot animation and the fade', /@media \(prefers-reduced-motion:reduce\)\{[^}]*animation:none[^}]*\}/.test(norm));
ok('a timeout reveals the shell if the engine never renders', /setTimeout\(finish,\s*(6000|7000|8000|9000|10000)\)/.test(html) && /classList.remove\('u3-seo'\)/.test(html));
ok('the SEO shell stays in the DOM but visually hidden (crawlable)', /class="u3-seo"/.test(html) && /\.u3-seo\{[^}]*(clip|absolute|hidden)/.test(html));
ok('noscript hides the splash and shows the shell', /<noscript><style>#u3splash\{display:none\}/.test(norm));
for (const a of ['assets/u3.css', 'assets/u3-chat.css', 'assets/uno-chat-base.css', 'assets/site3.js', 'assets/content.js', 'services.html', 'projects.html', 'about.html', 'contact.html'])
  ok('offline shell precaches ' + a, sw.includes('"' + a + '"'));
ok('the splash markup never shows the bare h1 before paint', html.indexOf('id="u3splash"') < html.indexOf('<h1>'));
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
