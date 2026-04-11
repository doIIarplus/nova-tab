# Plugin Development Guide

This guide covers how to extend Nova Tab with custom connectors (data sources) and widgets (display components). It assumes familiarity with TypeScript and React.

## Architecture Overview

Nova Tab uses a decoupled data/display architecture. Data sources (connectors) and display components (widgets) never reference each other directly. All data flows through a normalized intermediate format.

```
External APIs
     |
     v
 Connectors (service worker, chrome.alarms)
     |
     v
 chrome.storage.local (NormalizedDataSet)
     |
     v
 useWidgetData hook (TanStack Query + transform pipeline)
     |
     v
 Display Components (React)
```

**Key principles:**

- Connectors fetch data and produce flat records (`NormalizedDataSet`)
- The background service worker runs connectors on a schedule via `chrome.alarms`
- Fetched data is cached in `chrome.storage.local`
- Widgets read data reactively through the `useWidgetData` hook
- A transform pipeline (filter, sort, aggregate, computed fields, etc.) sits between raw data and display
- Any widget can display data from any connector -- they are fully interchangeable

## Data Contract

All data in Nova Tab flows through the `NormalizedDataSet` / `DataTable` format. Understanding this contract is essential for both connector and widget development.

### Flat Records Only

Every record must be a flat key-value map. Values can only be:

- `string` -- text, ISO 8601 dates, URLs
- `number` -- integers or floats
- `boolean` -- true/false
- `null` -- missing or not applicable

No nested objects or arrays. If your API returns nested data, flatten it during the connector's `fetch()` method.

```typescript
// Good: flat record
const record = {
  date: "2025-04-11",
  city: "New York",
  tempMax: 72,
  tempMin: 58,
  isDay: true,
};

// Bad: nested objects (will break the pipeline)
const record = {
  date: "2025-04-11",
  location: { city: "New York", state: "NY" },  // NOT allowed
  temps: [72, 58],                                // NOT allowed
};
```

### Field Descriptors

Each field in a dataset has a `DataFieldDescriptor` that tells widgets how to interpret and format the value:

```typescript
import type { DataFieldDescriptor } from "@/core/types/common.js";

const fields: Record<string, DataFieldDescriptor> = {
  date:        { type: "datetime", label: "Date" },
  city:        { type: "string",   label: "City" },
  tempMax:     { type: "number",   label: "High Temp" },
  balance:     { type: "currency", label: "Balance", currencyCode: "USD" },
  profileUrl:  { type: "url",      label: "Profile" },
  isActive:    { type: "boolean",  label: "Active" },
};
```

**Field types:** `"string"`, `"number"`, `"boolean"`, `"datetime"`, `"currency"`, `"url"`, `"richtext"`

### Date Format

All dates must be ISO 8601 strings. The pipeline's date macros and time-series bucketing depend on this:

```
"2025-04-11"               -- date only
"2025-04-11T14:30:00"      -- local datetime
"2025-04-11T14:30:00Z"     -- UTC datetime
"2025-04-11T14:30:00-04:00" -- datetime with offset
```

---

## Adding a New Connector

Connectors are data source plugins that fetch data from external APIs and normalize it into flat records.

### Step 1: Create the Connector File

Create a new directory and file under `src/connectors/`:

```
src/connectors/my-api/
  my-api-connector.ts
```

### Step 2: Implement the Connector

Extend `BaseConnector` and implement the `manifest` property and `fetch()` method:

