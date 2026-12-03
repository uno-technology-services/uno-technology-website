# Design research - distilled (Dec 1, 2026)

Sources fetched and read in full. What each contributes to the UNO design system.

## Arabic-first / RTL (the strongest influence)

1. theshaaer.com/articles/arabic-first-design-system (Islam Online case):
   - Four token layers: primitives (raw values, no meaning, no direction) -> semantic tokens (meaning; direction-dependent decisions live here) -> component tokens (alias semantics only) -> handoff (CSS variables developers type). A component token pointing at a primitive is a bug.
   - Arabic typography is a token set, not a font swap: zero letter-spacing (connected script), line-height 1.5-1.8, apparent size runs small so Arabic body is a step up from Latin, no italics (emphasis via weight/color). Parallel scale (ar/body, ar/h2) bound to the same semantic roles as Latin.
   - Component contract per component: variants/sizes/states, token bindings, mirroring decision, real Arabic strings in spec, focus order, empty/loading/error cases.
   - Rollout on a stack you cannot rewrite: audit -> token bridge (map old values to semantic tokens, freeze new legacy use) -> migrate by frequency with visual regression both directions -> define the exit condition for the old layer.
   - What breaks first: OTP/phone inputs inheriting RTL, truncated Arabic in buttons/tabs, punctuation drift around Latin runs, table column mirror decision, chart axes rule.

2. ritla.app/docs/rtl-principles (concrete rules, adopted as our checklist):
   - Logical properties only; never fake RTL with row-reverse (screen mirrors, tab order does not). We are already at 417 logical vs 16 physical declarations; the 16 get fixed in phase 1.
   - Mirror deliberately: arrows/chevrons/steppers/breadcrumbs mirror; media controls, clocks, checkmarks, logos, chart numeric axis, phone/card numbers never mirror.
   - Native Arabic type: Arabic family in every stack, line-height >= 1.5, no letter-spacing, no italics, nothing under 14px.
   - Numerals: one digit system per context via Intl.NumberFormat; no mixing on one screen.
   - LTR isolates for phone/email/codes/IDs (`unicode-bidi: isolate`, dir=ltr); user content gets dir=auto; intentional English runs carry lang=en.
   - Overlays read the nearest dir/lang of their opener.
   - Document declares dir+lang on <html>.

## POS
3. finalpos.com/blog/7-key-principles + hashmato.com + dev.pro (10 tactics):
   - Speed is the feature: the sell path (find item -> tender -> done) optimized before everything; big touch targets; the most-used actions physically closest to the operator's hand; no modal chains during a sale.
   - Visual hierarchy: cart and total dominate; product grid secondary; destructive actions (void, refund) visually isolated and permission-gated (we already gate server-side).
   - Consistent behavior across screens so training cost stays low; user-specific logins with per-role home (matches our cashier/manager split).
   - Mobile POS: one-hand reach zones, offline tolerance (we have it), clear sync state.

## CRM
4. eleken.co/blog-posts/crm-ux-design:
   - Design for the 20% used 80% of the time (Pendo: ~12% of features carry 80% of daily use): daily actions one click away, weekly behind a tab, admin in settings.
   - Logging effort must pay back immediately (log a call -> follow-up task appears).
   - Per-role default views (rep: work queue; manager: pipeline + stalled deals; admin: settings) on shared components.
   - Progressive disclosure: 2-3 fields first, the rest on demand.
   - Tables: 4-6 scan columns, detail in a side panel with next/previous; inline + bulk actions with selection that survives pagination.
5. cluma.design/blog-posts/crm-ui-design: dashboard answers "what needs my attention now"; pipeline screen = stage columns with card value/age; contact record = header facts + timeline; activity feed over settings pages.

## ERP
6. bayadstudio.com/case-studies/intrakore-design-system (enterprise ERP design system): audit components by usage count, build the system before expanding screens, one source of truth for tokens consumed by every surface. Behance ERP galleries (253218185, 227828161, 168302519, 242083817, 230871489): reviewed as visual references for dashboard density, card grids, and sidebar patterns; common thread is restrained color with one brand accent, generous data-ink, and consistent card anatomy.

## Typography references
7. designsystem.gov.ae/guidelines/typography (UAE government DS): bilingual type scale practice, Arabic line-heights, numerals policy.
8. design.arabesquelabs.com + identity.north.ae: Arabic/Latin pairing by eye and weight, not by name.

## What this means for UNO (decisions carried into DESIGN_SYSTEM.md)
- Arabic-first: the Arabic scale is the primary scale; Latin (Inter) is the paired secondary. Current stack (Alexandria + Inter) stays; sizes/line-heights get tokenized per the Arabic rules.
- 4-layer tokens with direction in the semantic layer; a token bridge maps today's four naming families.
- One accent (#F65A00) with dark ink (#1C2530, final), status colors restrained; dark POS theme kept as a first-class mode, not an override pile.
- Component contracts written before screen redesigns, starting with button, table+side panel, dialog, form field, empty state, sidebar nav, till tender pad.
- The Ritla rule list becomes an automated a11y/RTL test where automatable (physical-direction lint, LTR isolates on tel/email fields, Arabic min font size, no letter-spacing on Arabic).
