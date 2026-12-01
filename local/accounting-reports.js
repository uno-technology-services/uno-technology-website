'use strict';
/* Treasury RPCs (0106) and accounting reports (0123) for the local backend. */
module.exports = function install(a, acc, purch) {
  const { db, r2, uuid, nn, num, raise, hasPerm, audit, tx, drawerCash, asDay } = a;
  const { r4, today, all, one, run } = acc;
  const { treBalance, trePost } = purch;
  const R = {};
  const okAcc = (c) => hasPerm(c, 'accounting.view') || hasPerm(c, 'core');
  const okAccW = (c, p) => hasPerm(c, p) || hasPerm(c, 'core');
  const rangeOf = (r) => {
    const t = today();
    if (r === 'all') return { f: '0001-01-01', t };
    if (r === '30d') return { f: new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10), t };
    return { f: t.slice(0, 8) + '01', t };
  };

  R.erp_treasury_list = (ctx) => {
    if (!okAcc(ctx)) raise('ليس لديك صلاحية');
    const ts = all('select * from core_treasuries where active=1 order by name');
    const rows = ts.map((t) => {
      const mv = all('select * from core_treasury_moves where treasury_id=? order by seq', t.id);
      const last = mv.length ? mv[mv.length - 1] : null;
      const bal = treBalance(t.id);
      /* ar/en are the aliases the ERP screens read; name stays for older callers */
      return { id: t.id, name: t.name, ar: t.name, en: t.name, kind: t.kind, balance: bal, opening: r2(t.opening),
        in_total: r2(mv.filter((m) => m.amount > 0).reduce((s, m) => s + m.amount, 0)),
        out_total: r2(-mv.filter((m) => m.amount < 0).reduce((s, m) => s + m.amount, 0)),
        last_date: mv.length ? mv.map((m) => m.move_date).sort().pop() : null,
        reconciles: Math.abs((last ? last.balance_after : t.opening) - bal) < 0.005 };
    });
    return { rows, totals: { balance: r2(rows.reduce((s, t) => s + t.balance, 0)),
      in: r2(rows.reduce((s, t) => s + t.in_total, 0)), out: r2(rows.reduce((s, t) => s + t.out_total, 0)), count: rows.length } };
  };

  R.erp_treasury_moves = (ctx, p) => {
    if (!okAcc(ctx)) raise('ليس لديك صلاحية');
    const tid = nn(p.treasury_id), kind = nn(p.kind), from = asDay(p.from, 'من تاريخ');
    const q = String(nn(p.q) || '').trim().toLowerCase().slice(0, 60);
    let rows = all('select * from core_treasury_moves order by seq desc');
    if (tid) rows = rows.filter((m) => m.treasury_id === tid);
    if (from) rows = rows.filter((m) => m.move_date >= from);
    if (kind && kind !== 'all') rows = rows.filter((m) => kind === 'in' ? m.amount > 0 : kind === 'out' ? m.amount < 0 : m.kind === kind);
    if (q) rows = rows.filter((m) => [m.party, m.no, m.doc].filter(Boolean).join(' ').toLowerCase().includes(q));
    const tot = { count: rows.length, in: r2(rows.filter((m) => m.amount > 0).reduce((s, m) => s + m.amount, 0)),
      out: r2(-rows.filter((m) => m.amount < 0).reduce((s, m) => s + m.amount, 0)) };
    return { rows: rows.slice(0, 300).map((m) => ({ no: m.no, date: m.move_date, treasury_id: m.treasury_id, kind: m.kind,
      amount: r2(m.amount), party: m.party, doc: m.doc, note: m.note, balance_after: r2(m.balance_after) })), totals: tot };
  };

  R.erp_voucher_create = (ctx, p) => tx(() => {
    if (!okAccW(ctx, 'accounting.voucher')) raise('ليس لديك صلاحية السندات');
    const type = nn(p.type), tid = nn(p.treasury_id), amt = num(p.amount), ref = nn(p.client_ref);
    if (!['receipt', 'payment'].includes(type)) raise('TYPE: نوع السند غير صحيح');
    if (ref) {
      const m = one('select * from core_treasury_moves where client_ref=?', ref);
      if (m) return { ok: true, replay: true, voucher: m.no, balance: r2(m.balance_after) };
    }
    if (!(amt > 0)) raise('AMOUNT: المبلغ يجب أن يكون أكبر من صفر');
    if (!String(nn(p.party) || '').trim()) raise('PARTY: اكتب الجهة');
    const tre = one('select * from core_treasuries where id=? and active=1', tid);
    if (!tre) raise('TREASURY: الخزنة غير موجودة');
    if (type === 'payment' && treBalance(tid) < amt) raise('TREASURY: رصيد الخزنة (' + r2(treBalance(tid)) + ') لا يكفي');
    const no = (type === 'receipt' ? 'RV-' : 'PV-') + String(a.nextSeq('core_vch_seq')).padStart(5, '0');
    const date = asDay(p.date, 'التاريخ') || today();
    const bal = trePost(tid, type === 'receipt' ? amt : -amt, type, p.party, null, no, p.note, ref, date, ctx.uid);
    audit(ctx, 'erp_voucher_create', 'voucher', no, { type, amount: r2(amt), treasury: tid });
    acc.hookVoucher(type, amt, no, nn(p.party), date);
    return { ok: true, voucher: no, balance: bal };
  });

  R.erp_treasury_transfer = (ctx, p) => tx(() => {
    if (!okAccW(ctx, 'accounting.transfer')) raise('ليس لديك صلاحية التحويل');
    const f = nn(p.from_id), t = nn(p.to_id), amt = num(p.amount), ref = nn(p.client_ref);
    if (ref) {
      const m = one('select * from core_treasury_moves where client_ref=?', ref + '-o');
      if (m) return { ok: true, replay: true, no: m.no };
    }
    if (!f || !t || f === t) raise('SAME: اختر خزنتين مختلفتين');
    if (!(amt > 0)) raise('AMOUNT: المبلغ يجب أن يكون أكبر من صفر');
    const fn = one('select name from core_treasuries where id=? and active=1', f), tn = one('select name from core_treasuries where id=? and active=1', t);
    if (!fn || !tn) raise('TREASURY: الخزنة غير موجودة');
    if (treBalance(f) < amt) raise('TREASURY: رصيد الخزنة (' + r2(treBalance(f)) + ') لا يكفي');
    const no = 'TR-' + String(a.nextSeq('core_vch_seq')).padStart(5, '0');
    const date = asDay(p.date, 'التاريخ') || today();
    trePost(f, -amt, 'transfer_out', tn.name, null, no, nn(p.note), ref ? ref + '-o' : null, date, ctx.uid);
    trePost(t, amt, 'transfer_in', fn.name, null, no, nn(p.note), ref ? ref + '-i' : null, date, ctx.uid);
    audit(ctx, 'erp_treasury_transfer', 'voucher', no, { from: f, to: t, amount: r2(amt) });
    acc.hookTransfer(f, t, amt, no, date);
    return { ok: true, no };
  });

  R.erp_treasury_create = (ctx, p) => tx(() => {
    if (!okAccW(ctx, 'accounting.transfer')) raise('ليس لديك صلاحية');
    const name = String(nn(p.name) || '').trim().slice(0, 80), kind = nn(p.kind) || 'cash', opening = num(p.opening) || 0;
    if (!name) raise('NAME: اكتب اسم الخزنة');
    if (!['cash', 'bank', 'wallet'].includes(kind)) raise('TYPE: نوع غير صحيح');
    if (opening < 0) raise('AMOUNT: الرصيد الافتتاحي غير صحيح');
    const id = uuid();
    run('insert into core_treasuries(id,name,kind,opening) values(?,?,?,?)', id, name, kind, r2(opening));
    audit(ctx, 'erp_treasury_create', 'treasury', id, { name, opening });
    return { ok: true, id };
  });

  /* ---------- reports (0123) ---------- */
  R.erp_trial_balance = (ctx, p) => {
    if (!okAcc(ctx)) raise('ليس لديك صلاحية عرض الحسابات');
    const up = asDay(p.as_of, 'حتى تاريخ') || today();
    const rows = all(`select a.code, a.name_ar, a.name_en, a.type, sum(l.debit-l.credit) net
      from journal_lines l join journal_entries e on e.id=l.entry_id and e.status='posted'
      join accounts a on a.id=l.account_id where e.entry_date<=? group by a.code,a.name_ar,a.name_en,a.type
      having abs(sum(l.debit-l.credit))>0.001`, up).map((x) => ({
        code: x.code, ar: x.name_ar, en: x.name_en || x.name_ar,
        type: x.type === 'revenue' ? 'income' : x.type === 'expense' ? ((String(x.code).startsWith('5001') || x.code === '500201') ? 'cogs' : 'expense') : x.type,
        dr: r2(Math.max(x.net, 0)), cr: r2(Math.max(-x.net, 0)) })).sort((x, y) => x.code.localeCompare(y.code));
    const td = r2(rows.reduce((s, x) => s + x.dr, 0)), tc = r2(rows.reduce((s, x) => s + x.cr, 0));
    let tiesT = true, cashGl = 0, treasuryCash = 0, drawers = 0;
    for (const [kind, role] of [['cash', 'ar_cash_main'], ['bank', 'ar_bank_main'], ['wallet', 'ar_wallet']]) {
      const gl = r2(one(`select coalesce(sum(l.debit-l.credit),0) v from journal_lines l join journal_entries e on e.id=l.entry_id and e.status='posted'
        join account_roles r on r.account_id=l.account_id where r.role_key=? and e.entry_date<=?`, role, up).v);
      const sv = r2(all('select id from core_treasuries where kind=? and active=1', kind).reduce((s, t) => s + treBalance(t.id), 0));
      if (kind === 'cash') { cashGl = gl; treasuryCash = sv; drawers = typeof drawerCash === 'function' ? r2(drawerCash()) : 0; }
      if (Math.abs(gl - sv) >= 0.01) tiesT = false;
    }
    /* POS cash lands in the drawer, not in a treasury (upstream 0117/0121), so the strict treasury tie
       reads false as soon as a cash sale is paid. cash_ties is the honest version: GL cash against
       treasury cash plus what the drawers hold (open = expected, closed = counted). */
    const cashTies = Math.abs(r2(cashGl - r2(treasuryCash + drawers))) < 0.01;
    /* the stock side of the tie has to be measured on the same date as the ledger side. Reading the latest
       move per product ignored as_of, so asking for any date before the last movement compared today's stock
       against that day's books and reported a mismatch that never existed. */
    const stock = r2(one(`select coalesce(sum(qty*unit_cost),0) v from core_stock_moves where move_date<=?`, up).v);
    const invGl = r2(one(`select coalesce(sum(l.debit-l.credit),0) v from journal_lines l join journal_entries e on e.id=l.entry_id and e.status='posted'
      join account_roles r on r.account_id=l.account_id where r.role_key='ar_inventory_goods' and e.entry_date<=?`, up).v);
    const st = one('select * from accounting_settings where id=1') || {};
    return { as_of: up, rows, total_dr: td, total_cr: tc, balanced: Math.abs(td - tc) < 0.01, ties_treasuries: tiesT,
      cash_ties: cashTies, cash_gl: cashGl, treasury_cash: treasuryCash, drawer_cash: drawers,
      ties_inventory: Math.abs(invGl - stock) < 0.05, stock_value: stock, inventory_gl: invGl, entries: one("select count(*) n from journal_entries where status='posted'").n,
      posting_enabled: !!st.auto_post_enabled };
  };

  R.erp_journal_list = (ctx, p) => {
    if (!okAcc(ctx)) raise('ليس لديك صلاحية عرض الحسابات');
    const src = nn(p.source) || 'all', q = String(nn(p.q) || '').trim().toLowerCase();
    const r = rangeOf(nn(p.range) || 'all');
    const group = (k) => k === 'opening' ? 'opening' : ['sale', 'sale_return', 'customer_receipt'].includes(k) ? 'sales'
      : ['purchase', 'purchase_receipt', 'purchase_approval', 'supplier_payment'].includes(k) ? 'purchase'
      : ['treasury_transfer', 'cash_move', 'shift_diff'].includes(k) ? 'treasury' : k === 'expense' ? 'expense' : 'manual';
    let ent = all("select * from journal_entries where status='posted' and entry_date between ? and ? order by entry_date desc, no desc", r.f, r.t)
      .map((e) => ({ e, srcg: group(e.entry_kind),
        doc: (one("select doc_ref from journal_lines where entry_id=? and doc_ref is not null limit 1", e.id) || {}).doc_ref || '' }));
    if (src !== 'all') ent = ent.filter((x) => x.srcg === src);
    if (q) ent = ent.filter((x) => [x.e.no, x.doc, x.e.memo_ar].filter(Boolean).join(' ').toLowerCase().includes(q));
    const rows = ent.slice(0, 200).map((x) => ({
      id: x.e.id, no: x.e.no, date: x.e.entry_date, source: x.srcg, doc: x.doc, memo_ar: x.e.memo_ar || '', memo_en: x.e.memo_ar || '',
      total: r2(one('select coalesce(sum(debit),0) v from journal_lines where entry_id=?', x.e.id).v),
      lines: all('select l.*, a.code, a.name_ar, a.name_en from journal_lines l join accounts a on a.id=l.account_id where l.entry_id=? order by l.line_no', x.e.id)
        .map((l) => ({ acct: l.code, ar: l.name_ar, en: l.name_en || l.name_ar, dr: r2(l.debit), cr: r2(l.credit) })) }));
    return { rows, count: ent.length };
  };

  R.erp_pnl = (ctx, p) => {
    if (!okAcc(ctx)) raise('ليس لديك صلاحية عرض الحسابات');
    const r = rangeOf(nn(p.range) || 'month');
    const pl = all(`select a.code, a.name_ar ar, a.name_en en, a.type ty, sum(l.debit-l.credit) net
      from journal_lines l join journal_entries e on e.id=l.entry_id and e.status='posted' join accounts a on a.id=l.account_id
      where e.entry_date between ? and ? and a.type in ('revenue','expense') group by a.code,a.name_ar,a.name_en,a.type`, r.f, r.t);
    const isSales = (x) => x.ty === 'revenue' && (String(x.code).startsWith('4001') || String(x.code).startsWith('4002') || String(x.code).startsWith('4003'));
    const isCogs = (x) => x.ty === 'expense' && (String(x.code).startsWith('5001') || x.code === '500201');
    const sales = r2(-pl.filter(isSales).reduce((s, x) => s + x.net, 0));
    const cogs = r2(pl.filter(isCogs).reduce((s, x) => s + x.net, 0));
    const exp = pl.filter((x) => !isSales(x) && !isCogs(x)).map((x) => ({ code: x.code, ar: x.ar, en: x.en || x.ar, amount: r2(x.net) })).sort((x, y) => x.code.localeCompare(y.code));
    const totexp = r2(exp.reduce((s, x) => s + x.amount, 0));
    const gross = r2(sales - cogs);
    return { range: nn(p.range) || 'month', from: r.f, to: r.t, basis: 'accrual', currency: 'EGP', sales, cogs, gross,
      gross_pct: sales !== 0 ? r2(gross / sales * 100) : 0, expenses: exp, total_expenses: totexp, net: r2(gross - totexp),
      net_pct: sales !== 0 ? r2((gross - totexp) / sales * 100) : 0 };
  };

  R.erp_vat_report = (ctx, p) => {
    if (!okAcc(ctx)) raise('ليس لديك صلاحية عرض الحسابات');
    const r = rangeOf(nn(p.range) || 'month');
    const q = (sql) => r2(one(sql, r.f, r.t).v);
    const base = q(`select coalesce(sum(case when a.code like '4001%' or a.code like '4002%' or a.code like '4003%' then l.credit-l.debit else 0 end),0) v
      from journal_lines l join journal_entries e on e.id=l.entry_id and e.status='posted' join accounts a on a.id=l.account_id where e.entry_date between ? and ?`);
    const out = q(`select coalesce(sum(case when a.code='210202' then l.credit-l.debit else 0 end),0) v
      from journal_lines l join journal_entries e on e.id=l.entry_id and e.status='posted' join accounts a on a.id=l.account_id where e.entry_date between ? and ?`);
    const inp = q(`select coalesce(sum(case when a.code='210203' then l.debit-l.credit else 0 end),0) v
      from journal_lines l join journal_entries e on e.id=l.entry_id and e.status='posted' join accounts a on a.id=l.account_id where e.entry_date between ? and ?`);
    return { from: r.f, to: r.t, range: nn(p.range) || 'month', sales_base: base, output: out, input: inp, net: r2(out - inp) };
  };

  R.erp_expense_list = (ctx, p) => {
    if (!okAcc(ctx)) raise('ليس لديك صلاحية عرض الحسابات');
    const cat = nn(p.category) || 'all';
    const r = rangeOf(nn(p.range) || 'all');
    let ex = all('select * from core_expenses where spent_at between ? and ? order by spent_at desc', r.f, r.t).map((x) => ({
      id: x.id, no: 'EXP-' + String(x.id).slice(0, 6).toUpperCase(), date: x.spent_at,
      category: ['rent', 'salaries', 'utilities', 'transport'].includes(String(x.category).toLowerCase()) ? String(x.category).toLowerCase() : 'other',
      party: x.description || x.category, treasury_id: null, net: r2(x.amount), vat: 0, amount: r2(-x.amount) }));
    if (cat !== 'all') ex = ex.filter((x) => x.category === cat);
    const bycat = {};
    for (const x of ex) bycat[x.category] = r2((bycat[x.category] || 0) + x.net);
    const tn = r2(ex.reduce((s, x) => s + x.net, 0));
    return { rows: ex, by_category: bycat, total_net: tn, total_vat: 0, total_paid: tn };
  };

  R.erp_expense_create = (ctx, p) => tx(() => {
    if (!okAccW(ctx, 'accounting.voucher')) raise('ليس لديك صلاحية المصروفات');
    const ref = nn(p.client_ref);
    if (ref) { const ex = one('select * from core_expenses where client_ref=?', ref); if (ex) return { ok: true, id: ex.id, no: ex.no, replay: true }; }
    const net = num(p.amount), desc = String(nn(p.description) || nn(p.payee) || '').trim().slice(0, 200);
    if (!(net > 0)) raise('AMOUNT: المبلغ يجب أن يكون أكبر من صفر');
    if (!desc) raise('DESC: اكتب وصف المصروف');
    const withVat = p.with_vat === true || p.with_vat === 'true' || p.with_vat === 1;
    const vat = withVat ? r2(net * 0.14) : 0, total = r2(net + vat);
    const date = asDay(p.date, 'التاريخ') || today(), tid = nn(p.treasury_id);
    let no = null;
    if (tid) {
      const tre = one('select * from core_treasuries where id=? and active=1', tid);
      if (!tre) raise('TREASURY: الخزنة غير موجودة');
      if (treBalance(tid) < total) raise('TREASURY: رصيد الخزنة (' + r2(treBalance(tid)) + ') لا يكفي');
      no = 'EXP-' + String(a.nextSeq('core_vch_seq')).padStart(5, '0');
      /* core_treasury_moves only allows the upstream kinds, so the outflow is a payment whose voucher
         number starts EXP-; the link to the expense row is the voucher number and client_ref. */
      trePost(tid, -total, 'payment', desc, no, no, nn(p.note), ref ? ref + '-e' : null, date, ctx.uid);
    }
    const id = uuid();
    run('insert into core_expenses(id,category,description,amount,spent_at,method,treasury_id,vat,client_ref,no,note) values(?,?,?,?,?,?,?,?,?,?,?)',
      id, nn(p.category) || 'other', desc, r2(net), date, nn(p.method) || (tid ? 'treasury' : 'cash'), tid, vat, ref, no,
      nn(p.note) ? String(p.note).slice(0, 300) : null);
    audit(ctx, 'erp_expense_create', 'expense', no || id, { amount: r2(net), vat, category: nn(p.category), treasury: tid });
    acc.hookExpense(id);
    return { ok: true, id, no, vat, total };
  });

  R.erp_chart_list = (ctx) => {
    if (!okAcc(ctx)) raise('ليس لديك صلاحية');
    const bal = {};
    for (const x of all(`select l.account_id, sum(l.debit-l.credit) net from journal_lines l join journal_entries e on e.id=l.entry_id
      and e.status='posted' group by l.account_id`)) bal[x.account_id] = x.net;
    return { rows: all('select * from accounts order by code').map((x) => ({ id: x.id, code: x.code, ar: x.name_ar, en: x.name_en || x.name_ar,
      type: x.type, nature: x.nature, postable: !!x.is_postable, active: !!x.is_active, level: x.level, balance: r2(bal[x.id] || 0) })) };
  };

  R.erp_fiscal_years_list = (ctx) => {
    if (!okAcc(ctx)) raise('ليس لديك صلاحية');
    return { rows: all('select * from fiscal_years order by start_date desc').map((y) => ({ id: y.id, name: y.name,
      start: y.start_date, end: y.end_date, status: y.status,
      periods: all('select * from periods where fiscal_year_id=? order by seq', y.id).map((p) => ({ seq: p.seq, start: p.start_date, end: p.end_date, status: p.status })) })) };
  };
  R.rpc_journal_manual_create = (ctx, p) => tx(() => {
    if (!okAccW(ctx, 'accounting.journal_manual')) raise('ليس لديك صلاحية القيود اليدوية');
    if (!String(nn(p.memo_ar) || '').trim()) raise('القيد اليدوي يحتاج شرحًا');
    const need = (one('select require_approval_manual_entry v from accounting_settings where id=1') || {}).v !== 0;
    const lines = (Array.isArray(p.lines) ? p.lines : []).map((ln) => {
      let acc = nn(ln.account_id);
      if (!acc && nn(ln.account_code)) {
        const a = one('select id from accounts where code=?', nn(ln.account_code));
        if (!a) raise('الحساب ' + ln.account_code + ' غير موجود');
        acc = a.id;
      }
      return Object.assign({}, ln, { account_id: acc });
    });
    const id = acc.accPostEntry({ entry_date: nn(p.entry_date) || today(), entry_kind: 'manual', memo_ar: p.memo_ar,
      created_by: ctx.uid, lines }, need);
    const e = one('select no,status from journal_entries where id=?', id);
    return { ok: true, id, no: e.status === 'posted' ? e.no : null, status: e.status };
  });

  R.rpc_journal_approve = (ctx, p) => tx(() => {
    if (!okAccW(ctx, 'accounting.journal_approve')) raise('ليس لديك صلاحية اعتماد القيود');
    const e = one('select * from journal_entries where id=?', nn(p.id));
    if (!e) raise('القيد غير موجود');
    if (e.entry_kind !== 'manual') raise('الاعتماد للقيود اليدوية فقط');
    acc.accFinalizeEntry(e.id);
    return { ok: true, id: e.id, no: one('select no from journal_entries where id=?', e.id).no, status: 'posted' };
  });

  R.rpc_journal_discard = (ctx, p) => tx(() => {
    if (!okAccW(ctx, 'accounting.journal_manual')) raise('ليس لديك صلاحية القيود اليدوية');
    const e = one('select * from journal_entries where id=?', nn(p.id));
    if (!e) raise('القيد غير موجود');
    if (e.status === 'posted') raise('القيد رقم ' + e.no + ' مرحّل، استخدم قيدًا عكسيًا');
    run('delete from journal_entries where id=?', e.id);
    return { ok: true };
  });

  /* ---- reports depth (local additions; upstream has no sales_daily or item profitability) ---- */
  const dayBack = (to, n) => new Date(new Date(to).getTime() - (n - 1) * 86400000).toISOString().slice(0, 10);

  /* Per-day sales for the manager's end-of-day review: invoices, net of VAT, discounts, returns,
     the payment split and the average basket. Returns are counted on the day they were made. */
  R.erp_sales_daily = (ctx, p) => {
    if (!okAcc(ctx) && !hasPerm(ctx, 'pos_report')) raise('ليس لديك صلاحية عرض تقارير البيع');
    const to = asDay(p && p.to, 'إلى تاريخ') || today();
    const days = Math.min(Math.max(Number(p && p.days) || 14, 1), 92);
    const from = asDay(p && p.from, 'من تاريخ') || dayBack(to, days);
    const map = new Map();
    const cell = (d) => { if (!map.has(d)) map.set(d, { day: d, invoices: 0, subtotal: 0, discount: 0, vat: 0, total: 0,
      returns: 0, returns_count: 0, cash: 0, card: 0, other: 0, net_sales: 0, basket: 0 }); return map.get(d); };
    for (const d of all(`select doc_date d, count(*) n, coalesce(sum(subtotal),0) sub, coalesce(sum(discount),0) disc,
        coalesce(sum(tax),0) vat, coalesce(sum(total),0) tot from core_sales_docs
        where kind='invoice' and status in ('issued','paid') and doc_date between ? and ? group by doc_date`, from, to)) {
      const c = cell(d.d); c.invoices = d.n; c.subtotal = r2(d.sub); c.discount = r2(d.disc); c.vat = r2(d.vat); c.total = r2(d.tot);
    }
    /* a return belongs to the shop's day, not to the UTC timestamp it was written with: after midnight
       in Cairo it would otherwise land on the day before the sale it settles. */
    const shopDayOf = (ts) => { const s = String(ts || '').trim(); if (!s) return today();
      const iso = s.replace(' ', 'T') + (/[Zz]|[+-]\d\d:?\d\d$/.test(s) ? '' : 'Z');
      const d0 = new Date(iso); return isNaN(d0.getTime()) ? today() : today(d0); };
    for (const d of all('select created_at ts, total tot from core_returns where substr(created_at,1,10) between ? and ?', dayBack(from, 1), to)) {
      const day = shopDayOf(d.ts);
      if (day < from || day > to) continue;
      const c = cell(day); c.returns = r2(c.returns + d.tot); c.returns_count += 1;
    }
    for (const d of all(`select paid_at d, method, coalesce(sum(amount),0) amt from core_payments
        where paid_at between ? and ? group by paid_at, method`, from, to)) {
      const c = cell(d.d);
      if (d.method === 'cash') c.cash = r2(c.cash + d.amt);
      else if (d.method === 'card') c.card = r2(c.card + d.amt);
      else c.other = r2(c.other + d.amt);
    }
    const rows = [...map.values()].sort((a, b) => b.day.localeCompare(a.day)).map((c) => Object.assign(c, {
      net_sales: r2(c.total - c.returns), basket: c.invoices ? r2(c.total / c.invoices) : 0 }));
    const sum = (k) => r2(rows.reduce((s, x) => s + x[k], 0));
    return { from, to, days: rows.length, rows,
      totals: { invoices: sum('invoices'), total: sum('total'), vat: sum('vat'), discount: sum('discount'),
        returns: sum('returns'), net_sales: sum('net_sales'), cash: sum('cash'), card: sum('card'), other: sum('other'),
        basket: sum('invoices') ? r2(sum('total') / sum('invoices')) : 0 } };
  };

  /* Per-item profitability: net revenue (VAT and the document discount allocated by line value),
     cost of goods from the sale stock moves, returns taken off at the same cost, and the margin. */
  R.erp_item_profit = (ctx, p) => {
    if (!okAcc(ctx)) raise('ليس لديك صلاحية عرض الحسابات');
    const to = nn(p && p.to) || today();
    const days = Math.min(Math.max(Number(p && p.days) || 30, 1), 366);
    const from = nn(p && p.from) || dayBack(to, days);
    const rows = new Map();
    const row = (pid, name) => {
      if (!rows.has(pid)) rows.set(pid, { product_id: pid, name: name || pid, qty: 0, revenue: 0, cogs: 0,
        returned_qty: 0, returned_value: 0, margin: 0, margin_pct: 0 });
      return rows.get(pid);
    };
    for (const l of all(`select l.product_id, coalesce(pr.name_ar,l.description) nm, sum(l.qty) q,
        sum(l.qty*l.unit_price*(case when d.total>0 then (d.total-d.tax)/d.total else 1 end)) rev
        from core_sales_lines l join core_sales_docs d on d.id=l.doc_id
        left join products pr on pr.id=l.product_id
        where d.kind='invoice' and d.status in ('issued','paid') and d.doc_date between ? and ? and l.product_id is not null
        group by l.product_id`, from, to)) {
      const x = row(l.product_id, l.nm); x.qty = r4(l.q); x.revenue = r2(l.rev);
    }
    for (const m of all(`select product_id, sum(-qty) q, sum(-qty*coalesce(unit_cost,0)) c from core_stock_moves
        where source_type='sale' and move_date between ? and ? group by product_id`, from, to)) {
      const x = row(m.product_id); x.cogs = r2(m.c);
    }
    /* returns come off revenue net of VAT (same document ratio) and off cost at the sale's unit cost */
    for (const rl of all(`select rl.product_id, sum(rl.qty) q,
        sum(rl.amount * (case when d.total>0 then (d.total-d.tax)/d.total else 1 end)) amt
        from core_return_lines rl join core_returns r on r.id=rl.return_id
        join core_sales_docs d on d.id=r.doc_id
        where substr(r.created_at,1,10) between ? and ? and rl.product_id is not null group by rl.product_id`, from, to)) {
      const x = row(rl.product_id);
      const unitCost = x.qty > 0 ? x.cogs / x.qty : 0;
      x.returned_qty = r4(rl.q); x.returned_value = r2(rl.amt);
      x.revenue = r2(x.revenue - rl.amt);
      x.cogs = r2(x.cogs - rl.q * unitCost);
    }
    const out = [...rows.values()].map((x) => Object.assign(x, {
      margin: r2(x.revenue - x.cogs), margin_pct: x.revenue > 0 ? r2((x.revenue - x.cogs) / x.revenue * 100) : 0 }));
    out.sort((a, b) => b.margin - a.margin || b.revenue - a.revenue);
    const t = (k) => r2(out.reduce((s, x) => s + x[k], 0));
    return { from, to, items: out,
      totals: { qty: r2(t('qty')), revenue: t('revenue'), cogs: t('cogs'), margin: t('margin'),
        margin_pct: t('revenue') ? r2(t('margin') / t('revenue') * 100) : 0, returned_qty: r2(t('returned_qty')) } };
  };

  return { R };
};
