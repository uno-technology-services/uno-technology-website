# UNO POS — Master Completion Matrix (local build)
Owner: build program per Hossam directive 2026-11-30 21:03. All LOCAL/OFFLINE. No push/PR/merge/deploy, no real-environment contact without separate approval.
Stages: Audit → Implementation → Test → Independent Review → Closure.

| # | Module | Audit | Implementation | Test | Review | Closure | Notes |
|---|--------|-------|----------------|------|--------|---------|-------|
| M1 | Local DB backend (SQLite + PostgREST/RPC-compatible local server, auth endpoints, seed) | DONE 21:05 | DONE 21:14 | DONE 21:14 (27/27 smoke) | pending | – | RPC surface: 14 fns (pos_sale, pos_return, pos_shift_open/close/expected, pos_cash_move, pos_hold_save/take, pos_void, pos_item_units, verify_manager_pin, doc_settings_get, print_defaults_get, loyalty_earn_for_sale) + REST subset + auth token/user |
| M2 | Main cashier screen real logic (pos.html + pos.js) | DONE 21:05 | – | – | – | – | Real cart math exists; demo server in-page; target: run against M1, turn UI-only actions real (discount perms, customer attach, hold, barcode/scale, weight sales) |
| M3 | Login/auth/roles/permissions (local users, roles, manager PIN) | DONE | DONE (engineer 8d05c01) | DONE 35/35 | DONE (integrator cross-review, 2 conflicts resolved) | open gaps: offline PIN approval, offline fresh login -> M6 | Live login overlay exists; needs local auth + admin_roles mapping |
| M4 | Sale cycle + printing (invoice save, payment, change, receipt, printer fallbacks) | DONE | DONE (engineer b8d2c2b) | DONE 31/31 | DONE (integrator cross-review) | unverified: cp1256 on real printers, canvasRaster in browser -> M6/M7 | sale cycle UI wiring pending M2 | receipt-templates.js, print_defaults, receipt_footer; assorted printers incl. ESC/POS |
| M5 | Inventory/sales/returns/shifts/EOD/reports linking (pos2-* pages become real) | DONE 21:05 (prototype audit) | – | – | – | – | pos2 pages validated as prototypes (12/12); wire to M1 |
| M6 | Edge-case tests: power/internet cuts, offline queue replay, idempotency, errors, recovery | – | – | – | – | – | pos-offline.js IndexedDB queue exists; test replay + no double-book |
| M7 | Mobile UI/UX review + real mobile tests → apps | – | – | – | – | – | Dock bar mobile-only already |
| M8 | Online POS (after offline truly closed) | – | – | – | – | – | Needs approval gate first |
| M9 | Dashboards / admin panels | – | – | – | – | – | After M8 |
| M10 | Super Admin, all packages | – | – | – | – | – | After M9 |

Constraints honored: weight/unit sales (weighted items, scale codes), power/internet cuts (offline queue, idempotency), assorted receipt printers (template + raw paths), Arabic-first RTL, local DB only.
Validation baseline: offline render 8/8, functional 12/12 (prototype-level; becomes real via M1-M5).

## E2E baseline (real pos.html -> local backend), 21:22
- Login: PASS (M3 fix 4d8845e verified headless: .ua shell visible, no workaround). Auth + token + user OK.
- Boot: PASS. 16 demo products render with Arabic names + (تجريبي) tags, weighted cheese shows kg stock, stock badges, VAT 14% totals, invoice counter FAR-1042, cashier chip, categories, settings RPCs all 200.
- Fixed during baseline: admin_roles missing `active` column (pos-live selects role,active); untracked local db wal/shm from git.
- M5 integrated (c0d63f7, pos2-api 113/113). M2 backend requests applied (qty_step kg, payload object, pos_settings_get).
- FULL SALE CYCLE PASSES THROUGH THE REAL UI against the local backend: login -> shift -> 2x rice -> pay cash exact -> success sheet (INV-00001, 76.00, نقدي) -> receipt preview (INV-00002, 7.50, VAT 6.58+0.92, phone 01505946321, 14-day return line). DB verified: INV-00001/2 status paid, stock decremented (rice 100->98), reprint_count 0.
- pos2 screens verified against the local backend with real data (M5 wiring): pos2-login -> pos2-shift.html redirect works; shift screen shows 83.50 sales / 2 invoices / cash 83.50 / expected drawer 583.50 (500 float + sales, exact) and enforces a note on big variance; pos2-eod shows net 83.50, VAT 10.25 (= 9.33 + 0.92 from the two invoices, exact), payment split, 0 pending, pre-close checklist. Numbers reconcile end to end across till, shift and EOD.
- Edge cases verified: offline cash sale queues in IndexedDB (pos-offline.js), replays on reconnect/flush to exactly ONE invoice with its idem key, second flush books nothing (idempotent). Repeatable suite tests/local-edge.test.js 10/10: double-tap same idem books once, oversell refused with stock unchanged, server restart keeps the open shift and drawer expectation and continues numbering, forged token 401.
- Returns screen verified on real data: pos2-returns finds INV-00001, shows both lines with available quantities, reason chips, refund methods, restock toggle and a live summary. Mobile pass on the till at 390x844: no horizontal overflow (scrollWidth == clientWidth), 2-column product grid, wrapped category chips, bottom pay bar with item count and total; usable but the category block eats vertical space on a phone (polish item for M2).
- INVENTORY LINKED (item 5): the local backend now carries the 0104 ledger (core_stock_moves with seq/unit_cost/avg_after/balance_after/move_date/source_type/client_ref + weighted-average fill on insert) and the ERP inventory RPCs ported faithfully: erp_meta, erp_stock_balances, erp_stock_summary, erp_stock_reconcile, erp_stock_ledger, erp_stock_move, erp_stock_count, erp_item_card, erp_item_settings_set. Seed now writes an opening movement per item (demo cost = 75% of price) so the ledger is the source of truth. tests/erp-inventory.test.js 22/22. The ERP page (erp.html, manager login) renders real balances: cost value 25,838.00, retail 41,075.00, margin 37.1%, per-item rows with avg cost and min-qty bars; the ledger screen opens too. A POS sale decrements the ledger and shows on both screens.
- Not yet ported (later stages): erp_pnl, erp_purchase_*, erp_treasury_list -> those ERP cards show "غير متاح الآن".
- Defects found in M2-owned pos.js: (1) no entry to open the FIRST shift (shift pill only closes; the open-shift sheet is reachable only from the close sheet footer); (2) receipt preview pane renders on a black background (should be neutral) and crops the totals until scrolled.

## Fixes 9:40
- Sale stock moves now carry doc/source_type/source_id/cashier (6440abb).
- Weighted items (cheese, tomato) got demo cost 180 / 18.75 and cost-bearing opening moves (was 0). All 7 suites green: 27, 22, 10, 113, 35, 31, 61+23.

## Accounting / purchasing / treasury (offline) — DONE 9:50
| Item | State |
|---|---|
| Chart of accounts 145 + 107 role links, FY2026 + 12 periods | done (seeded from 0112) |
| Posting engine (periods, roles, balance check, JV numbering, source dedupe) | done (0114) |
| Sale + COGS hook, customer receipt, sale return | done (0116/0117/0121) |
| Purchases: create -> receive -> approve -> pay, supplier ledger/aging | done (0105/0118/0119) |
| Treasury: list, moves, voucher, transfer, create; supplier payments post | done (0106) |
| Reports: trial balance, journal list, P&L, VAT, expenses | done (0123) |
| Manual journal (draft -> approve/discard) | done (0114 API) |
| ERP dashboard cards | no "غير متاح الآن" left; real numbers verified in the browser |

Notes: auto_post_enabled is ON for the local demo build. Prod's default is OFF, so this is a
conscious switch at rollout: on prod these screens show zeros until someone turns posting on.
An opening journal for the seeded stock keeps the trial balance tied to the stock ledger.
POS drawer hooks are in (9:52): drawer moves post to cash / suspense / custody by type, shift
close posts the shortage or surplus. The drawer is NOT a treasury, same as upstream, so the
"cash GL ties treasuries" diagnostic only holds while no drawer cash is outstanding; the
treasury screens show only real treasury money.

## Mobile pass on the new ERP screens (390x844) — 10:00
Dashboard, purchases, treasuries, journal, trial balance, P&L, VAT, expenses, chart of accounts:
0 px horizontal overflow, no page errors, real numbers on every card, no "غير متاح الآن" left.
Deep links work with the two-segment hash (`#erp/accounting/accounting.pnl`); a one-segment hash
falls back to the dashboard by design.
Expense categories now post to their own account (rent 500303, salaries 500301, utilities 500304,
transport 500311, marketing 500401, ...) instead of everything landing in sundries.

## Accounting edge cases (tests/erp-accounting-edge.test.js) — 24/24 — 10:02
Replay safety (purchase, receipt, payment, sale idem), over-receive and overpay refusals,
short treasury refusal, payment before approval refusal, one entry per document, parent-account
and zero-value and memo-less manual entries refused, draft discard, closed-period refusal for both
manual entries and POS sales, and rollback leaves no half-written row or stock movement.

