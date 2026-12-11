# DESIGN.md

The visual system for the whole frontend. Every value below exists as a CSS
variable in `frontend/src/index.css` (`:root`). Components use the variables,
never raw hex, px radii or ad-hoc shadows.

## 1. Direction

**Calm, warm, institutional.** A clinic people trust, not a startup dashboard.

- Warm ivory ground instead of pure white; paper-white surfaces sit on it.
- One strong colour, **Cedar** (deep green), used with discipline: primary
  actions, the active state, the one number that matters. Never as a large
  background wash, never in a gradient.
- **One background**: every page sits directly on Ivory. Paper is only for
  the things placed on it (tickets, cards, the nav pill, menus).
- A floating **pill navigation** at the top of the page.
- Density is chosen, not accumulated: one idea per block, generous margins,
  short lines (max 60ch for prose).
- Light only. There is no dark mode (no toggle, no `.dark`, no
  `prefers-color-scheme`).

### The signature idea: the perforation

The product is a ticket: a QR code and a turn. So the memorable motif is
the **ticket stub**:

- Key cards (hero cards, the patient ticket, the booking confirmation) have two
  half-circle **notches** cut into their sides and a **dashed perforation line**
  between the "header" and the "stub" of the card.
- Section breaks on the landing page use the same perforation (a dashed rule
  with a notch at each end) instead of plain lines or colour bands.
- The turn number / time is set very large in tabular numerals, the way a
  physical queue ticket prints it.

**Why it suits a medical institution.** A ticket is a tangible promise: *you
have a place, you will be seen, in order.* It speaks of fairness and order
without clinical clichés (no stethoscopes, no heartbeat lines, no blue
crosses). It is the app's real artefact, so the identity *is* the product,
and it reads the same in French, English and Arabic.

### Voice: the headline as a proverb

The hero headline is short and balanced, like a saying, in two clauses. The
second clause is in Cedar:

| fr | « Chaque patient a son heure, » / « et chaque heure, son soin. » |
|---|---|
| en | "Every patient has their hour," / "and every hour, its care." |
| ar | «لكلّ مريضٍ موعدُه،» / «ولكلّ موعدٍ عنايتُه.» |

### Forbidden

- Purple/blue gradients or any decorative gradient.
- Grids of identical cards with soft shadows.
- Icons inside coloured circles.
- Repeating "eyebrow → big title → paragraph" on every section. Vary the
  section openings: a number, a sentence, an image, a table.
- Emoji as UI.

## 2. Palette (6 colours)

| Token | Name | Hex | Use | Contrast |
|---|---|---|---|---|
| `--color-bg` | Ivory | `#F5F1E8` | page ground, inputs | n/a |
| `--color-surface` | Paper | `#FFFCF6` | tickets, cards, nav pill, text on Cedar | n/a |
| `--color-primary` | Cedar | `#0B5D4B` | primary buttons, active nav, links, key numbers | 7.0:1 on Ivory, 7.6:1 on Paper |
| `--color-secondary` | Sand | `#E7DCC6` | muted panels, chips, bars, hover fills (never text) | decorative |
| `--color-text` | Ink | `#1C2321` | all text | 14:1 on Ivory |
| `--color-alert` | Terracotta | `#B3361F` | errors, cancel, closures, destructive actions | 5.4:1 on Ivory |

Derived values are tints of these six only (`color-mix`), never new hues:

- `--color-text-muted`: Ink 70% on Ivory (≈ 6.5:1), secondary text.
- `--color-border`: Ink 14%, hairlines.
- `--color-primary-strong`: Cedar darkened 18%, hover/pressed.
- `--color-primary-soft`: Cedar 10%, selected rows, soft badges.
- `--color-alert-soft`: Terracotta 10%, error panels.
- `--color-on-primary`: Paper.

Status colours (appointment badges) use the same family: booked and
completed = Cedar soft, checked-in = Ink on Sand, cancelled = neutral Sand,
no-show = Terracotta soft. The Radix `blue`, `green`, `amber` and `red` scales
are remapped to these in `index.css`, so no other hue can appear.

## 3. Typography

**Font: Cairo (unchanged)**, weights 400 / 600 / 800. It covers Latin and
Arabic, so all three languages share one family. Numbers use
`font-variant-numeric: tabular-nums`.

Scale ratio ≈ 1.25, fluid at the top:

