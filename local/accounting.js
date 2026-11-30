'use strict';
/* Accounting + purchasing + treasury for the local backend.
   Faithful port of the reviewed Postgres functions: 0112 (chart, periods),
   0114 (posting engine), 0105/0106 (purchasing + treasury), 0116/0117/0118/0119/0121 (hooks),
   0123 (reports). Company is always the single local company. */
module.exports = function install(a) {
  const { db, r2, uuid, nn, num, raise, hasPerm, nextSeq, audit, COMPANY, tx } = a;
  /* The shop's calendar day, not UTC: a sale rung up at 00:30 in Cairo belongs to that Cairo day and to
     that month's period, otherwise the invoice is dated yesterday and the monthly report misses it for
     the first two hours of every day. UNO_TZ moves the shop to another timezone. */
  const SHOP_TZ = process.env.UNO_TZ || 'Africa/Cairo';
  const today = (d) => new Date(d || Date.now()).toLocaleDateString('en-CA', { timeZone: SHOP_TZ });
  const r4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;
  const all = (sql, ...p) => db.prepare(sql).all(...p);
  const one = (sql, ...p) => db.prepare(sql).get(...p);
  const run = (sql, ...p) => db.prepare(sql).run(...p);

  /* ---------- engine (0112/0114) ---------- */
  function accPeriodFor(date) {
    const p = one('select * from periods where ? between start_date and end_date', date);
    if (!p) raise('لا توجد سنة مالية تغطي التاريخ ' + date);
    if (p.status === 'closed') raise('الفترة ' + String(p.seq).padStart(2, '0') + ' مغلقة، لا يمكن الترحيل فيها');
    return p.id;
  }
  function accRole(role) {
    const r = one('select account_id from account_roles where role_key=?', role);
    if (!r) raise('لم يتم ربط حساب لهذا النوع (' + role + ')، افتح إعدادات المحاسبة');
    return r.account_id;
  }
  function accAssertPostable(id) {
    const x = one('select code,is_postable,is_active from accounts where id=?', id);
    if (!x) raise('الحساب غير موجود');
    if (!x.is_postable) raise('الحساب ' + x.code + ' حساب رئيسي، اختر حسابًا فرعيًا');
    if (!x.is_active) raise('الحساب ' + x.code + ' غير نشط');
  }
  function accNextNo(type, year) {
    run('insert into entry_sequences(doc_type,year,next_no) values(?,?,1) on conflict(doc_type,year) do nothing', type, year);
    const row = db.prepare('update entry_sequences set next_no=next_no+1 where doc_type=? and year=? returning next_no-1 as n').get(type, year);
    return type + '-' + year + '-' + String(row.n).padStart(4, '0');
  }
  function autoPost() {
    const s = one('select auto_post_enabled v from accounting_settings where id=1');
    return !!(s && s.v);
  }
  function accFinalizeEntry(id) {
    const e = one('select * from journal_entries where id=?', id);
    if (!e) raise('القيد غير موجود');
    if (e.status === 'posted') raise('القيد رقم ' + e.no + ' مرحّل بالفعل');
    accPeriodFor(e.entry_date);
    const t = one('select coalesce(sum(debit),0) dr, coalesce(sum(credit),0) cr, count(*) n from journal_lines where entry_id=?', id);
    if (t.n < 2) raise('القيد يحتاج بندين على الأقل');
    if (r2(t.dr) !== r2(t.cr)) raise('القيد غير متوازن: مدين ' + r2(t.dr) + ' مقابل دائن ' + r2(t.cr), 'UNBALANCED');
    if (r2(t.dr) === 0) raise('قيد بقيمة صفر');
    const no = accNextNo('JV', Number(String(e.entry_date).slice(0, 4)));
    run("update journal_entries set no=?, status='posted', total_debit=?, total_credit=?, posted_at=?, period_id=? where id=?",
      no, r2(t.dr), r2(t.cr), new Date().toISOString(), accPeriodFor(e.entry_date), id);
    return id;
  }
  /* one entry point; dedupes on (source_type, source_id, entry_kind) like the unique index */
  function accPostEntry(pl, draft) {
    const date = String(pl.entry_date || today()).slice(0, 10);
    if (pl.source_type && pl.source_id) {
      const ex = one('select id from journal_entries where source_type=? and source_id=? and entry_kind=?',
        pl.source_type, String(pl.source_id), pl.entry_kind);
      if (ex) return ex.id;
    }
    const per = accPeriodFor(date);
    const lines = Array.isArray(pl.lines) ? pl.lines : [];
    if (lines.length < 2) raise('القيد يحتاج بندين على الأقل');
    let dr = 0, cr = 0;
    for (const ln of lines) {
      const d = r2(num(ln.debit) || 0), c = r2(num(ln.credit) || 0);
      if (d < 0 || c < 0) raise('لا يسمح بمبلغ سالب، استخدم الطرف الآخر');
      if (d > 0 && c > 0) raise('البند الواحد لا يكون مدينًا ودائنًا معًا');
      if (d + c === 0) raise('بند بدون مبلغ');
      dr += d; cr += c;
    }
    if (r2(dr - cr) !== 0) raise('القيد غير متوازن: مدين ' + r2(dr) + ' مقابل دائن ' + r2(cr), 'UNBALANCED');
    if (r2(dr) === 0) raise('قيد بقيمة صفر');
    const id = uuid();
    run(`insert into journal_entries(id,no,entry_date,period_id,entry_kind,source_type,source_id,memo_ar,status,total_debit,total_credit,reverses_id,created_by)
      values(?,?,?,?,?,?,?,?,'draft',?,?,?,?)`,
      id, 'DRAFT-' + id.slice(0, 8), date, per, pl.entry_kind || 'manual', nn(pl.source_type), pl.source_id ? String(pl.source_id) : null,
      nn(pl.memo_ar), r2(dr), r2(cr), nn(pl.reverses_id), pl.created_by || null);
    lines.forEach((ln, i) => {
      const acc = nn(ln.account_id) || (ln.role ? accRole(ln.role) : null);
      if (!acc) raise('البند ' + (i + 1) + ' بلا حساب');
      accAssertPostable(acc);
      run(`insert into journal_lines(id,entry_id,line_no,account_id,debit,credit,description_ar,party_type,party_id,doc_ref)
        values(?,?,?,?,?,?,?,?,?,?)`, uuid(), id, i + 1, acc, r2(num(ln.debit) || 0), r2(num(ln.credit) || 0),
        nn(ln.description_ar), nn(ln.party_type), nn(ln.party_id), nn(ln.doc_ref));
    });
    if (!draft) accFinalizeEntry(id);
    return id;
  }
  /* ---------- hooks (0116/0117/0118/0119/0121) ---------- */
  function hookSale(docId) {
    const d = one('select * from core_sales_docs where id=?', docId);
    if (!d || !autoPost() || d.kind !== 'invoice' || !['issued', 'paid', 'cancelled'].includes(d.status)) return;
    const t = one('select * from core_tax_settings where id=1') || {};
    const rate = t.vat_rate == null ? 14 : t.vat_rate;
    const ls = all('select * from core_sales_lines where doc_id=? order by sort,id', docId);
    const sub = r2(ls.reduce((s, l) => s + l.qty * l.unit_price, 0));
    if (sub <= 0) return;
    // R2: invoice discount pro-rata by line gross, residue on the largest line
    let left = r2(d.discount || 0), big = null, bigv = -1;
    const alloc = ls.map((l) => {
      const gross = r2(l.qty * l.unit_price), a = r2((d.discount || 0) * (l.qty * l.unit_price) / sub);
      left = r2(left - a); if (l.qty * l.unit_price > bigv) { bigv = l.qty * l.unit_price; big = l.id; }
      return { l, gross, a };
    });
    const bigRow = alloc.find((x) => x.l.id === big); if (bigRow) bigRow.a = r2(bigRow.a + left);
    let tn = 0, tv = 0;
    for (const x of alloc) {
      const mode = (x.l.vat_mode && x.l.vat_mode !== 'inherit') ? x.l.vat_mode : ((d.vat_mode && d.vat_mode !== 'inherit') ? d.vat_mode : (t.vat_enabled ? 'on' : 'off'));
      const lr = mode === 'on' ? rate : 0;
      let net, vat;
      if (t.prices_include_vat) { net = r2((x.gross - x.a) / (1 + lr / 100)); vat = r2((x.gross - x.a) - net); }
      else { net = r2(x.gross - x.a); vat = r2(net * lr / 100); }
      tn = r2(tn + net); tv = r2(tv + vat);
    }
    if (Math.abs(r2(tn + tv) - d.total) > 0.05) raise('فرق بين إجمالي الفاتورة ' + d.total + ' وإجمالي القيد ' + r2(tn + tv));
    const cogs = r2(all("select qty, unit_cost from core_stock_moves where kind='sale' and (doc=? or ref=?)", d.number, d.number)
      .reduce((s, m) => s - m.qty * (m.unit_cost || 0), 0));
    const lines = [{ role: 'ar_customers_retail', debit: r2(tn + tv), party_type: d.partner_id ? 'customer' : null, party_id: d.partner_id, doc_ref: d.number, description_ar: 'فاتورة بيع ' + d.number },
      { role: 'ar_sales_goods', credit: tn, doc_ref: d.number, description_ar: 'مبيعات' }];
    if (tv > 0) lines.push({ role: 'ar_vat_output', credit: tv, doc_ref: d.number, description_ar: 'ضريبة مبيعات' });
    if (cogs > 0) {
      lines.push({ role: 'ar_cogs_goods', debit: cogs, doc_ref: d.number, description_ar: 'تكلفة بضاعة مباعة' });
      lines.push({ role: 'ar_inventory_goods', credit: cogs, doc_ref: d.number, description_ar: 'صرف مخزون' });
    }
    accPostEntry({ entry_date: d.doc_date || today(), entry_kind: 'sale', source_type: 'sales_invoice', source_id: docId,
      memo_ar: 'فاتورة بيع ' + d.number, lines });
  }
  function cashRole(method) {
    return ({ cash: 'ar_cash_main', card: 'ar_card_clearing', visa: 'ar_card_clearing', bank: 'ar_bank_main',
      transfer: 'ar_bank_main', bank_transfer: 'ar_bank_main', wallet: 'ar_wallet', instapay: 'ar_wallet',
      vodafone_cash: 'ar_wallet' })[String(method || 'cash').toLowerCase()] || 'ar_suspense';
  }
  function hookReceipt(payId) {
    const p = one('select * from core_payments where id=?', payId);
    if (!p || !autoPost() || !(p.amount > 0)) return;
    const d = one('select * from core_sales_docs where id=?', p.doc_id) || {};
    accPostEntry({ entry_date: String(p.paid_at || today()).slice(0, 10), entry_kind: 'customer_receipt', source_type: 'payment', source_id: payId,
      memo_ar: 'تحصيل من عميل ' + (d.number || ''),
      lines: [{ role: cashRole(p.method), debit: r2(p.amount), doc_ref: d.number, description_ar: 'تحصيل ' + (d.number || '') + ' (' + p.method + ')' },
        { role: 'ar_customers_retail', credit: r2(p.amount), party_type: d.partner_id ? 'customer' : null, party_id: d.partner_id, doc_ref: d.number, description_ar: 'سداد فاتورة ' + (d.number || '') }] });
  }
  function hookReturn(retId) {
    const r = one('select * from core_returns where id=?', retId);
    if (!r || !autoPost() || !(r.total > 0)) return;
    const d = one('select * from core_sales_docs where id=?', r.doc_id) || {};
    const vatp = d.total > 0 ? r2(r.total * (d.tax || 0) / d.total) : 0;
    const net = r2(r.total - vatp);
    const lines = [{ role: 'ar_sales_returns_goods', debit: net, doc_ref: r.number, description_ar: 'مرتجع مبيعات ' + r.number }];
    if (vatp > 0) lines.push({ role: 'ar_vat_output', debit: vatp, doc_ref: r.number, description_ar: 'ضريبة مرتجع ' + r.number });
    const cred = r2((r.due_reduced || 0) + (r.credit_note || 0));
    if (cred > 0) lines.push({ role: 'ar_customers_retail', credit: cred, party_type: d.partner_id ? 'customer' : null, party_id: d.partner_id, doc_ref: r.number, description_ar: 'تخفيض رصيد عميل ' + r.number });
    if ((r.refund_paid || 0) > 0) lines.push({ role: cashRole(r.refund_method), credit: r2(r.refund_paid), doc_ref: r.number, description_ar: 'رد نقدية ' + r.number });
    const inv = r2(all("select qty, unit_cost from core_stock_moves where kind='return' and ref=?", r.number)
      .reduce((s, m) => s + m.qty * (m.unit_cost || 0), 0));
    if (inv > 0) {
      lines.push({ role: 'ar_inventory_goods', debit: inv, doc_ref: r.number, description_ar: 'عودة مخزون ' + r.number });
      lines.push({ role: 'ar_cogs_goods', credit: inv, doc_ref: r.number, description_ar: 'عكس تكلفة ' + r.number });
    }
    accPostEntry({ entry_date: today(), entry_kind: 'sale_return', source_type: 'sales_return', source_id: retId,
      memo_ar: 'مرتجع مبيعات ' + r.number, lines });
  }
  function hookPurchaseReceipt(id, val) {
    const d = one('select * from core_purchases where id=?', id);
    if (!d || !autoPost() || !(val > 0)) return;
    accPostEntry({ entry_date: today(), entry_kind: 'purchase_receipt', source_type: 'purchase_receipt', source_id: uuid(),
      memo_ar: 'استلام مشتريات ' + d.number,
      lines: [{ role: 'ar_inventory_goods', debit: r2(val), doc_ref: d.number, description_ar: 'استلام ' + d.number },
        { role: 'ar_suppliers_local', credit: r2(val), party_type: 'supplier', party_id: d.supplier_id, doc_ref: d.number, description_ar: 'مستحق لمورد ' + d.number }] });
  }
  function hookPurchaseApprove(id, partial) {
    const d = one('select * from core_purchases where id=?', id);
    if (!d || !autoPost()) return;
    const posted = r2(one("select coalesce(sum(l.debit),0) v from journal_lines l join journal_entries j on j.id=l.entry_id where j.entry_kind='purchase_receipt' and j.memo_ar=?", 'استلام مشتريات ' + d.number).v);
    const vatp = partial ? r2(d.total - d.received_value) : r2(d.vat);
    const adj = r2((d.total - vatp) - posted);
    const lines = [];
    if (vatp > 0) lines.push({ role: 'ar_vat_input', debit: vatp, doc_ref: d.number, description_ar: 'ضريبة مشتريات ' + d.number });
    if (adj > 0) lines.push({ role: 'ar_inventory_goods', debit: adj, doc_ref: d.number, description_ar: 'تسوية قيمة الفاتورة ' + d.number });
    else if (adj < 0) lines.push({ role: 'ar_inventory_goods', credit: -adj, doc_ref: d.number, description_ar: 'خصم الفاتورة ' + d.number });
    if (!lines.length) return;
    lines.push({ role: 'ar_suppliers_local', credit: r2(vatp + adj), party_type: 'supplier', party_id: d.supplier_id, doc_ref: d.number, description_ar: 'اعتماد فاتورة مورد ' + d.number });
    accPostEntry({ entry_date: today(), entry_kind: 'purchase_approval', source_type: 'purchase_approval', source_id: id,
      memo_ar: 'اعتماد فاتورة شراء ' + d.number, lines });
  }
  function hookSupplierPayment(payId) {
    const p = one('select * from core_supplier_payments where id=?', payId);
    if (!p || !autoPost()) return;
    const d = one('select * from core_purchases where id=?', p.purchase_id) || {};
    const tk = p.treasury_id ? (one('select kind from core_treasuries where id=?', p.treasury_id) || {}).kind : null;
    accPostEntry({ entry_date: String(p.paid_at || today()).slice(0, 10), entry_kind: 'supplier_payment', source_type: 'supplier_payment', source_id: payId,
      memo_ar: 'دفع لمورد ' + (d.number || ''),
      lines: [{ role: 'ar_suppliers_local', debit: r2(p.amount), party_type: 'supplier', party_id: d.supplier_id, doc_ref: d.number, description_ar: 'سداد فاتورة مورد ' + (d.number || '') },
        { role: cashRole(tk || p.method), credit: r2(p.amount), doc_ref: d.number, description_ar: 'دفع ' + (d.number || '') }] });
  }
  function hookTransfer(fromId, toId, amt, no, date) {
    if (!autoPost() || !(amt > 0)) return;
    const rf = (one('select kind from core_treasuries where id=?', fromId) || {}).kind;
    const rt = (one('select kind from core_treasuries where id=?', toId) || {}).kind;
    const ar = cashRole(rf), br = cashRole(rt);
    if (!rf || !rt || ar === br) return;
    accPostEntry({ entry_date: date || today(), entry_kind: 'treasury_transfer', source_type: 'treasury_transfer', source_id: uuid(),
      memo_ar: 'تحويل بين الخزن ' + no,
      lines: [{ role: br, debit: r2(amt), doc_ref: no, description_ar: 'تحويل وارد ' + no },
        { role: ar, credit: r2(amt), doc_ref: no, description_ar: 'تحويل صادر ' + no }] });
  }
  function hookVoucher(type, amt, no, party, date) {
    if (!autoPost() || !(amt > 0)) return;
    const cash = 'ar_cash_main';
    accPostEntry({ entry_date: date || today(), entry_kind: type === 'receipt' ? 'customer_receipt' : 'expense',
      source_type: 'voucher', source_id: no, memo_ar: (type === 'receipt' ? 'سند قبض ' : 'سند صرف ') + no,
      lines: type === 'receipt'
        ? [{ role: cash, debit: r2(amt), doc_ref: no, description_ar: 'قبض ' + no }, { role: 'ar_suspense', credit: r2(amt), doc_ref: no, description_ar: party || no }]
        : [{ role: 'ar_sundries', debit: r2(amt), doc_ref: no, description_ar: party || no }, { role: cash, credit: r2(amt), doc_ref: no, description_ar: 'صرف ' + no }] });
  }
  function hookCashMove(id) {
    const m = one('select * from core_cash_moves where id=?', id);
    if (!m || !autoPost()) return;
    const dr = { expense: 'ar_sundries', pay_in: 'ar_cash_main', pay_out: 'ar_suspense', safe_drop: 'ar_cash_custody' }[m.type];
    const cr = m.type === 'pay_in' ? 'ar_suspense' : 'ar_cash_main';
    const ref = m.voucher_no || '';
    accPostEntry({ entry_date: today(), entry_kind: 'cash_move', source_type: 'cash_move', source_id: id,
      memo_ar: 'حركة درج ' + ref + ' ' + (m.reason || ''),
      lines: [{ role: dr, debit: r2(m.amount), doc_ref: ref, description_ar: m.reason || 'حركة درج' },
        { role: cr, credit: r2(m.amount), doc_ref: ref, description_ar: m.reason || 'حركة درج' }] });
  }
  function hookShiftClose(shiftId, diff) {
    const d = r2(diff || 0);
    if (!autoPost() || d === 0) return;
    accPostEntry({ entry_date: today(), entry_kind: 'shift_diff', source_type: 'shift_close', source_id: shiftId,
      memo_ar: d < 0 ? 'عجز نقدية وردية' : 'زيادة نقدية وردية',
      lines: [{ role: d < 0 ? 'ar_cash_shortage' : 'ar_cash_main', debit: Math.abs(d), description_ar: 'فرق جرد الدرج' },
        { role: d < 0 ? 'ar_cash_main' : 'ar_count_surplus', credit: Math.abs(d), description_ar: 'فرق جرد الدرج' }] });
  }
  const EXP_ROLE = { rent: 'ar_rent', salaries: 'ar_salaries', utilities: 'ar_utilities', transport: 'ar_transport',
    marketing: 'ar_marketing', maintenance: 'ar_maintenance', telecom: 'ar_telecom', stationery: 'ar_stationery',
    professional: 'ar_professional_fees', insurance: 'ar_insurance', shipping: 'ar_shipping' };
  function hookCustomerReceipt(no, partnerId) {
    if (!autoPost()) return;
    const m = one('select * from core_treasury_moves where no=? order by seq desc limit 1', no);
    if (!m) return;
    const tk = (one('select kind from core_treasuries where id=?', m.treasury_id) || {}).kind;
    accPostEntry({ entry_date: String(m.move_date || today()).slice(0, 10), entry_kind: 'customer_receipt', source_type: 'voucher', source_id: m.id,
      memo_ar: 'سند قبض عميل ' + no + ' ' + (m.party || ''),
      lines: [{ role: cashRole(tk), debit: r2(Math.abs(m.amount)), doc_ref: no, description_ar: m.party || 'تحصيل' },
        { role: 'ar_customers_retail', credit: r2(Math.abs(m.amount)), party_type: 'customer', party_id: partnerId, doc_ref: no, description_ar: 'تحصيل من ' + (m.party || 'عميل') }] });
  }
  function hookExpense(expId) {
    const x = one('select * from core_expenses where id=?', expId);
    if (!x || !autoPost()) return;
    const role = EXP_ROLE[String(x.category || '').toLowerCase()] || 'ar_sundries';
    /* a voucher paid from a treasury credits that treasury's cash role; VAT, when charged, is an input */
    let creditRole = cashRole(x.method);
    if (x.treasury_id) {
      const tk = one('select kind from core_treasuries where id=?', x.treasury_id);
      if (tk) creditRole = cashRole(tk.kind);
    }
    const vat = r2(Number(x.vat) || 0), net = r2(Number(x.amount) || 0);
    const lines = [{ role, debit: net, doc_ref: x.no || x.description, description_ar: x.description || 'مصروف' }];
    if (vat > 0) lines.push({ role: 'ar_vat_input', debit: vat, doc_ref: x.no || x.description, description_ar: 'ضريبة مصروف' });
    lines.push({ role: creditRole, credit: r2(net + vat), doc_ref: x.no || x.description, description_ar: 'دفع مصروف' });
    accPostEntry({ entry_date: String(x.spent_at || today()).slice(0, 10), entry_kind: 'expense', source_type: 'expense', source_id: expId,
      memo_ar: 'مصروف ' + (x.description || ''), lines });
  }

  return { accPeriodFor, accRole, accPostEntry, accFinalizeEntry, autoPost, r4, today, all, one, run,
    hookSale, hookReceipt, hookReturn, hookPurchaseReceipt, hookPurchaseApprove, hookSupplierPayment, hookTransfer, hookVoucher, hookExpense, hookCashMove, hookShiftClose, hookCustomerReceipt, cashRole };
};