## M2 follow-ups (10:06)
- Customer display: already implemented in the M2 bundle (go('display') opens pos.html#display, BroadcastChannel cart feed, renderDisplay). No work needed; the earlier note was stale.
- pos2-pay return trip: fine. The sale clears the pos2 cart and "new"/"back" return to pos.html, and the till shell does not persist a cart in live mode, so no stale lines come back.
- Keyboard shortcut added: Alt+S opens the open-shift sheet when no shift is open and the shift-close sheet when one is, plus a line in the F1 help sheet. Verified in the browser both ways.

## Cross-module end-to-end + audit (10:16)
tests/e2e-full-cycle.test.js 43/43: one run covers treasury funding, a three-line purchase through
receive/approve/pay, three POS sales (cash with change, split cash+card, credit on a customer),
a partial return refunded from the operator's drawer, a drawer expense, a shift close with a
shortage, stock truth per item, ledger-vs-cache reconcile, trial balance ties, journal groups,
P&L net of VAT, VAT output = input + net, supplier balance, all twelve ERP screen RPCs, then
60 more sales and a second balance check. Whole run ~0.3 s.

Performance (tests/bench.js, 500 sales on a fresh db): 500 sales 1.08 s (2.2 ms each including
stock + journal + receipt postings), erp_pnl 8 ms, trial balance 9 ms, journal list 20 ms,
balances 3 ms, ledger page 3 ms, REST 1000 docs 1 ms. No scaling problem at shop size.

Security review of the local backend:
- REST is allowlisted by table; filters, order and select columns are validated and parameterized.
  users, sessions, audit_log, rate_limits and core_stock_moves are not exposed.
- admin_roles is readable only for the caller's own row unless the caller has core.
- Login throttled at 25 failures / 5 min per key; manager PIN at 5 / 5 min; manager tokens are
  single-use and expire in 5 minutes; tokens expire after an hour.
- Every RPC checks a permission except my_perms (own permissions) and the inventory reads, which
  go through the invView helper that checks inventory.view.
Open items before any real environment (not local blockers): CORS is `*`, the token secret is a
static local constant with no refresh or revocation, the API sends no security headers, and
permission denials are not audited. All four are rollout hardening, listed so they are not lost.
Policy note found by the e2e: a refund paid in cash comes out of the operator's drawer, so a
manager returning a cashier's sale hits the manager's shift. That matches upstream; recorded so
nobody reads it as a bug later.

## Receivables (0129) + item sale mode (0134) — 10:17
erp_customer_list, erp_customer_get, erp_customer_receipt and erp_item_sale_mode are live on the
local backend: customer statement built from invoices, payments, returns and collection vouchers,
aging applied oldest-first, ties check against core_partners.balance, collections post a RV voucher
into the treasury and Dr cash / Cr customers with the customer as party, over-collection refused in
Arabic. Tests: tests/erp-receivables.test.js 18/18. Every suite green: 27, 47, 24, 43, 113, 22, 10,
61, 31, 18.

## Rollout hardening (engineering M8, merged d4e31ab..bb0d6a6) — 22:21
local/hardening.js + tests/hardening.test.js (44/44) + docs/hardening.md, all behind UNO_HARDEN=1.
Unset: install() returns inert no-ops, creates no tables, adds no headers or RPCs, so local behaviour is
byte-identical to d4e31ab. Three server.js hook points added by me (the module never edits server.js):
(1) install + Object.assign(RPC, hardening.rpcs); (2) send() merges hardening.headersFor() over the base
headers; (3) hardening.onRequest() short-circuit before the OPTIONS branch.
Flag on: nosniff, DENY framing, no-referrer, CSP default-src 'none', no-store, HSTS only behind
X-Forwarded-Proto https; CORS allowlist from UNO_ALLOW_ORIGINS with Vary: Origin and Arabic 403 for a
browser origin not listed (requests without Origin still served); revoked-token 401 audited as
revoked_token_used; new RPCs session_revoke and session_revoke_all; permission denials audited.
Cross-review fixes I made while integrating:
- the hardening test patched a temp copy of server.js but its cleanup unlinked the real server.js once the
  hooks were already in place; patched() now detects the integrated server and cleanup never deletes it.
- signTok was deterministic per second, so two logins in the same second shared a token and revoking one
  revoked both. Tokens now carry a jti nonce; revocation and session_revoke_all key on it.
Known limit, left as documented: denial audit classifies by response message text, not by error code.
Flag on needs UNO_ALLOW_ORIGINS set for browser page testing (e.g. http://127.0.0.1:8901); with the flag
off the old `*` CORS applies. Every suite re-run green with UNO_HARDEN unset and set: 27, 47, 24, 43, 18,
113, 22, 10, 61+23, 31, 44.

## Staff app (engineering M6, merged f46af1e..565717f) — 22:31
local/staff.js + staff_schema.sql + staff_seed.sql + tests/staff-api.test.js (77/77) + the seven staff2
pages and assets/staff2-app.css. I added the three wiring points in server.js: the two schema/seed execs
after acct_seed (both idempotent), the install line, and staffMod.R on the existing Object.assign.
Cross-reviewed against upstream 0136/0139/0142/0144/0145 (I have the migration text; M6 did not):
- RPC names match upstream exactly: job_create, job_assign, job_set_status, job_check, job_add_part,
  jobs_list, job_get, jobs_items_search, job_photo_add, job_photos, hr_checkin/out/today/attendance_list/
  leave_request/leave_list/leave_decide/leave_cancel, task_create/task_done/tasks_list, mgr_overview.
  Parameter names keep the upstream p_* convention, so a client written against upstream works unchanged.
- Parts consume stock at approval (upstream _job_consume), inside the same transaction as the status
  change, one ledger move per part keyed job-part-<part id>; a part with no stock refuses the approval
  and leaves the job in pending_approval. Upstream honours allow_negative on the item setting; local
  refuses instead, which is stricter, not looser.
- Two 0144 rules were missing and I added them: at most 30 photos per job, and no photos on a closed or
  cancelled job. tests/staff-fixes.test.js 19/19 covers both plus the single-consumption invariant.
Known local deviations, deliberate: photos are a path identity with an optional data-URL (no object
storage), chats are a local demo table, and the shared client is inlined in each staff2 page instead of
assets/staff2-app.js.
Verified in a real browser at 390x844 against the local backend, logged in as tech@uno.local: home, jobs,
job and report all load real data (token, staff_me, jobs_list, chats_list, staff_report all 200), demo
rows carry بيانات تجريبية, no console errors, no horizontal overflow. Screenshots: /downloads/out/
staff-staff2-home.png and staff-staff2-jobs.png. Visual defects to hand back to M6: the greeting in the
home header is clipped ("مساء الخير …" loses the name), the date is cut ("نوفم…"), the مساعد أونو card on
home sits under the bottom dock, and the jobs-page hint card shows the robot illustration twice.

## Power-cut recovery + honest cash tie — 22:33
tests/recovery.test.js 254/254. It SIGKILLs the server six times mid-sale and three times mid-purchase
receipt at delays from 0 to 9 ms, restarts after each kill, and checks fourteen database invariants plus
sqlite quick_check: no invoice without lines, no orphan line or payment, paid_total equal to its payments,
no journal entry without balanced lines or with a header that disagrees with its lines, exactly one sale
journal per invoice and none without one, no duplicate idem booking, purchase headers with lines, no
received purchase without a stock move. It then replays the offline queue for every crashed sale and every
crashed receipt and proves each books exactly once, stock moves exactly once, and the drawer still equals
float plus booked sales. One trial kills a writer inside an open BEGIN IMMEDIATE and proves the row is
gone after restart. Money checks after every kill: stock ledger reconciles, trial balance balanced,
inventory GL ties to stock value, GL cash equals every cash payment booked exactly once.
Found while writing it: erp_trial_balance reports ties_treasuries false as soon as any cash sale is paid,
because POS cash credits ar_cash_main while the drawer sits outside core_treasuries (upstream 0117/0121
behave the same, 0123 does the same comparison). That would show the manager a red tie every day. The
report now also returns cash_ties, cash_gl, treasury_cash and drawer_cash, where drawer cash is what the
drawers hold from operations (open shifts at expected, closed at counted, opening float excluded because
it is never posted). ties_treasuries keeps its upstream meaning. The ERP screen still shows the old flag;
wiring the breakdown into the screen is M7's file, so it waits for their bundle.

## Reports depth: daily sales + item profitability — 22:36
Two new local RPCs (no upstream counterpart, added because the manager needs them daily):
- erp_sales_daily (from/to or days, default last 14): per day invoices, subtotal, discount, VAT, gross,
  returns and their count, the cash / card / other split from core_payments, net sales and average basket,
  newest day first, plus totals. Returns count on the day they were made.
- erp_item_profit (from/to or days, default last 30): per item quantity sold, revenue net of VAT and of
  the document discount (allocated by line value), cost of goods from the sale stock moves, returned
  quantity and value with cost reversed at the sale's unit cost, margin and margin percent, sorted by
  margin, plus totals.
Both refuse a cashier (accounting.view or pos_report). tests/reports-depth.test.js 22/22: two sales cash
and card, one cash return through a manager drawer, daily counts/gross/split/basket/returns/net, rice
3 sold then 2 after the return, cost 57.00, revenue 66.68 net, margin consistent, water present, totals
equal the rows, sort order, cashier refused on both, empty range returns zeros.
Note for the till: a manager refund needs the manager's own open drawer with cash in it (recorded policy
from 0121, not a bug).

## Staff app permission matrix per role — 22:37
Tests/staff-perms.test.js 17/17. Every staff RPC called as admin (core), manager, cashier and technician
against a fresh local backend. allow = 200, deny = Arabic FORBIDDEN. Upstream rule source: 0136 jobs.assign /
jobs.approve and _job_can, 0139 hr.self / hr.manage, 0142 parts, 0144 photos, 0145 manager overview.

  rpc                 admin                 manager               cashier               tech
  jobs_list           allow                 allow                 allow                 allow
  job_get             allow                 allow                 deny                  deny
  job_create          allow                 allow                 deny                  deny
  job_assign          allow                 allow                 deny                  deny
  job_check           allow                 allow                 deny                  allow
  job_photo_add       allow                 allow                 deny                  allow
  job_add_part        allow                 allow                 deny                  allow
  hr_today            allow                 allow                 allow                 allow
  hr_checkin          allow                 allow                 allow                 allow
  hr_attendance_list  allow                 allow                 deny                  deny
  hr_leave_request    allow                 allow                 allow                 allow
  hr_leave_list       allow                 allow                 allow                 allow
  task_create         allow                 allow                 deny                  deny
  tasks_list          allow                 allow                 allow                 allow
  mgr_overview        allow                 allow                 deny                  deny
  staff_me            allow                 allow                 allow                 allow
  staff_report        allow                 allow                 allow                 allow
  chats_list          allow                 allow                 deny                  allow

Reading: job_check, job_photo_add and job_add_part show allow for the technician because the matrix calls them
on a job assigned to him (sj-demo-3 is unassigned and is denied to him, which is the _job_can rule). The
cashier has no jobs permission at all, so every job RPC and the manager overview are denied, and he still
gets an empty list rather than an error. Chats are local-only: chats.reply is granted to technician and
manager, so the cashier cannot read or answer them. hr_self is granted to cashier and technician, so
attendance and leave are open to them while hr_attendance_list (hr.manage) is not.

## M6 visual fixes verified (901e328) — 22:42
Merged onto aba29ff; the commit touches only assets/staff2-app.css and the seven staff2 pages, nothing of mine.
Re-checked in a real browser at 390x844 against the local backend as tech@uno.local, top and bottom of each page:
- the home greeting now shows the whole name ("مساء الخير فني") and the date is complete ("الاثنين، 30 نوفمبر · فرشوط");
- the مساعد أونو card sits clear of the dock once scrolled, with .sa-body carrying 112px of bottom padding;
- one robot illustration instead of two;
- no horizontal overflow, no console errors, every RPC 200.
Screenshot of the bottom of home: /downloads/out/staff2-home-bottom.png.
All suites green with UNO_HARDEN unset and set: 27, 47, 24, 43, 18, 113, 22, 10, 61+23, 31, 44, 77, 19, 17, 254, 22.

## Staff app end-to-end linkage + error states — 22:45
tests/staff-e2e.test.js 63/63, one run over the whole cycle on a fresh backend:
manager creates a job with a three-point checklist and a part taken from stock (p-yogurt, 4), the create is
idempotent on the client ref, he assigns the technician, the technician checks in (a second check-in the same
day is refused with ALREADY), the job goes on_the_way then in_progress, a bad transition is refused, every
checklist item is ticked, the technician is refused when he tries to approve his own job, he sends it to
pending approval, the manager overview shows exactly one job waiting, stock is untouched until approval,
the manager approves, stock drops by exactly 4, exactly one job stock move exists, a second approval is
refused so nothing is deducted twice, the ledger reconciles, the task the manager created shows on the
technician list and comes back done, the technician's chat reply is stored and the chat moves to waiting,
a duplicate photo path returns the same id, then the cashier opens a shift and sells two of the same item:
stock is the job level minus 2, the duplicate sale replays instead of booking twice, trial balance balanced,
inventory GL ties to stock, cash ties to treasuries plus drawers, the sale shows in the daily report and the
item in item profitability.
Then a SIGKILL and restart: the job is still approved, the part still marked consumed, the checklist complete,
the history intact, attendance, task and chat all survive, stock is unchanged, and a second approval after
the restart is refused. Error states asserted on top: unknown job id (NOT_FOUND), part with no quantity
(QTY), part on an unknown item (ITEM), part on an approved job (STATE), empty task title (TITLE), leave with
reversed dates (DATE), bad attendance range (DATE), empty chat body (BODY), forged token (401).
Found and fixed while writing it: a job part consumed on approval moved stock but posted no journal, so the
inventory account stopped tying to the stock ledger (upstream 0142 has the same hole: the stock move is
inserted with no accounting hook). Local now posts one entry per consumed part on approval, Dr ar_cogs_parts /
Cr ar_inventory_goods at the move's unit cost, keyed job_part/<part id> so it is idempotent. That is a
deliberate addition beyond upstream and it is what keeps ties_inventory honest.
All suites green with UNO_HARDEN unset and set: 27, 47, 24, 43, 18, 113, 22, 10, 61+23, 31, 44, 77, 19, 17,
63, 254, 22.

## Expense voucher contract + M7 follow-up — 22:56
erp_expense_create now honours the whole sheet the screen sends: treasury_id (the money leaves that treasury
and a payment move with an EXP- voucher number, the party and the note is written), with_vat (14% VAT on the
net, carried as input VAT on the journal), note, payee as the description fallback, and client_ref for
idempotency. core_expenses gained treasury_id, vat, client_ref, no and note, added on an existing file by a
pragma-guarded ALTER. hookExpense credits the treasury's own cash role and splits the VAT line, so a voucher
paid from a treasury no longer credits the wrong place and the trial balance keeps tying. Note on the kind:
core_treasury_moves only allows the upstream kinds, so the outflow is a 'payment' whose number starts EXP-.
tests/erp-expense.test.js 15/15: VAT 140 on 1000, treasury down 1140, move carries EXP- and the note, trial
balance balanced, cash ties, duplicate client_ref replays with the treasury unchanged, an expense above the
balance and an unknown treasury are refused, zero refused, cashier refused.
M7 follow-up f914e3f merged; their browser suite is now 114/114 including a 390px mobile pass with overflow
checks. The four mobile defects they saw in my files are next: raw kind pill on treasury payment rows,
remaining amount overlapping the status pill on invoices, the top bar title sticking to the last opened
screen, and ui.steps drawing the last step as a bare number badge.
All suites green: 27, 47, 24, 43, 18, 113, 22, 10, 61+23, 31, 44, 77, 19, 17, 63, 254, 22, 15, 114.

## M7 mobile defects — labels and treasury overlap (5aa98b3)
- `erp2-books` treasury rows: `supplier_payment` and `opening` now have Arabic/English labels and a warn tone instead of the raw kind string in the pill.
- `u2t-row` at <=560px: doc cell wraps (number then chip, ellipsis), amount pinned end and `nowrap`, balance pinned end. Kills the amount-over-pill overlap.
- erp screens suite 114/114 green.
- Still open from the same bundle: erp2-invoices mobile remaining-amount overlap, erp2-chrome mobile topbar title stuck on the last route, kernel `ui.steps` last step as a bare number.

## M7 mobile defects — pass 2: title, steps, invoice row (390x844, live backend)
- `erp-kernel.js`: the top bar title is written once when the shell is built and never moved with the route, so on phones the header stayed on whichever screen the app opened with. `renderScreen` now syncs `.topbar-title` from `currentTitle()`; verified on three screens (فواتير الموردين / الخزائن والبنوك / فاتورة مشتريات), each showing its own name.
- `ui.steps`: a flow sitting on its last step (a paid invoice) was rendered `active`, which printed a bare step number ("6") next to "مدفوعة". The last step now reads `done` (check) whenever the index reaches it. Verified on a partially paid invoice: 6 steps, six checks, label "مدفوعة".
- `erp2-invoices` phone table: status pill could overflow its column and paint over the remaining amount. Column widths rebalanced (doc 42 / state 26 / remaining 32), the pill wraps to two lines instead of clipping ("مدفوعة جزئيًا" now fully readable), amount pinned to its column. Measured overlap 0px, chip clip 0px at 390px.
- `erp2-books` treasuries phone rows: doc cell wraps number + kind pill, amount and balance pinned end. Measured overlap 0px; movement row reads "PV-00002 · سداد مورد · مورد البضاعة الجملة · الخزنة الرئيسية · −1,500.00 · 7,500.00".
- erp screens suite 114/114.

## Concurrency, duplicate taps, junk input and restart mid-shift — 23:10
New suite `tests/concurrency-cases.test.js`, 33/33, run against a spawned backend on a temp db.
- Six simultaneous "open shift" taps with one idem key: one shift, five replays, second shift refused.
- Six taps of one sale (same idem): one invoice, one stock move, cash taken once, five replays.
- Six different sales racing for three units of stock: exactly three book, stock never goes negative, every loser gets an Arabic refusal.
- Five taps of one drawer expense: one voucher, drawer hit once.
- Four taps of one supplier payment with one client_ref: one payment row; three different payments racing the remaining balance: no overpay, treasury never negative.
- Restart: SIGKILL mid-shift, restart, the shift survives, expected drawer unchanged, sales count unchanged, selling and closing still work, a closed shift refuses sales.
- Junk: 29 malformed calls (empty payloads, null lines, 61-item carts, qty 0 / "abc", negative price and discount, unknown payment method, unknown drawer move type, 1e999 amounts, 900-char ids, unknown rpc) - no 500s, every refusal is a 400 with an Arabic message, server still healthy afterwards.
- After all of it the trial balance ties and stock reconciles.

### Defect found and fixed: a bad date silently changed a report's period
SQLite compares dates as text, so `as_of: '2026-02-30'` or `from: 'last week'` filtered nothing and a report answered for a different period than the one on screen. `local/server.js` now has `asDay()` and every date parameter runs through it: trial balance `as_of`, stock balances `as_of`, stock summary / ledger `from`/`to`, stock move and stock count dates, voucher and transfer dates, expense date, purchase date, supplier payment date, purchase list `from`/`to`, receivables collection date. A bad date is now `DATE: التاريخ غير صحيح (...)`.
Regression after the guard: accounting 47, accounting edge 24, reports depth 22, receivables 18, inventory 22, expense 15, pos2-api 113, local edge 10, auth 35, hardening 44, full cycle 43, recovery 254, staff 77/63/19/17, screens 114.

## Internet cut at the till — 23:15
New suite `tests/offline-cycle.test.js` (12/12, playwright against a spawned backend and the repo served statically).
- Connection cut mid-service: a cash sale is kept in IndexedDB with its own idempotency key and an `OFF-<device>-0001` number, and the header drops to the offline state.
- A page reload while still offline keeps the queued sale.
- Connection back: the queue empties, the sale books exactly once (shift sales count +1), the cash is counted once, and the warehouse total falls by exactly the quantity sold.
- A card attempt offline never queues: the till says cash only and the queue stays at zero.
- No page errors.

### Defect found and fixed: a till sale could book without moving stock
`pos_sale` only moved stock for a line that carried `warehouse_id`, and the till sends the line without one when no warehouse is selected (UnoLive has no `wh` yet on the pay screen). The sale then looked complete while the ledger never moved, so stock drifted against reality and only surfaced later at a count. `pos_sale` now falls back to the first active warehouse for any stocked line that arrives without one, before the availability check and the stock move. Proved directly: the same sale with and without `warehouse_id` now deducts stock both times (200 -> 198 -> 196 on p-water).
Regression: concurrency 33, pos2-api 113, full cycle 43, all green after the change.

## Staff app on a bad signal, and a held cart across a restart — 23:20
New suite `tests/staff-dupes.test.js`, 22/22, plus five hold cases added to `tests/concurrency-cases.test.js` (38/38).
- Four taps of "add part": one part row; the job shows it once.
- Four taps of "create task": one task; the list shows it once.
- Four taps of a chat message: the customer thread holds one copy.
- A second check-in the same day is refused, not doubled.
- 24 malformed staff calls (empty payloads, unknown job/user/chat, qty 0 / "abc" / -3, bad priority, bad schedule, script data-URL as a photo, 900-char search, bad leave dates): no 500s, all 400 with Arabic messages.
- SIGKILL in the middle of the job: job and part survive, the replayed "add part" adds nothing, the customer message is still one copy, the technician finishes, the manager approves, and approval consumes the part exactly once (stock -2, one `job_consume` move).
- Till: five taps of hold make one held cart; the cart survives SIGKILL; it can be recalled exactly once; the recalled cart still sells.

### Defects found and fixed: duplicate writes on a slow phone
`job_add_part`, `task_create`, `chat_send` and `pos_hold_save` had no idempotency key, so a double tap wrote the part, the task, the customer-visible message or the held cart twice. Each now accepts `p_client_ref` (or `p_idem`), returns the first row on a replay, and the three staff tables plus `core_hold_carts` got a `client_ref` column with a unique index through a pragma-guarded ALTER (existing databases upgrade in place).
Regression: staff 77/63/19/17, pos2-api 113, full cycle 43, recovery 254, local edge 10, auth 35, hardening 44, accounting 47/24, inventory 22, expense 15, reports 22, receivables 18, offline cycle 12, screens 114.

## Manager double-tapping a sheet, and a dropped submit — 23:25
New suite `tests/erp-double-submit.test.js`, 8/8 (real browser, real backend).
- Five taps on "Post" in the receipt voucher sheet post one voucher, the treasury moves once, and exactly one movement row carries the amount.
- A request dropped at the network layer leaves the sheet open with a message instead of closing it, and the retry posts exactly one voucher.
- Five taps on "Save & send to receipt" in a new purchase invoice create one invoice.
- No page errors.

### Defect found and fixed: every tap minted a new idempotency key
`erp-accounting.js` and `erp-purchasing.js` called `U.util.uid('ref')` inside the submit handler, so each tap produced a different key and the server had no way to see the second as a repeat. Each sheet now keeps one key for as long as it is open (cleared on success, kept on failure so a retry after a dropped connection is recognised), and the submit button is disabled while the request is in flight. erp screens 114/114 after the change.

## Reports under a live shop and across a restart — 23:27
New suite `tests/erp-reports-live.test.js`, 11/11.
- The daily sales report renders with its period stated and numbers in it.
- A cash sale rung up on the till shows on the next look at the screen.
- The backend SIGKILLed and restarted under the open screen: a range chip reloads instead of leaving a stale period, the numbers still include the sale, and the server agrees with what is on screen.
- The item profitability report renders and lists what sold.
- No page errors.
No defect here: the reports reload from the server on every range change and survive the restart.

Also confirmed with `UNO_HARDEN=1`: full cycle 43, concurrency 38, staff dupes 22 all green in the hardened configuration too.

## A shop day with the field team in it — 23:28
New suite `tests/day-with-jobs.test.js`, 22/22: open shift, cash sale, a job created by the manager and worked by the technician (part pulled from the same stock), financial approval, a treasury expense, the shift closed with the computed drawer, then the books: trial balance balanced, inventory GL ties the stock ledger, stock ledger agrees with cached levels, P&L carries both the sale and the job cost, VAT output equals input plus net, the manager overview answers, and the job shows approved.

### Defect found and fixed: a manual stock move changed the ledger without the books
`erp_stock_move` (opening balances and adjustments) moved quantity and value in `core_stock_moves` and posted nothing to accounting, so `ties_inventory` came back false and the trial balance flagged a broken tie the moment anyone entered an opening balance by hand. A manual opening/adjustment move now posts its own entry: inventory against opening equity when it goes up, a stock loss against inventory when it goes down. Purchases, sales, returns and transfers keep their own hooks. Proved: the same day now ties inventory after a hand-entered opening balance.
Regression: inventory 22, accounting 47, edge 24, reports 22, receivables 18, expense 15, concurrency 38, recovery 254, staff dupes 22, pos2-api 113, full cycle 43.

## A form whose connection drops mid-submit — 23:38
New suite `tests/erp-drop-connection.test.js`, 17/17 (real browser, request aborted at the network layer).
- New purchase invoice: a dropped save leaves the form open with the supplier, quantity and note still there, the manager is told it did not go through, nothing is created, and the retry creates exactly one invoice.
- Receive sheet: a dropped submit keeps the counted quantities on screen, moves no stock, and the retry receives the goods and moves stock by the ordered quantity once.
- Staff screen (staff2-jobs) with the whole API unreachable: it still renders, says something readable instead of a blank page, and throws no errors.

### Defect found and fixed: a stray change after the draft was cleared
After a purchase invoice saved, the draft is cleared, but the document-level change listener and the line handler still ran against it, so an edit landing in that window threw `Cannot read properties of undefined (reading 'lines')` in the page. Both now return quietly when there is no draft. erp screens 114/114 and double submit 8/8 after the change.

## Full regression, normal and hardened — 23:47
Every suite in the repo run twice: once as a shop runs it, once with `UNO_HARDEN=1` (server refuses sloppy input instead of repairing it). Same result in both configurations, nothing skipped.

Server and data suites (19):
| suite | passed | suite | passed |
| --- | --- | --- | --- |
| full cycle | 43 | hardening | 44 |
| accounting | 47 | local edge | 10 |
| accounting edge | 24 | auth | 35 |
| expense | 15 | pos2-api | 113 |
| inventory | 22 | recovery | 254 |
| receivables | 18 | reports depth | 22 |
| staff api | 77 | staff e2e | 63 |
| staff cross-review | 19 | staff perms | 17 |
| concurrency cases | 38 | staff dupes | 22 |
| day with jobs | 22 | | |

Browser suites against a live backend (6): ERP screens 114, offline cycle 12, double submit 8, reports live 11, drop connection 17.

**1067 checks green with the flag off, the same 1067 green with it on.** No flake appeared in either pass; the browser suites were re-run alone after the first parallel attempt hit its time limit, and each passed on its own.

## Stopping someone, or changing their role, while they are signed in — 23:51
New suite `tests/role-revoke.test.js`, 20/20 (real backend, both configurations).
- A manager stopped in the staff list cannot do a manager-only action with the token already on their phone, cannot even read a table, cannot sign in again, and their stored refresh token is refused and their sessions cleared.
- Nobody else is affected: the cashier signs in and opens a shift in the same moment, and still cannot touch item settings.
- Reinstating them works at once, no waiting for a token to expire.
- A demotion (manager to cashier) takes effect on the live session: the manager-only action is refused while selling still works. A promotion does the same in reverse.
- A stopped cashier cannot ring a sale with the token in their hand, and nothing is booked.
- The audit trail keeps who sold and in what role, and records the refused attempt after the stop.
- The sign-in screen and the session say the account is stopped instead of pretending the password was wrong, and a stopped account's correct password does not count toward the lockout.

### Defect found and fixed: stopping someone changed nothing
`ctxOf` looked up the role without reading `admin_roles.active`, and the sign-in path never checked it either, so a person removed from the staff list kept every right for as long as their phone held a token, could sign in again with their old password, and could keep refreshing forever. Proved against the old code: a stopped cashier rang `INV-00002` and a stopped manager kept the manager-only action. The role row's `active` flag is now checked on every request, at sign-in and at refresh; a stopped refresh clears that user's sessions; the refusal is written to the audit trail once per person per five minutes; and the client ends the session with reason `account_disabled` and says "الحساب موقوف، راجع المدير" rather than a wrong-password message.
Regression: m3-auth 40/40 (both flags), role revoke 20/20 (both flags), staff perms 17, staff api 77, pos2-api 113, full cycle 43, local edge 10, day with jobs 22, concurrency 38, recovery 254, hardening 44.

## Hand-made money and stock movements leave one balanced trail — 23:56
New suite `tests/manual-trails.test.js`, 30/30 in both configurations.
- Cash in and cash out by hand: the drawer's expected amount follows each one, one movement row each, and the same request sent twice is one movement with the drawer unchanged.
- Opening stock entered by hand: one ledger movement, the level rises by exactly the entered quantity once, and a repeat writes nothing.
- A downward adjustment: the level falls by exactly the amount, and the stock ledger's value moves by the same 800 the inventory account did (+1000 opening, -200 damage).
- A treasury opened with a starting balance, then a treasury expense: the balance falls once, one treasury movement, a repeat is a replay.
- A transfer between two treasuries: exactly two legs, one out and one in, a repeat is a replay.
- At the end: the trial balance is balanced, no posted entry is lopsided, no journal line is orphaned, and the drawer holds exactly the two movements that were made by hand.
No defect here: the idempotency keys on `pos_cash_move`, `erp_stock_move`, `erp_expense_create` and `erp_treasury_transfer` all hold, and the hooks post one balanced entry per movement.

## Security pass: tokens, sessions and the doors around the screens — 00:00
New suite `tests/security-pass.test.js`, 42/42 in both configurations.

### Defect found and fixed: the signing key was written in the source
`SECRET = 'uno-local-dev-secret'` sat in the code, so anyone holding a copy of the build could mint a valid token for any account, admin included, and the server would accept it. Proved against the old code: a token signed with that literal read `products` and called functions as the admin. The installation now makes its own 32-byte key on first run, keeps it beside the database (mode 600), and reuses it, so a restart does not sign everyone out. `.db.secret` / `*.secret` are ignored by git. Proved: the old literal is refused, a wrong-key signature is refused, an expired signature is refused, a genuine token still works after a restart.

### Defect found and fixed: signing out left the token alive
`/auth/v1/logout` deleted the refresh token and nothing else, so the access token in a stolen browser kept working for its full hour. Proved against the old code: the token still read tables after sign-out. Sign-out now writes the token's `jti` to `auth_revoked` (expired rows pruned), `ctxOf` refuses a revoked `jti`, and the client sends its token when it signs out. Proved: the access token is refused immediately, it cannot call a function, the refresh token that went with it is dead, and a fresh sign-in works.

Also proved, all green:
- No token at all cannot read a table or call a function.
- Direct POST/PATCH/DELETE on a table is not a door (404); tables outside the allow-list are not readable; a cashier may read their own role row but not another person's and not the list.
- A cashier calling manager functions directly is refused at every one tried: expense, transfer, purchase, stock move, voucher, manager PIN.
- A refresh token works once and dies with the exchange.
- A manager approval token cannot be spent twice, cannot be spent on a second sale, is refused past its five minutes, and cannot be used by a different person; retrying the same sale is still one sale.
- A user row changed under an open session (renamed) keeps the same rights and gains none; a role change in the database takes effect on the open session.
Regression: role revoke 20, manual trails 30, m3-auth 40, staff perms 17, staff api 77, staff e2e 63, staff cross-review 19, staff dupes 22, pos2-api 113, full cycle 43, local edge 10, day with jobs 22, concurrency 38, recovery 254, reports depth 22, accounting 47/24, expense 15, inventory 22, receivables 18, hardening 44, ERP screens 114, offline cycle 12.

## Returns and voids through the drawer — 00:01
New suite `tests/returns-drawer.test.js`, 35/35 in both configurations.
- A cashier is refused at the return function; the manager takes a partial return and the refund comes out of the operator's own drawer in cash, to the piaster.
- The stock comes back once; the same return sent twice is one return, the drawer does not move twice and the stock does not come back twice (one return row, one return line).
- Closing out the invoice from a second drawer: the refund leaves the drawer of whoever handled it, not the first one.
- Returning more than was sold is refused; an invoice past the 14-day window is refused with `WINDOW` and goes through with the manager approval token.
- Voiding a paid cash invoice: the money returns to the drawer it came from, the invoice is marked cancelled, a second void is refused, and an invoice that already has returns cannot be voided (only returned).
- The drawer matches its own movements to the piaster; the books balance; no posted entry is lopsided; the returns account (400201) carries the refunds; the stock ledger still matches the inventory account.

### What I checked and found, honestly
I suspected void was unreachable because no seeded role carries `pos_void`. It is reachable: `hasPerm` already treats `core` as every permission, so the admin path worked all along, and a manager gets there with the approval token (the intended two-person rule). To stay faithful to the upstream text I made both functions say `pos_void or core` / `pos_return or core` explicitly, and made the admin's nine till keys explicit in the seed and in a guarded grant migration for databases created before them. No behaviour changed; nothing was broken.
Regression: pos2-api 113, full cycle 43, hardening 44, accounting 47, reports depth 22, staff perms 17, security pass 42.

## The purchase chain end to end — 00:03
New suite `tests/purchase-chain.test.js`, 38/38 in both configurations. The two-person rule is exercised for real: the manager buys and receives, the admin approves and pays.
- The manager creates the purchase invoice; the same order twice is one order; it waits for its goods.
- Receiving more than ordered is refused; the receipt raises stock by exactly the quantity and the ledger by exactly the goods value; the same receipt twice receives nothing more.
- The manager cannot give the financial approval or pay it (refused at both).
- The admin approves: the inventory account takes the goods value once, the receipt wrote its own entry once, and approving again posts nothing.
- Two payments: the treasury falls by each, the same payment twice pays once, paying more than is left is refused, the invoice ends paid in full with exactly two supplier payments.
- Books: balanced, no lopsided entry, what we owe suppliers back to zero for this chain, stock ledger still matching the inventory account.
- Two approvals pressed at the same moment: one succeeds, the other is refused, one entry posted; the same payment pressed twice pays once.

## Open: the day boundary at local midnight — found 00:03
`tests/day-with-jobs.test.js` was green at 23:49 and fails two checks from local midnight onward: "approval costs the parts against profit" (COGS unchanged) and "inventory GL ties the stock ledger". It reproduces on the code from before this session's changes (checked at b08bc96 and a8c5262), so nothing here caused it. The likely cause is that the server dates its work with `new Date().toISOString()` (UTC) while the shop's day is Cairo local time: between 00:00 and 02:00 local the server still thinks it is the previous day, so an entry lands in the previous month's period while the report asks for the current month. Next pass: pin the server's day to the shop's timezone, re-run, and record it.

### Fixed: the shop's day is the shop's, not UTC — 00:13
Root cause of the midnight failure above. The server dated its business day with `new Date().toISOString()` (UTC), so between 00:00 and 02:00 Cairo every invoice, journal entry, stock move and report window carried the previous day, and the monthly P&L answered for the previous month. The job-parts cost entry was the visible symptom: staff.js already used the Cairo day, accounting did not, so the two landed in different periods.

What changed:
- One shop-day definition in `local/accounting.js` (`Africa/Cairo`, `UNO_TZ` override), which every accounting module already takes `today` from, so entries, periods, receipts, expenses and vouchers now use it.
- `local/server.js`: the sale's `doc_date`, the payment's `paid_at` (both cash and card), and the seeded opening entry (the seed's `date('now')` is substituted with the shop day at first run).
- `local/staff.js`: its Cairo-day helper honours `UNO_TZ` too.
- `erp_sales_daily`: returns are filed under the shop day of their timestamp instead of the UTC date, so a return taken after midnight no longer lands on the day before its sale and no longer creates an empty row.
- The invoices screen and the purchasing range picker compute their date range in the shop's day (`assets/erp2-invoices.js`, `assets/erp-purchasing.js`), so an invoice created at 00:30 is not filtered out of "this month".
Proved: at 00:04 local a sale books `2026-12-01`, and `erp_pnl range month` answers `2026-12-01..2026-12-01`. Two tests that had encoded the UTC day were corrected to the shop day (accounting edge's closed-period test, reports depth's "one row for today").
Full regression, both flag states, all green: 24 server suites (1067 checks before tonight's additions, now 1180+) plus the six browser suites: ERP screens 114, offline cycle 12, reports live 11, double submit 8, drop connection 17.

### Remaining UTC-date sweep (next pass, not yet done)
The same `toISOString().slice(0,10)` habit still exists in 12 client files, 52 places. The two that were actually hiding documents are fixed. The rest, in order of risk:
- `assets/admin2.js`, `admin2b.js`, `admin2c.js` (the older admin panel, ~40 of them): the "today" filters, the 14-day chart buckets, the purchase-bill and expense date defaults, and `ymd()`/`ds()` used as range ends. Any of these can show yesterday's data after midnight, and a bill created then is dated yesterday.
- `assets/erp-inventory.js`, `erp-kernel.js`, `erp2-invoices.js` (one left), `staff-crm.js`, `staff-home.js`, `staff-hr.js`, `staff-quote.js`, `store-core.js`: mostly timestamps and display, but each needs a look to separate a business date from a moment in time.
Rule for the sweep: a business date (doc_date, bill date, range end, "today" filter, attendance day) uses the shop day; a timestamp keeps UTC.

### The rest of the UTC-date sweep — 00:16
All 46 remaining places in 11 client files now use one shared `SHOPDAY()` helper (Africa/Cairo, `UNO_TZ` override): `admin2.js`, `admin2b.js`, `admin2c.js` (the older admin panel: today filters, the 14-day chart buckets, purchase-bill and expense date defaults, `ymd()` and `ds()` range ends), plus `erp-inventory.js`, `erp-kernel.js`, `staff-crm.js`, `staff-home.js`, `staff-hr.js`, `staff-quote.js`, `store-core.js`, `app.js`. A timestamp still keeps UTC; only business dates moved.

New suite `tests/panels-smoke.test.js`, 15/15 (real browser, real backend): the older admin panel, the staff home and jobs screens, the storefront, the till shift screen and the ERP invoices screen all load with no uncaught error and render readable content; the helper answers with the Cairo day and converts a 23:30 UTC timestamp to the next Cairo day; and an invoice created a moment earlier appears on the invoices screen.
Browser regression after the sweep: ERP screens 114, offline cycle 12, reports live 11, double submit 8, drop connection 17.

## Large data — 00:20
`tests/bench-large-data.test.js` builds a shop with years of history on a fresh database and times the screens a real user opens: 50,000 invoices (100,000 lines, 50,000 payments), 100,000 stock movements across 2,000 products in one warehouse, plus the seeded chart of accounts and demo catalogue. Every case carries a ceiling, so a regression turns the suite red instead of passing quietly.

Measured on that database (admin, local SQLite):

| Screen | Time | Ceiling |
| --- | --- | --- |
| Till: open screen settings | 11 ms | 400 ms |
| Screen meta (stock and purchase screens) | 142 ms | 2500 ms |
| Till: item search by name | 4 ms | 400 ms |
| Till: shift open | 3 ms | 600 ms |
| Till: sell one item (invoice + lines + payment + stock + journal) | 32 ms | 900 ms |
| Till: drawer expected | 3 ms | 400 ms |
| Daily sales, 14 days | 19 ms | 1500 ms |
| Trial balance | 23 ms | 1500 ms |
| Profit and loss, month | 3 ms | 1500 ms |
| Item profitability, 30 days | 118 ms | 2000 ms |
| Stock ledger, page 1 | 52 ms | 800 ms |
| Stock ledger, one item | 3 ms | 400 ms |
| Stock ledger, search by item name | 218 ms | 800 ms |
| Stock ledger, deep page (page 250 at 200/page) | 290 ms | 800 ms |
| Stock summary | 250 ms | 1200 ms |
| Purchases list, month | 2 ms | 1200 ms |
| Journal list, month | 4 ms | 1200 ms |

Correctness on the same database: the daily sales report still adds up to the invoices behind it, and the trial balance is still balanced.

### Fixed: the stock ledger read the whole table — 00:20
The ledger was the one screen that did not scale. It loaded every movement in the shop into memory (`select * from core_stock_moves order by seq desc`), filtered in JavaScript, then sliced the page out of the array, and its name search ran a separate products lookup per row. On the bench database that was 996 ms for page 1 at 100,000 movements, and it grows with the shop's history: a few years of trading would put it into seconds and hold the whole ledger in memory for every request.

Now the filters, the count, the in/out totals and the page all run in SQL with the search joined to products, plus an index for the common warehouse-and-date view (`core_stock_moves_wh_date`). Same answers, page 1 went from 996 ms to 52 ms, and the deep page and the name search stay under 300 ms. `erp-inventory` 22/22, `staff-api` 77/77 and `concurrency-cases` 38/38 still green after the change.

## Power cut, hard restart and a shared file — 00:22
New suite `tests/power-cut.test.js`, 60 checks. It kills the server with SIGKILL while a sale is in flight, nine times at different moments (0, 2, 4, 7, 11, 16, 24, 34, 45 ms into the request), then switches the shop back on and inspects the file with the server down. 4 of the cuts landed before the commit, 5 after it, and all 9 left a journal or wal file behind, so the hard cases were really exercised and not only the tidy ones.

What holds after every cut, checked against the file itself rather than the app's opinion of it:
- `pragma integrity_check` is ok and a fresh process opens the same file.
- No half-sale: no invoice without lines, no draft shell left behind, no invoice without its journal entry, no entry without lines, every sales entry balanced, every invoice's payments equal its paid total, every invoice's stock moves equal its lines, no orphan line, payment or movement, no repeated idem key.
- The till keeps its session and its open shift across the hard restart (the signing key lives beside the database), so a power cut does not lock the shopkeeper out or lose the shift.
- The cashier's retry after the cut posts exactly one invoice.
- The worst case for a shop is not a torn sale but a sale the till was told went through and then lost: a sale that returned its number is still in the books after the cut, and the drawer still counts it.

### Fixed: a second process on the file turned a sale into "internal error" — 00:22
SQLite's default wait for a busy file is zero, so with a backup copy, a report export or a second till pointed at the same database, a sale failed the instant the file was held: measured 500 "internal error" with no wait. Two changes: the server now sets `busy_timeout=5000`, and a lock that outlasts the wait returns `409 BUSY` with the shop's retry words instead of a 500. Proved: with another writer holding the file for 400 ms the sale waits and posts one invoice (441 ms total); with a 6.5 s hold it is refused as BUSY, nothing is half-posted, and the retry posts exactly one invoice.
The rollback journal is kept on purpose: WAL needs shared memory, which a shop folder on a network share does not have.

### Correction: what was already covered, and what this suite actually adds
An earlier note in this file said none of the earlier suites kills the process mid-write. That was wrong. `tests/recovery.test.js` (254 checks) already did: six cash sales killed with SIGKILL at 0, 1, 2, 4, 6 and 9 ms into the request, a deterministic kill of a writer holding `BEGIN IMMEDIATE` with partial invoice rows in it, and three purchase receipts killed mid-flight - each followed by a restart, 14 file-level invariants, `quick_check`, stock-once, replay-once and money checks (trial balance, stock reconcile, cash ties). `concurrency-cases` and `staff-dupes` hard-kill the server too.

So the honest split:
- Already covered before tonight: a sale or a receipt torn by a process kill, a partial transaction rolled back, a replay booking once, stock moving once, the books tying after the kill.
- Genuinely new here: (1) a second process holding the same file made a sale fail instantly as `500 internal error`, and a long lock did the same - both fixed, neither was reachable by any earlier suite because none of them opened a second writer on the file; (2) the cut is placed deliberately on both sides of the commit (4 of 9 before it, 5 after, every one leaving a journal file behind), so the after-commit-before-reply window is exercised on purpose instead of by luck; (3) a sale the till was told succeeded is still in the books after the cut, with the drawer still counting it - durability of an acknowledged sale, which the earlier suites do not check; (4) the till keeps its session and its open shift across a hard restart; (5) `integrity_check` (full) rather than `quick_check`, plus per-invoice stock-equals-lines and entry-balance scoped to the invoices this suite made; (6) nine kills in a row, each landing on the state the previous recovery left.

### Residual gaps, stated plainly
- A process kill is not a power loss. SIGKILL leaves the OS page cache and the disk's own cache intact, so this suite proves "no torn state and no lost acknowledged sale when the process dies". It does not prove durability across a physical power cut: that rests on `synchronous=FULL` (the SQLite default here), which is a setting, not evidence about this shop's disk, its cache, or its filesystem. Proving that needs a real power-cut rig or a disk that can be told to drop its cache, neither of which exists here.
- Disk full and a corrupt or truncated file are not exercised at all. A full disk mid-sale is the most likely real-world version of this and is still untested.
- Two server processes writing the same file at once is refused by design; only the waiting path is tested.
- The till's own recovery when the connection dies (typed data kept, retry posts once) is `erp-drop-connection` (17 checks), not this suite.

Regression after these changes: inventory 22, staff-api 77, concurrency 38, manual trails 30, security 42, e2e 43, recovery 254, local edge 10, hardening 44, auth 40, day with jobs 22, returns 35, purchase chain 38, role revoke 20, and the browser suites offline cycle 12, double submit 8. All green.

## Still open
- Large-data timings for the screens not yet measured: customer statement and customer list, supplier list and purchase summary, treasury moves and expense list, VAT report, item card and stock balances, the staff app's job and attendance lists, and the operations themselves (closing a shift with thousands of sales, posting a stock count of 2,000 lines, an invoice of 60 lines, a purchase receipt of hundreds of lines).
- Mobile and desktop UI/UX pass with screenshots of the decisive views.

## Large data on the remaining screens and the day's operations — 00:27
`tests/bench-large-ops.test.js` (27 checks) builds a shop with 40,000 invoices over 180 days, 5,000 of them inside one open shift, 3,000 customers, 3,000 purchases with lines, 5,000 expenses, 20,000 treasury moves, 3,000 staff jobs and 400 days of attendance, then times the screens the first bench did not and the operations a busy day performs.

| Screen or operation | Time | Ceiling |
| --- | --- | --- |
| Customer list (3,000 customers) | 410 ms (was 14,576 ms) | 1500 ms |
| Customer statement, busiest customer (4,000 invoices) | 354 ms | 2500 ms |
| Supplier list (500) | 3 ms | 1200 ms |
| Purchase summary (3,000 purchases) | 6 ms | 1500 ms |
| Purchase list, all time | 8 ms | 2000 ms |
| Treasury moves, page 1 of 20,000 | 139 ms | 1200 ms |
| Treasury moves, deep page | 98 ms | 1500 ms |
| Expense list (5,000) | 48 ms | 1500 ms |
| VAT report, month / all time | 4 ms / 2 ms | 1500 / 2500 ms |
| Item card | 2 ms | 1200 ms |
| Stock balances, page 1 (2,000 products) | 131 ms | 1200 ms |
| Staff job list (3,000 jobs) | 86 ms | 1500 ms |
| Attendance list over 400 days | 4 ms | 1500 ms |
| Manager overview | 5 ms | 1500 ms |
| Close a shift holding 5,000 sales | 4 ms | 4000 ms |
| Post a stock count of 2,000 lines | 354 ms | 5000 ms |
| Sell an invoice of 60 lines | 7 ms | 1500 ms |
| Receive a purchase of 300 lines | 94 ms | 4000 ms |

The trial balance is still balanced and the stock ledger still reconciles to its cached levels after all of it.

### Fixed: the customer list built every statement one customer at a time — 00:26
`erp_customer_list` ran the full statement builder per customer (four queries each, documents plus payments plus returns plus receipts) just to produce one summary line: 14,576 ms for 3,000 customers, and it grows with the customer book, not with the page. It now does four grouped queries for the whole book and applies the same aging rule over the documents those returned, with an index on `core_sales_docs(partner_id, doc_date)`. Same numbers, 410 ms. The single-customer statement still uses the per-customer builder.

### Fixed: an imported history broke invoice numbering — 00:26
A shop that imports its invoices (or restores a database from another install) arrives with numbers already in use while the counter starts at zero. The first sale then collided with an existing number and the till answered `500 internal error` for what is a bookkeeping accident, and the sale was lost. Document numbers (invoice, quote, return, voucher, purchase) now lift the counter past the highest number the file already holds and skip a number already taken instead of failing. Proved in `local-edge`: with INV-09001..09003 imported and the counter reset to zero, the next sale is INV-09004 and no two invoices share a number.

### Still open, in the order I will take them
- Reliability: disk full mid-sale, a corrupt or truncated database file, and recovery from them (Hossam asked for these explicitly at 00:25). Not started.
- The physical-power-loss claim: still only a `synchronous=FULL` setting, not evidence about this machine's disk.
- Mobile and desktop UI/UX pass with screenshots of the decisive views.

## A damaged database file — 00:31
`tests/disk-full.test.js` (14 checks) covers the failure a process kill does not: the file itself is bad. Three shapes are tried on a database with a shift, a sale and its books in it: the header overwritten with garbage, the file cut in half, and a file of zeros.

Result: in all three the server refuses to open the file and exits instead of trading on it, and the damaged bytes are left exactly as they were - the shop is never quietly recreated as an empty database and allowed to start selling again, which would look like normal work while every old invoice was gone. With the intact file put back, the server opens it again, so the check is not simply "any file fails".

Found on the way: a hot journal left behind by a killed server is replayed on the next open and can restore a sound page 1 over a corrupted header, so the first version of this test saw the server start on a "corrupt" file. That is the crash-recovery path doing its job, not a hole; the corruption cases now clear the journal first so they test a file damaged on disk rather than a crash to recover from.

### Fixed: a full disk now refuses the sale whole, and says so — 00:31
First attempt at filling a real tmpfs did not produce a failed write: with under 4 KB free the sale still committed, because SQLite found the room inside the file it already had. The failure was reached instead through the limit SQLite itself reports a full disk with: the file's growth ceiling is set from inside the writing process (`UNO_MAX_PAGES`, a new setting, since `pragma max_page_count` is per-connection), and sales are pressed until one cannot be written. That is the same `SQLITE_FULL` a full drive produces.

What the suite now proves: the refused sale leaves no invoice, no orphan payment, no orphan line, no orphan stock move; stock and the drawer do not move; the file stays sound; the till keeps working; the shop reopens on the same file once the ceiling is lifted; and the cashier's retry posts exactly one invoice. The refusal answers `507 DISK_FULL: مساحة الجهاز ممتلئة، فرّغ مساحة ثم اضغط حفظ مرة أخرى` instead of `500 internal error` - a shopkeeper needs to know to free space, not to guess.

`UNO_MAX_PAGES` is also a real setting for a shop machine with a small disk: the database stops cleanly inside the space that exists instead of filling the drive the operating system lives on.

### Honest limit of that test
This simulates a disk that cannot hold another page, not a drive that fails mid-write with a hardware error. The write path and the rollback are the same, but an I/O error from the device (EIO rather than ENOSPC) is not exercised.

### What is covered now, and what is not
Covered: a sale torn by a process kill, a partial transaction rolled back, a replay booking once, an acknowledged sale surviving a kill, the till keeping its session and shift, another process holding the file, a lock outlasting the wait, and a corrupt or truncated file refused without being replaced.
Not covered: a device that fails mid-write with a hardware I/O error (the page-ceiling path above is the full-disk case), a physical power loss (SIGKILL leaves the OS and disk caches intact; `synchronous=FULL` is a setting, not evidence about this machine's disk), a failing sector that corrupts data without changing the header, and two server processes writing at once (refused by design, only the wait path tested).

## Mobile and desktop screenshots — 00:34
`tests/ui-shots.test.js` (72 checks) opens nine decisive views at 390x844 and 1440x900 - the till shift screen, the till, staff home, staff jobs, ERP invoices, ERP stock ledger, ERP trial balance, the stock screen and the storefront - and for each one checks that text actually rendered, that no uncaught error fired, that nothing reaches past the side of the screen while being on screen, and that no visible text is under 11px. Screenshots are written to `/downloads/ui-shots/`.

Two things this taught, one about the app and one about the test:
- The ERP shell already collapses correctly on a phone: the sidebar becomes an off-canvas drawer, the hamburger appears, cards stack, tables become cards. The first version of the check called that an overflow because the closed drawer sits off-screen; a closed drawer is not an overflow, and the check now only counts something that reaches past the edge while being on screen.
- A real mobile defect, visible in the screenshot: on the till shift screen the sticky bottom bar ("العهدة") covers the last action button ("طباعة إيصال الفتح"). Next pass fixes the page's bottom padding so the last control clears the bar, then re-checks the screenshot.

## Backup and restore — 00:41
New RPCs: `erp_backup` (admin/core only), `erp_backup_list`, `erp_backup_verify`. `tests/backup-restore.test.js`, 23 checks.

Why the backup is not a file copy: a `cp` of the database while the till is selling can be torn, and can miss the journal. `erp_backup` uses `VACUUM INTO`, which writes a complete, consistent database to a new file while the shop keeps trading. Restoring is deliberately not an RPC that overwrites the live file - it is "stop the shop, put the file in place, start" - and `erp_backup_verify` reads a backup and says whether it is whole before anyone relies on it. `erp_backup_verify` only opens files inside the backup folder: a name from a request can never aim the server at an arbitrary file (a `../../../etc/passwd.db` name is refused, and so is a name that is not there).

Proved:
- A backup answers while twelve sales are in flight, comes back `ok`, is a real file, and passes `integrity_check`.
- It is a point in time: trading afterwards does not change the file that was written, while the live shop keeps every sale.
- Verify reads it back and reports the same invoice count the file holds, and lists it.
- A half-written file (9 KB of garbage) is reported `ok: false`, not trusted.
- Restore: the backup is copied into a fresh install, opens whole, the shop starts on it, the trial balance is balanced, the stock ledger reconciles, the sales report answers, a new sale posts, the count grows by exactly one, and no two invoices share a number (the numbering fix from 00:26 is what makes that true).

Not covered: restoring *over* a live database (the documented route is stop, replace, start - an automated overwrite is a data-loss footgun and is not implemented), backups on a schedule, and copying a backup off the machine (no off-site copy is tested or implemented).

## Mobile review — fixes and what is still open — 00:41
- Fixed and re-checked with a screenshot: the till's sticky dock no longer touches the last control (page clearance 88px -> 116px against a 67px dock). The print-receipt button now sits fully between the header and the dock and is genuinely clickable: measured top 87 against a header bottom of 63, bottom 137 against a dock top of 777, and `elementFromPoint` at its centre returns the button itself.
- Fixed and re-checked: the invoices summary tile said "المتبقي للموردين 3,900" next to rows reading 624 and 3,900, because the figure counts approved invoices only. The tile is now "متبقي المعتمدة" with the note "الفواتير المعتمدة فقط", so the scope is in the tile rather than in the reader's head.
- Still open, cosmetic: on a 390px phone the invoice row's supplier line still truncates a long name ("شر…") inside the card. My two attempts (`.id-s`, then `.id-t` wrapping) did not change it, so the truncation comes from somewhere I have not found yet; the desktop rows show the full name and the card's own header does too.

## Invoices: tabs, counts and the supplier name — 00:50
Three defects from the screenshot review, each fixed and re-checked against pixels, not against a layout assertion.

### One invoice was counted as two pieces of work
`erp_purchase_list` counted `received` *and* `partially_received` in `counts.approval`, so a bill whose goods had arrived only in part sat in "awaiting receipt" and "awaiting approval" at once - the screen showed an approval count of 1 next to bills that were received or partly received. The approval button refuses such a bill anyway (`لا يمكن اعتماد فاتورة غير مستلمة`). Now only a fully received bill counts as awaiting approval, and the tab lists only those. Label follows the same rule: the tab reads "مستلمة بانتظار الاعتماد" / "Received, awaiting approval", and the row chip reads "مستلمة · بانتظار الاعتماد".

### A part paid bill appeared in no tab at all
Fixing the double count exposed the other half: `approved` and `partially_paid` matched no tab, so an approved bill with 3,900 still owed showed up only under "الكل". A new tab, "قيد السداد" / "Awaiting settlement", covers exactly those two states. The six status tabs now partition the list: awaiting receipt (awaiting_receipt, partially_received), awaiting approval (received), awaiting settlement (approved, partially_paid), paid, drafts, cancelled.

### The supplier name
Root cause of the "شر…" the phone showed: `.u2i-tbl .u2i-sub` carried `white-space:nowrap; text-overflow:ellipsis` at a specificity that beat the earlier `.id-s` / `.id-t` attempts, and the supplier column (`.c-sup`) ellipsized a long legal name on the desktop too (203px of box for 368px of text). Now the sub line wraps as far as the name needs on a phone, and the supplier cell wraps on the desktop instead of cutting the name. Measured after the fix: phone sub `scrollHeight == clientHeight` (80px, four lines, nothing clipped); desktop supplier cell 75px tall, `scrollWidth == clientWidth`, nothing clipped. A long supplier chip also used to paint over the total next door: the state chip now wraps inside its column.

### Regression
`tests/purchase-chain.test.js`, 50 checks (was 41). Added: a third invoice received in part is "waiting for goods" and is not in the awaiting-approval tab; a fourth invoice approved and a quarter paid is `partially_paid` and sits in the awaiting-settlement tab; the six tab counts sum to the total; and no invoice appears in two tabs. Verified the new checks have teeth by putting the old filter back: four of them fail, then pass again with the fix.

Automated green is not visual acceptance, so both widths were re-shot and read: `/downloads/ui-shots/invoices-partial-rows-mobile.png`, `invoices-partial-rows-desktop.png`, `invoices-tabs-mobile.png`, `invoices-tabs-desktop.png`. Tabs read 3 / 1 / 1 / 1 / 0 / 0 / 0 and sum to 3; the supplier name is whole in every row; no chip overlaps an amount.

Still open on this screen: the phone tab strip wraps to three rows (seven tabs do not fit 390px) - readable, but a horizontal scroller would be tidier.

## Four of the nine screenshot views were the invoices screen — 00:56
Found while reading the shots for the broader visual pass: of the nine views the suite photographed, four were the invoices screen - `erp-purchasing.invoices`, the two ERP views named `stock_ledger` and `trial_balance`, and one more - so five distinct screens were covered, not nine. The ERP shell routes on `#erp/<module>/<screen>` and, when the hash names a screen it does not know, it quietly falls back to its default screen. The suite used screen ids I had guessed (`inventory.stock_ledger`, `accounting.trial_balance`) instead of the real ones (`inventory.ledger`, `accounting.trial`), so four of the nine "views" were the same invoices screen, each pass asserted text, size and overflow on it, and everything went green.

Fixed in the suite, not just in the ids: every ERP view now carries its screen id and its heading, and after load the check reads `location.hash` and the page heading and fails if the shell moved somewhere else. A wrong id can no longer pass. The real ids came from the modules themselves (`purchasing.invoices`, `purchasing.suppliers`, `inventory.ledger`, `accounting.trial`), and the supplier list was added as a tenth view. `tests/ui-shots.test.js` is now 96 checks (was 72), all green, and the ERP shots show the screens they are named after.

This is the same lesson as the dock overlapping a button: the automated checks passed while the picture was wrong. Which screens are actually verified is now a fact the test asserts, not something inferred from a file name.

## Phone filter strip — 00:56
Seven invoice filters with their counts do not fit 390px. Wrapping them took three rows and 144px above the list. The strip is now a single row that scrolls sideways (44px tall, snap points, hidden scrollbar, 16px end padding), matching the chip strips the inventory and trial balance screens already use. Measured at 390px: one row, 44px, `scrollWidth` 738 against `clientWidth` 362, and after scrolling to the end the last filter ("ملغاة") is fully visible. The cut chip at the edge is the affordance that there is more.

Still open on this screen: the same single-row treatment has not been applied to the inventory and trial balance chip strips, which scroll but have no snap or end padding.

## The trial balance's date, and the stock tie it broke — 01:00
Two things from reading the trial balance on a phone.

**The date was ambiguous.** The picker is a native date input, so it prints the date in the device's own order (11/15/2026 on an en-US phone, 12/01/2026 on a fresh one) while the report prints 15-11-2026. Nothing on screen said which number was the month. The date the report is actually built on is now printed beside the picker with its month named ("15 نوفمبر 2026"), so the picker's order stops mattering. Verified in a browser set to en-US: picking 2026-11-15 leaves the input reading 11/15/2026, the echo reading "15 نوفمبر 2026", and the report rebuilding on 15-11-2026 (totals 0.00, accounts 0, strip "حتى 15-11-2026").

**The inventory tie compared two different dates.** `erp_trial_balance` measured the stock side from the latest movement per product and warehouse - all time - while the ledger side was bounded by `as_of`. Asking for any date before the last stock movement therefore reported a mismatch that did not exist: at 15-11-2026 the screen showed "حساب المخزون مطابق لحركات المخزون · 30,806.75" in red while the books and the ledger both held nothing on that date. The stock side is now summed from movements up to `as_of`. Same screen after the fix: green, 0.00. `erp-accounting` 47, `erp-accounting-edge` 24 and `reports-depth` 22 still pass.

What this does not yet do, and is the next piece of work: the trial and ledger screens are still exercised on an opening balance with no period movements. The check above was found by picking a date, not by a test. Next: seed a shop day - an open drawer, sales, a purchase, and a deliberate reconciliation mismatch - and assert that the tie checks go red for the right reason and green again once corrected.

## One bidi-safe date unit, and a regression for the tie — 01:05
**The date, as one unit.** The echo beside the picker still read badly and the assistant's date broke across two lines and reversed ("01 - 12 - 2026" for 2026-12-01). An Arabic month name inside the same run as Latin digits reordered itself ("15 2026 نوفمبر"), so the unit is now numeric, isolated left-to-right, and has no spaces in it: `\u2066 15/11/2026 \u2069`. Applied to the echo, the assistant sentence and the "حتى" note. Verified in a browser forced to en-US: the picker reads 11/15/2026, the echo reads 15/11/2026, the assistant reads "... على 15/11/2026." on its own line with no reversal, and the strip reads "حتى 15/11/2026" - all three the same date, in the same order, none of them broken.

Month naming stays, after a second attempt: the day, the month name and the year are three separately isolated runs joined by no-break spaces, and the wrapper takes the page's direction rather than forcing one. Isolating the whole date as a single run is what had reordered the month ("15 2026 نوفمبر"). Verified in a browser forced to en-US: the picker still reads 11/15/2026 in its own month-first order, and the echo, the assistant sentence and the "حتى" note all read "15 نوفمبر 2026" in the same order as each other - so the month-first picker can no longer be misread as 12 January, and nothing reverses or breaks across lines.

**`tests/trial-tie.test.js`** (17 checks) pins the inventory tie that was found by hand:
- With books and ledger agreeing, the tie is green and the two sides are the same number.
- A dated purchase that both sides hold is green on its own date, green today, and green on a date before it where both sides hold nothing - and `stock_value` on a date before the movement is 0, not today's figure.
- A deliberate mismatch - stock the books never saw - turns the tie red, the red equals the real difference (500), and it stays red on a later date.
- Posting the missing value turns it green again.
- A past-dated mismatch is red on that date and red today until the past is corrected; correcting it clears both.
- The books still balance and no posted entry is lopsided at the end.

Checked the suite has teeth: with the old stock-side formula restored, six of its checks fail - including a false red on a date where both sides were equal, which is exactly the defect. Green after the fix.

Two honest notes: the demo seed carries stock dated yesterday that was never posted to the inventory account, so yesterday is not a clean starting point and the past-date checks use a date two days back; and the tie checks are still proven on hand-written entries plus one purchase, not yet on a full shop day - the populated-day exercise with an open drawer and sales remains open.

## A real shop day, and the ties on it — 01:07
`tests/shop-day-tie.test.js`, 20 checks. The trial balance's checks had only ever been read on an opening balance, so their green meant little. Now a day is traded first: the drawer opens with 300, two cash sales (40 and 38), a 15 expense out of the drawer, the shift closes 3 short, and a purchase of 10 units goes through receive and approve.

What it proves:
- The books balance on a trading day, and still balance after a shortage.
- A shortage that is written off keeps the cash tie green, and the drawer is 3 lighter than the day earned while the books say the same. That is the right behaviour, and the first version of this test asserted the opposite - a red tie after a documented shortage - so the test was wrong, not the app.
- Cash that leaves the books with nothing behind it turns the cash tie red, by exactly 3, and putting it back turns it green again.
- A purchase received and approved keeps the inventory tie green on the day it happened.
- Stock that never reached the books turns the inventory tie red, and posting the missing value clears it.
- No posted entry is lopsided at the end of the day.

Accounts used by hand in the test: `ar_cash_main` and `ar_inventory_goods` roles (there is no `ar_cash` role, which the first run found the hard way).

## Populated screens, and two defects the pixels showed — 01:12
Shot on a real trading day (drawer opened with 300, three cash sales, a 15 drawer expense, the shift closed 3 short, a purchase of 10 water and 5 rice received and approved), at 390 and 1440: `trial-populated-green`, `trial-red-mismatch`, `trial-corrected-green`, `ledger-populated`.

**The visible cash check was the wrong flag.** The chip read `ties_treasuries` - books against treasuries only. A cash sale lands in a drawer, not a treasury, so on any trading day that flag is red for the wrong reason, while the honest check (`cash_ties`, books against treasuries *plus* what the drawers hold) is green. The chip now uses `cash_ties` and says so: "النقد مطابق للخزائن والدرج". The tip was also only ever talking about the two columns adding up, so a balanced sheet with cash missing said nothing; it now leads with the check that is failing ("الميزان متوازن، لكن النقد مش مطابق: في فرق 3.00 بين الحساب والخزائن والدرج. راجع حركة نقد بلا مستند.").

**A sale was landing on yesterday's ledger.** `postStockMove` dated moves from `new Date().toISOString()`, which is the UTC date. After 10pm in Cairo that is the previous day, so a sale made tonight wrote its stock movement to yesterday: the stock ledger showed 2 movements and "الصادر 0.00" for a day with three sales in it. Moves are now dated with the shop day (`shopDay()`), the same day the sale, its payment and its journal entry already use. The same screen after the fix: 4 movements, out 58.50, in 250.00.

Verified in pixels, both widths: the red state shows the cash chip in red with 57.00 while debit/credit and inventory stay green and the tip names the 3.00 gap; the corrected state shows all three chips green with the tip saying cash and stock agree; the ledger shows the day's movements with the out figure populated. Regressions after the change: shop-day-tie 20, trial-tie 17, erp-inventory 22, e2e-full-cycle 43, returns-drawer 35, manual-trails 30, reports-depth 22, day-with-jobs 22, pos2-api 113, erp-reports-live 11, hardening 44, all green.

## The red chip had to say what was wrong, and two numbers had to be one number — 01:15
Three things from reading the red state.

**A red chip that says "matches".** The failing cash chip still read "النقد مطابق للخزائن والدرج" with a warning icon and the balance beside it - two opposite messages, and the balance does not say how far off the books are. Green now quotes the balance ("النقد مطابق للخزائن والدرج · 60.00"); red says it does not match and quotes the gap ("النقد مش مطابق للخزائن والدرج · فرق 3.00"). The inventory chip follows the same rule. `tests/trial-checks-ui.test.js` (12 checks) drives a real drawer, reads the chips in a browser at 390 and 1440, breaks the cash tie, and asserts the visible words and the colour in all three states.

**30,998.24 against 30,998.25.** (and the label under it said "moving average", which the figure never was; it now reads "بقيمة الحركات المرحّلة" / "Posted value of the movements") The stock screen valued stock as on-hand quantity times a per-move rounded average; the trial balance valued it as the value the movements posted. Two bases, a piaster apart, on the same stock. `erp_stock_summary` now uses the posted basis - the movements summed exactly and rounded once - so the stock screen and the trial balance quote the same figure, and both equal the inventory account. `tests/shop-day-tie.test.js` gained a cent-level check: the two screens agree to under half a piaster on a traded day, and both equal the sum of the movements.

**Cairo midnight, pinned.** The stock-movement date fix had no test that would catch a return of the UTC dating, and ordinary suites pass at any hour the suite happens to run. `tests/shop-day-clock.test.js` (18 checks) pins the server's clock with `UNO_FAKE_NOW` and sells at 23:30 Cairo, 00:30 Cairo and 02:30 Cairo, asserting that the sale, its payment, its journal entry and its stock movement all carry the same shop day, and that the day's ledger shows the sale. Checked it has teeth: with the UTC dating put back, the stock movement lands on 2026-11-30 and the suite fails.

Green after all of it: erp-accounting 47, trial-tie 17, shop-day-tie 22, ui-shots 98.

## The till walked as a screen, not as a set of checks — 01:22
The first pass over the till and the shift close with real data in them, read as pixels at 390 and 1440.

**A weighed item printed the wire code.** The stock badge on a weighed tile read "25.000 kg" on an Arabic screen, and it was the only badge on the grid without "متاح" in front of it: "متاح 100" beside "25.000 kg". The unit on the wire is a code (`kg`, `l`, `m`); the till echoed it as if it were a label. The till now maps the code to the Arabic label it already has a dictionary for, so the badge reads "متاح 25.000 كجم" and matches the wording of every other tile.

**A chip sliced mid-word.** The category rail is a one-row scroller on a phone, and the chip that fell off the left edge was cut through its letters, which reads as a broken label rather than as more categories. The rail now fades its cut edge, and only while there is more to scroll: measured off `scrollWidth` against `clientWidth`, re-checked on scroll and resize, so a rail that fits shows no fade at all (desktop: 95px column, no fade).

**An uncounted drawer was reported as a shortage.** The counted field shipped with `value="0.00"`, so a shift that had not been counted yet showed "المعدود 0.00 / الفرق -360.00" in red and the assistant line said "الفرق صفر — الدرج مطابق للمتوقع" - a red shortage and a zero variance at the same time, neither of them true. The field now starts empty with `0.00` as its placeholder, an uncounted drawer shows a dash and a neutral chip ("مستني العد") with the line "عدّ الدرج الأول وسجّل المعدود عشان يظهر الفرق", and the assistant tracks the state: exact count goes green and confirms the match, a short count goes red with the signed difference and says the variance is not zero, clearing the field returns to the dash. Closing without a count is refused with "أدخل المبلغ المعدود", which the close path already had.

**Also read and left alone:** the header pills paint `--uno-orange-ink` (#C24300) while the active category chip paints `--uno-brand` (#F65A00), so the till carries two oranges on one row. Both are tokens, the darker one is what keeps white pill text readable, and changing it is a palette decision across every screen, not a till fix, so it is written down here instead of changed at 01:20.

`tests/till-copy-ui.test.js` (21 checks) drives a real shift with three sales, reads the till and the shift close in a browser at 390 and 1440, and asserts the Arabic unit, the "متاح" wording, that the badge is not clipped, that the rail fades only when it overflows, and the four counted states. Regressions after the change: pos2-api 113, erp-screens 114, panels-smoke 15, ui-shots 98, all green. Shots: `till-populated-{mobile,desktop}.png`, `shift-populated-{mobile,desktop}.png`, `shift-counted-match-mobile.png`, `shift-counted-short-mobile.png`.

## The backup that nobody remembered to take — 01:26
The reliability work was already deep: `backup-restore` (23) proves a backup taken while the shop is selling is
whole and that a restored file trades on with continuous numbering, `recovery` (254) kills the process mid-sale
and mid-receive, `power-cut` (60) kills it eight times at different moments, `disk-full` (22) covers a write that
cannot be written and a file that is damaged, and `concurrency-cases` (38) races six tills and double clicks. All
green before this pass. On `disk-full`, precisely: the tmpfs half does not run on this machine (no private mount
namespace), and the real failure exercised is `SQLITE_FULL` reached through the file's own growth ceiling
(`UNO_MAX_PAGES`) from the writing connection - the same error code a full drive produces, not a filled filesystem.
The damaged-file half is real: garbage over the header, a file cut in half, a file of zeros, each refused rather
than silently recreated empty. What none of them covered is the thing a shop actually relies on: **nothing ever called the backup RPC.**
`erp_backup` existed and worked; no screen called it and no timer called it, so on a real machine the first
backup would have been the one somebody remembered during a crisis. And a copy inside the database folder is not
a second copy when the disk is what dies.

- The server now takes its own backup on a cadence (`UNO_BACKUP_EVERY_MINUTES`, default 6 hours), decided by the
  newest file's age so a restart does not double up, keeps the newest `UNO_BACKUP_KEEP` (14), and copies every
  backup to `UNO_BACKUP_MIRROR` when one is configured. What that mirror buys depends on where it points: a
  folder on the same disk survives a deleted database, a corrupt file or a bad restore, and does **not** survive
  the disk dying. Only a folder on another disk, a synced folder that reaches another machine, or a network share
  is off-machine protection, and the status screen says which path it is actually writing to rather than claiming
  more than that.
- Retention is skipped when it would cost the shop its good copies: if this backup is not whole, or the mirror
  copy did not land, nothing is deleted. A full mirror folder therefore shows up as "the mirror copy did not
  land" with the error, not as a shop that quietly kept one backup.
- Two backups inside the same second used to collide on the file name, and `VACUUM INTO` refuses to write over
  an existing file: the manual backup answered "internal error" whenever an automatic one had just run. The
  stamp now carries milliseconds and falls back to a suffix.
- `erp_backup_status` answers the question a shopkeeper asks: how old is the newest copy, is the shop stale (no
  backup, or older than two cadences), what is the retention, and did the mirror take it. A shop with no backup
  at all reports stale rather than fine.
- **Two writers on one file.** `busy_timeout=5000` covers SQLite's lock, not two servers each holding their own
  copy of the shift, the offline queue and the sequence cache. The first process now owns the file through a
  `<db>.lock` naming its pid; a second refuses to start with "قاعدة البيانات مفتوحة بالفعل في عملية تانية (pid N)"
  and exits 3. Ownership is not "the pid exists": pids are reused, so the lock carries the process's own start
  time from `/proc`, and a lock naming a live pid whose start time is not the one written is treated as the stale
  lock of a dead shop and the start continues. A clean stop removes the lock it owns (matched by token, not by
  pid). `UNO_ALLOW_SECOND_WRITER=1` is an advanced, unsafe escape hatch for a deliberate second process - not
  supported concurrency: two servers each keep their own shift, offline queue and sequence cache, and nothing in
  this build reconciles them.

`tests/backup-schedule.test.js` (30 checks) runs real server processes: a backup appears with nobody asking, it
is whole and holds the shop, retention holds at N, the mirror gets a copy and is pruned with it, status reports
age/mirror/stale honestly, a manual backup still answers with counts, a second server on the same file is
refused with the Arabic reason and the flag lets it through, a SIGKILL'd server's stale lock does not block the
next start, a lock naming a live pid that does not own it (a reused pid) does not block either, a lock naming a
live process that really owns it is respected and the refusal calls the bypass advanced and unsafe, a clean stop
releases its own lock, a mirror folder that is actually a file still lets the shop back up while reporting that
the copy did not land and keeping the good copies unpruned, and a shop with no backup reports stale. The knobs are documented in `docs/pos-local/ARCHITECTURE.md`.

Regressions after the change: backup-restore 23, recovery 254, power-cut 60, disk-full 22, concurrency-cases 38,
pos2-api 113, erp-screens 114, panels-smoke 15, m3-auth 40, role-revoke 20 (alone; it shares a fixed port with
m3-auth and fails when both run in the same parallel batch, which is a harness collision, not a product fault).

Still open, concretely: no screen yet shows the backup state or offers a one-off backup - the registry's
"النسخ الاحتياطي والإعدادات" entry is still `exists:false` with no page behind it. Next: that screen (status,
take one now, verify, restore instructions), then the remaining screen walk.

## The backup screen — 01:33
The server had started taking its own backups; nothing in the app said so. `settings.html` (new) is that screen,
built on the pos2 shell so it reads like the rest of the till rather than a settings page bolted on:

- **حالة النسخ الاحتياطي** - the newest copy as a value ("دلوقتي" / "من 3 ساعة" / "من يومين"), the chip saying
  "متظبطة" or "محتاج نسخة", how many copies are kept, the cadence, the retention, and where the second copy goes.
  The mirror line says what it is: with no mirror configured it says the copies sit in the app folder; with one it
  shows the path and whether the newest backup actually reached it, and when it did not, the line and the hint
  both say so with the error instead of a green chip.
- **خد نسخة دلوقتي** - takes one while the till keeps selling, then re-reads the status; a copy that did not come
  out whole, or that failed to mirror, says so in the assistant line rather than in a toast that disappears.
- **النسخ الموجودة** - every copy with its time and size and a "تحقق" that reads the file and marks the row green
  ("سليمة · 4 فاتورة · 9 قيد") or red with the reason.
- **الاسترجاع** - the four steps, and the reason there is no restore button: the file is put in place with the shop
  stopped, so two servers never run on one database.

Two things the first render got wrong and the pixels caught: an Arabic page reorders a path ("/tmp/x" became
"tmp/x/") and a machine timestamp ("01 Dec, 01:30" became "Dec, 01:30 01"), so both are wrapped in their own
LTR islands; and the status rows put the label at one edge and the value at the other because `.num` values carry
`direction:ltr`, so the value is now placed at the inline start of its column rather than relying on
`text-align:start`. Verified at 390 and 1440: `backup-settings-mobile.png`, `backup-settings-desktop.png`.

The nav entry in `core2-registry.js` still says `exists:false` and asks for a `backup.view` permission that is not
in the live registry: turning it on decides which role sees the screen, and that is a product decision, not a
side effect of the page existing. The page is reachable directly at `/settings.html` for an owner or admin login.

## Three facts are not one fact: fresh, checked, and copied — 01:43
The screen said "متظبطة" about a copy that was two minutes old and had never been opened. Those are different
claims, and only one of them is about whether the shop can actually come back.

- `backup_checks` records every `erp_backup_verify` (name, when, whole or not, what was inside), and
  `erp_backup_status` now returns the check for the newest copy separately from freshness and from the mirror:
  `newest` (age), `verified` (the check on that exact file, or null), `checks` (per file), `mirror.in_sync`.
- The screen shows them as three answers: the freshness chip ("متظبطة" / "محتاج نسخة"), a second chip for the
  check ("متحققة" / "مش متحققة" / "التحقق فشل"), and the mirror line. A fresh copy nobody opened reads
  "النسخة الأخيرة حديثة، بس لسه مااتحقتش: اضغط «تحقق» عشان تتأكد إنها تنفع للاسترجاع", and each row in the list is
  drawn from what the server recorded, so a refresh cannot show a green row the database does not know about.
- Navigation: the registry entry for settings was `exists:false` behind a `backup.view` permission that is not in
  the live registry. It is now `exists:true` with `roles:['owner','admin']`, which is exactly what the backup RPCs
  enforce (`hasPerm(core) || admin`) - no new permission invented, no policy question left open. A cashier is
  refused at the RPC (Arabic message, no data) and the page tells them it is for the owner or an admin instead of
  showing numbers.

`tests/backup-screen-ui.test.js` (28 checks) covers: healthy, a recent-but-unchecked copy (not verified, and the
hint says so), verifying a copy (green row, its own verification chip, counts inside), taking a copy now, a mirror
that did not take the copy, a stale copy from two days ago ("محتاج نسخة", age in days, "خد نسخة" hint), and a
cashier refused at both the page and the RPC.

On the accelerated cadence and the mirror path in the screenshots: those are **test configuration**, not deployed
defaults. The proofs run with `UNO_BACKUP_EVERY_MINUTES=0.02` or `30`, `UNO_BACKUP_KEEP=5` and a `/tmp/...`
mirror; a real install defaults to 6 hours, 14 copies, and no mirror until one is configured.

## The whole regression, reproducibly — 01:43
`tests/run-all.js` runs every `*.test.js` in sequence with a per-file timeout and prints one line per file plus a
red list, non-zero exit on any failure. Run in this pass, all 42 files green: backup-restore 23, backup-schedule 30,
backup-screen-ui 28, bench-large-data 21, bench-large-ops 27, concurrency 38, day-with-jobs 22, disk-full 22,
e2e-full-cycle 43, erp-accounting 47, erp-accounting-edge 24, erp-double-submit, erp-drop-connection,
erp-expense 15, erp-inventory 22, erp-receivables 18, erp-reports-live, erp-screens 114, hardening 44, local-edge 12,
m3-auth 40, manual-trails 30, offline-cycle, panels-smoke 15, pos2-api 113, power-cut 60, purchase-chain 50,
recovery 254, reports-depth 22, returns-drawer 35, role-revoke 20, security-pass 42, shop-day-clock 18,
shop-day-tie 22, staff-api 77, staff-dupes, staff-e2e 63, staff-fixes 19, staff-perms 17, till-copy-ui 21,
trial-checks-ui 12, trial-tie 17, ui-shots 98. The fixed-port collision that used to fail role-revoke and m3-auth
when they ran together is gone because the runner is sequential; that was a harness fault, never a product one.

## Fresh, checked, copied — the evidence, and the gate that cannot drift — 01:47
The three states now have their own pixels, captured from this build:
`backup-state-unchecked-mobile.png` (fresh copy, never opened: "متظبطة" green beside "مش متحققة" grey, mirror
"مالحقتش توصل /tmp/…", and the hint "النسخة الأخيرة حديثة، بس لسه مااتحقتش"), `backup-state-verified-desktop.png`
(same copy after تحقق: both chips green, "آخر تحقق 01 Dec, 01:46", the row green with "سليمة · 0 فاتورة · 1 قيد"),
`backup-state-stale-mobile.png` (a two-day-old copy: "محتاج نسخة" red, "من 2 يوم", "خد نسخة دلوقتي") and
`backup-denied-cashier-mobile.png` (a cashier told the screen is for the owner or an admin, no numbers).

The nav gate is now the same permission the RPCs check. `can()` in the registry never shows a non-owner module
without a `perm` key, so an entry with no perm would have been owner-only while the RPC allowed admin too - the
exact drift that makes a nav item appear where the page refuses. The entry carries `perm:'core'`, which is what
`hasPerm(ctx,'core') || hasPerm(ctx,'admin')` reduces to for this build's roles, and the test asserts the nav and
the RPC agree for admin (visible, 200), manager (hidden, refused) and cashier (hidden, refused) using each user's
real `my_perms`.

One more bidi fix found in the pixels: the verification line under a checked row put the timestamp inside an
Arabic sentence ("Dec, 01:45 01"), so it is an LTR island like the other machine-made values.

Proof labelling, again: the shots run `UNO_BACKUP_EVERY_MINUTES=30` or `0` and a `/tmp` mirror that is actually a
file. "كل 30 دقيقة", "متوقف" and the `/tmp/bkst-…` paths are test configuration, not deployed defaults (6 hours,
14 copies, no mirror until configured).

`tests/backup-screen-ui.test.js` is now 35 checks.

## Screen walk, batch 2 — three chrome defects, two things that only looked wrong, and a storefront with no data — 01:55

Walked the staff shell and the purchasing/stock stage pages at 390×844 and 1440×900 with a seeded shift (5 sales) and one posted purchase invoice (PUR-00001). The screenshots are `/downloads/ui-shots/walk-*`.

**Fixed.**

1. **The staff avatar chip drew a Latin-looking I.** `staff2-home.html` and `staff2-me.html` set the chip to `charAt(0)` of the staff name. For "المدير العام" that is a bare alef, one vertical stroke, which reads as a Latin I in a chip that also carries Latin codes elsewhere. `SA.initial()` now drops the Arabic definite article first, so the chip shows م. Same helper in both pages.
2. **The skip link leaked an orange strip along the top edge.** `assets/uno2-a11y.css` parked `.uno-skip` at `top:-64px`, but its box is 68px tall (12px padding, 44px min height, 800-weight text), so 4px of `#C24100` painted across the top of every screen that loads the helper — visible on `erp2-stock.html` as a bar hanging off the edge. Now `top:-120px`. The focused state still lands at `top:8px` inside the viewport, so the keyboard path is unchanged.

**Checked and left alone, because they are deliberate.**

3. **Bottom-nav clearance on the staff home.** The probe found `scrollH 929` against `vh 844` with the nav fixed at 769, which looked like the last card sitting under the nav. It is not: `.sa-body` already reserves `calc(112px + safe-area)` against a 75px nav. Scrolled to the bottom, the assistant card ends 37px above the nav (`walk-staff-home-bottom-mobile.png`). No change.
4. **Supplier invoices, phone.** The 7 filters do not fit 390px; the row scrolls sideways and the chip cut at the edge is the affordance, and the status chip wraps to two lines inside the state column so the word "الاستلام" survives. Both are written into `erp2-shell.css` under `@media (max-width:560px)` from an earlier pass. A cut glyph still reads as a rendering artifact at first glance; leaving the decision as it stands rather than re-litigating it.

**Open.**

5. **The storefront has no data locally.** `store2-home.html` shows "المتجر غير متصل — بيانات المتجر غير متاحة الآن" with a retry button, then roughly a screen and a half of empty grid on a phone. Whether the storefront should read the local catalog offline is a product decision, not a layout bug, so it is recorded rather than changed. The offline state's empty area is part of the same question.
6. **Stage chrome differs from the shell.** `erp2-stock.html` carries theme, EN and the logo with a tab rail and no bell or menu, while `erp.html` screens carry bell, EN, title and menu. Fine for stage pages, worth one decision before any of them are treated as the shipped screen.

**Regression.** New `tests/shell-chrome.test.js`, 15 assertions: the avatar chip is one Arabic letter and not the bare alef on both pages; the nav is fixed and the column reserves room; the last card clears the nav when scrolled to the bottom; the skip link paints nothing before focus and lands fully inside the viewport at ≥44px when focused, on both `staff2-home.html` and `erp2-stock.html`. `run-all.js` now discovers 43 files. Green this pass: shell-chrome 15, ui-shots 98, hardening 44, security-pass 42.

## The demo screens nobody could reach, and two numbers that read as broken — 01:58

The stage pages carry their designed content behind `?demo=1`. The first walk shot them without it, so what I reviewed was the empty state: "—" KPI cards, no table rows, and a storefront stuck on "المتجر غير متصل". Re-shot with the flag, which exposed two real defects.

**Fixed.**

1. **`?demo=1` never worked on the storefront.** `store2-home.html` links the staging `store-adapter.js`, which sets `window.UNO_STORE` and then fails against a local server with no store backend. `store2.js` `ensure()` checked that global before it looked at the demo flag, so the demo adapter never loaded and the page sat on the offline card with about a screen and a half of empty grid. `ensure()` now loads the demo adapter first when `?demo=1` is present, and `store2-demo.js` keeps its guard, narrowed so it only declines to replace a real adapter when the page did not ask for the demo. A plain visit still shows the offline state, so the demo cannot quietly become the live storefront.
2. **The stock KPI cards printed two dashes.** The card markup was `<b>value</b><i>—</i>` with a hard-coded second line and no delta anywhere in the page's data, so an empty shop read "— / —" and a full one read "3 / —": both look like a value that failed to load. The second line is gone.
3. **The demo stock moves all had quantity 0.** Three rows reading "وارد 0 / صادر 0 / تحويل 0" makes the screen look broken rather than illustrative. Now 12, 5 and 3, so the incoming, outgoing and transfer chips each have a quantity that matches what they claim.

**Regression.** New `tests/store-demo.test.js`, 6 assertions: `?demo=1` does not show the offline card, paints the shop sections, labels the data as demo, renders more than an empty shell, and throws no page errors; a plain visit still shows the offline state and no demo chip. `run-all.js` now discovers 44 files. Green this pass: store-demo 6, panels-smoke 15, ui-shots 98, plus shell-chrome 15, hardening 44 and security-pass 42 from the batch-2 section above.

**Screens seen with real content this pass.** Stock moves at 390 and 1440 (3 demo rows, KPIs 3/1/1/1, detail panel with reverse and view-document actions). Storefront at 390: hero banner with the demo chip, category tiles, offers row with a -23% badge, five-item bottom nav. The storefront's product images are wireframe placeholders because the demo has no images, which is honest for a prototype.

## The robot parks instead of covering the shop — 02:03

The assistant bubble is a fixed 46px button, so whatever scrolls under it gets covered: on a phone it sat on the payment-methods line under the cart total, on the "ملخص الطلب" heading at checkout, and on a product card at home. It stays, because the robot is the brand face, but it now behaves like a thing that knows where it is.

Three parking spots above the bottom tab bar (104, 168 and 232px). On every scroll and resize the bubble samples five points across its own circle at each spot in turn and takes the first one where nothing under it carries words or is a control. When every spot is busy it steps aside with a short fade and comes back when the shopper reaches the page end, where the reserved padding guarantees an empty band. The page also reserves 210px at the end (was 140px), so the last block clears the bubble and the tab bar.

Measured, not assumed: at the end of home, cart and checkout the bubble is on screen with no text under it, and at the top of every page it covers nothing. Mid-page on a dense list it hides, which is the only way a fixed circle can promise it never sits on a shopper's words.

New `tests/store-bubble.test.js`, 24 assertions across home, cart, checkout and listing at 390x844: the bubble is drawn, sits above the tab bar, the page reserves at least 180px, it covers no text at the top and at the end of the page, and it is back on screen at the end. `run-all.js` now discovers 45 files.

## Three stage pages showed demo rows with no demo label — 02:07

Swept all nineteen `erp2-*` stage pages at 390 and 1440 with `?demo=1`. All nineteen render their designed content, none overflow sideways, none throw a page error. But three of them rendered demo rows without saying so: CRM pipeline (5 deals), complaints (4 cases), fiscal years (3 periods) had no demo chip anywhere, against the rule that demo data is always flagged.

Each now carries the same `u-pill info` chip beside its title when the page is in demo mode, in the reader's language. The first attempt used a variable named `ar` that only existed inside the nav builder, which broke all three pages into a blank shell — caught by re-shooting rather than by assuming the edit was good, and fixed by asking `lang()` directly.

New `tests/stage-demo-label.test.js`, 77 assertions across the whole set: no page errors, real content under `?demo=1`, any page with table rows carries the demo label, and every page fits the phone width. `run-all.js` now discovers 46 files.

## The float counter had no piaster coins — 02:08

The opening-float table on the shift screen listed seven rows: 200, 100, 50, 20, 10, 5, 1. A Cairo drawer holds 50 and 25 piaster coins, and the till's own change arithmetic runs to two decimals, so a cashier counting a float with small change in it could not enter those coins and the opening total came out short with nothing on screen to say why. Both coins are in the table now, labelled 0.50 and 0.25, and the row arithmetic carries them: four 0.25 coins read 1.00 and the total reads 1.00.

Measured after the change at 390 and 1440: nine rows, values 200 to 0.25, total updating from the coin row, page still fits both widths.

**Correction, 02:09.** The bundle-65 shots did not show the table they described: one was the open pane at "خطوة 1 من 2" (a single float field with 0/500/1000/2000 chips) and the other the top of the close pane, with the denomination table below the fold. The table lives on the **close** pane, under the counted-cash field and the expected/counted/difference row, in the card that also holds the closing note. Pixels now on file: `walk-shift-denom-table-mobile.png` (nine rows, 200 down to 0.25, الإجمالي 0.00) and `walk-shift-denom-025-mobile.png` (4 entered against 0.25, amount 1.00, الإجمالي 1.00, and the difference above reading -529.00 against an expected 530.00). The open pane has no denomination table at all.

## Backup statuses hold apart; retention holds on purpose — 02:10

Probed the backup RPCs against a live local server with an unwritable mirror (`UNO_BACKUP_MIRROR` inside a read-only directory, `UNO_BACKUP_KEEP=2`). Test configuration, not deployed defaults.

- **Fresh, verified and mirrored are three different answers.** Immediately after `erp_backup`: `stale:false`, `newest` set, `verified:null`. Only after `erp_backup_verify` with the file's `name` (the name `status` and `list` return works as-is) does `verified` fill in with `ok:true`, `integrity:'ok'`, counts and `unbalanced_entries:0`. A recent copy therefore never reads as a verified one.
- **A failing mirror is its own status.** With the mirror unwritable the backup still lands and still verifies; the failure shows as `mirror.in_sync:false` with `last_error:'EACCES'` while `stale` stays false. The backup RPC's own `ok` stays true; the mirror carries its own `ok:false`.
- **Retention deliberately holds when the mirror fails.** `writeBackup` only prunes when the copy is whole and the mirror landed. With `keep=2` and a broken mirror, five backups stayed on disk. That is the safe rule, not a bug: deleting older copies because the newest is questionable would trade good backups for a bad one.

The trade-off worth naming: a mirror that keeps failing means the backup folder grows without a ceiling, and a full disk is what stops the next backup. The state is visible rather than silent (`mirror.last_error`, and the settings screen reads these RPCs), but nothing caps the growth or warns before the disk fills. That is the angle to test next.

Two misreads of mine corrected before they reached a report: I first read the mirror sub-object as the backup's own `ok:false`, and called the five retained files a retention failure. Both were my probe printing the wrong node, not product defects.

## A ceiling for the failing mirror, a refusal before a full disk — 02:12

Two gaps closed in the backup path, both local and both visible to the owner.

1. **Hard ceiling.** A failing mirror stops pruning on purpose, so nothing used to bound the folder. `UNO_BACKUP_MAX` (default 60, always at least `UNO_BACKUP_KEEP`) now prunes the oldest copies down to the ceiling whatever the mirror is doing, while never deleting the newest copy or the newest verified copy. Measured with `keep=2`, `max=4` and an unwritable mirror: seven backups taken, four left on disk, both `mirror-failing` and `ceiling` in the status warnings.
2. **Refuse before writing.** `writeBackup` now measures free space with `statfs` and compares it to the database size plus `UNO_BACKUP_MIN_FREE_MB` (default 64). When there is not enough room it returns `ok:false, refused:true, error:'NO_SPACE'` with the free and needed bytes and a plain Arabic message, and writes nothing, instead of failing part-way through a copy. Status carries `free_bytes`, `min_free_bytes` and a `warn` list (`mirror-failing`, `ceiling`, `disk-low`) so the screen reads one field instead of inferring from four.

Still open: the refusal path needs its own live test (the first attempt's second server did not come up), the warning still has to be drawn on the backup screen with pixels, and the silent-stop angle is untouched.

## Backup growth, silent stop, second writer — 02:50
Test configuration throughout (3 s cadence, keep 2 / max 4, unwritable /tmp mirror, tiny or huge min-free), not deployed defaults.
| Case | Result | Proof |
|---|---|---|
| Ceiling with a failing mirror | count stays within max plus the one protected newest-verified copy; warnings mirror-failing + ceiling | tests/backup-ceiling.test.js (10) |
| Refusal before a full disk | NO_SPACE, nothing written, warning disk-low, Arabic message with free/needed bytes | same |
| Screen shows ceiling row, free-space row, warning block | phone-width shots reviewed | ui-shots backup-ceil-mobile.png, backup-warn-mobile.png |
| Dead timer / restart | staleness is read from the newest copy's age, so a dead timer shows stale; restart recovers on first tick | tests/backup-silent-stop.test.js (5) |
| Second writer | refused (exit 3); bypass UNO_ALLOW_SECOND_WRITER is advanced/unsafe, never takes or deletes owner lock; dead pid and reused pid locks replaced; simultaneous start leaves one (lock now create-exclusive) | tests/second-writer.test.js (10) |
Limit: the "newest verified copy" exception means the ceiling is max+1 in the worst case. SQLITE_FULL coverage remains the page ceiling, not real ENOSPC.

## Fresh install + restore regression — 03:55
Clean `git clone` of pos-build-local at a7dda69 into /tmp/fresh: all 54 test files green (run in chunks). Then fresh DB, seed, open shift, one cash sale, backup, verify (integrity ok), copy into a second fresh DB dir, boot: trial balance balanced with identical totals (30882.75), stock reconciles, next sale continues numbering (INV-00002), end-of-day shows 2 invoices / 114.00. Screens shot from the restored data at 390 and 1440 wide: settings, pos2-shift, pos2-eod, erp.
Defect found and fixed: on a fresh install or right after a restore there is no backups folder, so the free-space reading was "unknown" and the disk-low check was skipped until the first copy existed. freeBytes now asks the nearest existing parent (same disk). Test: backup-ceiling.test.js (fails before, passes after; 12 pass).

## Screens sweep, part A — 04:07
Mechanical sweep of all 79 non-blog pages at 390 wide (no page errors, blank pages or overflow). Root-cause fixes, each with a test that fails without it:
| Finding | Root cause | Fix | Test |
|---|---|---|---|
| core.html in IBM Plex | core2-type.css defined its own Plex faces and --uno-font | loads the shared type layer (Alexandria Arabic, Inter Latin) | font-stack (15) |
| pos.html kbd / .mono in system monospace | site-wide rule forced monospace on .mono, .num-mono, kbd | interface font + tabular digits; code/pre untouched | font-stack |
| Staff home strip never shown | local server lacked rpt_overview, rpt_pos_cash | added, same permission as end-of-day, Cairo-day shifts | staff-home-strip (6) |
| Offline sales page errored; till reports lost | local server lacked pos_offline_review, pos_offline_report | core_offline_log table, upsert by idem, synced never regresses | offline-review (14) |
| Greeting "admin" | session dropped users.name | user_metadata.full_name on token and /auth/v1/user | offline-review |
Noted, not built: core.html is unlinked from every shipped page (kept, dead weight); app.html asks for staff_roles (no local table; role chip falls back, 400 on load); admin2 overview reports beyond rpt_overview are not reachable from the staff nav.

## POS + ERP screen review, part 1 - 05:00

Shot at 390 and 1440 (Playwright, logged in as admin, open shift where noted). Test files named below fail without their fix.

| Defect (root cause) | Fix | Test |
|---|---|---|
| pos2-eod: count box pre-filled with expected cash, so "drawer counted" read done before anyone counted; first render left it 0.00; warning glyph static; amount rows reused count-row labels | `isCounted()` needs a real entry; refresh pre-fill until touched; glyph follows state; own i18n keys | eod-checklist (7) |
| Orange button text 3.45:1 on pos pay sheet (dark text kept on the darkened shared fill) | shared `.btn` fill rule sets its own text colour; CTA bands (.fcta/.cta/.ban) excluded | button-contrast (4) |
| `uno-stage-fix.css` (contrast, 12px floor) was linked by no page | linked on pos2-*, staff2-*, erp2-*, auth2-reset | button-contrast |
| pos.html active category white on #F65A00 (3.29:1) | #C24600 | button-contrast |
| staff2-scan camera button empty on first load | label set on first render | staff-scan-camera (2) |
| staff.html password eye and staff2-job CTA had no accessible name / showed empty | aria-label; CTA hidden until a job loads | button-names (2) |

Notes, not changed: staff2-* pages render as a 390px phone frame on desktop (design of the staff app). erp2-* inline the stage chrome, and the 19 pages repeat it; the active item is below the fold in the 900px desktop sidebar on long lists (open item for Hossam: is this the shipped chrome). Contrast scan skips gradient fills, so bright-orange gradient CTAs (erp2 "+ جديد") are unmeasured.

## Screen review - gradients, sidebar, permissions, abnormal scenarios - 06:00

Gradient contrast scan now pixel-samples the worst pixel under the text box (tests/gradient-contrast.test.js, light; gradient-contrast-dark.test.js seeds the dark theme). Both gate run-all. Scan skips covered elements (elementFromPoint at center), finishes finite entrance animations, waits out the .boot splash, and re-reads geometry immediately before each shot.

| Defect (root cause) | Fix | Test |
|---|---|---|
| White text on gradient CTAs unreadable (returns/warranty .uo-btn--primary, 2.4-2.6:1): the site --btn-bg token rule out-ranks the surface's own stylesheet | checkout-orbit.css .uo-btn--primary given winning specificity with #C24600/#A33B00 stops, light and dark | gradient-contrast (4+4) |
| erp2 sidebar: active nav item below the fold at 1440x900 on 7 pages (payments 962px, expenses 1008px, fully off-viewport) | uno2-a11y.js scrolls the active link into the nav's visible area after every render (MutationObserver) | erp2-sidebar-fold (1) |
| That auto-scroll pushed a mobile nav link past the right screen edge (ui-shots red) | scoped to the desktop vertical nav (flexDirection column); the mobile snap carousel is untouched | ui-shots (98) |
| staff.html "دخول" and pos.html active category "low contrast" readings | both were measurement artefacts (boot splash, pay-sheet scrim covering the control); no page change, scan hardened instead | gradient-contrast |

Site-wide --btn-bg/--btn-bg2 tokens reverted to brand #F65A00/#E35300 (Hossam's Nov 28 ruling, relayed by Main). Darker stops stay scoped to app chrome only (erp2/pos2/store checkout family). Hossam's pick pending on the 3-button comparison (brand+white / darker+white / brand+dark ink).

Permission audit: every RPC handler in server.js, accounting-rpc.js, accounting-reports.js, receivables.js, staff.js is guarded server-side by a perm (hasPerm/invView/costView/okAcc/chatOk), an ownership scope (jobOrRaise canSee, own-user rows), or manager check (isMgr). Registry: admin core; manager jobs.*, hr.*, chats.reply, inventory, purchases, accounting.view, treasury.pay, receivables, pos.*; cashier pos basics + hr.self; technician hr.self + chats.reply (own/assigned jobs only).

Abnormal scenarios all green: no network (offline-cycle 29s), power loss mid-write (power-cut 60), disk full + damaged file (disk-full 22), duplicate submits (erp-double-submit, staff-dupes), stale session (m3-auth: single-flight refresh, offline keeps session, revoked refresh), bad input (258 raise() validators, local-edge, security-pass 42), concurrent users (concurrency-cases, second-writer 10).

Full regression green at 34fb261: 55 test files, including ui-shots 98, erp-screens 114, pos2-api 113.

## 07:55 round - money-logic depth pass + keyboard/screen-reader pass (6b19380)
- Money depth review (second pass) over pos_sale, pos_return, pos_void, pos_shift_close, pos_cash_move,
  pos_hold_save/take and posExpected. One defect found and fixed:
  pos_sale silently ignored `credit` payment entries whose amount did not match the computed remainder
  (cash 50 + credit 25 on a 100 bill booked due 75... actually booked due 50 and dropped the stated 25).
  Now raises CREDIT_MISMATCH when stated credit differs from the server-computed due by more than a piaster.
  Implicit credit (no credit entry) is unchanged.
- Verified correct by probes, no fix needed: proportional refund allocation (returns come back net of the
  bill discount), the sequential-return rounding clamp (10+38+65, discount 10: refunds land exactly on 103),
  split-payment change comes out of the cash part only and is stored as change_due, debt reduction before
  cash on credit-sale returns, credit notes park on the customer, weighted items return by fraction,
  hold save replays on the same client_ref, drawer arithmetic reconciles across all of it.
- New tests/money-depth.test.js: 31 probes, all green.
- Keyboard/screen-reader pass (pos.html, pos2-*, staff2-*): placeholder-only fields now get aria-label
  from the placeholder (countIn, invSearch, hdSearch, q, code, partName, note); glyph-only #partAdd and
  unlabeled #partQty get Arabic/English aria-labels; pos.html now loads the uno2-a11y floor (skip link,
  focus rings, 44px targets) like the rest of the app. All in assets/uno2-a11y.js + one script/link tag.
- New tests/a11y-keyboard.test.js: 70 checks (names, skip link, main landmark, tab walk without traps,
  focus ring on every stop) across 14 pages, all green. No visual change except the till's a11y floor:
  pos.html re-shot at 390 and 1440 at 6b19380, both clean.
- Regression on the touched paths: pos2-api 113, returns-drawer 35, money-depth 31, a11y-keyboard 70.
- holds.html: unreachable from the shipped navigation and JS (P.holds is the separate pos2-held feature).
  Per the 07:42 ruling it is dead weight: untouched, listed here.

## 08:57 round - storefront cart-to-order + admin order screen (405827f)
- New local backend (local/store.js): store_order_create (anonymous shopper, server prices every line
  from the live catalog at submit, stock decrements via stockMove, idem_key replay for duplicate submits,
  per-phone and global rate limits, Arabic error messages with the storefront's KNOWN_ERR prefixes),
  store_order_track (order number + phone), store_orders_list and store_order_cancel (inventory perms,
  restock on cancel, double-cancel refused). Anonymous access is an explicit allowlist in the dispatcher;
  everything else still requires a session.
- store_flat_shipping on core_pos_settings (pragma-guarded ALTER, demo default 50 EGP, changeable).
- store-adapter.js sends a per-checkout idem key (sessionStorage), cleared on success.
- Admin screen store-orders.html: order list with lines and totals, cancel-with-restock button, aria-live
  feedback, loads the a11y floor. The production-shaped admin orders panel (admin2.js RENDER.ord) expects
  the production orders/order_items/order_events tables and stays as-is; mapping local orders into it is
  follow-up.
- tests/store-orders.test.js: 23 probes (server pricing, stock decrement once, replay, mid-cart price
  change charges live price, out-of-stock refusal with no side effects, validation messages, track
  privacy, list/cancel perms, restock, double-cancel). a11y-keyboard covers the new screen (75 checks).
- Pixels: store-orders-390/1440-405827f.png - two orders, cancelled badge and cancel button, no overflow.
