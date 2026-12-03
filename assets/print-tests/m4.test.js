/* M4 tests: node assets/print-tests/m4.test.js  (offline, no server needed; optional live section if local backend is up on 127.0.0.1:8787) */
const assert = require('assert'); const R = require('../receipt-templates.js'), E = require('../receipt-escpos.js');
let pass = 0, fail = 0; const t = (n, f) => { try { f(); pass++; console.log('ok  ', n); } catch (e) { fail++; console.log('FAIL', n, '-', e.message); } };
const inv = (o) => Object.assign({ number: 'INV-00042', created_at: '2026-11-30T10:05:00Z', total: 11400, tax: 1400, change_due: 600, invoice_discount: 0,
  lines: [{ name_ar: 'جبنة رومي', name_en: 'Roumy cheese', qty: 750, qty_kind: 'weight', unit_price: 8000, amount: 6000, unit_ar: 'كجم', unit_en: 'kg' },
          { name_ar: 'شاي', name_en: 'Tea', qty: 2, qty_kind: 'unit', unit_price: 2500, amount: 5000 }], payments: [{ method: 'cash', amount: 12000 }] }, o || {});
const co = { nameAr: 'يونو', nameEn: 'Uno', phone: '01505946321', taxNo: '' };
const base = (o) => Object.assign({ lang: 'en', tpl: 'th80', co }, o || {});
for (const tpl of R.TEMPLATES.map((x) => x.id)) for (const lang of ['ar', 'en']) {
  t('render ' + tpl + ' ' + lang, () => { const h = R.render(inv(), base({ tpl, lang })); assert(h.includes('INV-00042')); assert(h.includes('114.00')); assert(h.includes('0.750')); assert(h.includes(lang === 'ar' ? 'dir="rtl"' : 'dir="ltr"')); assert(!/[\u0660-\u0669]/.test(h)); });
}
t('Alexandria only, orange', () => { assert(R.CSS.includes('Alexandria') && !/Segoe|Tahoma|Arial/.test(R.CSS) && R.CSS.includes('#F65A00') && !/f26a21/i.test(R.CSS)); });
t('no forbidden names in product code', () => { const src = require('fs').readFileSync(__dirname + '/../receipt-templates.js', 'utf8') + require('fs').readFileSync(__dirname + '/../receipt-escpos.js', 'utf8'); assert(!/claude|anthropic|google|gemini/i.test(src)); });
t('duplicate marker only on reprint', () => { assert(!R.render(inv(), base()).includes('DUPLICATE')); const h = R.render(inv(), base({ reprint: 2 })); assert(h.includes('DUPLICATE COPY 2')); assert(R.render(inv(), base({ lang: 'ar', reprint: true })).includes('نسخة مكررة')); });
t('discount line shown, change shown, none when zero', () => { assert(R.render(inv({ invoice_discount: 500 }), base()).includes('Discount')); assert(!R.render(inv(), base()).includes('Discount')); assert(!R.render(inv({ change_due: 0 }), base()).includes('Change')); });
t('settings: hide logo/qr/footer, custom text, phone-as-tax fallback', () => {
  const h = R.render(inv(), base({ cfg: { show: { logo: false, footer: false, thanks: true }, text: { thanks_en: 'See you', phone: '0100' } } })); assert(!h.includes('<img')); assert(h.includes('See you')); assert(h.includes('0100')); });
