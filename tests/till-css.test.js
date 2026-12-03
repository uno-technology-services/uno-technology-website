#!/usr/bin/env node
'use strict';
/* Till stylesheet consolidation: pos.html loads one till stylesheet, the offline shell caches it, and it still holds every layer
   (pos, pos-premium, pos2-till, pos-fix) in the original order. Run: node tests/till-css.test.js */
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const html = fs.readFileSync(path.join(R, 'pos.html'), 'utf8'), sw = fs.readFileSync(path.join(R, 'sw.js'), 'utf8');
const css = fs.readFileSync(path.join(R, 'assets/pos-till.css'), 'utf8');
const layers = ['pos.css', 'pos-premium.css', 'pos2-till.css', 'pos-fix.css'];
ok('pos.html links pos-till.css once', (html.match(/assets\/pos-till\.css/g) || []).length === 1);
ok('pos.html no longer links the four layers', layers.every((l) => !html.includes('assets/' + l)));
ok('the offline shell caches pos-till.css', sw.includes('"assets/pos-till.css"'));
ok('the offline shell has no stale reference to a layer it no longer needs for the till', !/"assets\/pos\.css"|"assets\/pos-premium\.css"|"assets\/pos2-till\.css"/.test(sw));
let at = -1, order = true;
for (const l of layers) { const i = css.indexOf('/* ==== ' + l + ' ==== */'); if (i <= at) order = false; at = i; }
ok('all four layers are inside, in the original load order', order && at > 0);
ok('each layer body is unchanged from its source file', layers.every((l) => css.includes(fs.readFileSync(path.join(R, 'assets', l), 'utf8'))));
console.log('== till css: ' + pass + ' passed, ' + fail + ' failed ==');
process.exit(fail ? 1 : 0);
