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
