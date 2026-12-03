# UNO design system - architecture (phase 1 specification)

Four token layers (per DESIGN_RESEARCH.md). Direction decisions live in the semantic layer. Handoff is CSS custom properties in `assets/uno-tokens.css`, light + dark, one file, every screen links it.

## Layer 1 - primitives (raw, no meaning, no direction)

Color:
- brand/500 #F65A00 (UNO orange, final), brand/600 #D94E00 (pressed), brand/400 #FF7A1F (hover), brand/100 rgba(246,90,0,.12) (soft)
- ink/900 #1C2530 (final on-brand ink, Hossam Dec 1), ink/700 #3A4654, ink/500 #6B7682, ink/300 #A7B0BC
- paper/0 #FFFFFF, paper/50 #F7F8FA, paper/100 #EFF1F4, line #E2E6EB
- dark surfaces (POS-first dark mode): bg/900 #0E1318, bg/850 #12181F, surface/800 #161C23, surface/750 #1E2630, line/700 #252E39, text/100 #EEF1F5
- status: ok #16A34A, warn #F5A524, bad #E5484D, info #4C8DFF (+ text and soft variants, same values as current pos.css to keep the bridge exact)

Type (Arabic primary, Latin paired):
- family/ar: "Alexandria", family/latin: "Inter"; every stack ends with the Arabic family so Arabic never falls back unchosen.
- ar scale (px, line-height): ar/display 34/1.35, ar/h1 28/1.4, ar/h2 23/1.45, ar/h3 19/1.5, ar/body 16/1.65, ar/small 14/1.6 (nothing smaller), ar/caption 14/1.5 ink-500
- latin scale one step down per role: latin/body 15/1.55 etc.
- rules: letter-spacing 0 on Arabic always; no italics (emphasis = weight 600 or brand color); digits: Western (123) everywhere - POS, prices, invoices, quantities, reports (Hossam, Dec 1, final) - formatted with Intl.NumberFormat, never mixed with Arabic-Indic on one screen; RTL stays for Arabic text.

Spacing (4 base): s1 4, s2 8, s3 12, s4 16, s5 24, s6 32, s7 48, s8 64.
Radius: r-sm 8, r-md 12, r-lg 16, r-pill 999. Elevation: e1 subtle card, e2 drawer/dialog, e3 toast.

## Layer 2 - semantic (meaning + direction)

--uno-bg, --uno-surface, --uno-surface-2, --uno-text, --uno-text-2, --uno-text-3, --uno-line, --uno-brand, --uno-brand-hover, --uno-brand-pressed, --uno-on-brand (ink-900), --uno-*-soft, --uno-*-text for status.
Direction: spacing utilities resolve to logical properties only (margin-inline-start etc.). Components contain zero physical-direction declarations; a lint test enforces it (extends the 16 remaining offenders to 0).

## Layer 3 - component tokens (alias semantics only)

Example chain: Button/Primary/Default/Bg -> --uno-brand -> brand/500. States: default/hover(brand/400)/pressed(brand/600)/focus(2px brand outline + 2px offset)/disabled(surface-2 bg, text-3, no opacity hack). Written per component contract (below).

## Component contracts (built in phase 1-2, this order)

1. button (primary/ghost/danger/icon, sizes md/lg, all states) - highest frequency, replaces per-screen one-offs.
2. field (label, input, help, error; tel/email/url/code fields stay dir=ltr with isolate; Arabic labels and validation, not just placeholders).
3. table + side panel (4-6 scan columns, row opens panel with next/prev, inline actions, bulk bar with stable selection).
4. dialog/drawer (reads nearest dir/lang; focus trap; mirroring recorded: drawers enter from inline-end).
5. empty state (icon, one line, one action; honest, no fake data).
6. sidebar nav (daily/weekly/admin grouping, badge counts, collapses to rail on desktop, sheet on phone).
7. tender pad (POS): cash-first, big targets >=44px, denomination shortcuts, change readout dominant.
8. stat card (ERP dashboards): label, value, delta, one sparkline max; no gradient washes.

Each contract records: variants/sizes/states, token bindings, mirroring decision, real Arabic strings, focus order, empty/loading/error.

## Migration (token bridge, no big-bang)

1. uno-tokens.css defines layers 1-3.
2. Bridge block at the bottom aliases the legacy families to semantic tokens: --ink -> --uno-text, --bg -> --uno-bg, --line -> --uno-line, --o/--or/--od -> brand tokens, --u-*/--u2-*/--uo-* -> matching semantics. Old screens render unchanged.
3. Freeze: new code uses semantic/component tokens only; noted in POS_MASTER_MATRIX.md.
4. Migrate by frequency (button everywhere first, then till, then erp2 tables), visual regression (ui-shots + gradient-contrast + orange-ink) green before removing any legacy alias.
5. Exit condition: a legacy alias is deleted when grep finds no consumer; the bridge block shrinks until empty.

## Accessibility bar (tested, not aspirational)
- Contrast AA: #1C2530 on #F65A00 = the approved pair; text-2/text-3 only on surfaces where they pass 4.5:1 (gradient-contrast suites enforce).
- Touch targets >= 44px on till and staff flows; focus ring visible on every stop (a11y-keyboard enforces names/rings/traps).
- Reduced-motion media query honored; animations decorative only.
- Arabic: min 14px, line-height >= 1.5, zero tracking (new rtl-rules test in phase 1).

## Layer 4 - motion (added Dec 3, phase 1 of the motion system)

Files: `assets/uno-motion.css` + `assets/uno-motion.js`. Full contract and usage: `docs/motion/README.md`.

Tokens: `--um-dur-1..5` (90/160/240/320/480ms), `--um-ease-arrive|leave|move|spring`, `--um-press` .97,
`--um-lift` -2px, `--um-rise` 8px, `--um-rise-lg` 16px, `--um-inline` (1 in LTR, -1 in RTL).

Component motion contracts:
- button: press 90ms scale to .97, no hover movement on touch; busy = inline spinner + no double submit;
  done = single 240ms beat. Focus ring never animates away.
- field: error appears under the field, no layout jump, colour plus icon plus text.
- dialog/drawer: enter 320ms arrive; drawer enters from inline-end; scrim 240ms; focus trapped then restored.
- toast: 160ms enter, 3 plain max, action toasts never auto-retire, stack in inline-end.
- table row: 160ms background only, never movement under the pointer.
- loading: skeleton matches final layout; one spinner; determinate progress for anything over 2s.
- destructive: hold-to-confirm 900ms, cancels on release, keyboard equivalent, status text announced.

Policies: reduced motion and `html[data-um-motion=off]` collapse all durations to 1ms and all distances to 0
without hiding state. No looping animation on POS or any data screen. Money never animates while typed.
Motion is never the only signal. New effects are added to the library first, never per screen.
