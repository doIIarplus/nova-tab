# Nova Tab

A powerful, customizable Chrome new tab page extension. Think Momentum, but with a fully pluggable widget system, third-party API integrations, and a data transformation pipeline.

![Chrome MV3](https://img.shields.io/badge/Chrome-MV3-blue) ![React 19](https://img.shields.io/badge/React-19-61dafb) ![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6) ![Tailwind CSS](https://img.shields.io/badge/Tailwind-v4-38bdf8)

## Features

### Widget Dashboard
- Drag-and-drop grid layout with configurable columns, row height, and compaction
- 17 widget types spanning static displays, data visualizations, and interactive tools
- Per-widget settings panel (data sources, transform pipeline, display options, styling)
- Per-widget content scaling via the style settings
- Copy/paste and duplicate widgets (including their data)
- Multi-page dashboard support

### Widget Types

| Type | Category | Description |
|------|----------|-------------|
| Clock | Static | Large time display with date |
| Greeting | Static | Time-aware greeting message |
| Quick Links | Static | Shortcut grid to frequently visited sites |
| Number Card | Data | Single KPI value with color thresholds |
| Table | Data | Sortable data table with column visibility |
| List | Data | Compact title/subtitle list view |
| Bar Chart | Chart | Vertical bar chart via Recharts |
| Line Chart | Chart | Multi-series line chart |
| Pie Chart | Chart | Donut chart with legend |
| Calendar View | Data | Week view with event indicators |
| Timeline | Data | Grouped chronological event list |
| Markdown | Data | Rendered markdown content |
| Credit Cards | Financial | Credit card display with benefits |
| Accounts | Financial | Bank account summary grid |
| Claude Chat | Interactive | Conversational AI with model selection, web search, chat history |
| Notes | Interactive | Rich text editor with slash commands, task lists, formatting toolbar |
| Card Benefits | Interactive | Editable credit card perks tracker |

### Data Connectors

Each connector is a self-contained plugin that fetches, normalizes, and caches data from an external service.

| Connector | Auth | What it provides |
|-----------|------|------------------|
| Gmail | Google OAuth2 | Unread emails, message metadata |
| Google Calendar | Google OAuth2 | Upcoming events across calendars |
| Google Tasks | Google OAuth2 | Task lists and items |
| Claude AI | API Key | AI-generated responses, chat with web search |
| Notion | API Key | Database entries with dynamic schema |
| Plaid | Proxy + Token | Bank account balances and transactions |
| SimpleFIN | Bridge URL | Bank accounts and transactions |
| Custom REST API | API Key / None | Any JSON endpoint with field mapping |

### Transform Pipeline

A JSON-serializable transform pipeline sits between data and display:

- **filter** -- field conditions with and/or logic, date macros (`{{now}}`, `{{now+7d}}`)
- **sort** -- multi-field ascending/descending
- **group_by** -- group rows and aggregate per group
- **aggregate** -- sum, avg, min, max, count, count_distinct, first, last
- **computed_field** -- safe JavaScript expressions evaluated per-row
- **select_fields** / **rename_field** -- column projection and renaming
- **limit** -- offset + count pagination
- **time_series_bucket** -- bucket by hour/day/week/month/quarter/year
- **merge** -- union or join multiple data sources
- **custom_expression** -- row-level or table-level JS with a sandboxed evaluator

### Theming

- 8 built-in color themes (Midnight, Slate, Emerald, Rose, Amber, Nord, Dracula, Solarized, Monokai)
- Dark / Light / System mode
- Custom accent color, font family, background image
- Global text scale + per-widget content scale
- OKLCh color space for perceptually uniform palettes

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

Data flows one direction. The service worker fetches on a schedule and writes to storage. The new tab page reads reactively. Connectors and widgets never reference each other -- all data passes through the `NormalizedDataSet` / `DataTable` interfaces.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 19, TypeScript 5 |
| Bundler | Vite 6, @crxjs/vite-plugin |
| Styling | Tailwind CSS v4 (OKLCh tokens) |
| Grid | react-grid-layout v2 |
| Charts | Recharts |
| Rich Text | Tiptap v3 (ProseMirror) |
| State | Zustand (global, persisted to chrome.storage) |
| Data Fetching | TanStack Query |
| Forms | react-hook-form, Zod |
| Animation | Framer Motion |
| Icons | lucide-react |
| Package Manager | Bun |

## Getting Started

### Prerequisites

- [Bun](https://bun.sh) >= 1.0
- Node.js >= 20
- Google Chrome or Chromium-based browser

### Install

```sh
bun install
```

### Development

```sh
bun run dev
```

Then load the extension in Chrome:

1. Navigate to `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select the `dist/` directory

The dev server supports HMR -- changes to React components will hot-reload in the new tab page.

### Production Build

```sh
bun run build
```

Outputs a ready-to-load extension in `dist/`.

### Type Check

```sh
npx tsc --noEmit
```

## Project Structure

```
src/
  manifest.ts                   # Chrome MV3 manifest (typed)
  index.css                     # Tailwind entry + custom theme tokens
  newtab/                       # New tab page
    App.tsx                     # Shell: grid + floating toolbar + page tabs
  background/
    service-worker.ts           # Alarm-based fetch scheduling, write APIs
  core/
    types/                      # TypeScript interfaces (common, connector, widget, transform, grid)
    pipeline/                   # Transform engine + sandbox + date macros
    registry/                   # Connector and display type registries
    storage/                    # Zustand persistence adapter for chrome.storage
    auth/                       # OAuth2 flows, API key store, token cache
    themes/                     # Color theme presets (OKLCh)
    messaging/                  # Typed NTP <-> service worker message passing
  connectors/
    gmail/                      # Gmail API
    google-calendar/            # Calendar API
    google-tasks/               # Tasks API
    claude/                     # Anthropic Messages API + chat
    notion/                     # Notion database query
    plaid/                      # Plaid via proxy
    simplefin/                  # SimpleFIN bridge
    custom-api/                 # Generic REST endpoint
  widgets/
    base/
      WidgetShell.tsx           # Frame, drag handle, controls, content scaling
      useWidgetData.ts          # TanStack Query hook for connector data
    displays/                   # Data-driven renderers (charts, tables, cards)
    interactive/                # Stateful widgets (Chat, Notes, CardBenefits)
      notes-editor/             # Tiptap rich editor with slash commands
    settings-panel/             # 5-tab config modal + visual query builder
  grid/
    GridContainer.tsx           # react-grid-layout wrapper
    GridConfigPanel.tsx         # Grid configuration controls
  stores/                       # Zustand stores (widget, connector, theme, layout, page)
  components/                   # WidgetPicker, ConnectorManager, PageTabs, etc.
```

## Configuring Connectors

### Google Services (Gmail, Calendar, Tasks)

Requires a Google Cloud project with the appropriate APIs enabled and an OAuth2 client ID configured for Chrome extensions. Set the client ID in `src/manifest.ts` under the `oauth2` key.

### Claude AI

1. Get an API key from [console.anthropic.com](https://console.anthropic.com)
2. Add a Claude Chat widget
3. Enter your API key when prompted (or update it via the key icon in the chat toolbar)
4. Select your preferred model (Haiku 4.5, Sonnet 4.6, or Opus 4.6)

### Notion

1. Create an [internal integration](https://www.notion.so/my-integrations)
2. Share your database with the integration
3. Add a Notion connector with the integration token and database ID

### Plaid

Plaid requires a server-side proxy to hold your `client_id` and `secret`. Configure the proxy URL in the Plaid connector settings.

### SimpleFIN

1. Get a setup token from [SimpleFIN](https://beta-bridge.simplefin.org/)
2. Add a SimpleFIN connector and enter the token
3. The extension will exchange it for an access URL automatically

### Custom REST API

Connect to any JSON endpoint. Configure URL, method, headers, response path (dot notation), and field mappings.

## Extending

### Adding a New Connector

1. Create `src/connectors/your-service/your-connector.ts`
2. Extend `BaseConnector` and implement `manifest` and `fetch()`
3. Register in `src/connectors/index.ts`
4. The connector will automatically appear in the Data Sources panel

### Adding a New Widget

1. Create a component in `src/widgets/displays/` or `src/widgets/interactive/`
2. Add to `staticWidgets` or `dataWidgets` map in `src/widgets/base/WidgetShell.tsx`
3. Add a template entry in `src/components/WidgetPicker.tsx`

## License

Private project.
