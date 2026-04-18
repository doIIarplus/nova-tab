# Nova Tab - Chrome Homepage Extension

## Project

Chrome Manifest V3 extension that overrides the new tab page with a customizable widget dashboard.

## Stack

- React 19 + TypeScript + Vite 6 + @crxjs/vite-plugin
- Tailwind CSS v4 (utility-first, CSS @theme tokens, OKLCh color space)
- react-grid-layout v2 (hook-based API, bounce-back free placement)
- Recharts for charts
- Tiptap v3 for rich text editing (Notes widget)
- Zustand for global state, persisted to chrome.storage
- TanStack Query for data fetching
- Bun as package manager

## Commands

```sh
bun install   # Install dependencies
bun run dev   # Vite dev server with HMR
bun run build # TypeScript check + Vite production build -> dist/
npx tsc --noEmit # Type check only
```

**IMPORTANT:** Always run `bun run build` after making any changes. The user loads the extension from `dist/`, so changes are not visible until a build completes.

## Architecture

```
External APIs
     |
     v
 Connectors (service worker, chrome.alarms)
     |
     v
 chrome.storage.local (cached NormalizedDataSet)
     |
     v
 useWidgetData hook (TanStack Query + pipeline)
     |
     v
 Display Components (React)
```

- **Data flows one direction**: Service worker fetches data via connectors -> writes to chrome.storage.local -> NTP reads reactively via useWidgetData hook
- **Connectors** (src/connectors/) are data source plugins. Each implements DataConnector interface.
- **Widgets** (src/widgets/) are display components. They consume DataTable via useWidgetData hook.
- Connectors and widgets NEVER reference each other directly. All data goes through NormalizedDataSet interface.
- **Transform pipeline** (src/core/pipeline/) runs between data and display: filter, sort, aggregate, group_by, computed_field, merge, etc.
- **Interactive widgets** (Chat, Notes, CardBenefits) store per-instance state in chrome.storage.local with prefixes: `widget-chat:`, `widget-notes:`, `widget-benefits:`

## Key Directories

```
src/
  manifest.ts              # Typed Chrome MV3 manifest
  newtab/                  # New tab page React app (entry point)
  background/              # Service worker (alarm-based data fetching)
  core/
    types/                 # All TypeScript interfaces (common, connector, widget, transform, grid)
    pipeline/              # Transform pipeline engine + sandbox + date macros
    registry/              # Connector and display type registries
    storage/               # Zustand adapter for chrome.storage
    auth/                  # OAuth manager, API key store, token cache
    themes/                # 8 OKLCh color theme presets
    messaging/             # Typed message passing (NTP <-> service worker)
  connectors/              # Gmail, Calendar, Tasks, Claude, Notion, Plaid, SimpleFIN, Custom API
  widgets/
    base/                  # WidgetShell (frame/controls), useWidgetData (data hook)
    displays/              # Data display components (charts, tables, cards, etc.)
    interactive/           # Chat (Claude), Notes (Tiptap), CardBenefits
    settings-panel/        # 5-tab widget settings modal + query builder
  grid/                    # GridContainer (react-grid-layout) + GridConfigPanel
  stores/                  # Zustand stores: widget, connector, theme, layout, page
  components/              # WidgetPicker, ConnectorManager, PageTabs, ThemeToggle, etc.
```

## Widget Types

**Static:** clock, greeting, quick-links
**Interactive:** chat (Claude AI), notes (Tiptap rich editor), card-benefits
**Data-driven:** number-card, table, list, bar-chart, line-chart, pie-chart, calendar-view, timeline, markdown, credit-cards, accounts

## Connectors

Gmail, Google Calendar, Google Tasks (OAuth2), Claude AI, Notion (API key), Plaid (proxy), SimpleFIN (bridge), Custom REST API

## Stores (Zustand + chrome.storage)

| Store | Key | Purpose |
|-------|-----|---------|
| widget-store | nova-tab-widgets | Widget instances, layouts, copy/paste |
| connector-store | nova-tab-connectors | Connector instances and config |
| theme-store | nova-tab-theme | Theme mode, accent, font, bg image |
| layout-store | nova-tab-layout | Grid config (columns, row height, etc.) |
| page-store | nova-tab-pages | Multi-page dashboard support |

## Loading in Chrome

1. `bun run build`
2. chrome://extensions -> Developer Mode -> Load unpacked -> select `dist/`

## Adding a New Connector

1. Create `src/connectors/your-service/your-connector.ts`
2. Extend `BaseConnector` and implement `manifest` and `fetch()`
3. Register in `src/connectors/index.ts`

## Adding a New Widget

1. Create component in `src/widgets/displays/` (data-driven) or `src/widgets/interactive/` (stateful)
2. Add to `staticWidgets` or `dataWidgets` map in `src/widgets/base/WidgetShell.tsx`
3. Add template in `src/components/WidgetPicker.tsx`

## Design System

Before writing or reviewing UI, consult **`STYLE_GUIDE.md`** at the repo root — it defines the full design system: color tokens, type scale, spacing, icons, charts, widget patterns, accessibility, and the "never do this" list. Deviations must be justified.

## Widget Design Rules

**Legibility:** ALL widgets should be designed with legibility in mind. There should NEVER be any 'tiny' text that could even *potentially* be hard to read from a glance. Concretely:

- Never use `text-[9px]`, `text-[10px]`, or `text-[11px]` — these are too small to scan.
- Minimum body text is `text-xs` (12px); prefer `text-sm` (14px) for anything a user actually reads.
- Labels, axis ticks, legends, and metadata should be at least `text-xs`.
- Primary values (stat blocks, ring centers, PR numbers) should be `text-xl` or larger with `font-light` or `font-medium` and `tabular-nums`.
- `uppercase tracking-wider` on tiny text makes it *worse* — use normal case at a readable size instead.
