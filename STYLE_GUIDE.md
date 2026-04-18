# Nova Tab Style Guide

Version 1.0 · For all contributors · Last updated 2026-04-17

## 0. Brand Voice

Nova Tab is a **calm, information-dense dashboard**. The user's new-tab page should feel like a cockpit, not a homepage. The interface disappears; the data is the product. Three principles:

1. **Glanceability over density.** Every number you can read in under 400ms earns its spot. Anything smaller than `text-xs` is an admission that the widget is trying to do too much.
2. **Theme-native, not theme-aware.** Widgets don't just "support" themes — they're built from theme tokens from the start. Hex codes are a code smell.
3. **Quiet chrome, loud content.** Borders, dividers, and backgrounds sit at 30–60% opacity. Values and labels sit at 90–100%. The hierarchy never reverses.

---

## 1. Typography

### 1.1 Type scale (tailwind)

| Token | Size | Line | Use |
|-------|------|------|-----|
| `text-xs` | 12 / 16 | Metadata, chart ticks, dense tables, secondary labels |
| `text-sm` | 14 / 20 | **Body default.** List items, buttons, inputs, dialog body, widget content |
| `text-base` | 16 / 24 | Dialog body, long-form reading (rare) |
| `text-lg` | 18 / 28 | Dialog titles, section headers |
| `text-xl` | 20 / 28 | Widget section titles, stat values (secondary) |
| `text-2xl` | 24 / 32 | Hero metrics (small widgets) |
| `text-3xl` | 30 / 36 | Weather temp, medium hero metrics |
| `text-4xl` | 36 / 40 | NumberCard hero, primary stat |
| `text-5xl` | 48 / 1 | Clock (default), large hero |
| `text-7xl` | 72 / 1 | Clock (minimal) |

**Forbidden:** `text-[Npx]` for any N ≤ 11. Forbidden: any off-scale pixel value (`text-[13px]`, `text-[15px]`, `text-[17px]`, etc.) — use the Tailwind scale. Forbidden: `text-[9px]`, `text-[10px]`, `text-[11px]` under any circumstance.

### 1.2 Weights

| Token | Use |
|-------|-----|
| `font-thin` (100) | Giant clock (minimal), `text-7xl`+ only |
| `font-extralight` (200) | Large clock (default), `text-5xl`+ only |
| `font-light` (300) | Hero metrics (`text-3xl`+) |
| `font-normal` (400) | Body default (implicit) |
| `font-medium` (500) | Labels, secondary metrics, widget headers |
| `font-semibold` (600) | Section titles, CTAs, active states |
| `font-bold` (700) | Avoid — use semibold |

Rule: large text goes *lighter*, small text goes *heavier*. Never `font-bold` at `text-xs` — that's what `font-semibold` is for.

### 1.3 Numeric content

**All numbers** that appear in stats, tables, timelines, timers, charts, money, dates, durations, percentages, or IDs must use `tabular-nums`. No exceptions. Rationale: variable-width digits cause layout jitter when values update.

### 1.4 Letter-spacing

| Token | Use |
|-------|-----|
| `tracking-tight` | Hero metrics, `text-3xl`+ |
| `tracking-tighter` | Giant clocks, `text-7xl`+ |
| `tracking-normal` | Default (implicit) |
| `tracking-wide` / `tracking-wider` | **Banned on any text below `text-sm`.** Reserved for UPPERCASE section headers at `text-sm`+. |

### 1.5 Case

- **Sentence case** for buttons, labels, dialogs, widget titles, menu items.
- **Title Case** forbidden except proper nouns and branded product names ("Apple Health", "Google Calendar").
- **ALL CAPS** allowed only on `text-sm`+ with `tracking-[0.05em]`, `font-semibold`, and sparingly (section dividers in settings, keyboard shortcuts).

### 1.6 Families

| Family | Token | Use |
|--------|-------|-----|
| Inter | `font-sans` (default) | All UI, default body, data |
| JetBrains Mono | `font-mono` | Code, query editor, API responses |
| SF Pro / system-ui | optional theme override | Fallback only |

Bundle Inter + JetBrains Mono as woff2 with `@font-face` + `font-display: swap`. Remove unbundled options from `FONT_OPTIONS`.

### 1.7 Hierarchy cheat-sheet

```
Widget title:         text-xs font-medium text-surface-300
Section header:       text-sm font-semibold text-surface-200
Subsection:           text-xs font-medium text-surface-400
Body:                 text-sm text-surface-100
Metadata:             text-xs text-surface-400 tabular-nums
Hero metric:          text-4xl font-light tracking-tight tabular-nums text-surface-50
Delta / trend chip:   text-xs font-medium tabular-nums (semantic color)
Empty state:          text-sm text-surface-500
```

