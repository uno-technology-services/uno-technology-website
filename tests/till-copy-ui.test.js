#!/usr/bin/env node
'use strict';
/* What the till and the shift close actually say on screen.
   1. A weighed item must not print the wire unit code: "متاح 25.000 kg" is an English label on an Arabic till,
      and it is the only stock badge without "متاح" in front of it.
   2. The category rail is a one-row scroller on a phone; a chip sliced mid-word reads as a broken label, so the
      cut edge has to fade while there is more to scroll (and must not fade when everything fits).
   3. An uncounted drawer is not a shortage. The counted field starts empty, the difference shows a dash and a
      neutral chip, and the assistant line asks for the count instead of claiming a zero variance. Typing an
      exact count still goes green; a short count still goes red with the amount of the difference.
   Run: NODE_PATH=/tmp/smoke/node_modules node tests/till-copy-ui.test.js */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const serve = require('./serve');
const ROOT = path.join(__dirname, '..');
const DB = path.join(os.tmpdir(), 'tillcopy-' + process.pid + '.db'), PORT = 18951, API = 'http://127.0.0.1:' + PORT;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x == null ? '' : JSON.stringify(x).slice(0, 400)); } };
const login = async (e, p) => (await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).access_token;
const rpc = async (t, n, p) => { const r = await fetch(API + '/rest/v1/rpc/' + n, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ p }) }); let d = null; try { d = await r.json(); } catch (e) {} return { s: r.status, d }; };

(async () => {
  const srv = spawn('node', [path.join(ROOT, 'local', 'server.js')], { env: Object.assign({}, process.env, { UNO_PORT: PORT, UNO_DB: DB }), stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 1600));
  const browser = await chromium.launch();
  try {
    const cash = await login('cashier@uno.local', 'Cashier123!');
    await rpc(cash, 'pos_shift_open', { cash: 300, idem: 'tillcopy-open' });
    for (let i = 0; i < 3; i++) await rpc(cash, 'pos_sale', { idem: 'tillcopy-' + i, items: [{ product_id: 'p-water', warehouse_id: 'wh-1', description: 'مياه', qty: 2, unit_price: 10 }], payments: [{ method: 'cash', amount: 20 }] });

    const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8').replace(/url:"[^"]*"/, 'url:"' + API + '"').replace(/key:"[^"]*"/, 'key:"test-key"');
    const stat = await serve.start(ROOT, { '/assets/config.js': cfg });
    const sess = await (await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'cashier@uno.local', password: 'Cashier123!' }) })).json();

    const open = async (page, w, h, mobile) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG', deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
      await ctx.addInitScript((s) => { try { localStorage.setItem('uno_sess', JSON.stringify(s)); localStorage.setItem('uno.pos.tour.v1', '1'); } catch (e) {} }, { access_token: sess.access_token, refresh_token: sess.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3500, email: sess.user.email, uid: sess.user.id, signed_at: Date.now() });
      const p = await ctx.newPage();
      await p.goto('http://127.0.0.1:' + stat.port + '/' + page, { waitUntil: 'load' });
      await p.waitForTimeout(2300);
      return { ctx, p };
    };

    for (const [mode, w, h, mobile] of [['mobile', 390, 844, true], ['desktop', 1440, 900, false]]) {
      const { ctx, p } = await open('pos.html', w, h, mobile);

      const badges = await p.evaluate(() => [...document.querySelectorAll('.tile .t-stock')].map((b) => ({ t: b.textContent.replace(/\s+/g, ' ').trim(), w: Math.round(b.getBoundingClientRect().width), sw: b.scrollWidth, cw: b.clientWidth })));
      const weighed = badges.filter((b) => /كجم|kg/.test(b.t));
      ok(mode + ': the weighed tile is on the grid', weighed.length > 0, badges.slice(0, 3));
      ok(mode + ': a weighed tile prints the Arabic unit, never the wire code', weighed.length > 0 && weighed.every((b) => /كجم/.test(b.t) && !/\bkg\b/.test(b.t)), weighed);
      ok(mode + ': and it says "متاح" like every other stock badge', weighed.length > 0 && weighed.every((b) => /^متاح/.test(b.t)), weighed);
      ok(mode + ': the weighed badge is not clipped by its tile', weighed.every((b) => b.sw <= b.cw + 1), weighed);

      const rail = await p.evaluate(() => { const r = document.getElementById('rail'); if (!r) return null; const cs = getComputedStyle(r); return { more: r.getAttribute('data-more'), mask: (cs.maskImage || cs.webkitMaskImage || 'none'), over: r.scrollWidth - r.clientWidth }; });
      ok(mode + ': the category rail is measured', !!rail, rail);
      if (mobile) {
        ok('mobile: the rail has more chips off-screen, so its cut edge fades', rail.over > 2 && rail.more === '1' && /gradient/.test(rail.mask), rail);
      } else {
        ok('desktop: the rail fits its column, so nothing fades', rail.over <= 2 && rail.more === '0' && !/gradient/.test(rail.mask), rail);
      }
      await ctx.close();
    }

    /* shift close: three states */
    const { ctx, p } = await open('pos2-shift.html', 390, 844, true);
    const read = () => p.evaluate(() => ({
      val: document.getElementById('countIn').value,
      ph: document.getElementById('countIn').placeholder,
      chip: document.getElementById('varChip').textContent.replace(/\s+/g, ' ').trim(),
      chipCls: document.getElementById('varChip').className,
      diff: document.getElementById('diffOut').textContent.replace(/\s+/g, ' ').trim(),
      diffCls: document.getElementById('diffOut').className,
      counted: document.getElementById('countedOut').textContent.replace(/\s+/g, ' ').trim(),
      bot: document.getElementById('botCloseTip').textContent.replace(/\s+/g, ' ').trim()
    }));

    let s = await read();
    ok('shift: the counted field starts empty, with 0.00 only as a placeholder', s.val === '' && s.ph === '0.00', s);
    ok('shift: an uncounted drawer shows a dash, not a red shortage', s.diff === '—' && s.counted === '—' && !/sh-bad/.test(s.diffCls), s);
    ok('shift: and the chip does not claim a match or a gap yet', !/sh-chip-(ok|bad)/.test(s.chipCls), s);
    ok('shift: the assistant asks for the count instead of claiming a zero variance', /عدّ الدرج/.test(s.bot) && !/الفرق صفر/.test(s.bot), s);

    await p.fill('#countIn', '360'); await p.waitForTimeout(350); s = await read();
    ok('shift: an exact count is green and quotes a zero difference', /sh-chip-ok/.test(s.chipCls) && s.diff === '0.00' && /^360/.test(s.counted), s);
    ok('shift: and the assistant confirms the drawer matches', /الفرق صفر/.test(s.bot), s);

    await p.fill('#countIn', '350'); await p.waitForTimeout(350); s = await read();
    ok('shift: a short count is red and shows the difference as a signed amount', /sh-chip-bad/.test(s.chipCls) && /-10\.00/.test(s.diff), s);
    ok('shift: and the assistant says the variance is not zero', /مش صفر/.test(s.bot), s);

    await p.fill('#countIn', ''); await p.waitForTimeout(350); s = await read();
    ok('shift: clearing the count goes back to the neutral dash', s.diff === '—' && s.counted === '—' && !/sh-bad/.test(s.diffCls) && !/sh-chip-bad/.test(s.chipCls), s);
    await ctx.close();
  } finally {
    await browser.close();
    srv.kill();
  }
  console.log('\n== till copy: ' + pass + ' passed, ' + fail + ' failed ==');
  process.exit(fail ? 1 : 0);
})();
