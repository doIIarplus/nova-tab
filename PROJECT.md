# Nova Tab

A powerful, customizable Chrome new tab page extension. Think Momentum, but with a fully pluggable widget system, third-party API integrations, and a data transformation pipeline.

## Features

### Widget Dashboard
- Drag-and-drop grid layout with configurable columns, row height, and compaction
- 14 widget types spanning static displays, data visualizations, and interactive tools
- Per-widget settings panel (data sources, display options, styling)
- Add/remove widgets via a categorized picker in the floating toolbar

### Display Types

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
| Claude Chat | Interactive | Conversational AI powered by Claude |
| Notes | Interactive | Persistent scratchpad with word count |

### Data Connectors

Each connector is a self-contained plugin that fetches, normalizes, and caches data from an external service.

| Connector | Auth | What it provides |
|-----------|------|------------------|
| Gmail | Google OAuth2 | Unread emails, message metadata |
| Google Calendar | Google OAuth2 | Upcoming events across calendars |
| Google Tasks | Google OAuth2 | Task lists and items |
| Claude AI | API Key | AI-generated responses, chat |
| Notion | API Key | Database entries with dynamic schema |
| Plaid | Proxy + Token | Bank account balances and transactions |
| Custom REST API | API Key / None | Any JSON endpoint with field mapping |

### Transform Pipeline

Widgets don't consume raw connector data directly. A JSON-serializable transform pipeline sits between data and display, supporting:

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

### Architecture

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
| Framework | React 19, TypeScript |
| Bundler | Vite 6, @crxjs/vite-plugin |
| Styling | Tailwind CSS v4 |
| Grid | react-grid-layout v2 |
| Charts | Recharts |
| State | Zustand (global), Jotai (widget-local) |
| Data fetching | TanStack Query |
| Forms | react-hook-form, Zod |
| Icons | lucide-react |
| Package manager | Bun |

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
    index.html                  # HTML entry point
    main.tsx                    # React root with QueryClientProvider
    App.tsx                     # Shell: grid + floating toolbar
  background/
    service-worker.ts           # Alarm-based fetch scheduling, messaging
  options/
    Options.tsx                 # Extension settings page (stub)
  core/
    types/
      common.ts                # DataTable, NormalizedRecord, field descriptors
      connector.ts             # DataConnector, ConnectorManifest, FetchResult
      transform.ts             # TransformStep union, TransformPipeline
      widget.ts                # WidgetConfig, WidgetRenderProps, DisplayType
      grid.ts                  # GridConfig defaults
    registry/
      connector-registry.ts    # Singleton connector type + instance registry
      display-registry.ts      # Singleton display type registry
    pipeline/
      engine.ts                # executePipeline() -- all step implementations
      sandbox.ts               # Safe expression evaluator (forbidden tokens)
      date-macros.ts           # {{now}}, {{now+7d}}, {{today_start}}, etc.
    storage/
      chrome-storage.ts        # Zustand persistence adapter for chrome.storage
    auth/
      oauth-manager.ts         # chrome.identity OAuth2 flows
      api-key-store.ts         # Encrypted API key storage
      token-cache.ts           # Credential CRUD + expiry check
    messaging/
      bridge.ts                # Typed message passing (NTP <-> service worker)
  connectors/
    base-connector.ts          # Abstract base with default validateConfig
    gmail/                     # Gmail API connector
    google-calendar/           # Calendar API connector
    google-tasks/              # Tasks API connector
    claude/                    # Anthropic Messages API + chat helper
    notion/                    # Notion database query connector
    plaid/                     # Plaid balances/transactions via proxy
    custom-api/                # Generic REST connector with field mapping
    index.ts                   # registerAllConnectors()
  widgets/
    base/
      WidgetShell.tsx          # Wrapper: header, drag handle, settings, error boundary
      useWidgetData.ts         # Hook: connector data -> pipeline -> DataTable
    displays/                  # Data-agnostic renderers
      NumberCard.tsx
      TableDisplay.tsx
      ListDisplay.tsx
      BarChartDisplay.tsx
      LineChartDisplay.tsx
      PieChartDisplay.tsx
      CalendarView.tsx
      Timeline.tsx
      MarkdownDisplay.tsx
      ClockWidget.tsx
      GreetingWidget.tsx
      QuickLinksWidget.tsx
    interactive/
      ChatWidget.tsx           # Claude chat with API key setup
      NotesWidget.tsx          # Persistent scratchpad
    settings-panel/
      WidgetSettingsPanel.tsx   # 4-tab modal: General, Data, Display, Style
  grid/
    GridContainer.tsx          # react-grid-layout wrapper with responsive breakpoints
    GridConfigPanel.tsx        # Columns, row height, compaction controls
  stores/
    layout-store.ts            # Grid config (persisted to sync)
    widget-store.ts            # Widget instances + layouts (persisted to sync)
    connector-store.ts         # Connector instances + cached data access
    theme-store.ts             # Dark/light/system mode
  components/
    WidgetPicker.tsx           # Categorized add-widget dropdown
    ConnectorManager.tsx       # Add/remove data source instances
    ThemeToggle.tsx            # Dark/light/system cycle button
  lib/
    cn.ts                      # clsx + tailwind-merge
```

## Configuring Connectors

### Google Services (Gmail, Calendar, Tasks)

Requires a Google Cloud project with the appropriate APIs enabled and an OAuth2 client ID configured for Chrome extensions. Set the client ID in `src/manifest.ts` under the `oauth2` key.

### Claude AI

1. Get an API key from [console.anthropic.com](https://console.anthropic.com)
2. Add a Claude Chat widget
3. Enter your API key when prompted

### Notion

1. Create an [internal integration](https://www.notion.so/my-integrations)
2. Share your database with the integration
3. Add a Notion connector via the Data panel with the integration token and database ID

### Plaid

Plaid requires a server-side proxy to hold your `client_id` and `secret`. Configure the proxy URL in the Plaid connector settings. The proxy should expose:

- `POST /api/plaid/balances` -- calls Plaid's `/accounts/balance/get`
- `POST /api/plaid/transactions` -- calls Plaid's `/transactions/get`

### Custom REST API

Connect to any JSON endpoint. Configure:

- **URL** -- the endpoint to fetch
- **Method** -- GET or POST
- **Response Path** -- dot-notation path to the data array (e.g., `data.items`)
- **Field Mappings** -- JSON array mapping source paths to normalized fields

## Adding a New Connector

1. Create `src/connectors/your-service/your-connector.ts`
2. Extend `BaseConnector` and implement the `manifest` and `fetch()` method
3. Register it in `src/connectors/index.ts`
4. The connector will automatically appear in the Data Sources panel

## Adding a New Display Type

1. Create a component in `src/widgets/displays/YourDisplay.tsx` implementing `WidgetRenderProps`
2. Add it to the `dataWidgets` map in `src/widgets/base/WidgetShell.tsx`
3. Add a template entry in `src/components/WidgetPicker.tsx`

## License

Private project.
