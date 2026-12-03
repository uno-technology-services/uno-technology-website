#!/usr/bin/env node
'use strict';
/* ==========================================================================
   UNO — assist-cli.js  (the same assistant, reached from a chat instead of a page)
   --------------------------------------------------------------------------
   The manager talks to the assistant on WhatsApp; the request is forwarded here
   and executed through exactly the RPCs the in-admin screen calls, so both
   routes write the same rows, the same audit trail and the same thread. The
   thread is the shared history: a document made from WhatsApp shows up in
   assist.html next to the ones made there.

   Usage
     node local/assist-cli.js "<request>" [--issue] [--thread thr-xxxx]
            [--html out.html] [--idem key] [--json]
            [--api http://127.0.0.1:8787] [--email .. --password ..]

   Exit code 0 when the assistant did what was asked, 2 when it refused
   (no permission, product missing, a free line with no price, ...).
   ========================================================================== */
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const brain = require(path.join(__dirname, '..', 'assets', 'assist-brain.js'));
const print = require(path.join(__dirname, '..', 'assets', 'assist-print.js'));

function parseArgs(argv) {
  const out = { text: [], flags: {} };
  const takesValue = ['thread', 'html', 'idem', 'api', 'email', 'password'];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (takesValue.includes(k)) out.flags[k] = argv[++i];
      else out.flags[k] = true;
    } else out.text.push(a);
  }
  return out;
}

const A = parseArgs(process.argv.slice(2));
const API = String(A.flags.api || process.env.UNO_API || 'http://127.0.0.1:8787').replace(/\/+$/, '');
const EMAIL = A.flags.email || process.env.UNO_ASSIST_EMAIL || 'manager@uno.local';
const PASSWORD = A.flags.password || process.env.UNO_ASSIST_PASSWORD || 'Manager123!';
const TEXT = A.text.join(' ').trim();

class Refusal extends Error {
  constructor(message, detail) { super(message); this.refusal = true; this.detail = detail; }
}

async function login() {
  const r = await fetch(API + '/auth/v1/token?grant_type=password', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD })
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Refusal('الدخول مش ناجح: ' + (d.error_description || r.status));
  return d.access_token;
}

function makeRpc(token) {
  return async function rpc(name, p) {
    const r = await fetch(API + '/rest/v1/rpc/' + name, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ p: p || {} })
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Refusal((d && (d.message || d.error_description || d.hint)) || ('فشل الطلب: ' + name), { rpc: name, status: r.status, body: d });
    return d;
  };
}

/* the same request twice inside an hour replays instead of duplicating; a new
   day or an explicit --idem starts a new one */
function idemKey(kind) {
  if (A.flags.idem) return String(A.flags.idem);
  const stamp = new Date().toISOString().slice(0, 13);
  return 'cli-' + crypto.createHash('sha1').update(kind + '|' + TEXT + '|' + (A.flags.thread || '') + '|' + stamp).digest('hex').slice(0, 16);
}

const money = (n) => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ج.م';
const num = (n) => String(Math.round((Number(n) || 0) * 1000) / 1000);

async function main() {
  if (!TEXT) throw new Refusal('مفيش طلب. اكتب الطلب بعد الأمر، مثال: «ضيف منتج كابل HDMI 2 متر سعر 150 و20 قطعة»');
  const token = await login();
  const rpc = makeRpc(token);

  const kind = brain.classify(TEXT);
  if (kind === 'help' || kind === 'unknown') {
    return {
      ok: false, kind, request: TEXT,
      summary_ar: 'مش فاهم الطلب ده. جرب: «ضيف منتج … سعر … و… قطعة» أو «خلي سعر الأرز 40» أو «عرض سعر لشركة النور: أرز 2، زيت 1» أو «فاتورة لأحمد محمود: أرز 2، زيت 1».'
    };
  }

  /* one thread for the whole conversation, whether it came from the page or here */
  let thread = A.flags.thread;
  if (!thread) { const th = await rpc('assist_thread_create', { title: '' }); thread = th.id; }
  await rpc('assist_msg_add', { thread, role: 'user', text: TEXT });

  /* a refusal is part of the conversation too: the page should show why the
     request was turned down instead of a request with no answer */
  try {
    return await dispatch(rpc, thread, kind);
  } catch (e) {
    await rpc('assist_msg_add', { thread, role: 'bot', text: e.message, card: { type: 'result', ok: false, title: 'الطلب اترفض' } }).catch(() => {});
    throw e;
  }
}

