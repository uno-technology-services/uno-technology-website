# UI/UX intensive phase - plan (Hossam's brief, Dec 1, 3:51pm)

Approved scope, verbatim anchors from Hossam's message:
- Ink #1C2530 approved FINAL, orange #F65A00 stays as UNO identity.
- Stability point first, all new work local and as separate as possible.
- Intensive UI/UX development, not cosmetic fixes: design research (ERP/POS/CRM, Behance/Pinterest/specialist references), one unified design system with UNO identity.
- Review the whole system: site, POS, ERP, admin, staff, store, login, internal screens, mobile and desktop. Visual hierarchy, typography, layouts, navigation, spacing, interactions, responsive, accessibility. Redesign weak/crowded/dated screens, no superficial edits. Goal: a professional commercial product with a clear personality, not generated-looking template UI.
- Classify the functional gaps (CRM, complaints, contracts, tasks, Customer 360, shipping settings, support permissions): per part, define backend, data, permissions, functions. Start implementing in-scope parts in an organized way, design separated from sensitive money/inventory changes.
- Real mobile + desktop screenshots for every design, test interactions, regression tests for anything that can affect the system. Clear phases, document decisions/results/open problems. All local, no push/merge/publish without his explicit approval.

## Stability point
- Tag `stable-review-phase-2026-12-01` on 31f50f6 (75/75 suites green, bundle 79). All UI/UX work on branch `uiux-redesign` from that tag. Local only; nothing leaves the machine.

## Phase plan (each phase ends with a milestone report + 390/1440 screenshots + regression run)

### Phase 0 - Foundations (this milestone)
- Stability tag + branch (done).
- DESIGN_RESEARCH.md: distilled research with sources.
- DESIGN_SYSTEM.md: token architecture, type scales, component contracts, migration plan.
- This plan + functional-gap classification.
- No visual change shipped in phase 0.

### Phase 1 - Token bridge + shared foundation stylesheet
- One `assets/uno-tokens.css`: primitives, semantic tokens, component tokens (4 layers per research), light + dark, Arabic type scale bound to semantic roles.
- Map the existing four naming families (--uno-*, --uo-*, --u-*, --u2-*, bare --ink/--bg) onto the semantic layer as aliases, so old screens keep rendering while migration proceeds. Freeze new legacy usage.
- Buttons first (most frequent component): default/hover/pressed/focus/disabled states defined once, replacing the per-screen one-offs. Keep #F65A00 + #1C2530 ink (Hossam, final).
- Regression: orange-ink, button-contrast, gradient-contrast (light+dark), ui-shots, a11y-keyboard after each step.

### Phase 2 - POS till (highest-frequency screen, one till only)
- Pick pos2-* as the till going forward (newer generation, own-drawer scoping already built there); pos.html retires to a redirect or stays unlinked (decision recorded, dead-weight rule applies to removal).
- Redesign: product grid density, tender pad, held carts, returns; touch targets >= 44px, cash-first flow, Arabic-first labels.
- Customer-facing display considerations logged, not built.

### Phase 3 - ERP + admin (erp2-* family, 19 screens)
- Navigation: one sidebar model, grouped by daily/weekly/admin frequency (research: 12% of features carry 80% of use).
- Tables: 4-6 scan columns, detail in a side panel with next/previous; inline frequent actions, bulk with stable selection.
- Density pass for phone, empty states, stage chrome finalization.

### Phase 4 - Staff (staff2-*, 7 screens) + auth (auth2-*, 7 screens)
- Staff: job-first home, scan flow, chats layout. Auth: Arabic-first login, OTP/phone fields stay LTR (research R070), error states.

### Phase 5 - Storefront (store2-*) + public site
- Checkout review step with inline "what changed" diff (backlog), shipping settings screen wiring (phase 6 backend), store-orders detail drawer (packing slip, timeline, partial cancel).
- Public site: typography + hierarchy pass on index/blog/quote; keep SEO and content unchanged.

### Phase 6 - Functional gaps, in-scope builds (backend separated from design)
Classification below. Each build lands behind its own commit series with RPC + permission + tests, no visual redesign mixed into the same commit.

## Functional-gap classification (backend / data / permissions / functions per part)

