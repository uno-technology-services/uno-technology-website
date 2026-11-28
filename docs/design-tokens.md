# Uno design tokens (reference)

Source of truth: `assets/uno-design.css` (staff app, ERP, store) and the token block at the top of `assets/pos.css` (till). This file only describes what is in those files. If a value changes there, change it here.

## Brand orange
One orange, used for action, urgency and brand. There is no 50 to 900 scale in the code. These are the orange values that exist:

| Token | Value | Use |
|---|---|---|
| `--u-orange` / `--uno-brand` | #F65A00 | Primary buttons, active states, brand |
| `--u-orange-2` / `--uno-brand-2` | #FF7A1F | Gradient end, hover |
| `--u-orange-3` / `--uno-brand-3` | #FF8A3D | Low-stock text, light accents |
| `--u-orange-ink` | #C24300 (dark theme #FF9E4A) | Orange text on light surfaces |
| `--u-orange-soft` | #FFF1E8 (dark theme 16% orange) | Tinted fills, icon squares |
| `--u-orange-softer` | #FFF8F2 | Very light fills |
| `--u-grad-spark` | #F65A00 to #E35300 | Primary button and the raised center Sale button |

## Neutrals (light theme, staff app default)
bg #FAF9F7, surface #FFFFFF, surface-2 #F5F3F0, line #ECE8E1, line-strong #DCD5CA, text #191A1E, text-2 #5D6168, text-3 #9BA0A8.
Dark theme: bg #17181D, surface #1F2128, surface-2 #262931, line #2E313B, text #F3F4F6, text-2 #A6ABB5, text-3 #6E7480.
The till uses its own dark set by default (bg #0E1318, surface #161C23) and has a light variant.

## Status colors
| State | Color | Soft fill | Ink |
|---|---|---|---|
| OK | #16A34A | #E9F7EF | #0E7A37 |
| Bad | #E5484D | #FDECEA | #C4383D |
| Warn | #D97706 | #FEF3E2 | #A35A05 |
| Info | #2563EB | #EAF1FE | #1D4FD7 |
| Violet | #7C3AED | #F1EAFE | #6528D6 |

## Spacing (4px base, 8px rhythm)
s1 4, s2 8, s3 12, s4 16, s5 20, s6 24, s8 32, s12 48 (`--u-s1` to `--u-s12`). The till page padding is `--pad` 16px.

## Radii
Staff app: xs 8, sm 12, md 16 (`--u-r`), lg 20, xl 28, pill 999.
Till: sm 10, base 14, card 16, panel 20, sheet 26.

## Elevation
`--u-sh-1` 0 1px 2px, `--u-sh-2` soft card lift, `--u-sh-spark` orange glow for the primary action, `--u-sh-sheet` upward shadow for sheets.

## Type
Font: Alexandria, then Segoe UI, Tahoma, system-ui. Numerals are tabular.
Sizes: display 30, h1 22, h2 17, body 15, small 13, micro 11. Inputs are at least 16px so phones do not zoom.

## Grid and layout rules used in the code
- Mobile first, RTL first. Use logical properties (`margin-inline-*`, `inset-inline-*`) so Arabic and English share one stylesheet.
- Tap targets: at least 44px on touch screens. The till tokens are `--uno-tap-min` 48px and `--uno-tap` 56px.
- Till grid: `--grid-cols` 4 on wide screens, `--tile-h` 126px (compact 104px, large 148px), `--row-h` 56px.
- Till shell: `--topbar-h` 64px, `--rail-w` 86px, `--cart-w` 388px.
- Lists on phones: list first, full-screen detail, pinned action bar, nothing clipped.
- Bottom nav on phones: up to 4 items plus a raised center action (`.u-nav .fab`, 56px, orange gradient).

## Motion
Ease `cubic-bezier(.2,.8,.2,1)`. Press 0.12s, sheets and chips 0.2s, page elements 0.34s. Till: tap 90ms, UI 160ms, sheet 280ms.

## Do not
Do not add new oranges, new radii or off-scale spacing without updating this file and the CSS together.