```typescript
// src/connectors/my-api/my-api-connector.ts

import { BaseConnector } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";

class MyApiConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "my-api",                          // unique kebab-case ID
    displayName: "My API",                     // shown in the UI
    description: "Fetches data from My API",   // shown in connector picker
    icon: "globe",                             // Lucide icon name
    auth: { kind: "api_key", label: "API Key" },
    configSchema: [
      {
        key: "endpoint",
        label: "Endpoint URL",
        type: "url",
        required: true,
        default: "https://api.example.com/data",
      },
      {
        key: "limit",
        label: "Max Records",
        type: "number",
        default: 50,
      },
    ],
    provides: ["my-data"],                     // tags for discovery
    outputSchema: {
      id:    { type: "string",   label: "ID" },
      name:  { type: "string",   label: "Name" },
      value: { type: "number",   label: "Value" },
      date:  { type: "datetime", label: "Date" },
    },
    defaultRefreshIntervalMs: 300_000,   // 5 minutes
    minRefreshIntervalMs: 60_000,        // 1 minute floor
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    const endpoint = options.endpoint as string;
    const limit = (options.limit as number) ?? 50;

    if (!endpoint) {
      return this.makeError("CONFIG_INVALID", "Endpoint URL is required");
    }

    try {
      const url = new URL(endpoint);
      url.searchParams.set("limit", limit.toString());

      const res = await fetch(url.toString(), {
        headers: {
          Authorization: `Bearer ${credential.apiKey}`,
          Accept: "application/json",
        },
      });

      if (!res.ok) {
        if (res.status === 401) {
          return this.makeError("AUTH_EXPIRED", "Invalid or expired API key");
        }
        if (res.status === 429) {
          return this.makeError("RATE_LIMITED", "Rate limit exceeded", 60_000);
        }
        return this.makeError("API_ERROR", `HTTP ${res.status}: ${res.statusText}`);
      }

      const json = await res.json();
      const items: unknown[] = Array.isArray(json) ? json : json.data ?? [];

      // Flatten each item into a NormalizedRecord
      const records = items.map((item: any) => ({
        id: String(item.id ?? ""),
        name: String(item.name ?? ""),
        value: Number(item.value ?? 0),
        date: String(item.created_at ?? ""),
      }));

      return {
        success: true,
        data: this.makeDataset(records),
        metadata: {
          fetchedAt: Date.now(),
          recordCount: records.length,
          truncated: records.length >= limit,
        },
      };
    } catch (e) {
      return this.makeError(
        "NETWORK_ERROR",
        e instanceof Error ? e.message : "Network error",
      );
    }
  }

  // -- Helper methods (optional but recommended) --

  private makeDataset(
    records: Record<string, string | number | boolean | null>[],
  ): NormalizedDataSet {
    return {
      schemaVersion: 1,
      connectorTypeId: this.manifest.typeId,
      connectorInstanceId: "",  // the system fills this in
      fields: this.manifest.outputSchema,
      records,
    };
  }

  private makeError(
    code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "API_ERROR" | "CONFIG_INVALID",
    message: string,
    retryAfterMs?: number,
  ): FetchResult {
    return {
      success: false,
      data: this.makeDataset([]),
      error: { code, message, retryAfterMs },
      metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
    };
  }
}

export const myApiConnector = new MyApiConnector();
```

### Step 3: Register the Connector

Add your connector to `src/connectors/index.ts`:

```typescript
import { myApiConnector } from "./my-api/my-api-connector.js";

export function registerAllConnectors(): void {
  // ... existing connectors ...
  connectorRegistry.register(myApiConnector);
}
```

### ConnectorManifest Reference

| Field | Type | Description |
|-------|------|-------------|
| `typeId` | `string` | Unique kebab-case identifier (e.g. `"my-api"`) |
| `displayName` | `string` | Human-readable name for the UI |
| `description` | `string` | Short description for the connector picker |
| `icon` | `string` | Lucide icon name (e.g. `"globe"`, `"mail"`, `"cloud-sun"`) |
| `auth` | `AuthConfig` | Authentication method (see Auth Patterns below) |
| `configSchema` | `ConnectorConfigField[]` | User-configurable fields for the settings form |
| `provides` | `string[]` | Tags for connector discovery |
| `outputSchema` | `Record<string, DataFieldDescriptor>` | Describes the shape of output records |
| `defaultRefreshIntervalMs` | `number` | Default time between fetches (ms) |
| `minRefreshIntervalMs` | `number` | Minimum allowed refresh interval (ms) |

