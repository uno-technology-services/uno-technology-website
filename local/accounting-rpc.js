'use strict';
/* Purchasing, suppliers and treasury RPCs (ports of 0105/0106) for the local backend. */
module.exports = function install(a, acc) {
  const { db, r2, uuid, nn, num, raise, hasPerm, audit, tx, asDay } = a;
  const { r4, today, all, one, run, accPostEntry } = acc;
  const R = {};
  const okView = (c) => hasPerm(c, 'purchases.view') || hasPerm(c, 'core');
  const treBalance = (id) => {
    const t = one('select opening from core_treasuries where id=?', id);
    const s = one('select coalesce(sum(amount),0) v from core_treasury_moves where treasury_id=?', id);
    return r2((t ? t.opening : 0) + (s ? s.v : 0));
  };
  function trePost(tid, amt, kind, party, doc, no, note, ref, date, uid) {
    const b = r2(treBalance(tid) + amt);
    run(`insert into core_treasury_moves(id,seq,treasury_id,kind,amount,party,doc,no,note,client_ref,move_date,balance_after,created_by)
      values(?,?,?,?,?,?,?,?,?,?,?,?,?)`, uuid(), a.nextSeq('core_tmove_seq'), tid, kind, r2(amt),
      nn(party) ? String(party).slice(0, 120) : null, nn(doc) ? String(doc).slice(0, 60) : null, nn(no), nn(note) ? String(note).slice(0, 300) : null,
      nn(ref), date || today(), b, uid || null);
    return b;
  }
  const purRow = (d) => ({
    id: d.id, no: d.number, date: d.bill_date, supplier_id: d.supplier_id, warehouse_id: d.warehouse_id,
    status: d.status, paper_no: d.paper_no, total: r2(d.total), vat: r2(d.vat), paid: r2(d.paid),
    remaining: r2(Math.max(d.total - d.paid, 0)), received_value: r2(d.received_value), expected_date: d.expected_date,
    discount: r2(d.discount), note: d.note,
    late_days: ['awaiting_receipt', 'partially_received'].includes(d.status) && d.expected_date && d.expected_date < today()
      ? Math.round((new Date(today()) - new Date(d.expected_date)) / 86400000) : null,
  });
  const effCost = (c, d) => r4((Number(c) || 0) * (1 - (Number(d) || 0) / 100));

  R.erp_purchase_create = (ctx, p) => tx(() => {
    if (!(hasPerm(ctx, 'purchases.create') || hasPerm(ctx, 'core'))) raise('ليس لديك صلاحية إنشاء فاتورة شراء');
    const pl = p.payload || {}, ref = nn(p.client_ref);
    if (ref) {
      const d = one('select * from core_purchases where client_ref=?', ref);
      if (d) return { ok: true, replay: true, invoice: d.id, no: d.number };
    }
    const sup = one('select * from core_suppliers where id=? and active=1', nn(pl.supplier_id));
    if (!sup) raise('SUPPLIER: المورد غير موجود');
    const wh = one('select * from core_branches where id=? and kind=? and active=1', nn(pl.warehouse_id), 'warehouse');
    if (!wh) raise('WAREHOUSE: المخزن غير موجود');
    if (!Array.isArray(pl.lines) || !pl.lines.length) raise('EMPTY: أضف صنفًا واحدًا على الأقل');
    const disc = num(pl.discount) || 0;
    if (disc < 0) raise('AMOUNT: الخصم غير صحيح');
    const date = asDay(pl.date, 'تاريخ الفاتورة') || today();
    let sub = 0, vat = 0;
    for (const ln of pl.lines) {
      if (!(num(ln.qty) > 0) || !(num(ln.unit_cost) >= 0) || !Number.isFinite(num(ln.qty)) || !Number.isFinite(num(ln.unit_cost)) || num(ln.qty) > 1e7 || num(ln.unit_cost) > 1e9) raise('QTY: كمية أو سعر غير صحيح');
      if (nn(ln.product_id) && !one('select 1 v from products where id=?', nn(ln.product_id))) raise('ITEM: صنف غير موجود');
      const net = (num(ln.qty) || 0) * effCost(ln.unit_cost, ln.discount_pct);
      sub += net;
      const st = nn(ln.product_id) ? (one('select vat_rate from core_item_settings where product_id=?', nn(ln.product_id)) || {}) : {};
      vat += net * (st.vat_rate || 0) / 100;
    }
    if (disc > sub) raise('AMOUNT: الخصم أكبر من الإجمالي');
    if (sub > 0) vat = r2(vat * (1 - disc / sub));
    const no = a.nextDocNumber ? a.nextDocNumber('PUR-', 'core_pur_seq', 'core_purchases')
      : 'PUR-' + String(a.nextSeq('core_pur_seq')).padStart(5, '0');
    const post = pl.post === true || pl.post === 'true';
    const terms = sup.terms_days || 0;
    const due = new Date(new Date(date).getTime() + terms * 86400000).toISOString().slice(0, 10);
    const id = uuid();
    run(`insert into core_purchases(id,number,supplier_id,warehouse_id,bill_date,due_date,expected_date,status,total,vat,discount,paper_no,note,client_ref,created_by)
      values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, no, sup.id, wh.id, date, due, due, post ? 'awaiting_receipt' : 'draft',
      r2(sub - disc + vat), vat, disc, nn(pl.paper_no) ? String(pl.paper_no).slice(0, 40) : null,
      nn(pl.notes) ? String(pl.notes).slice(0, 300) : null, ref, ctx.uid);
    for (const ln of pl.lines) {
      const prod = nn(ln.product_id) ? one('select name_ar from products where id=?', nn(ln.product_id)) : null;
      run(`insert into core_purchase_lines(id,purchase_id,product_id,description,qty,cost,discount_pct,line_note)
        values(?,?,?,?,?,?,?,?)`, uuid(), id, nn(ln.product_id), (prod && prod.name_ar) || String(ln.description || 'صنف').slice(0, 200),
        num(ln.qty), num(ln.unit_cost), num(ln.discount_pct) || 0, nn(ln.note) ? String(ln.note).slice(0, 200) : null);
    }
    audit(ctx, 'erp_purchase_create', 'purchase', no, { post, total: r2(sub - disc + vat) });
    return { ok: true, invoice: id, no };
  });

  R.erp_purchase_receive = (ctx, p) => tx(() => {
    if (!(hasPerm(ctx, 'purchases.receive') || hasPerm(ctx, 'core'))) raise('ليس لديك صلاحية الاستلام');
    const d = one('select * from core_purchases where id=?', nn(p.id));
    if (!d) raise('ITEM: الفاتورة غير موجودة');
    const ref = nn(p.client_ref);
    if (ref && one("select 1 v from core_stock_moves where client_ref like ?", ref + '-%')) return { ok: true, replay: true, status: d.status, received_now: 0 };
    if (!['awaiting_receipt', 'partially_received'].includes(d.status)) raise('STATE: الفاتورة في حالة لا تسمح بالاستلام');
    let nowQty = 0, val = 0;
    for (const ln of (Array.isArray(p.lines) ? p.lines : [])) {
      const q = num(ln.received_qty);
      if (!(q > 0)) continue;
      const l = one('select * from core_purchase_lines where id=? and purchase_id=?', nn(ln.line_id), d.id);
      if (!l) raise('ITEM: سطر غير تابع للفاتورة');
      if (l.received_qty + q > l.qty + 0.0001) raise('OVER_RECEIVE: الكمية المستلمة أكبر من المطلوب (المتبقي ' + r4(l.qty - l.received_qty) + ')');
      if (l.product_id) {
        a.stockMove(l.product_id, d.warehouse_id, 'purchase', q, d.number, 'استلام ' + d.number, ctx.uid,
          { unit_cost: effCost(l.cost, l.discount_pct), source_type: 'purchase', source_id: d.id, doc: d.number,
            client_ref: ref ? ref + '-' + l.id : null, move_date: today() });
      }
      run('update core_purchase_lines set received_qty=received_qty+? where id=?', q, l.id);
      nowQty += q; val += q * effCost(l.cost, l.discount_pct);
    }
    if (!nowQty) raise('QTY: لا توجد كميات مستلمة');
    const open = one('select count(*) n from core_purchase_lines where purchase_id=? and received_qty<qty-0.0001', d.id).n;
    const st = open === 0 ? 'received' : 'partially_received';
    run('update core_purchases set status=?, received_value=received_value+? where id=?', st, r2(val), d.id);
    audit(ctx, 'erp_purchase_receive', 'purchase', d.number, { qty: nowQty, status: st });
    acc.hookPurchaseReceipt(d.id, r2(val));
    return { ok: true, status: st, received_now: r4(nowQty) };
  });

  R.erp_purchase_approve = (ctx, p) => tx(() => {
    if (!(hasPerm(ctx, 'purchases.approve_financial') || hasPerm(ctx, 'core'))) raise('ليس لديك صلاحية الاعتماد المالي');
    const d = one('select * from core_purchases where id=?', nn(p.id));
    if (!d) raise('ITEM: الفاتورة غير موجودة');
    if (!['received', 'partially_received'].includes(d.status)) raise('STATE: لا يمكن اعتماد فاتورة غير مستلمة');
    const partial = d.status === 'partially_received';
    const total = partial
      ? r2(d.received_value + (d.total - d.vat > 0 ? d.vat * d.received_value / (d.total - d.vat) : 0))
      : d.total;
    run("update core_purchases set status='approved', approved_by=?, approved_at=?, total=? where id=?", ctx.uid, new Date().toISOString(), total, d.id);
    audit(ctx, 'erp_purchase_approve', 'purchase', d.number, {});
    acc.hookPurchaseApprove(d.id, partial);
    return { ok: true, status: 'approved' };
  });

  R.erp_purchase_pay = (ctx, p) => tx(() => {
    if (!((hasPerm(ctx, 'purchases.pay') && hasPerm(ctx, 'treasury.pay')) || hasPerm(ctx, 'core'))) raise('ليس لديك صلاحية الدفع');
    const amt = num(p.amount), tid = nn(p.treasury_id), ref = nn(p.client_ref);
    if (ref) {
      const ex = one('select * from core_supplier_payments where client_ref=?', ref);
      if (ex) { const d0 = one('select * from core_purchases where id=?', nn(p.id)) || {}; return { ok: true, replay: true, status: d0.status, paid: r2(d0.paid) }; }
    }
    const d = one('select * from core_purchases where id=?', nn(p.id));
    if (!d) raise('ITEM: الفاتورة غير موجودة');
    if (!['approved', 'partially_paid'].includes(d.status)) raise('STATE: الدفع بعد الاعتماد المالي فقط');
    if (!(amt > 0)) raise('AMOUNT: المبلغ يجب أن يكون أكبر من صفر');
    if (amt > d.total - d.paid + 0.001) raise('OVERPAY: المبلغ أكبر من المتبقي (' + r2(d.total - d.paid) + ')');
    const tre = one('select * from core_treasuries where id=? and active=1', tid);
    if (!tre) raise('TREASURY: الخزنة غير موجودة');
    const bal = treBalance(tid);
    if (bal < amt) raise('TREASURY: رصيد الخزنة (' + r2(bal) + ') لا يكفي');
    const pid = uuid();
    const date = asDay(p.date, 'تاريخ الدفع') || today();
    run(`insert into core_supplier_payments(id,purchase_id,amount,method,paid_at,ref,treasury_id,client_ref,created_by)
      values(?,?,?,?,?,?,?,?,?)`, pid, d.id, r2(amt), nn(p.method) || 'cash', date, d.number, tid, ref, ctx.uid);
    const sup = one('select name from core_suppliers where id=?', d.supplier_id) || {};
    const vno = 'PV-' + String(a.nextSeq('core_vch_seq')).padStart(5, '0');
    trePost(tid, -amt, 'supplier_payment', sup.name, d.number, vno, 'دفع لفاتورة ' + d.number, null, date, ctx.uid);
    const paid = r2(d.paid + amt);
    const st = paid >= d.total - 0.001 ? 'paid' : 'partially_paid';
    run('update core_purchases set paid=?, status=? where id=?', paid, st, d.id);
    audit(ctx, 'erp_purchase_pay', 'purchase', d.number, { amount: r2(amt), treasury: tid });
    acc.hookSupplierPayment(pid);
    return { ok: true, status: st, paid };
  });

  R.erp_purchase_list = (ctx, p) => {
    if (!okView(ctx)) raise('ليس لديك صلاحية');
    const st = nn(p.status) || 'all', sup = nn(p.supplier_id), from = asDay(p.from, 'من تاريخ'), to = asDay(p.to, 'إلى تاريخ');
    const q = String(nn(p.q) || '').trim().toLowerCase().slice(0, 60);
    let rows = all('select * from core_purchases order by bill_date desc, number desc');
    if (sup) rows = rows.filter((d) => d.supplier_id === sup);
    if (from) rows = rows.filter((d) => d.bill_date >= from);
    if (to) rows = rows.filter((d) => d.bill_date <= to);
    if (q) rows = rows.filter((d) => {
      const s = one('select name from core_suppliers where id=?', d.supplier_id) || {};
      return [d.number, d.paper_no, s.name].filter(Boolean).join(' ').toLowerCase().includes(q);
    });
    const counts = { all: rows.length,
      awaiting: rows.filter((d) => ['awaiting_receipt', 'partially_received'].includes(d.status)).length,
      /* only a fully received invoice is waiting for financial approval. A partially received one is still
         waiting for goods, so it belongs in that tab alone - counting it in both made one invoice look like
         two pieces of work, and the approval button refuses it anyway ("لا يمكن اعتماد فاتورة غير مستلمة"). */
      approval: rows.filter((d) => d.status === 'received').length,
      /* approved and part-paid invoices are money we still owe, so they get their own tab. Without it a bill
         that was approved and partly settled fell out of every tab and showed up only under "all". */
      settling: rows.filter((d) => ['approved', 'partially_paid'].includes(d.status)).length,
      paid: rows.filter((d) => d.status === 'paid').length,
      draft: rows.filter((d) => d.status === 'draft').length,
      cancelled: rows.filter((d) => d.status === 'cancelled').length };
    const f = rows.filter((d) => st === 'all' || (st === 'awaiting' && ['awaiting_receipt', 'partially_received'].includes(d.status))
      || (st === 'approval' && d.status === 'received')
      || (st === 'settling' && ['approved', 'partially_paid'].includes(d.status)) || d.status === st);
    return { rows: f.map(purRow), counts,
      totals: { total: r2(f.filter((d) => d.status !== 'cancelled').reduce((s, d) => s + d.total, 0)),
        paid: r2(f.filter((d) => d.status !== 'cancelled').reduce((s, d) => s + d.paid, 0)),
        remaining: r2(f.filter((d) => ['approved', 'partially_paid'].includes(d.status)).reduce((s, d) => s + Math.max(d.total - d.paid, 0), 0)) },
      awaiting_receipt_count: counts.awaiting, awaiting_approval_count: counts.approval };
  };

  R.erp_purchase_get = (ctx, p) => {
    if (!okView(ctx)) raise('ليس لديك صلاحية');
    const d = one('select * from core_purchases where id=?', nn(p.id));
    if (!d) raise('ITEM: الفاتورة غير موجودة');
    const sup = one('select * from core_suppliers where id=?', d.supplier_id) || {};
    return { invoice: Object.assign(purRow(d), { lines: all('select * from core_purchase_lines where purchase_id=? order by rowid', d.id)
        .map((l) => ({ id: l.id, product_id: l.product_id, description: l.description, qty: l.qty, unit_cost: l.cost,
          discount_pct: l.discount_pct, received_qty: l.received_qty, note: l.line_note })) }),
      supplier: { id: sup.id, ar: sup.name, en: sup.name, phone: sup.phone, terms: sup.terms_days },
      total: r2(d.total), vat: r2(d.vat), paid: r2(d.paid), remaining: r2(Math.max(d.total - d.paid, 0)),
      received_value: r2(d.received_value),
      payments: all('select * from core_supplier_payments where purchase_id=? order by created_at', d.id)
        .map((x) => ({ id: x.id, amount: r2(x.amount), method: x.method, date: x.paid_at, treasury_id: x.treasury_id })),
      movements: all("select * from core_stock_moves where source_id=? and source_type='purchase' order by seq", d.id)
        .map((m) => ({ id: m.id, date: m.move_date, product_id: m.product_id, qty: m.qty, unit_cost: m.unit_cost })),
      treasuries: all('select * from core_treasuries where active=1 order by name')
        .map((t) => ({ id: t.id, name: t.name, kind: t.kind, balance: treBalance(t.id) })) };
  };

  const supBalance = (sid) => r2(all('select * from core_purchases where supplier_id=?', sid).reduce((s, d) => s
    + (['approved', 'partially_paid'].includes(d.status) ? d.total - d.paid
      : (['received', 'partially_received'].includes(d.status) ? Math.max(d.received_value - d.paid, 0) : 0)), 0));

  R.erp_supplier_list = (ctx, p) => {
    if (!(okView(ctx) || hasPerm(ctx, 'partners.view'))) raise('ليس لديك صلاحية');
    const q = String(nn(p.q) || '').trim().toLowerCase().slice(0, 60);
    let rows = all('select * from core_suppliers where active=1 order by name');
    if (q) rows = rows.filter((u) => [u.name, u.phone].filter(Boolean).join(' ').toLowerCase().includes(q));
    const out = rows.map((u) => {
      const inv = all('select * from core_purchases where supplier_id=?', u.id);
      const last = inv.filter((d) => d.status !== 'cancelled').map((d) => d.bill_date).sort().pop() || null;
      const od = inv.filter((d) => ['approved', 'partially_paid', 'received', 'partially_received'].includes(d.status) && d.due_date)
        .reduce((m, d) => Math.max(m, Math.round((new Date(today()) - new Date(d.due_date)) / 86400000)), 0);
      return { id: u.id, ar: u.name, en: u.name, code: u.code, phone: u.phone, terms: u.terms_days,
        balance: supBalance(u.id), last_date: last, overdue_days: Math.max(od, 0),
        open_invoices: inv.filter((d) => ['awaiting_receipt', 'partially_received', 'received', 'approved', 'partially_paid'].includes(d.status)).length };
    });
    return { rows: out, totals: { balance: r2(out.reduce((s, u) => s + u.balance, 0)) } };
  };

  R.erp_supplier_get = (ctx, p) => {
    if (!(okView(ctx) || hasPerm(ctx, 'partners.view'))) raise('ليس لديك صلاحية');
    const u = one('select * from core_suppliers where id=?', nn(p.id));
    if (!u) raise('ITEM: المورد غير موجود');
    const inv = all('select * from core_purchases where supplier_id=? order by bill_date desc', u.id);
    const pays = all('select sp.*, d.number dn from core_supplier_payments sp join core_purchases d on d.id=sp.purchase_id where d.supplier_id=? order by sp.paid_at desc', u.id);
    const ev = [];
    for (const d of inv.filter((x) => ['received', 'partially_received', 'approved', 'partially_paid', 'paid'].includes(x.status)))
      ev.push({ dt: d.bill_date, doc: d.number, kind: 'invoice', ref: d.paper_no, debit: 0,
        credit: r2(['approved', 'partially_paid', 'paid'].includes(d.status) ? d.total : d.received_value), ts: d.created_at });
    for (const s of pays) ev.push({ dt: s.paid_at, doc: s.dn, kind: 'payment', ref: s.method, debit: r2(s.amount), credit: 0, ts: s.created_at });
    ev.sort((x, y) => (x.dt < y.dt ? -1 : x.dt > y.dt ? 1 : (x.ts < y.ts ? -1 : 1)));
    let bal = 0;
    const ledger = ev.map((e) => { bal = r2(bal + e.credit - e.debit); return { date: e.dt, doc: e.doc, kind: e.kind, ref: e.ref, debit: e.debit, credit: e.credit, balance: bal, note: null }; });
    const aging = { current: 0, b1: 0, b2: 0, b3: 0, b4: 0 };
    for (const d of inv.filter((x) => ['received', 'partially_received', 'approved', 'partially_paid'].includes(x.status))) {
      const rem = ['approved', 'partially_paid'].includes(d.status) ? d.total - d.paid : Math.max(d.received_value - d.paid, 0);
      const age = Math.round((new Date(today()) - new Date(d.due_date || d.bill_date)) / 86400000);
      if (age <= 0) aging.current = r2(aging.current + rem);
      else if (age <= 30) aging.b1 = r2(aging.b1 + rem);
      else if (age <= 60) aging.b2 = r2(aging.b2 + rem);
      else if (age <= 90) aging.b3 = r2(aging.b3 + rem);
      else aging.b4 = r2(aging.b4 + rem);
    }
    const items = all(`select l.product_id, l.cost, l.discount_pct, d.bill_date, d.number from core_purchase_lines l
      join core_purchases d on d.id=l.purchase_id where d.supplier_id=? and l.product_id is not null and d.status<>'cancelled'
      order by d.bill_date desc, d.created_at desc`, u.id);
    const byItem = {};
    for (const it of items) {
      const c = effCost(it.cost, it.discount_pct);
      const o = byItem[it.product_id] || (byItem[it.product_id] = { product_id: it.product_id, last_cost: c, last_date: it.bill_date, last_invoice: it.number, best: c });
      o.best = Math.min(o.best, c);
    }
    return { supplier: { id: u.id, ar: u.name, en: u.name, code: u.code, phone: u.phone, terms: u.terms_days },
      invoices: inv.map(purRow),
      payments: pays.map((s) => ({ id: s.id, invoice: s.dn, amount: r2(s.amount), method: s.method, date: s.paid_at })),
      ledger, aging, items: Object.values(byItem), balance: supBalance(u.id) };
  };

  R.erp_purchase_summary = (ctx, p) => {
    if (!okView(ctx)) raise('ليس لديك صلاحية');
    const rows = all('select * from core_purchases');
    const live = rows.filter((d) => !['cancelled', 'draft'].includes(d.status));
    const series = {};
    for (const d of live) { const m = String(d.bill_date).slice(0, 7); series[m] = r2((series[m] || 0) + d.total); }
    return { total: r2(live.reduce((s, d) => s + d.total, 0)),
      paid: r2(rows.reduce((s, d) => s + d.paid, 0)),
      remaining: r2(rows.filter((d) => ['approved', 'partially_paid'].includes(d.status)).reduce((s, d) => s + Math.max(d.total - d.paid, 0), 0)),
      count: rows.filter((d) => d.status !== 'cancelled').length,
      series: Object.keys(series).sort().map((m) => ({ month: m, value: series[m] })) };
  };
  return { R, treBalance, trePost };
};