| Part | Data model | Functions (RPC) | Permissions | Screen | In this phase? |
|---|---|---|---|---|---|
| CRM deals/leads | new tables crm_deals, crm_activities (customer FK to core_partners) | crm_deal_list/get/save/stage, crm_activity_log | crm.view / crm.edit (new, manager default; sales role later) | erp2-crm.html pipeline + side panel | Yes - build backend + wire existing shell |
| Complaints + SLA + escalations | crm_complaints (sla_due_at, status, owner, customer, order/job link) | crm_complaint_list/get/save/escalate, SLA clock computed server-side | crm.view / crm.edit + escalate needs manager | erp2-complaints/escalations/sla.html | Yes - backend + wire shells |
| Customer 360 | no new tables (joins sales, returns, receivables, jobs, chats, complaints) | erp_customer_360 (one aggregate RPC) | erp.customer.view existing | one customer page with tabs + timeline | Yes |
| Store shipping settings | core_pos_settings.store_flat_shipping (exists) | store_shipping_set (exists), store_shipping_get | inventory.adjust_manual (exists) | new settings section | Yes - small screen, unblocks live mode |
| Support chat scoping | chats linked to jobs/assignment | chat scope filter server-side | chats.reply scoped to assigned jobs (open question from review: needs a rule decision) | staff2-chats.html | Partially - needs Hossam's rule: scope chats by assigned job? Logged as decision needed |
| Contracts, tasks, timeline, templates, calendar, analytics | not started | - | - | shells | No - classify only; propose v1 scope to Hossam |

## Working agreements for the phase
- Money and inventory behavior is frozen: totals, idempotency, drawer math, stock moves keep their tests; design commits never touch local/store.js pricing, local/pos.js tender math, or accounting posting. A design change that needs a logic change lands as two commits.
- Every redesigned screen: 390px and 1440px screenshots shot AFTER the change from a fresh context, commit SHA stated. Interactions exercised (keyboard walk on forms, touch-size check on till).
- Regression: affected suites per change; full 75-suite run at each milestone.
- Decisions and open problems appended to this file; UIUX_BACKLOG.md keeps receiving new opportunities found while redesigning.
- Parallel specialist agents (visual QA, accessibility) via Main when a milestone needs them; one branch, sequenced commits to avoid conflicts.

## Hossam's decisions (Dec 1, 3:58pm) - settled

1. Support chat scoping: technician sees only chats for jobs assigned to them; manager and admin per their existing permissions. Design and permission rules specified here; the backend change is deferred, no sensitive backend work outside the phase scope.
   - Rule: a chat gains a job/assignment link. chats.reply on its own no longer lists every chat: the list query filters to chats whose job is assigned to the requester, unless the requester holds a manager-level permission (pos.manager or jobs.assign). Unlinked chats stay visible to manager/admin only.
   - Data implication (deferred build): chat rows carry job_id nullable; assignment reuses the existing jobs.assign target. No schema or RPC change lands until its build slot in phase 6.
   - Design implication: staff2-chats.html gets an "assigned to me" default view; the permission note on the screen is rewritten to state the real rule.
2. pos2-* is the primary till. pos.html stays temporarily; audit its links and usage before any deletion; no two generations kept without a clear reason. Phase 2 includes the audit; removal is a separate recorded decision after it.
3. Contracts/tasks/calendar/analytics: classification, planning and documentation only this phase. Nothing built, no new backend.
4. Western digits (123) everywhere: POS, prices, invoices, quantities, reports (recorded in DESIGN_SYSTEM.md). RTL stays for Arabic text.

## pos.html audit (Dec 1, 6:38pm) - decision 2 follow-up

Finding: pos.html is NOT a retired older till. It is the sale screen itself, and the pos2-* pages are satellite screens around it.
- Links to pos.html: back/new-sale buttons in pos2-eod, pos2-held, pos2-pay (x3), pos2-price, pos2-returns, pos2-settings, pos2-shift; the staff app FAB (staff-app.js), staff-more.js menu, admin-route.js redirect, core2-registry.js nav (x2). 12 files, plus 12 test suites that open it.
- pos.html loads pos.css + pos-premium.css + pos2-till.css + pos-fix.css and pos.js (180 KB) + pos2-till.js. The "two generations" are stacked stylesheet layers inside this one screen, not two screens.
- pos2-login/shift/pay/returns/held/eod/price/settings are pages of the same system (shift, payment result, returns, holds, end of day, price check).
- Consequence: deleting pos.html would remove the till and break 12 link sources. Nothing is deleted. The consolidation Hossam asked for is: fold pos.css, pos-premium.css, pos-fix.css and pos2-till.css into one till stylesheet on the tokens, keeping pos.html as the till entry and renaming nothing until a redirect plan exists.
- Open question for Hossam (not urgent): keep the filename pos.html as the permanent till entry (recommended; every link and the staff app depend on it), or rename to pos2-till.html with a redirect.