---

## 2. Color

### 2.1 Surface scale (per theme)

Nine stops generated per theme: `surface-50, 100, 200, 300, 400, 500, 600, 700, 800, 850, 900, 950`. Dark themes count *down* (950 = page, 50 = text). Light themes are mirror-flipped at the token level, so component code never branches on theme.

| Token | Dark role | Light role |
|-------|-----------|------------|
| `surface-950` | Page background | Page background (inverted) |
| `surface-900` | Widget surface | Widget surface |
| `surface-850` | Popover, modal | Popover, modal |
| `surface-800` | Border, divider, hover | Border, divider, hover |
| `surface-700` | Raised control | Raised control |
| `surface-500` | Muted text | Muted text |
| `surface-400` | Secondary text | Secondary text |
| `surface-300` | Label text | Label text |
| `surface-200` | Section header text | Section header text |
| `surface-100` | Body text | Body text |
| `surface-50` | Hero metric text | Hero metric text |

### 2.2 Accent

Single accent ramp per theme: `accent-400, 500, 600`. Rules:

- `accent-500` for CTAs, primary stat values, selected tabs, focus rings.
- `accent-400` for hover / bright variants.
- `accent-600` for active-press / muted variants.

Never use raw hex. Never stack accent on accent — always on a surface.

### 2.3 Semantic status

Four semantic ramps (each exposes `-subtle`, `-muted`, `-default`, `-strong` via opacity):

| Name | Use | Base hue |
|------|-----|----------|
| `success` | Positive trends, PRs, connected states | emerald-500 |
| `warning` | Warnings, pending states, soft alerts | amber-500 |
| `danger` | Errors, destructive actions, negative trends | rose-500 |
| `info` | Neutral info, syncing, metadata accents | sky-500 |

Usage pattern:

```tsx
// container
className="bg-success-muted ring-1 ring-success-subtle"
// icon or emphasis
className="text-success-default"
```

Banned: raw tailwind color classes (`bg-emerald-900/20`, `text-rose-400`) in component code. Only semantic tokens.

### 2.4 Data viz palette

Fixed 8-color categorical palette, theme-synced:

```
data-1  (accent hue)
data-2  (complementary 1)
data-3  (complementary 2)
…through data-8
```

Chart components must consume `useChartColors().palette`, never hardcode arrays. If a widget has *semantic* categories (sleep/activity/readiness, cardio/strength/mobility), use dedicated semantic tokens (`color-sleep`, `color-activity`, `color-cardio`, …) not data-viz slots.

### 2.5 Apple Health brand colors

Preserve for brand parity but export as constants:

```ts
export const APPLE_RING = {
  move:     "oklch(0.65 0.24 8)",    // red
  exercise: "oklch(0.85 0.26 132)",  // green
  stand:    "oklch(0.78 0.15 218)",  // cyan
} as const;
```

No widget should redefine these.

### 2.6 Contrast rules

- Body text on its surface: **≥ 7:1** (AAA). Easy with `surface-100` on `surface-900`.
- Secondary text: **≥ 4.5:1** (AA).
- Disabled text: **≥ 3:1** minimum.
- Focus rings: visible on every interactive element; 2px `accent-500/40` outline offset by 2px.
- Never rely on color alone for meaning — delta chips get an arrow icon, status pills get a dot or icon.

---

## 3. Spacing

4px grid. Every padding, margin, gap, and offset is a multiple of 4.

| Tailwind | px | Use |
|----------|----|----|
| `gap-0.5` / `p-0.5` | 2 | Only inline badge internals |
| `gap-1` / `p-1` | 4 | Icon-text pairs, tight inline |
| `gap-1.5` | 6 | Compact list rows |
| `gap-2` / `p-2` | 8 | Default row padding, button internals |
| `gap-3` / `p-3` | 12 | Widget internal padding |
| `gap-4` / `p-4` | 16 | Widget outer padding (`--widget-padding`) |
| `gap-6` | 24 | Modal section separation |
| `gap-8` | 32 | Major section breaks |

Grid gap: `--grid-gap: 12px` (3-unit). Keep.

### 3.1 Widget internal rhythm

```
[16px padding]
  Header              (text-xs, 24px tall row)
  [8–12px gap]
  Content             (fills remaining)
  [optional 8px gap]
  Footer / meta       (text-xs text-surface-400)
[16px padding]
```

### 3.2 Dialog rhythm