### FetchResult Contract

Your `fetch()` method must always return a `FetchResult`. Never throw an exception.

```typescript
// Success
{
  success: true,
  data: NormalizedDataSet,
  metadata: { fetchedAt: number, recordCount: number, truncated: boolean }
}

// Failure
{
  success: false,
  data: NormalizedDataSet,   // empty dataset or stale cache
  error: {
    code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "API_ERROR" | "CONFIG_INVALID",
    message: string,
    retryAfterMs?: number    // hint for the scheduler
  },
  metadata: { fetchedAt: number, recordCount: 0, truncated: false }
}
```

**Error codes and their effects:**
- `AUTH_EXPIRED` -- triggers the re-authentication flow in the UI
- `RATE_LIMITED` -- the scheduler backs off using `retryAfterMs`
- `NETWORK_ERROR` -- transient failure, retried on next schedule
- `API_ERROR` -- upstream API returned an error
- `CONFIG_INVALID` -- user needs to fix their settings

---

## Adding a New Widget

Widgets are React components that render data. They fall into three categories.

### Data-Driven Widgets

These receive a `DataTable` from the pipeline and render it visually. Most widgets are this type.

#### Step 1: Create the Component

Create a new file in `src/widgets/displays/`:

```typescript
// src/widgets/displays/ProgressBar.tsx

import type { WidgetRenderProps } from "@/core/types/widget.js";

export function ProgressBar({ data, options }: WidgetRenderProps) {
  // Handle null/empty data
  if (!data || data.rows.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        No data
      </div>
    );
  }

  // Read display options (cast from unknown)
  const valueField = (options.valueField as string)
    ?? Object.keys(data.fields)[0] ?? "";
  const maxValue = (options.maxValue as number) ?? 100;
  const color = (options.color as string) ?? "#6366f1";
  const label = (options.label as string) ?? "";

  // Extract the value from the first row
  const rawValue = data.rows[0]?.[valueField] ?? 0;
  const value = Number(rawValue) || 0;
  const percent = Math.min((value / maxValue) * 100, 100);

  return (
    <div className="h-full flex flex-col items-center justify-center gap-2 px-4">
      {label && (
        <span className="text-sm text-surface-400">{label}</span>
      )}
      <div className="w-full bg-surface-800 rounded-full h-4 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${percent}%`, backgroundColor: color }}
        />
      </div>
      <span className="text-lg font-semibold text-surface-200">
        {value} / {maxValue}
      </span>
    </div>
  );
}
```

#### Step 2: Register in WidgetShell

Add your component to the `dataWidgets` map in `src/widgets/base/WidgetShell.tsx`:

```typescript
import { ProgressBar } from "@/widgets/displays/ProgressBar.js";

const dataWidgets: Record<string, DataWidgetComponent> = {
  // ... existing widgets ...
  "progress-bar": ProgressBar,
};
```

#### Step 3: Add a Template in WidgetPicker

Add an entry to the `templates` array in `src/components/WidgetPicker.tsx`:

```typescript
import { BarChart3 } from "lucide-react";

// Inside the templates array:
{
  id: "progress-bar",
  label: "Progress Bar",
  category: "Data",
  icon: <BarChart3 size={16} />,
  create: (pageId) => makeWidget(pageId, {
    displayTypeId: "progress-bar",
    title: "Progress",
    layout: { x: 0, y: 0, w: 4, h: 2, minW: 2, minH: 1 },
    displayOptions: {
      maxValue: 100,
      color: "#6366f1",
      label: "",
    },
  }),
},
```

### Static Widgets

Static widgets do not consume external data. They receive only `{ config: WidgetConfig }` as props.

```typescript
// src/widgets/displays/QuoteWidget.tsx

import type { WidgetConfig } from "@/core/types/widget.js";

