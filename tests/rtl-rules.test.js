#!/usr/bin/env node
'use strict';
/* RTL and Arabic rules on the stylesheets (static lint, phase 1). Physical-direction declarations may not grow past the
   recorded baseline (each one is fixed only after a pixel check at 390 and 1440, then the baseline drops).
   Arabic body text never gets letter-spacing in the shared tokens. Run: node tests/rtl-rules.test.js */
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'assets');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 300)); } };
const BASELINE = 8; /* margin/padding-left|right and text-align left|right in assets/*.css outside comments, counted at phase 1 start */
const phys = /(margin-left|margin-right|padding-left|padding-right|text-align:\s*(left|right))\s*:/g;
let n = 0; const where = {};
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.css'))) {
  const t = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const m = t.match(/(margin-left|margin-right|padding-left|padding-right)\s*:|text-align:\s*(left|right)/g) || [];
  if (m.length) where[f] = m.length; n += m.length;
}
ok('physical-direction declarations do not exceed the baseline (' + n + ' <= ' + BASELINE + ')', n <= BASELINE, where);
const tok = fs.readFileSync(path.join(dir, 'uno-tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
ok('shared tokens set zero letter-spacing on the button', /\.uno-btn\{[^}]*letter-spacing:0/.test(tok));
ok('Arabic body size token is at least 14px', /--uno-ar-small:(\d+)px/.test(tok) && Number(/--uno-ar-small:(\d+)px/.exec(tok)[1]) >= 14);
ok('Arabic body line height token is at least 1.5', Number(/--uno-lh-ar-body:([\d.]+)/.exec(tok)[1]) >= 1.5);
ok('button ink is the approved #1C2530', /--uno-on-brand:#1C2530/i.test(tok));
ok('button has hover, active, focus-visible and disabled states', ['.uno-btn:hover', '.uno-btn:active', '.uno-btn:focus-visible', '.uno-btn:disabled'].every((s) => tok.includes(s)));
console.log('== rtl rules: ' + pass + ' passed, ' + fail + ' failed ==');
process.exit(fail ? 1 : 0);
