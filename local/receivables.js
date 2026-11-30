'use strict';
/* Receivables (0129) and the item sale-mode read (0134) for the local backend. */
module.exports = function install(a, acc, purch) {
  const { db, r2, uuid, nn, num, raise, hasPerm, audit, tx, asDay } = a;
  const { r4, today, all, one, run } = acc;
  const { treBalance, trePost } = purch;
  const R = {};
  const okView = (c) => hasPerm(c, 'receivables.view') || hasPerm(c, 'accounting.view') || hasPerm(c, 'core');
  const days = (a2, b) => Math.round((new Date(a2) - new Date(b)) / 86400000);

  /* statement rows of one customer (upstream _cust_rows) */
  function custRows(id) {
    const docs = all("select * from core_sales_docs where partner_id=? and kind='invoice' and coalesce(status,'') not in ('draft','cancelled','void')", id);
    const rows = [];
    for (const s of docs) {
      rows.push({ d: s.doc_date, doc: s.number, kind: 'invoice', debit: r2(s.total), credit: 0, memo_ar: 'فاتورة ' + s.number, memo_en: 'Invoice ' + s.number, ord: s.created_at });
      for (const p of all('select * from core_payments where doc_id=?', s.id))
        rows.push({ d: p.paid_at, doc: s.number, kind: 'receipt', debit: 0, credit: r2(p.amount), memo_ar: 'سداد ' + s.number, memo_en: 'Payment ' + s.number, ord: p.created_at });
    }
    for (const r of all('select * from core_returns where partner_id=?', id)) {
      const cr = r2((r.due_reduced || 0) + (r.credit_note || 0));
      if (cr > 0) rows.push({ d: String(r.created_at).slice(0, 10), doc: r.number, kind: 'return', debit: 0, credit: cr, memo_ar: 'مرتجع ' + r.number, memo_en: 'Return ' + r.number, ord: r.created_at });
    }
    for (const c of all('select * from core_customer_receipts where partner_id=?', id))
      rows.push({ d: c.receipt_date, doc: c.voucher_no, kind: 'receipt', debit: 0, credit: r2(c.amount), memo_ar: 'سند قبض ' + c.voucher_no, memo_en: 'Receipt voucher ' + c.voucher_no, ord: c.created_at });
    return rows.sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : String(x.ord).localeCompare(String(y.ord))));
  }
  function custSummary(id) {
    const c = one('select * from core_partners where id=?', id) || {};
    const rows = custRows(id);
    const sd = r2(rows.reduce((s, r) => s + r.debit, 0)), sk = r2(rows.reduce((s, r) => s + r.credit, 0));
    const b = { cur: 0, b1: 0, b2: 0, b3: 0 };
    let oldest = 0, cum = 0;
    const t = today();
    for (const r of rows.filter((x) => x.debit > 0)) {
      cum += r.debit;
      const o = Math.max(0, Math.min(r.debit, cum - sk));
      if (o > 0.004) {
        const age = days(t, r.d);
        oldest = Math.max(oldest, age);
        if (age <= 30) b.cur = r2(b.cur + o); else if (age <= 60) b.b1 = r2(b.b1 + o); else if (age <= 90) b.b2 = r2(b.b2 + o); else b.b3 = r2(b.b3 + o);
      }
    }
    const balance = r2(sd - sk), stored = r2(c.balance || 0);
    return { id: c.id, ar: c.name, en: c.name, name: c.name, phone: c.phone || '', limit: r2(c.credit_limit || 0), terms: 0,
      sales: sd, paid: sk, balance, buckets: b, oldest, overdue: r2(b.b1 + b.b2 + b.b3),
      over_limit: (c.credit_limit || 0) > 0 && balance > c.credit_limit, last: rows.length ? rows[rows.length - 1].d : null,
      stored_balance: stored, advance: r2(Math.max(sk - sd, 0)), ties: Math.abs(balance - stored) < 0.01 };
  }

  /* The customer list used to build every customer's statement one row at a time - four queries per
     customer - so 3,000 customers took 14.5 s to open one screen, and it would grow with the customer book.
     Everything the list needs is four grouped queries now, and the same aging rule runs over the documents
     those queries returned. The single-customer statement still uses custSummary. */
  function custSummaries() {
    const t = today();
    const partners = new Map();
    for (const c of all("select * from core_partners where kind in ('customer','both') and (active=1 or exists(select 1 from core_sales_docs d where d.partner_id=core_partners.id))"))
      partners.set(c.id, { c, debits: [], credits: 0, last: null });
    const touch = (pid, d) => { const p = partners.get(pid); if (p && d && (!p.last || String(d) > p.last)) p.last = String(d); };
    for (const r of all(`select d.partner_id pid, d.doc_date d, d.total debit from core_sales_docs d
        where d.kind='invoice' and coalesce(d.status,'') not in ('draft','cancelled','void') and d.partner_id is not null
        order by d.doc_date, d.created_at`)) {
      const p = partners.get(r.pid); if (!p) continue;
      p.debits.push({ d: r.d, debit: r2(r.debit) }); touch(r.pid, r.d);
    }
    for (const r of all(`select d.partner_id pid, p.paid_at d, p.amount amt from core_payments p
        join core_sales_docs d on d.id=p.doc_id where d.partner_id is not null`)) {
      const p = partners.get(r.pid); if (!p) continue;
      p.credits = r2(p.credits + Number(r.amt || 0)); touch(r.pid, r.d);
    }
    for (const r of all(`select partner_id pid, sum(coalesce(due_reduced,0)+coalesce(credit_note,0)) cr,
        max(substr(created_at,1,10)) last from core_returns where partner_id is not null group by 1`)) {
      const p = partners.get(r.pid); if (!p) continue;
      p.credits = r2(p.credits + Number(r.cr || 0)); touch(r.pid, r.last);
    }
    for (const r of all(`select partner_id pid, sum(amount) cr, max(receipt_date) last
        from core_customer_receipts where partner_id is not null group by 1`)) {
      const p = partners.get(r.pid); if (!p) continue;
      p.credits = r2(p.credits + Number(r.cr || 0)); touch(r.pid, r.last);
    }
    const out = [];
    for (const { c, debits, credits, last } of partners.values()) {
      const sd = r2(debits.reduce((s, x) => s + x.debit, 0)), sk = credits;
      const b = { cur: 0, b1: 0, b2: 0, b3: 0 };
      let oldest = 0, cum = 0;
      for (const x of debits) {
        cum += x.debit;
        const o = Math.max(0, Math.min(x.debit, cum - sk));
        if (o > 0.004) {
          const age = days(t, x.d);
          oldest = Math.max(oldest, age);
          if (age <= 30) b.cur = r2(b.cur + o); else if (age <= 60) b.b1 = r2(b.b1 + o);
          else if (age <= 90) b.b2 = r2(b.b2 + o); else b.b3 = r2(b.b3 + o);
        }
      }
      const balance = r2(sd - sk), stored = r2(c.balance || 0);
      out.push({ id: c.id, ar: c.name, en: c.name, name: c.name, phone: c.phone || '', limit: r2(c.credit_limit || 0), terms: 0,
        sales: sd, paid: sk, balance, buckets: b, oldest, overdue: r2(b.b1 + b.b2 + b.b3),
        over_limit: (c.credit_limit || 0) > 0 && balance > c.credit_limit, last,
        stored_balance: stored, advance: r2(Math.max(sk - sd, 0)), ties: Math.abs(balance - stored) < 0.01 });
    }
    return out;
  }

  R.erp_customer_list = (ctx, p) => {
    if (!okView(ctx)) raise('ليس لديك صلاحية عرض العملاء');
    const f = nn(p.filter) || 'all', q = String(nn(p.q) || '').toLowerCase();
    let rows = [];
    for (const s of custSummaries()) {
      if (s.sales === 0 && s.paid === 0 && s.stored_balance === 0) continue;
      if (f === 'overdue' && s.overdue <= 0.004) continue;
      if (f === 'limit' && !s.over_limit) continue;
      if (q && !(String(s.name) + ' ' + String(s.phone)).toLowerCase().includes(q)) continue;
      rows.push(s);
    }
    rows.sort((x, y) => y.balance - x.balance);
    const b = { cur: 0, b1: 0, b2: 0, b3: 0 };
    for (const s of rows) for (const k of Object.keys(b)) b[k] = r2(b[k] + s.buckets[k]);
    const tb = r2(rows.reduce((s, r) => s + r.balance, 0));
    const stored = r2(rows.reduce((s, r) => s + r.stored_balance, 0));
    return { rows, totals: { balance: tb, overdue: r2(rows.reduce((s, r) => s + r.overdue, 0)),
      with_balance: rows.filter((r) => r.balance > 0.004).length, over_limit: rows.filter((r) => r.over_limit).length, b,
      ties_gl: Math.abs(tb - stored) < 0.01, gl_balance: stored, tie_basis: 'core_partners.balance' } };
  };

  R.erp_customer_get = (ctx, p) => {
    if (!okView(ctx)) raise('ليس لديك صلاحية عرض العملاء');
    const id = nn(p.id);
    const c = one("select * from core_partners where id=? and kind in ('customer','both')", id);
    if (!c) raise('NOT_FOUND: العميل غير موجود');
    const s = custSummary(id);
    let run2 = 0;
    const statement = custRows(id).map((r) => {
      run2 = r2(run2 + r.debit - r.credit);
      return { date: r.d, doc: r.doc, kind: r.kind, debit: r.debit, credit: r.credit, balance: run2, memo: r.memo_ar, memo_ar: r.memo_ar, memo_en: r.memo_en };
    }).reverse();
    return { customer: s, aging: s.buckets, advance: s.advance, statement };
  };

  R.erp_customer_receipt = (ctx, p) => tx(() => {
    if (!(hasPerm(ctx, 'receivables.collect') || hasPerm(ctx, 'core'))) raise('ليس لديك صلاحية التحصيل');
    const cid = nn(p.customer_id), tid = nn(p.treasury_id), amt = r2(num(p.amount) || 0), ref = nn(p.client_ref);
    if (ref) {
      const m = one('select * from core_customer_receipts where client_ref=?', ref);
      if (m) return { ok: true, replay: true, voucher: m.voucher_no, customer_balance: custSummary(m.partner_id).balance };
    }
    const c = one("select * from core_partners where id=? and kind in ('customer','both')", cid);
    if (!c) raise('CUSTOMER: اختر العميل');
    if (!(amt > 0)) raise('AMOUNT: المبلغ يجب أن يكون أكبر من صفر');
    const tre = one('select * from core_treasuries where id=? and active=1', tid);
    if (!tre) raise('TREASURY: الخزنة غير موجودة');
    const s = custSummary(cid);
    if (amt > s.balance + 0.004) raise('OVER_BALANCE: رصيد العميل ' + s.balance + ' فقط، لا يمكن تحصيل ' + amt);
    const date = asDay(p.date, 'التاريخ') || today();
    const no = 'RV-' + String(a.nextSeq('core_vch_seq')).padStart(5, '0');
    const tb = trePost(tid, amt, 'receipt', c.name, 'cust:' + cid, no, nn(p.note), ref, date, ctx.uid);
    run(`insert into core_customer_receipts(id,partner_id,treasury_id,amount,voucher_no,note,client_ref,receipt_date,created_by)
      values(?,?,?,?,?,?,?,?,?)`, uuid(), cid, tid, amt, no, nn(p.note), ref, date, ctx.uid);
    run('update core_partners set balance=balance-? where id=?', amt, cid);
    acc.hookCustomerReceipt(no, cid);
    audit(ctx, 'erp_customer_receipt', 'voucher', no, { customer: cid, amount: amt, treasury: tid });
    return { ok: true, voucher: no, customer_balance: r2(s.balance - amt), treasury_balance: tb };
  });

  R.erp_item_sale_mode = (ctx, p) => {
    if (!(hasPerm(ctx, 'inventory.view') || hasPerm(ctx, 'core'))) raise('ليس لديك صلاحية');
    const pid = nn(p.product_id);
    const hasMoves = !!one('select 1 v from core_stock_moves where product_id=? limit 1', pid);
    const s = one('select * from core_item_settings where product_id=?', pid) || {};
    return { product_id: pid, sold_by: s.sold_by || 'unit', unit: s.unit_code || '', step: s.qty_step == null ? 1 : s.qty_step, locked: hasMoves };
  };
  return { R, custSummary };
};