```
[24px padding]
  Title               (text-lg font-semibold)
  [8px gap]
  Description         (text-sm text-surface-400)
  [24px gap]
  Body                (text-sm)
  [24px gap]
  Actions (right)     (gap-2)
[24px padding]
```

---

## 4. Radius

| Token | px | Use |
|-------|----|----|
| `rounded-md` | 6 | Inputs, select, chip, small badge |
| `rounded-lg` | 8 | Buttons, toast, popover |
| `rounded-xl` | 12 | Widgets, cards, modals (default `--widget-border-radius`) |
| `rounded-2xl` | 16 | QuickLinks tiles (only exception) |
| `rounded-full` | 999 | Pills, avatars, orbs, PageTabs |

Forbidden: `rounded`, `rounded-sm`, anything not in this table. Nested elements never exceed their parent's radius.

---

## 5. Elevation

Three levels, each with a specific z-band:

| Level | Shadow | Backdrop | z-index | Use |
|-------|--------|----------|---------|-----|
| **E1 Rest** | none | none | 0 | Widgets, cards |
| **E2 Raised** | `shadow-md shadow-black/30` | `bg-surface-850/95` | 10–19 | Popovers, tabs, selects, tooltips |
| **E3 Overlay** | `shadow-2xl shadow-black/60` | `bg-surface-900/95 backdrop-blur-md` | 50+ | Modals, confirm dialogs, command palette |

Hover state bumps E1 → `shadow-sm` only (not a full level change).

---

## 6. Iconography

- **Library:** Lucide React, exclusively. No emoji in UI (emoji allowed in user content like Notes). No SVG inlining unless brand logos.
- **Stroke:** default `stroke-width: 1.5`. Never below 1.25 or above 2.
- **Sizes:** four tiers only.

| Name | px | Tailwind | Context |
|------|----|----------|---------|
| Micro | 12 | `size={12}` | Inline with `text-xs`, delta chips, tiny badges |
| Small | 14 | `size={14}` | Section headers, widget chrome, buttons (sm) |
| Default | 16 | `size={16}` | Default buttons, toolbars, tabs, widget actions |
| Large | 20 | `size={20}` | Navigation, empty states, dialog close |

Never 8, 9, 10, 11, 13, 15, 17, 18, 22, 24, 40. The `PageTabs size={8}` menu trigger is an active bug — fix to `size={14}`.

- **Color:** icons inherit `currentColor`. Semantic colors (success/warning/danger/info) may override. Trophy-like achievement icons may use `text-amber-400` as an honorary brand color.

---

## 7. Components

### 7.1 Button

Three variants × three sizes.

```tsx
// Primary
className="bg-accent-500 hover:bg-accent-400 active:bg-accent-600
           text-white font-medium rounded-lg
           transition-colors duration-150
           focus-visible:ring-2 ring-accent-500/40 ring-offset-2 ring-offset-surface-900"

// Secondary
className="bg-surface-800 hover:bg-surface-700 text-surface-100 …"

// Ghost
className="hover:bg-surface-800 text-surface-300 hover:text-surface-100 …"
```

Sizes: `sm` (h-7 px-2 text-xs), `md` (h-9 px-3 text-sm, default), `lg` (h-11 px-4 text-base).

Loading state: swap label for spinner, maintain width with `min-w-[...]`. Disabled: `opacity-50 cursor-not-allowed`, no hover.

### 7.2 Input

```tsx
className="bg-surface-900 border border-surface-700
           rounded-md px-3 h-9 text-sm text-surface-100
           placeholder:text-surface-500
           focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30
           transition-colors duration-150"
```

Always paired with a `<label className="text-xs font-medium text-surface-300">`. Error state swaps border + ring to `danger`. Help text below, `text-xs text-surface-500`.

### 7.3 Select / Dropdown

Same visual shell as Input. Chevron `size={14}` right-aligned, `text-surface-400`.

### 7.4 Dialog

Use `E3` elevation. Structure:

```tsx
<DialogOverlay>
  <DialogContent className="bg-surface-900 rounded-xl p-6 w-full max-w-md
                            shadow-2xl ring-1 ring-surface-700/50">
    <DialogTitle className="text-lg font-semibold text-surface-50">
    <DialogDescription className="text-sm text-surface-400 mt-2">
    <div className="mt-6">
      {body}
    </div>
    <div className="mt-6 flex justify-end gap-2">
      {actions}
    </div>
  </DialogContent>
</DialogOverlay>
```

Destructive dialogs: primary action uses `danger` variant, not `accent`.

### 7.5 Popover

E2 elevation, `rounded-lg`, `p-3`, `max-w-[320px]`. Arrow optional but recommended.

