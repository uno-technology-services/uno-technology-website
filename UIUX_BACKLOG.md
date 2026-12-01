# UI/UX opportunities and screens that need development (logged, NOT built)

Phase rule (Hossam, Dec 1): review, fix, test only. This list feeds the separate redesign phase. Format: screen, what is weak, direction.

| Screen | What is weak | Suggested direction |
|---|---|---|
| store.html / store2-* (storefront) | Local backend has no store_search, store_variants_get, store_shipping_rates, store_coupon_check, so the shop reads its catalogue the old way; shipping is one flat demo value (50 EGP, is_demo) | Build the four store functions locally; real shipping zones and coupons screen in admin |
| store-orders.html (new) | List only; no print slip, no customer notification, no partial cancel | Order detail drawer with packing slip, status timeline, partial cancel and restock |
| admin2.js RENDER.ord | Reads production-shaped orders tables, separate from store-orders.html | One orders screen on one data model |
| holds.html, core.html, app.html (partial) | Not reachable from the shipped nav; dead weight | Delete or fold into the new nav during redesign |
| erp2 stage chrome | Accepted as working base, not final | Full visual pass: density, tables on phone, empty states |
| POS till (pos.html, pos2-*) | Two generations of till screens side by side (pos.html and pos2-*) | Pick one till, retire the other |
| Cashier read scope | Cashier can read every operator's sales, held carts and cash moves via the table reader (needed by today's screens) | Operator-scoped history for cashiers, manager sees all |
| Buttons | Flat orange with dark ink everywhere now; hover is a lighter orange only | Define pressed, focus and disabled states once in tokens |

## CRM, customer 360, complaints, support chat (review of Dec 1, 10:50)

| Screen | What is weak | Suggested direction |
|---|---|---|
| erp2-crm.html (customers and deals) | Design-complete shell with an honest empty state; no local backend (no crm_* functions), so "new deal", export and the pipeline columns do nothing | Build deals/leads tables and screens with stage drag, owner, value, next step |
| erp2-complaints.html, erp2-escalations.html, erp2-sla.html | Same: empty-state shells, no backend, SLA rules and escalation have no data model | Complaints table with SLA clock, escalation rules, owner assignment, link to customer and job |
| erp2-contacts.html, erp2-contracts.html, erp2-tasks.html, erp2-timeline.html, erp2-templates.html, erp2-calendar.html, erp2-analytics.html | Shells (analytics and calendar show demo shapes, labelled) | Decide which are in scope for v1; wire contacts to core_partners first |
| Customer 360 | Customer data exists (erp_customer_list/get/receipt, receivables) but no single screen joins sales, returns, balance, jobs, chats, complaints | One customer page with tabs and a timeline fed from the existing tables |
| staff2-chats.html (support chat) | Local model is a shared staff inbox of demo chats, no customer channel connected; every account with chats.reply sees all chats (technician included), while the permission note says own jobs only | Decide whether chats link to jobs and scope by assignment; connect a real customer channel |
| staff-crm.js / app.html | Production-shaped CRM code calling crm_* functions that the local backend does not have; app.html is dead weight | Retire or rebuild on the local model |

## Storefront checkout and shipping (review of Dec 1, 12:00)

| Screen | What is weak | Suggested direction |
|---|---|---|
| Store shipping settings (no screen exists) | The flat shipping rate has no admin UI: in live mode checkout is blocked until a rate exists, but only the `store_shipping_set` RPC (manager) can set one | Store settings screen: shipping rate per governorate or flat rate, with the audit trail the RPC already writes |
| store2 checkout | A price or shipping change between render and submit now returns the fresh figures and the page reloads them; the shopper must re-confirm manually | Inline diff ("what changed") on the review step instead of a plain error line |

## Cleanup after 3b review (QA note on 58d17b1, Dec 2)
- 58d17b1 adds 12 `!important` declarations in assets/pos-till.css (phase 3b block), more than the three areas first named (disabled pay button, ghost split button, tour pill). Full list: disabled pay button (`.btn-pay[disabled]`, app and mbar scope, and its children); tour pill background/color/::after color; split-payment ghost button (background, color, border, shadow); `.cart-lines .empty` padding; at <=1023px `.app .cart` background and background-image, `.cart::before/::after` display, `.cart .btn-pay:not([disabled])` background; `.mbar .btn-pay:not([disabled])` background and box-shadow.
- They fight older `!important` rules in pos-fix.css and uno-type2.css (hover colour, tour pill white text).
- Plan: replace with higher-specificity selectors or remove the older rules, in a separate cleanup commit, after Hossam reviews 3b. Not done before his review (Main's instruction). Must keep tests/till-3b.test.js and the 4 contrast suites green.
