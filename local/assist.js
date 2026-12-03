'use strict';
/* The admin sub-assistant's hands (port of nothing upstream yet: this is the local build's own module).

   The assistant is a worker: the manager types "ضيف منتج كابل HDMI 2 متر سعر 150 و20 قطعة" or
   "فاتورة لأحمد: أرز 2، زيت 1", the page shows a draft, and only the confirm button lands here.
   So this module does the writes and nothing else - no parsing, no chat text, no guessing:
   what arrives has already been shown to a person.

   Rules it keeps, the same ones the till keeps:
     - the server prices nothing on trust: a product line must carry a positive quantity and a
       price, and an invoice with a free-text line without a price is refused, not filled in;
     - every write is idempotent by the client's key, so a double tap or a retry after a cut
       returns the first result instead of adding a second product or invoice;
     - permissions are checked here, not in the page: products need store/inventory,
       a quote needs sales, an invoice needs pos_sell;
     - every write leaves one audit line, so the owner can see what the assistant did and undo
       it by hand (delete the product, cancel the document) without reading a chat log.
   An invoice is created as a draft. Issuing it - numbering it and moving stock - is a separate,
   explicit call, because that is the moment money and stock become real. */
module.exports = function install(deps) {
  const { db, r2, uuid, nn, num, raise, hasPerm, audit, COMPANY, tx, stockMove, issueDoc, shopDay } = deps;
  const R = {};
  const nowIso = () => new Date().toISOString();
  const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max || 200);
  const shortId = (p) => p + '-' + uuid().replace(/-/g, '').slice(0, 12);

  /* ------------------------------------------------------------- access */
  const canOpen = (ctx) => hasPerm(ctx, 'assistant.view') || hasPerm(ctx, 'core');
  const canProducts = (ctx) => hasPerm(ctx, 'store') || hasPerm(ctx, 'inventory.adjust_manual') || hasPerm(ctx, 'core');
  const canDoc = (ctx, kind) => kind === 'quote'
    ? (hasPerm(ctx, 'sales') || hasPerm(ctx, 'crm.view') || hasPerm(ctx, 'core'))
    : (hasPerm(ctx, 'pos_sell') || hasPerm(ctx, 'sales') || hasPerm(ctx, 'core'));
  function need(ok, msg) { if (!ok) raise(msg); }

  /* a repeated key must return the first answer, not write a second row */
  function replay(idem) {
    if (!idem) return null;
    const w = db.prepare('select result from assist_writes where idem=?').get(idem);
    if (!w) return null;
    let r = null;
    try { r = JSON.parse(w.result); } catch (e) { r = {}; }
    return Object.assign({}, r || {}, { replay: true });
  }
  function remember(idem, kind, result) {
    if (!idem) return;
    db.prepare('insert or replace into assist_writes(idem,user_id,kind,result,created_at) values(?,?,?,?,?)')
      .run(idem, null, kind, JSON.stringify(result), nowIso());
  }

  /* ---------------------------------------------------------- conversations
     The thread is what makes it feel like one worker with a memory rather than
     a form: the manager comes back and the drafts he abandoned are still there. */
  R.assist_thread_create = (ctx, p) => tx(() => {
    need(canOpen(ctx), 'ليس لديك صلاحية استخدام المساعد');
    const id = shortId('thr');
    db.prepare('insert into assist_threads(id,user_id,title,created_at,updated_at) values(?,?,?,?,?)')
      .run(id, ctx.uid, str(p && p.title, 120) || 'محادثة جديدة', nowIso(), nowIso());
    return { id, title: str(p && p.title, 120) || 'محادثة جديدة' };
  });

  R.assist_threads = (ctx) => {
    need(canOpen(ctx), 'ليس لديك صلاحية استخدام المساعد');
    return db.prepare(`select t.id, t.title, t.created_at, t.updated_at,
        (select text from assist_msgs m where m.thread_id=t.id order by m.created_at desc limit 1) last_text,
        (select count(*) from assist_msgs m where m.thread_id=t.id) msgs
      from assist_threads t where t.user_id=? order by t.updated_at desc limit 30`).all(ctx.uid);
  };

  R.assist_msgs = (ctx, p) => {
    need(canOpen(ctx), 'ليس لديك صلاحية استخدام المساعد');
    const id = nn(p && p.thread);
    need(!!id, 'المحادثة غير محددة');
    const own = db.prepare('select 1 from assist_threads where id=? and user_id=?').get(id, ctx.uid);
    need(!!own, 'المحادثة مش بتاعتك');
    return db.prepare('select id, role, text, card, created_at from assist_msgs where thread_id=? order by created_at asc, rowid asc limit 500').all(id)
      .map((m) => {
        let card = null;
        try { card = m.card ? JSON.parse(m.card) : null; } catch (e) { card = null; }
        return { id: m.id, role: m.role, text: m.text, card, created_at: m.created_at };
      });
  };

  R.assist_msg_add = (ctx, p) => tx(() => {
    need(canOpen(ctx), 'ليس لديك صلاحية استخدام المساعد');
    const thread = nn(p && p.thread);
    need(!!thread, 'المحادثة غير محددة');
    need(!!db.prepare('select 1 from assist_threads where id=? and user_id=?').get(thread, ctx.uid), 'المحادثة مش بتاعتك');
    const role = (p && p.role) === 'user' ? 'user' : 'bot';
    const text = str(p && p.text, 4000);
    let card = null;
    if (p && p.card) {
      const j = JSON.stringify(p.card);
      need(j.length <= 40000, 'البيانات كبيرة');
      card = j;
    }
    const id = shortId('msg');
    db.prepare('insert into assist_msgs(id,thread_id,role,text,card,created_at) values(?,?,?,?,?,?)')
      .run(id, thread, role, text, card, nowIso());
    db.prepare('update assist_threads set updated_at=? where id=?').run(nowIso(), thread);
    /* a thread is named after its first request, so the list reads like work, not like "chat 7" */
    if (role === 'user') {
      const t = db.prepare('select title from assist_threads where id=?').get(thread);
      if (t && (!t.title || t.title === 'محادثة جديدة')) db.prepare('update assist_threads set title=? where id=?').run(text.slice(0, 80) || 'محادثة', thread);
    }
    return { id, ok: true };
  });

  /* a draft card changes state (confirmed, cancelled) and the thread has to remember it:
     otherwise a reload shows a confirmed card as still waiting and invites a second confirm */
  R.assist_msg_patch = (ctx, p) => tx(() => {
    need(canOpen(ctx), 'ليس لديك صلاحية استخدام المساعد');
    const id = nn(p && p.id);
    need(!!id, 'الرسالة غير محددة');
    const row = db.prepare('select m.id, m.thread_id, t.user_id from assist_msgs m join assist_threads t on t.id=m.thread_id where m.id=?').get(id);
    need(!!row && row.user_id === ctx.uid, 'الرسالة مش بتاعتك');
    let card = null;
    if (p && p.card) { const j = JSON.stringify(p.card); need(j.length <= 40000, 'البيانات كبيرة'); card = j; }
    db.prepare('update assist_msgs set card=? where id=?').run(card, id);
    return { ok: true };
  });

  /* ---------------------------------------------------------------- lookup
     The page asks this before showing a draft, so the card can say "موجود في
     الكتالوج بـ38" instead of inventing a line. */
  R.assist_catalog = (ctx, p) => {
    need(canOpen(ctx), 'ليس لديك صلاحية استخدام المساعد');
    const q = str(p && p.q, 80).replace(/[%_]/g, ' ');
    const limit = Math.min(Math.max(Number((p && p.limit) || 8), 1), 30);
    const rows = q
      ? db.prepare(`select p.id, p.name_ar, p.name_en, p.price, p.barcode, p.category_id, p.active,
            coalesce((select sum(qty) from core_stock_levels s where s.product_id=p.id),0) stock,
            coalesce(i.cost,0) cost, coalesce(i.sold_by,'unit') sold_by
          from products p left join core_item_settings i on i.product_id=p.id
          where p.name_ar like ? or p.name_en like ? or p.barcode = ? or p.id = ?
          order by case when p.name_ar = ? then 0 else 1 end, p.name_ar limit ?`)
        .all('%' + q + '%', '%' + q + '%', q, q, q, limit)
      : db.prepare(`select p.id, p.name_ar, p.name_en, p.price, p.barcode, p.category_id, p.active,
            coalesce((select sum(qty) from core_stock_levels s where s.product_id=p.id),0) stock,
            coalesce(i.cost,0) cost, coalesce(i.sold_by,'unit') sold_by
          from products p left join core_item_settings i on i.product_id=p.id
          where p.active=1 order by p.name_ar limit ?`).all(limit);
    return { q, rows: rows.map((r) => Object.assign(r, { price: Number(r.price) || 0, stock: Math.round(Number(r.stock) * 1000) / 1000 })) };
  };

  R.assist_customer_find = (ctx, p) => {
    need(canOpen(ctx), 'ليس لديك صلاحية استخدام المساعد');
    const q = str(p && p.q, 80).replace(/[%_]/g, ' ');
    if (!q) return { rows: [] };
    const rows = db.prepare(`select id, name, phone, kind, balance from core_partners
      where active=1 and (name like ? or phone = ?) order by case when name = ? then 0 else 1 end, name limit 8`)
      .all('%' + q + '%', q, q);
    return { rows };
  };

  /* --------------------------------------------------------------- products
     One product = the catalogue row the store and the till both read, its
     settings row (cost, unit), and - when a quantity was given - an opening
     movement in the ledger, so stock is never a number typed over the top. */
  const UNIT_OK = { unit: 'unit', weight: 'weight', length: 'length', volume: 'volume' };
  const defaultWarehouse = () => (db.prepare("select id from core_branches where kind='warehouse' and active=1 order by name_ar limit 1").get() || {}).id;

  function categoryFor(name) {
    const nm = str(name, 60);
    if (!nm) return null;
    const hit = db.prepare('select id from categories where name_ar=? or name_en=? limit 1').get(nm, nm);
    if (hit) return hit.id;
    const id = shortId('cat');
    const sort = (db.prepare('select coalesce(max(sort),0) v from categories').get() || {}).v + 1;
    db.prepare('insert into categories(id,name_ar,name_en,sort) values(?,?,?,?)').run(id, nm, nm, sort);
    return id;
  }

  R.assist_products_apply = (ctx, p) => tx(() => {
    need(canOpen(ctx), 'ليس لديك صلاحية استخدام المساعد');
    need(canProducts(ctx), 'ليس لديك صلاحية إضافة منتجات');
    const idem = nn(p && p.idem);
    const rep = replay(idem);
    if (rep) return rep;
    const items = Array.isArray(p && p.items) ? p.items : [];
    need(items.length > 0 && items.length <= 50, 'مفيش منتجات للإضافة (الحد 50 في المرة)');
    const wh = defaultWarehouse();
    need(!!wh, 'مفيش مخزن مفعّل');
    const created = [];
    for (const it of items) {
      const name = str(it && (it.name || it.name_ar), 120);
      need(name.length >= 2, 'اسم المنتج قصير');
      const price = Number(it && it.price);
      need(isFinite(price) && price >= 0, 'سعر «' + name + '» غير صحيح');
      const qty = it && it.qty != null && it.qty !== '' ? Number(it.qty) : 0;
      need(isFinite(qty) && qty >= 0 && qty <= 1000000, 'كمية «' + name + '» غير صحيحة');
      const cost = it && it.cost != null && it.cost !== '' ? Number(it.cost) : null;
      need(cost == null || (isFinite(cost) && cost >= 0), 'تكلفة «' + name + '» غير صحيحة');
      const barcode = str(it && it.barcode, 20);
      if (barcode) {
        need(/^\d{6,14}$/.test(barcode), 'الباركود لازم أرقام من 6 إلى 14');
        need(!db.prepare('select 1 from products where barcode=?').get(barcode), 'الباركود مستخدم لمنتج تاني');
      }
      /* the same product added twice in one go is a mistake, not two rows */
      const dup = db.prepare('select id from products where name_ar=? and active=1').get(name);
      need(!dup, '«' + name + '» موجود بالفعل في الكتالوج');
      const id = shortId('p');
      const catId = categoryFor(it && it.category);
      const soldBy = UNIT_OK[String((it && it.unit) || 'unit')] || 'unit';
      const active = it && it.active === false ? 0 : 1;
      db.prepare('insert into products(id,name_ar,name_en,price,barcode,scale_code,category_id,image,is_demo,active) values(?,?,?,?,?,?,?,?,?,?)')
        .run(id, name, str(it && it.name_en, 120) || name, r2(price), barcode || null, null, catId, null, 0, active);
      db.prepare(`insert into core_item_settings(product_id,sold_by,unit_code,qty_step,sku,min_qty,cost,vat_rate,allow_negative,updated_at)
        values(?,?,?,?,?,?,?,?,?,?)`)
        .run(id, soldBy, soldBy === 'weight' ? 'kg' : soldBy === 'volume' ? 'L' : 'pc',
          soldBy === 'unit' ? 1 : 0.25, null, 0, cost == null ? 0 : r2(cost), 0, 0, nowIso());
      if (qty > 0) stockMove(id, wh, 'opening', qty, null, 'رصيد افتتاحي من المساعد', ctx.uid,
        { unit_cost: cost == null ? 0 : cost, source_type: 'assist_opening', move_date: shopDay() });
      audit(ctx, 'assist.product_add', 'product', id, { name, price: r2(price), qty, cost, category: it && it.category || null, active: !!active, via: 'assistant' });
      created.push({ id, name, price: r2(price), qty, active: !!active, category_id: catId, sold_by: soldBy });
    }
    const out = { created, count: created.length, warehouse_id: wh };
    remember(idem, 'products', out);
    return out;
  });

  R.assist_price_apply = (ctx, p) => tx(() => {
    need(canOpen(ctx), 'ليس لديك صلاحية استخدام المساعد');
    need(canProducts(ctx), 'ليس لديك صلاحية تعديل الأسعار');
    const idem = nn(p && p.idem);
    const rep = replay(idem);
    if (rep) return rep;
    const items = Array.isArray(p && p.items) ? p.items : [];
    need(items.length > 0 && items.length <= 100, 'مفيش أسعار للتعديل');
    const changed = [];
    for (const it of items) {
      const id = nn(it && it.product_id);
      const price = Number(it && it.price);
      need(!!id, 'منتج غير محدد');
      need(isFinite(price) && price >= 0, 'السعر غير صحيح');
      const row = db.prepare('select id, name_ar, price from products where id=?').get(id);
      need(!!row, 'المنتج مش موجود');
      db.prepare('update products set price=? where id=?').run(r2(price), id);
      audit(ctx, 'assist.price_set', 'product', id, { name: row.name_ar, from: Number(row.price), to: r2(price), via: 'assistant' });
      changed.push({ product_id: id, name: row.name_ar, from: Number(row.price), to: r2(price) });
    }
    const out = { changed, count: changed.length };
    remember(idem, 'prices', out);
    return out;
  });

  /* ------------------------------------------------------------------ docs
     Totals are computed here with the same rule core_issue_doc uses, so the
     number on the draft card is the number the invoice will carry - and it is
     recomputed again at issue time, never carried over. */
  function totalsFor(lines, discount, vatMode) {
    const t = db.prepare('select * from core_tax_settings where id=1').get() || {};
    const rate = t.vat_rate != null ? t.vat_rate : 14;
    const sub = r2(lines.reduce((s, l) => s + Number(l.qty) * Number(l.unit_price), 0));
    need(discount <= sub, 'الخصم أكبر من الإجمالي');
    let tax = 0;
    for (const l of lines) {
      const mode = (l.vat_mode && l.vat_mode !== 'inherit') ? l.vat_mode
        : (vatMode && vatMode !== 'inherit') ? vatMode : (t.vat_enabled ? 'on' : 'off');
      const lr = mode === 'on' ? rate : 0;
      const share = sub === 0 ? 0 : discount * (l.qty * l.unit_price) / sub;
      const base = l.qty * l.unit_price - share;
      tax += t.prices_include_vat ? base - base / (1 + lr / 100) : base * lr / 100;
    }
    const total = r2(t.prices_include_vat ? sub - discount : sub - discount + tax);
    return { subtotal: sub, tax: r2(tax), total, discount: r2(discount), vat_included: !!t.prices_include_vat };
  }

  function partnerFor(cust) {
    const name = str(cust && cust.name, 120);
    const phone = str(cust && cust.phone, 20);
    if (cust && cust.partner_id) {
      const ex = db.prepare('select id, name from core_partners where id=?').get(cust.partner_id);
      if (ex) return ex.id;
    }
    if (!name) return null;
    const ex = db.prepare('select id from core_partners where name=? limit 1').get(name);
    if (ex) return ex.id;
    if (phone) {
      const byPhone = db.prepare('select id from core_partners where phone=? limit 1').get(phone);
      if (byPhone) return byPhone.id;
    }
    const id = shortId('c');
    db.prepare('insert into core_partners(id,kind,name,phone,credit_limit,balance,active) values(?,?,?,?,?,?,?)')
      .run(id, 'customer', name, phone || null, 0, 0, 1);
    return id;
  }

  /* the draft card shows the same totals the invoice will carry. Read-only: nothing is written
     until the manager confirms, but the number he is confirming is the server's, not the page's. */
  R.assist_doc_preview = (ctx, p) => {
    need(canOpen(ctx), 'ليس لديك صلاحية استخدام المساعد');
    const raw = Array.isArray(p && p.lines) ? p.lines : [];
    const lines = [];
    for (const l of raw) {
      const qty = Number(l && l.qty);
      if (!(isFinite(qty) && qty > 0)) continue;
      let price = l && l.price != null && l.price !== '' ? Number(l.price) : null;
      let pid = nn(l && l.product_id);
      let desc = str(l && (l.description || l.name), 200);
      if (pid) {
        const prod = db.prepare('select name_ar, price from products where id=?').get(pid);
        if (prod) { if (price == null) price = Number(prod.price); if (!desc) desc = prod.name_ar; }
      }
      lines.push({ product_id: pid, description: desc, qty, unit_price: price == null ? 0 : r2(price), priced: price != null });
    }
    if (!lines.length) return { lines: [], totals: { subtotal: 0, tax: 0, total: 0, discount: 0 }, ready: false };
    const sub = r2(lines.reduce((s2, l) => s2 + l.qty * l.unit_price, 0));
    const d = (p && p.discount) || 0;
    let discount = 0;
    if (typeof d === 'object' && d) discount = d.type === 'percent' ? r2(sub * (Number(d.value) || 0) / 100) : r2(Number(d.value) || 0);
    else discount = r2(Number(d) || 0);
    if (discount > sub) discount = sub;
    const t = totalsFor(lines.map((l) => ({ qty: l.qty, unit_price: l.unit_price, vat_mode: 'inherit' })), discount, 'inherit');
    return { lines, totals: t, ready: lines.every((l) => l.priced) };
  };

  R.assist_doc_apply = (ctx, p) => tx(() => {
    const kind = (p && p.kind) === 'quote' ? 'quote' : 'invoice';
    need(canOpen(ctx), 'ليس لديك صلاحية استخدام المساعد');
    need(canDoc(ctx, kind), kind === 'quote' ? 'ليس لديك صلاحية عمل عروض أسعار' : 'ليس لديك صلاحية عمل فواتير');
    const idem = nn(p && p.idem);
    const rep = replay(idem);
    if (rep) return rep;
    const raw = Array.isArray(p && p.lines) ? p.lines : [];
    need(raw.length > 0 && raw.length <= 100, 'مفيش أصناف في المستند');
    const lines = [];
    for (const l of raw) {
      const qty = Number(l && l.qty);
      need(isFinite(qty) && qty > 0, 'الكمية غير صحيحة');
      let price = l && l.price != null && l.price !== '' ? Number(l.price) : null;
      let desc = str(l && (l.description || l.name), 200);
      let pid = nn(l && l.product_id);
      let vat = 'inherit';
      if (pid) {
        const prod = db.prepare('select id, name_ar, price from products where id=?').get(pid);
        need(!!prod, 'منتج غير موجود');
        if (price == null) price = Number(prod.price);
        if (!desc) desc = prod.name_ar;
        vat = 'inherit';
      }
      need(desc.length > 0, 'سطر من غير وصف');
      /* a free line has no catalogue price to fall back on: refuse instead of inventing 0 */
      need(price != null && isFinite(price) && price >= 0, 'سعر «' + desc + '» مطلوب');
      lines.push({ product_id: pid, warehouse_id: pid ? defaultWarehouse() : null, description: desc, qty, unit_price: r2(price), vat_mode: vat });
    }
    const sub = r2(lines.reduce((s, l) => s + l.qty * l.unit_price, 0));
    let discount = 0;
    const d = (p && p.discount) || 0;
    if (typeof d === 'object' && d) {
      if (d.type === 'percent') discount = r2(sub * (Number(d.value) || 0) / 100);
      else discount = r2(Number(d.value) || 0);
    } else discount = r2(Number(d) || 0);
    need(discount >= 0, 'الخصم غير صحيح');
    const vatMode = ['inherit', 'on', 'off'].includes(p && p.vat_mode) ? p.vat_mode : 'inherit';
    const t = totalsFor(lines, discount, vatMode);
    const pid = partnerFor(p && p.customer);
    const docId = shortId('doc');
    db.prepare(`insert into core_sales_docs(id,kind,number,partner_id,customer_name,customer_phone,status,doc_date,vat_mode,
        discount,notes,subtotal,tax,total,is_official,created_at,paid_total,change_due,returned_total,reprint_count,device_id,idem_key,company_id)
      values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(docId, kind, null, pid, str(p && p.customer && p.customer.name, 120) || null, str(p && p.customer && p.customer.phone, 20) || null,
        'draft', shopDay(), vatMode, discount, str(p && p.note, 300) || null, t.subtotal, t.tax, t.total, 0, nowIso(), 0, 0, 0, 0, 'assist', idem, COMPANY);
    let sort = 0;
    for (const l of lines) {
      db.prepare('insert into core_sales_lines(id,doc_id,product_id,warehouse_id,description,qty,unit_price,vat_mode,sort) values(?,?,?,?,?,?,?,?,?)')
        .run(shortId('ln'), docId, l.product_id, l.warehouse_id, l.description, l.qty, l.unit_price, l.vat_mode, sort++);
    }
    audit(ctx, 'assist.doc_draft', kind, docId, { lines: lines.length, total: t.total, customer: str(p && p.customer && p.customer.name, 120) || null, via: 'assistant' });
    const out = { doc_id: docId, kind, number: null, status: 'draft', partner_id: pid, totals: t, lines: lines.map((l) => ({ description: l.description, qty: l.qty, unit_price: l.unit_price, product_id: l.product_id })) };
    remember(idem, 'doc_' + kind, out);
    return out;
  });

  R.assist_doc_issue = (ctx, p) => tx(() => {
    const docId = nn(p && p.doc_id);
    need(!!docId, 'المستند غير محدد');
    const d = db.prepare('select * from core_sales_docs where id=?').get(docId);
    need(!!d, 'المستند مش موجود');
    need(canOpen(ctx), 'ليس لديك صلاحية استخدام المساعد');
    need(canDoc(ctx, d.kind), d.kind === 'quote' ? 'ليس لديك صلاحية إصدار عروض أسعار' : 'ليس لديك صلاحية إصدار فواتير');
    const r = issueDoc(docId, ctx);
    const row = db.prepare('select id, kind, number, status, subtotal, tax, total, discount, customer_name, doc_date from core_sales_docs where id=?').get(docId);
    audit(ctx, 'assist.doc_issue', d.kind, docId, { number: row.number, total: Number(row.total), via: 'assistant' });
    return { doc: row, number: r.num, total: Number(row.total) };
  });

  /* the side rail: what this assistant has done, newest first, from the audit
     trail the whole system already trusts */
  R.assist_actions = (ctx, p) => {
    need(canOpen(ctx), 'ليس لديك صلاحية استخدام المساعد');
    const limit = Math.min(Math.max(Number((p && p.limit) || 12), 1), 50);
    return db.prepare(`select id, actor, actor_role, action, target_type, target_ref, details, created_at
      from audit_log where action like 'assist.%' order by id desc limit ?`).all(limit).map((r) => {
      let det = {};
      try { det = JSON.parse(r.details || '{}'); } catch (e) { det = {}; }
      return { id: r.id, action: r.action, target_type: r.target_type, target_ref: r.target_ref, details: det, at: r.created_at };
    });
  };

  return { R };
};