export function QuoteWidget({ config }: { config: WidgetConfig }) {
  const quote = (config.displayOptions.quote as string) ?? "No quote set";
  const author = (config.displayOptions.author as string) ?? "";

  return (
    <div className="h-full flex flex-col items-center justify-center text-center px-4">
      <p className="text-lg text-surface-200 italic">{quote}</p>
      {author && (
        <p className="text-sm text-surface-500 mt-2">-- {author}</p>
      )}
    </div>
  );
}
```

Register in the `staticWidgets` map instead of `dataWidgets`:

```typescript
const staticWidgets: Record<string, StaticWidgetComponent> = {
  // ... existing widgets ...
  "quote": QuoteWidget,
};
```

### Interactive Widgets

Interactive widgets store per-instance state in `chrome.storage.local`. They are registered in `staticWidgets` and manage their own data persistence.

Set `hasInteractiveState: true` in the WidgetPicker template:

```typescript
{
  id: "my-interactive",
  label: "My Widget",
  category: "Interactive",
  icon: <StickyNote size={16} />,
  create: (pageId) => makeWidget(pageId, {
    displayTypeId: "my-interactive",
    title: "My Widget",
    hasInteractiveState: true,  // enables chrome.storage state management
    layout: { x: 0, y: 0, w: 3, h: 3, minW: 2, minH: 2 },
    displayOptions: {},
  }),
},
```

Interactive state is stored under the key `widget-<type>:<instanceId>` in `chrome.storage.local`.

### WidgetRenderProps Reference

| Prop | Type | Description |
|------|------|-------------|
| `config` | `WidgetConfig` | Full widget configuration |
| `data` | `DataTable \| null` | Processed data from the pipeline. `null` when no data source is bound, data is loading, or the pipeline errored. |
| `options` | `Record<string, unknown>` | Display options from `config.displayOptions` |
| `dataStatus` | `"loading" \| "fresh" \| "stale" \| "error"` | Current data freshness |
| `error` | `{ message, connectorInstanceId? }` | Error details when `dataStatus` is `"error"` |
| `dimensions` | `{ width, height }` | Pixel size of the content area (via ResizeObserver) |
| `isEditing` | `boolean` | Reserved; currently always `false` |
| `onRequestRefresh` | `() => void` | Trigger an immediate data refresh |
| `onUpdateOption` | `(key, value) => void` | Persist a display option change |
| `interactiveState` | `Record<string, unknown>` | Per-instance state (interactive widgets only) |
| `onUpdateInteractiveState` | `(patch) => void` | Merge patch into interactive state |

---

## Auth Patterns

Connectors declare their auth requirements in `manifest.auth`. The ConnectorManager UI handles the flow automatically.

### No Authentication

For public APIs that require no credentials:

```typescript
auth: { kind: "none" }
```

The `credential` parameter in `fetch()` will be mostly empty. Simply ignore it.

### API Key

For APIs that authenticate with a key or bearer token:

```typescript
auth: {
  kind: "api_key",
  label: "API Key",              // shown as the input label
  helpUrl: "https://example.com/docs/api-keys",  // optional link
}
```

The user's key is available in `fetch()` as `credential.apiKey`:

```typescript
async fetch(options: Record<string, unknown>, credential: StoredCredential) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${credential.apiKey}` },
  });
  // ...
}
```

### OAuth 2.0

For Google APIs and other OAuth2 providers:

```typescript
auth: {
  kind: "oauth2",
  provider: "google",
  scopes: ["https://www.googleapis.com/auth/gmail.readonly"],
}
```

The access token is available as `credential.accessToken`. You can optionally implement `refreshAuth()` to handle token refresh:

```typescript
async refreshAuth(credential: StoredCredential): Promise<StoredCredential | null> {
  // Use credential.refreshToken to get a new access token
  // Return updated credential or null if refresh failed
}
```

### Plaid Link

For financial data via Plaid:

```typescript
auth: { kind: "plaid_link" }
```

This triggers the Plaid Link token exchange flow.

---

## Transform Pipeline