async function dispatch(rpc, thread, kind) {
  if (kind === 'add') {
    const parsed = brain.parseProducts(TEXT);
    if (!parsed.items.length) throw new Refusal('مفيش منتجات واضحة في الطلب. اكتب الاسم والسعر، مثال: «ضيف منتج كابل HDMI 2 متر سعر 150».', parsed);
    const res = await rpc('assist_products_apply', { idem: idemKey('add'), items: parsed.items });
    await rpc('assist_msg_add', { thread, role: 'bot', text: 'جاهز للإضافة', card: { type: 'result', ok: true, title: 'المنتجات اتضافت', sub: parsed.items.length + ' منتج' } });
    const names = res.created.map((c) => c.name + ' · ' + money(c.price) + (c.qty ? ' · ' + num(c.qty) + ' قطعة' : ''));
    return {
      ok: true, kind, thread, request: TEXT, replay: !!res.replay, created: res.created, warnings: parsed.warnings,
      summary_ar: (res.replay ? 'الطلب ده كان اتنفذ قبل كده، فمافيش إضافة مكررة. ' : '') +
        'ضفت ' + res.count + ' منتج للكتالوج والمخزون: ' + names.join(' — ') +
        (parsed.warnings && parsed.warnings.length ? '\nملاحظات: ' + parsed.warnings.join(' ') : '')
    };
  }

  if (kind === 'find') {
    const q = TEXT.replace(/^(بكام|سعر|كام|ايه سعر)\s*/i, '').replace(/[؟?!.]+/g, '').trim();
    let rows = ((await rpc('assist_catalog', { q: q, limit: 8 })).rows) || [];
    if (!rows.length) {
      /* the search is a LIKE: «الأرز» has to meet «أرز» on the folded form */
      const want = brain.fold(q).replace(/^ال/, '');
      const shelf = ((await rpc('assist_catalog', { limit: 50 })).rows) || [];
      rows = shelf.filter((r) => brain.fold(r.name_ar).indexOf(want) !== -1);
    }
    await rpc('assist_msg_add', { thread, role: 'bot', text: 'نتيجة البحث', card: { type: 'list', rows } });
    if (!rows.length) return { ok: true, kind, thread, rows: [], summary_ar: 'مفيش منتج بالاسم ده في الكتالوج: ' + q };
    return {
      ok: true, kind, thread, rows,
      summary_ar: rows.map((r) => r.name_ar + ': ' + money(r.price) + (r.stock != null ? ' · المخزون ' + num(r.stock) : '')).join('\n')
    };
  }

  if (kind === 'price') {
    const parsed = brain.parsePrice(TEXT);
    if (!parsed.items.length) throw new Refusal('مفيش صنف وسعر واضحين. مثال: «خلي سعر الأرز 40».', parsed);
    const items = [];
    for (const it of parsed.items) {
      const hit = await resolveProduct(rpc, it.name);
      if (!hit) throw new Refusal('مفيش منتج بالاسم ده في الكتالوج: ' + it.name + '. لو اسمه مختلف اكتبه زي ما هو في الكتالوج.');
      items.push({ product_id: hit.id, price: it.price });
    }
    const res = await rpc('assist_price_apply', { idem: idemKey('price'), items });
    await rpc('assist_msg_add', { thread, role: 'bot', text: 'السعر اتغير', card: { type: 'result', ok: true, title: 'تغيير سعر', sub: res.changed.map((c) => c.name + ': ' + money(c.to)).join(' · ') } });
    return {
      ok: true, kind, thread, changed: res.changed,
      summary_ar: 'غيرت السعر: ' + res.changed.map((c) => c.name + ' من ' + money(c.from) + ' لـ ' + money(c.to)).join('، ')
    };
  }

  /* quote or invoice */
  const parsed = brain.parseDoc(TEXT, kind);
  if (!parsed.lines.length) throw new Refusal('مفيش أصناف في المستند. مثال: «فاتورة لأحمد محمود: أرز 2، زيت 1».', parsed);
  const lines = [];
  const unknown = [];
  for (const l of parsed.lines) {
    const hit = await resolveProduct(rpc, l.name);
    if (hit) lines.push({ product_id: hit.id, qty: l.qty, ...(l.price != null ? { price: l.price } : {}) });
    else {
      if (l.price == null) unknown.push(l.name);
      else lines.push({ description: l.name, qty: l.qty, price: l.price });
    }
  }
  if (unknown.length) {
    throw new Refusal('الأصناف دي مش في الكتالوج ومعاها سعرش: ' + unknown.join('، ') + '. اكتب السعر جنب كل صنف أو ضيفه للكتالوج الأول.');
  }
  const preview = await rpc('assist_doc_preview', { lines, discount: parsed.discount });
  if (!preview.ready) throw new Refusal('فيه سطر من غير سعر، مش هينفع أصدر المستند كده.');
  const draft = await rpc('assist_doc_apply', {
    idem: idemKey(kind), kind, customer: parsed.customer, lines, discount: parsed.discount
  });
  let issued = null;
  if (A.flags.issue) issued = await rpc('assist_doc_issue', { doc_id: draft.doc_id });

  const doc = {
    kind,
    id: draft.doc_id,
    number: issued ? issued.number : null,
    date: (issued && issued.doc && issued.doc.doc_date) || new Date().toISOString().slice(0, 10),
    customer: (parsed.customer && parsed.customer.name) || '',
    phone: (parsed.customer && parsed.customer.phone) || '',
    lines: draft.lines,
    totals: draft.totals
  };
  await rpc('assist_msg_add', {
    thread, role: 'bot', text: issued ? 'اتصدر ✓ رقم المستند ' + issued.number : 'دي مسودة، راجعها وبعدها أنشئها',
    card: { type: 'result', ok: true, title: (kind === 'quote' ? 'عرض سعر' : 'فاتورة') + (issued ? ' ' + issued.number : ' · مسودة'),
      sub: 'الإجمالي ' + money(draft.totals.total) + (doc.customer ? ' · ' + doc.customer : ''), doc }
  });

  let htmlPath = null;
  if (A.flags.html) {
    htmlPath = String(A.flags.html);
    fs.writeFileSync(htmlPath, print.page(doc, { name_ar: 'أونو للخدمات التكنولوجية', phone: '01505946321', address: 'فرشوط، قنا' }, {}), 'utf8');
  }

  const what = kind === 'quote' ? 'عرض سعر' : 'فاتورة';
  return {
    ok: true, kind, thread, request: TEXT, doc, html: htmlPath, warnings: parsed.warnings,
    summary_ar: (issued ? 'عملت ' + what + ' رقم ' + issued.number : 'جهزت ' + what + ' مسودة (' + draft.doc_id + ')') +
      (doc.customer ? ' لـ ' + doc.customer : '') + ' بإجمالي ' + money(draft.totals.total) +
      (doc.lines && doc.lines.length ? ' · ' + doc.lines.length + ' سطر' : '') +
      (issued ? '. المستند مطبوع وجاهز.' : '. راجعه وبعدها أأكده وأصدره.')
  };
}