### 7.6 Stat cell (widget building block)

Define once, reuse everywhere:

```tsx
<div className="flex flex-col gap-1">
  <div className="flex items-center gap-1.5 text-xs font-medium text-surface-300">
    <Icon size={14} className="text-accent-500" />
    {label}
  </div>
  <div className="text-xl font-light tabular-nums text-surface-50">
    {value}
    <span className="text-xs text-surface-500 ml-1">{unit}</span>
  </div>
  {delta && <DeltaChip value={delta} />}
</div>
```

### 7.7 Delta chip

```tsx
<span className="inline-flex items-center gap-0.5 text-xs font-medium tabular-nums
                 text-success-default"> // or danger-default for negative
  <TrendingUp size={12} />+{pct}%
</span>
```

Arrow icon required. Never rely on color alone.

### 7.8 Tabs (PageTabs-style)

Pill container `bg-surface-850/80 backdrop-blur-md rounded-full p-1`. Tab `px-4 h-8 rounded-full text-sm text-surface-300 hover:text-surface-100`. Active: `bg-surface-700 text-surface-50`. Fix the `size={8}` menu trigger → `size={14}`.

### 7.9 Toast

E2 elevation. `rounded-lg p-3 pr-4 min-w-[240px]`. Icon left, body `text-sm`, optional action right. Auto-dismiss 4s (success), 8s (error), sticky (action required). Semantic color only on icon + left border, not full background.

### 7.10 Empty state

Single component, used everywhere:

```tsx
<EmptyState
  icon={<Inbox size={20} />}         // Large tier, text-surface-500
  title="No data yet"                 // text-sm font-medium text-surface-300
  description="Connect a source to…"  // text-xs text-surface-500
  action={{ label: "Connect", onClick }} // button (sm, secondary)
/>
```

Copy rules: sentence case, under 10 words for title, under 20 for description, always offer an action when possible.

---

## 8. Charts

All charts consume `useChartColors()`. Shared rules:

- **Axis ticks:** `fontSize: 12`, `fill: surface-400`.
- **Grid lines:** `stroke: surface-800`, `strokeDasharray: "2 4"`.
- **Reference lines:** `stroke: surface-600`, label `fontSize: 12`.
- **Tooltip:** custom themed component (`<ChartTooltip />`) with `bg-surface-850`, `rounded-lg`, `text-xs`, `tabular-nums`.
- **Legend:** `fontSize: 12`, position bottom unless space-constrained.
- **Colors:** `palette[i % 8]`, never hardcoded arrays.
- **Empty state:** chart area fills with the shared `<EmptyState>` — no blank axes.

Minimum chart height: 140px. Below that, use `NumberCard` with sparkline instead.

---

## 9. Motion

All transitions respect `@media (prefers-reduced-motion: reduce)` and disable themselves.

| Purpose | Duration | Easing |
|---------|----------|--------|
| Color / opacity hover | 150ms | `ease-out` |
| Size / layout | 200ms | `ease-out` |
| Enter (modal, toast) | 180ms | `cubic-bezier(0.22, 1, 0.36, 1)` |
| Exit | 120ms | `ease-in` |
| Drag snap (grid) | 250ms | `ease-out` |

Banned: durations > 400ms on any UI transition. Banned: `animate-bounce`, `animate-pulse` on content (loading skeletons only).

---

## 10. Accessibility

- Every interactive element has a visible focus ring (`focus-visible:ring-2 ring-accent-500/40`).
- Every icon-only button has `aria-label`.
- Color contrast verified per §2.6.
- Keyboard: `Esc` closes modals/popovers, `Enter` submits forms, `Tab` order follows visual order.
- Screen reader: live regions for toasts (`role="status"`), dynamic stat updates (`aria-live="polite"`).
- Target size: 44×44px minimum for touch, 32×32px minimum for desktop click.
- Never auto-focus inside a scrolling container that would jump the page.

---

## 11. Content & copy

- Sentence case everywhere (titles, buttons, labels).
- No trailing punctuation on button labels. Dialog bodies end with periods.
- Numbers ≥ 1000 get thousands separators (`1,234`). Money: locale-aware Intl.NumberFormat.
- Dates: relative for recent (`Today`, `Yesterday`, `3d ago`, `2w ago`), absolute for old (`Mar 15`, `Jan 2025`).
- Durations: compact (`2h 15m`, `45m`, `12s`). Never `0h 0m 45s`.
- Error messages: what happened + what to do. "Couldn't reach Oura — check your connection and retry." Not "Error: ECONNRESET".
- Never "Oops!", "Whoops!", "Uh oh!". Nova Tab is a cockpit, not a mascot.