The transform pipeline sits between raw data and the display component. Users configure it through the widget settings panel. As a plugin developer, you do not need to implement pipeline steps -- you just need to know that your connector's raw data will be transformed before reaching the widget.

Available transform steps:

| Step | Description |
|------|-------------|
| `filter` | Keep rows matching conditions (eq, gt, contains, etc.) |
| `sort` | Order rows by one or more fields |
| `group_by` | Group rows and aggregate (sum, avg, count, etc.) |
| `aggregate` | Aggregate without grouping |
| `computed_field` | Add a calculated field via expression |
| `select_fields` | Keep only specified columns |
| `rename_field` | Rename columns |
| `limit` | Take first N rows with optional offset |
| `time_series_bucket` | Bucket datetime values by hour/day/week/month/year |
| `merge` | Union or join multiple data sources |
| `window_function` | Running totals, moving averages, rank, etc. |
| `having` | Filter after aggregation |
| `custom_expression` | Arbitrary row-level or table-level expression |

---

## Testing Your Plugin

### Development Setup

```bash
# Install dependencies
bun install

# Start the Vite dev server with HMR
bun run dev
```

### Loading in Chrome

1. Build the extension:

```bash
bun run build
```

2. Open `chrome://extensions` in Chrome
3. Enable "Developer mode" (top right toggle)
4. Click "Load unpacked" and select the `dist/` directory
5. Open a new tab to see your dashboard

### Development Workflow

1. Run `bun run dev` for the Vite dev server
2. Make changes to your connector or widget
3. Run `bun run build` to produce a fresh `dist/` build
4. In `chrome://extensions`, click the reload button on the Nova Tab extension
5. Open a new tab to test

### Type Checking

Run the TypeScript compiler to catch type errors without building:

```bash
npx tsc --noEmit
```

### Testing a New Connector

1. Build and reload the extension
2. Open a new tab
3. Open the sidebar (gear icon or keyboard shortcut)
4. Go to "Connectors" and click "Add Connector"
5. Find your connector in the list
6. Configure credentials and options
7. Save and verify data appears in the connector's status

### Testing a New Widget

1. Build and reload the extension
2. Open a new tab
3. Click "Add Widget" in the sidebar
4. Find your widget in the picker
5. Add it to the dashboard
6. Open widget settings to bind a data source
7. Configure the transform pipeline if needed
8. Verify the widget renders correctly with data

### Common Issues

**Widget shows "No data"**: Check that a data source is bound in the widget settings. Verify the connector is enabled and has fetched data successfully.

**Type errors in pipeline**: Ensure all record values are primitives (`string | number | boolean | null`). Nested objects or arrays will cause pipeline failures.

**Connector fetch failures**: Check the browser console (F12) for errors in the service worker. The service worker logs are in `chrome://extensions` under the "Service worker" link for the extension.

**Stale data after code changes**: Always run `bun run build` after making changes. The extension loads from `dist/`, not the source files.

---

## File Reference

| Path | Purpose |
|------|---------|
| `src/core/types/common.ts` | Core types: DataTable, NormalizedRecord, DataFieldDescriptor |
| `src/core/types/connector.ts` | Connector types: ConnectorManifest, FetchResult, DataConnector |
| `src/core/types/widget.ts` | Widget types: WidgetConfig, WidgetRenderProps, DisplayType |
| `src/core/types/transform.ts` | Transform pipeline step types |
| `src/connectors/base-connector.ts` | BaseConnector abstract class |
| `src/connectors/index.ts` | Connector registration |
| `src/widgets/base/WidgetShell.tsx` | Widget rendering shell and display component maps |
| `src/widgets/base/useWidgetData.ts` | Data fetching hook (TanStack Query + pipeline) |
| `src/components/WidgetPicker.tsx` | Widget template definitions and picker UI |
| `src/core/registry/connector-registry.ts` | ConnectorRegistry singleton |
| `src/background/service-worker.ts` | Background fetch scheduler |