/* The catalogue search is a plain LIKE, so «ارز» would miss «أرز»: ask with the
   whole name, then with its words, then fall back to the shelf, and compare on
   the brain's folded form (same folding the parser uses). */
async function resolveProduct(rpc, name) {
  const clean = String(name || '').trim();
  if (!clean) return null;
  const want = brain.fold(clean);
  let pool = ((await rpc('assist_catalog', { q: clean, limit: 12 })).rows) || [];
  if (!pool.length) {
    for (const tok of clean.split(/\s+/).filter((t) => t.length >= 2).slice(0, 3)) {
      pool = pool.concat((await rpc('assist_catalog', { q: tok, limit: 12 })).rows || []);
    }
  }
  if (!pool.length) pool = ((await rpc('assist_catalog', { limit: 50 })).rows) || [];
  const rows = Array.from(new Map(pool.map((r) => [r.id, r])).values());
  if (!rows.length) return null;
  const exact = rows.find((r) => brain.fold(r.name_ar) === want);
  if (exact) return exact;
  const near = rows.find((r) => {
    const n = brain.fold(r.name_ar);
    return n.startsWith(want) || want.startsWith(n) || n.indexOf(want) !== -1 || want.indexOf(n) !== -1;
  });
  if (near) return near;
  /* last resort: score the shelf on shared words. A tie is refused rather than
     guessed, because a price change on the wrong product is worse than a question. */
  const words = want.replace(/^ال/, '').split(/\s+/).filter((w) => w.length >= 3);
  let best = 0, hits = [];
  for (const r of rows) {
    const n = brain.fold(r.name_ar);
    let sc = 0;
    for (const w of words) if (n.indexOf(w.replace(/^ال/, '')) !== -1) sc += w.length;
    if (sc > best) { best = sc; hits = [r]; } else if (sc === best && sc > 0) hits.push(r);
  }
  if (!best) return null;
  if (hits.length > 1) {
    throw new Refusal('فيه أكتر من منتج بالاسم ده: ' + hits.slice(0, 4).map((r) => r.name_ar).join(' / ') + '. اكتب الاسم بالظبط زي ما هو في الكتالوج.');
  }
  return hits[0];
}

main().then((out) => {
  if (A.flags.json) process.stdout.write(JSON.stringify(out, null, 2) + '\n');
  else process.stdout.write((out.summary_ar || '') + '\n' + (out.ok ? '' : ''));
  process.exit(out.ok ? 0 : 2);
}).catch((e) => {
  const body = { ok: false, refusal: !!e.refusal, error: e.message, detail: e.detail || null };
  if (A.flags.json) process.stdout.write(JSON.stringify(body, null, 2) + '\n');
  else process.stdout.write(e.message + '\n');
  process.exit(2);
});
