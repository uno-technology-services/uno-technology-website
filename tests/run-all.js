#!/usr/bin/env node
'use strict';
/* The whole local regression, one test file at a time.
   Several suites pin a fixed port for the server they spawn (erp-inventory, role-revoke, security-pass and others
   share numbers), so running two of them at once makes one fail with "fetch failed" for no product reason. That
   was a harness collision, not a defect - this runner removes it by running the files in sequence, and prints one
   line per file so a red suite is obvious without reading every log.
   Usage:
     node tests/run-all.js                every *.test.js in this folder
     node tests/run-all.js backup role    only files whose name contains one of these words
     UNO_TEST_TIMEOUT=300 node tests/run-all.js   per-file timeout in seconds (default 180)
   Exit code is non-zero if any file failed, so it can gate a release check. */
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path');
const DIR = __dirname;
const filters = process.argv.slice(2);
const timeout = Number(process.env.UNO_TEST_TIMEOUT || 180) * 1000;
const files = fs.readdirSync(DIR).filter((f) => /\.test\.js$/.test(f))
  .filter((f) => !filters.length || filters.some((w) => f.includes(w)))
  .sort();

let failed = [];
const t0 = Date.now();
for (const f of files) {
  const t = Date.now();
  const r = spawnSync(process.execPath, [path.join(DIR, f)], {
    encoding: 'utf8',
    timeout,
    env: Object.assign({}, process.env, { NODE_PATH: process.env.NODE_PATH || '/tmp/smoke/node_modules' })
  });
  const out = (r.stdout || '') + (r.stderr || '');
  const summary = (out.match(/^==.*==$/m) || out.match(/^\d+ passed, \d+ failed$/m) || [''])[0].trim();
  const fails = (out.match(/^FAIL .*$/gm) || []).map((l) => l.trim());
  const secs = ((Date.now() - t) / 1000).toFixed(1);
  const code = r.status == null ? 'TIMEOUT' : r.status;
  console.log((code === 0 ? 'ok   ' : 'FAIL ') + f.padEnd(32) + String(secs).padStart(6) + 's  ' + summary);
  if (code !== 0) {
    failed.push({ f, code, summary, fails: fails.slice(0, 6), tail: out.split('\n').slice(-6).join(' | ') });
  }
}
console.log('\n' + (files.length - failed.length) + '/' + files.length + ' files green in ' + ((Date.now() - t0) / 1000).toFixed(0) + 's');
if (failed.length) {
  console.log('\nred files:');
  failed.forEach((x) => console.log('  ' + x.f + ' (exit ' + x.code + ') ' + (x.summary || x.tail)));
}
process.exit(failed.length ? 1 : 0);