| Token | Size | Line height | Weight | Use |
|---|---|---|---|---|
| `--text-display` | `clamp(2.5rem, 1.6rem + 4.5vw, 5rem)` | 1.05 (ar 1.3) | 800 | hero headline only |
| `--text-h1` | `clamp(2rem, 1.6rem + 2vw, 3rem)` | 1.15 | 800 | page titles |
| `--text-h2` | `clamp(1.5rem, 1.3rem + 1vw, 2rem)` | 1.2 | 700 | section titles |
| `--text-h3` | `1.25rem` | 1.3 | 700 | card titles |
| `--text-body` | `1rem` | 1.6 | 400 | body |
| `--text-small` | `0.875rem` | 1.5 | 400/600 | meta, labels |
| `--text-micro` | `0.75rem` | 1.4 | 600 | stamps, legends |
| `--text-number` | `clamp(2.5rem, 2rem + 3vw, 4rem)` | 1 | 800 | ticket number, KPI |

Latin headings use `letter-spacing: -0.02em`; Arabic uses `0` and a taller
line height (`:lang(ar)`), because Arabic glyphs break with negative tracking.
No uppercase tracking in Arabic.

## 4. Spacing

Base 4px. Tokens `--space-1` … `--space-9` are taken from Radix
(4, 8, 12, 16, 24, 32, 40, 48, 64), plus:

- `--space-section`: `clamp(4rem, 3rem + 6vw, 8rem)` between landing sections.
- `--content-max`: `76rem`; prose max `60ch`.

Layout is mobile first: one column, then asymmetric grids from 48rem
(7/5 or 8/4 splits, never 6/6 for featured content).

## 5. Radii

| Token | Value | Use |
|---|---|---|
| `--radius-sm` | `10px` | inputs, small buttons, chips |
| `--radius-md` | `16px` | cards, tables, menus |
| `--radius-lg` | `24px` | featured cards, images |
| `--radius-pill` | `999px` | nav pill, primary buttons, badges |

## 6. Elevation

Borders first, shadows rarely. Shadows are warm (tinted with Ink, never pure
black) and reserved for things that *float*:

| Token | Value | Use |
|---|---|---|
| `--shadow-none` | `none` | default for cards: use `--color-border` |
| `--shadow-float` | `0 1px 2px rgb(28 35 33 / 0.06), 0 18px 40px -18px rgb(28 35 33 / 0.28)` | hero floating cards, nav pill, menus, dialogs |
| `--shadow-lift` | `0 1px 2px rgb(28 35 33 / 0.06), 0 10px 24px -14px rgb(28 35 33 / 0.22)` | hover state of interactive cards |

## 7. Motion

Subtle and purposeful. Nothing loops except loading indicators.

| Token | Value |
|---|---|
| `--ease-out` | `cubic-bezier(0.2, 0.7, 0.2, 1)` |
| `--dur-fast` | `150ms`: hover, focus, colour |
| `--dur-base` | `240ms`: lift, open/close |
| `--dur-slow` | `520ms`: scroll reveals |

- **Reveal on scroll**: opacity 0 → 1 and translateY 16px → 0, once, via
  IntersectionObserver. Children stagger by 60ms, at most 4.
- **Hover**: interactive cards lift 2px and gain `--shadow-lift`; buttons
  darken to `--color-primary-strong`. No scale-up on text.
- **Hero cards**: a single slow settle on load (no infinite float).
- `prefers-reduced-motion: reduce` disables all of it.

## 8. Quality rules

- Touch targets ≥ 44×44px (`--tap-min: 2.75rem`).
- Focus: `2px solid var(--color-primary)` with `2px` offset; on Cedar
  backgrounds the ring is Paper. Never remove outlines.
- Text contrast ≥ 4.5:1 (body) and ≥ 3:1 (large text, UI borders of controls).
- Logical CSS properties only (`margin-inline`, `inset-inline-start`, …):
  Arabic is RTL. Directional icons flip with `.rtl-flip`.
- Every data view has designed **loading** (skeleton in Sand, no spinner
  walls), **empty** (one sentence and one action), and **error** (Terracotta
  soft panel, the message, a retry button) states.
- Photography: real people in a real clinic, warm light, no stock
  "doctor with arms crossed". Images get `--radius-lg` and meaningful `alt`
  (or `alt=""` if decorative).

## 9. Radix Themes mapping

`<Theme>` is configured with `accentColor="jade" grayColor="sand"
radius="large" appearance="light"`, then `.radix-themes` overrides the accent
steps used by components (`--accent-9`, `--accent-10`, `--accent-11`,
`--accent-a3`, `--accent-a4`, `--accent-contrast`), the red steps (alert) and
`--color-background` / `--color-panel-solid` with the tokens above, so Radix
components and custom CSS share one palette.