---

## 12. Widget conventions

### 12.1 Anatomy

Two modes:

- **Framed** (default): shown header bar (title + actions), inner content inset `p-4`.
- **Headerless** (clock, greeting, hero widgets): full-bleed content, hover reveals floating controls *outside* the widget border, top-right offset `-8px, -8px`.

Both use the same `rounded-xl bg-surface-900/80 ring-1 ring-surface-800/50 backdrop-blur-sm` shell.

### 12.2 Hero metric pattern

Used in NumberCard, weather temp, Oura scores:

```
[context label, text-xs font-medium text-surface-300]
[hero value, text-4xl font-light tracking-tight tabular-nums]
[supporting line: unit · delta · trend, text-xs text-surface-400]
```

### 12.3 3-column stat grid (Oura, Apple Health)

```
grid-cols-3 gap-3
  StatCell × 3, each with icon + label + value + optional delta
```

Each column hard-caps at `min-w-0` to avoid overflow.

### 12.4 Date selector

Standard component:

```
← [Mon, Apr 17] →
```

Chevrons `size={20}`, date `text-sm font-medium`, tap date = date picker popover.

### 12.5 Section heading (within widget)

```tsx
<div className="flex items-center gap-2 text-sm font-semibold text-surface-200 pb-1.5">
  <Icon size={14} className="text-accent-500" />
  {label}
  <span className="text-xs text-surface-500 font-normal ml-auto">{meta}</span>
</div>
```

---

## 13. Theming rules

- Every token comes from the theme. Raw hex is banned outside `src/core/themes/` and the small Apple Health constants file.
- Every surface widget must be tested in all 9 presets + light mode toggle before merge.
- Background images: apply a global `::after` scrim of `rgba(0,0,0,0.25)` under widgets to guarantee readability.
- Font scale (XS/S/M/L/XL) applies to `.app-root`, not `body`. Portals are unaffected.

---

## 14. Do / Don't

| Do | Don't |
|------|---------|
| `text-sm text-surface-300` | `text-[11px] text-gray-400` |
| `bg-accent-500` | `bg-[#6366f1]` |
| `rounded-xl` | `rounded-[14px]` |
| `size={14}` on widget chrome | `size={8}`, `size={10}`, `size={11}` |
| Sentence case labels | `UPPERCASE TRACKING-WIDER` tiny labels |
| `tabular-nums` on stats | default proportional numerals on stats |
| Shared `<EmptyState>` | Bespoke "No data" div per widget |
| Themed `<ChartTooltip />` | Recharts default tooltip |
| `text-success-default` | `text-emerald-400` |
| `semantic-danger` variant on destructive buttons | `bg-red-600` |
| `<button aria-label="Delete">` | `<button>` with only an icon child |

---

## 15. Enforcement

- **CI lint rules:**
  - Regex fail: `text-\[([0-9]|1[01])px\]` (sizes ≤ 11).
  - Regex fail: `text-\[(13|15|17|19|21|22|23)px\]` (off-scale).
  - Regex fail: `#[0-9a-fA-F]{6}` outside `src/core/themes/` and `*-colors.ts`.
  - Regex fail: `size=\{(8|9|10|11|13|15|17|18|22|24|32|40)\}` on Lucide imports.
- **PR checklist:**
  - [ ] Tested in Midnight + one light theme.
  - [ ] All text ≥ `text-xs`.
  - [ ] No raw hex codes.
  - [ ] Icons use 12/14/16/20 only.
  - [ ] Numeric values use `tabular-nums`.
  - [ ] Empty state uses shared component.
  - [ ] Focus ring visible on interactive elements.
- **Design review:** any new widget gets a design review before merge. The reviewer checks against this guide, not taste.

---

## 16. Migration plan

Because the codebase has accumulated drift, ship fixes in waves rather than one mega-PR:

1. **Wave 1 — Typography floor.** Delete every `text-[9-11px]` and off-scale pixel size. One PR per widget group.
2. **Wave 2 — Icon sizes.** Normalize to 12/14/16/20 across all files.
3. **Wave 3 — Color tokens.** Replace hex codes with tokens. Add lint rule after.
4. **Wave 4 — Empty states.** Build shared component, migrate widgets.
5. **Wave 5 — Chart theming.** Build shared tooltip, migrate BarChart/LineChart/PieChart/Heatmap.
6. **Wave 6 — Query Workbench redesign.** Dedicated pass; it's big enough to be its own project.
7. **Wave 7 — Light mode parity audit.** Every widget verified.

With those seven waves, the guide moves from aspiration to reality, and new contributions land pre-compliant.