t('HTML escaping of names', () => { const h = R.render(inv({ lines: [{ name_ar: '<b>x</b>', name_en: '<img src=x onerror=1>', qty: 1, qty_kind: 'unit', unit_price: 100, amount: 100 }] }), base()); assert(!h.includes('<img src=x')); assert(h.includes('&lt;img')); });
t('empty lines does not throw', () => { R.render(inv({ lines: [], payments: [] }), base({ tpl: 'a4' })); });
t('page css per width', () => { assert(R.pageCss('th58').includes('58mm')); assert(R.pageCss('a4').includes('A4')); assert(R.pageCss('zzz').includes('80mm')); });
t('printDoc is standalone with local font', () => { const d = R.printDoc(inv(), base({ lang: 'ar' })); assert(d.startsWith('<!doctype html>') && d.includes('alexandria-var-arabic.woff2') && !/https?:\/\//.test(d)); });
/* ESC/POS */
t('escpos 58mm width 32 / 80mm 48', () => { for (const [tpl, n] of [['th58', 32], ['th80', 48]]) { const d = E.decode(E.build(inv(), base({ tpl }))); assert(d.text.split('\n').every((l) => l.length <= n), tpl); assert(d.text.includes('-'.repeat(n))); } });
t('escpos content en: totals, weight, change, qr, cut', () => { const b = E.build(inv(), base()), d = E.decode(b); assert(b[0] === 0x1b && b[1] === 0x40); assert(d.text.includes('0.750 kg x 80.00/kg') && d.text.includes('TOTAL') && d.text.includes('114.00') && d.text.includes('Change')); assert.strictEqual(d.qr, 'UNO|INV-00042|114.00|14.00'); assert.strictEqual(d.cuts, 1); });
t('escpos arabic cp1256 roundtrip + codepage', () => { const d = E.decode(E.build(inv(), base({ lang: 'ar' }))); assert.strictEqual(d.codepage, 50); assert(d.text.includes('جبنة رومي') && d.text.includes('الإجمالي') && d.text.includes('114.00')); });
t('escpos arabic latin fallback uses English names', () => { const d = E.decode(E.build(inv(), base({ lang: 'ar' }), { arabic: 'latin' })); assert(d.text.includes('Roumy cheese') && !/[\u0600-\u06FF]/.test(d.text)); });
t('escpos Arabic-Indic digits normalised to Latin', () => { assert.deepStrictEqual(E.enc('٣٤'), [0x33, 0x34]); });
t('escpos unknown char -> ?, no throw', () => { assert.deepStrictEqual(E.enc('😀'), [0x3f, 0x3f]); });
t('escpos copies, drawer, no cut, duplicate', () => { const b = E.build(inv(), base({ reprint: 1 }), { copies: 3, drawer: true, cut: false }), d = E.decode(b); assert.strictEqual(d.cuts, 0); assert.strictEqual(d.drawer, 3); assert.strictEqual((d.text.match(/DUPLICATE COPY/g) || []).length, 6); });
t('escpos long name wraps, nothing exceeds cols', () => { const d = E.decode(E.build(inv({ lines: [{ name_en: 'A very long product name '.repeat(5) + 'X'.repeat(70), name_ar: 'x', qty: 1, qty_kind: 'unit', unit_price: 100, amount: 100 }] }), base({ tpl: 'th58' }))); assert(d.text.split('\n').every((l) => l.length <= 32)); });
t('escpos big amounts', () => { const d = E.decode(E.build(inv({ total: 123456789, tax: 15022222 }), base())); assert(d.text.includes('1,234,567.89')); });
t('raster block bits', () => { const w = 9, h = 2, px = new Uint8Array(w * h * 4).fill(255); px.set([0, 0, 0, 255], 0); px.set([0, 0, 0, 255], (w + 8) * 4); const r = E.rasterBlock(w, h, px); assert.deepStrictEqual(r.slice(0, 8), [0x1d, 0x76, 0x30, 0, 2, 0, 2, 0]); assert.deepStrictEqual(r.slice(8), [0x80, 0x00, 0x00, 0x80]); });
t('raster mode uses supplied renderer for Arabic', () => { let called = 0; const b = E.build(inv(), base({ lang: 'ar' }), { arabic: 'raster', raster: (ls) => { called = ls.length; return E.rasterBlock(8, 1, new Uint8Array(32).fill(0)); } }); assert(called > 5); assert(E.decode(b).raster > 0); });
t('same invoice reprinted twice gives identical bytes except marker', () => { const a = E.decode(E.build(inv(), base())).text, b = E.decode(E.build(inv(), base({ reprint: 1 }))).text; assert.strictEqual(b.replace(/ *DUPLICATE COPY\n/g, ''), a.replace(/^/, '')); });
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
