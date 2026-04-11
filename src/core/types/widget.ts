import type {
  ConnectorInstanceId,
  DisplayTypeId,
  WidgetInstanceId,
  DataTable,
} from "./common.js";
import type { TransformPipeline } from "./transform.js";

/**
 * Union of all built-in display type identifiers, plus an open `string` escape
 * hatch for custom or third-party displays. Each value maps to a registered
 * React component in {@link WidgetShell}.
 *
 * Display types fall into three categories:
 * - **Data-driven** (`"number-card"`, `"table"`, `"bar-chart"`, etc.) -- receive
 *   a {@link DataTable} from the transform pipeline
 * - **Interactive** (`"chat"`, `"notes"`) -- manage their own per-instance state
 *   in `chrome.storage.local`
 * - **Static** (`"clock"`, `"greeting"`, `"quick-links"`) -- no external data
 *
 * @example
 * const display: DisplayType = "bar-chart";
 *
 * @example
 * // Custom display type registered by a plugin
 * const custom: DisplayType = "my-custom-gauge";
 */
export type DisplayType =
  | "number-card"
  | "table"
  | "bar-chart"
  | "line-chart"
  | "pie-chart"
  | "list"
  | "calendar-view"
  | "timeline"
  | "markdown"
  | "chat"
  | "notes"
  | "clock"
  | "greeting"
  | "quick-links"
  | "custom"
  | (string & {});

/**
 * Binds a widget to a connector instance for data retrieval. A widget can have
 * multiple data sources (e.g. for merge/join operations in the pipeline).
 *
 * The `alias` is used as the key in the pipeline's source map. If omitted, the
 * `connectorInstanceId` is used as the key instead.
 *
 * @example
 * // Single data source
 * const source: WidgetDataSource = {
 *   connectorInstanceId: "open-meteo-1712345678-abc1",
 * };
 *
 * @example
 * // Two sources with aliases for a merge pipeline step
 * const sources: WidgetDataSource[] = [
 *   { connectorInstanceId: "plaid-checking-abc", alias: "checking" },
 *   { connectorInstanceId: "plaid-savings-xyz", alias: "savings" },
 * ];
 */
export interface WidgetDataSource {
  /** The connector instance to pull data from. */
  connectorInstanceId: ConnectorInstanceId;

  /**
   * Optional alias used as the key in the pipeline source map. Useful when a
   * widget has multiple data sources and needs to reference them in merge or
   * join steps. Defaults to `connectorInstanceId` if omitted.
   */
  alias?: string;
}

/**
 * Visual style overrides for a widget instance. All fields are optional;
 * unset values fall back to theme defaults. Applied by {@link WidgetShell}.
 *
 * @example
 * const style: WidgetStyle = {
 *   backgroundColor: "transparent",
 *   showHeader: false,
 *   opacity: 0.9,
 *   fontSize: 14,
 * };
 */
export interface WidgetStyle {
  /** CSS background color for the widget card (e.g. `"#1a1a2e"`, `"transparent"`). */
  backgroundColor?: string;

  /** CSS color for the widget title text in the header bar. */
  headerColor?: string;

  /** Border radius in pixels. Overrides the default rounded corners. */
  borderRadius?: number;

  /** Inner padding in pixels. Overrides the default content padding. */
  padding?: number;

  /**
   * Whether to show the widget header bar (title, drag handle, action buttons).
   * When `false`, action buttons appear as a floating overlay on hover.
   * @default true
   */
  showHeader?: boolean;

  /** Whether to show a "last updated" timestamp in the widget footer. */
  showLastUpdated?: boolean;

  /** Overall widget opacity (0.0 to 1.0). Applied to the outer container. */
  opacity?: number;

  /**
   * Base font size in pixels. Applied as a CSS zoom factor (`fontSize / 16`)
   * to the widget content area. Allows users to scale widget content up or down.
   */
  fontSize?: number;
}

/**
 * Grid position and size constraints for a widget on the dashboard.
 * Uses react-grid-layout's coordinate system where each unit corresponds
 * to one grid column (x, w) or one row height (y, h).
 *
 * @example
 * const layout: WidgetLayout = {
 *   x: 0,    // leftmost column
 *   y: 0,    // top row
 *   w: 4,    // spans 4 columns
 *   h: 3,    // spans 3 rows
 *   minW: 2, // cannot be resized smaller than 2 columns
 *   minH: 2, // cannot be resized smaller than 2 rows
 * };
 */
export interface WidgetLayout {
  /** Horizontal position in grid units (0-based, left edge). */
  x: number;

  /** Vertical position in grid units (0-based, top edge). */
  y: number;

  /** Width in grid columns. */
  w: number;

  /** Height in grid rows. */
  h: number;

  /** Minimum width the user can resize to (in grid columns). */
  minW?: number;

  /** Minimum height the user can resize to (in grid rows). */
  minH?: number;

  /** Maximum width the user can resize to (in grid columns). */
  maxW?: number;

  /** Maximum height the user can resize to (in grid rows). */
  maxH?: number;
}

/**
 * Complete configuration for a single widget instance on the dashboard.
 * Persisted in the widget Zustand store and synced to `chrome.storage.local`.
 *
 * A WidgetConfig ties together:
 * - **What to show** (`displayTypeId` + `displayOptions`)
 * - **Where to get data** (`dataSources` + `pipeline`)
 * - **Where to put it** (`layout`)
 * - **How it looks** (`style`)
 *
 * @example
 * const widget: WidgetConfig = {
 *   instanceId: "bar-chart-1712345678-a1b2",
 *   pageId: "page-default",
 *   title: "Weekly Weather",
 *   displayTypeId: "bar-chart",
 *   layout: { x: 0, y: 0, w: 5, h: 3, minW: 3, minH: 2 },
 *   dataSources: [
 *     { connectorInstanceId: "open-meteo-1712345678-abc1" },
 *   ],
 *   pipeline: {
 *     steps: [
 *       { type: "select_fields", fields: ["date", "tempMax", "tempMin"] },
 *       { type: "limit", count: 7 },
 *     ],
 *   },
 *   displayOptions: { color: "#6366f1" },
 *   hasInteractiveState: false,
 *   createdAt: 1712345678000,
 *   updatedAt: 1712345678000,
 * };
 */
export interface WidgetConfig {
  /** Unique identifier for this widget instance. Generated when the widget is added. */
  instanceId: WidgetInstanceId;

  /** The dashboard page this widget belongs to. References a page in the page store. */
  pageId: string;

  /** User-editable title displayed in the widget header. */
  title: string;

  /** Which display component renders this widget. Maps to a registered component. */
  displayTypeId: DisplayType;

  /** Grid position and size on the dashboard. */
  layout: WidgetLayout;

  /**
   * Data sources this widget pulls from. Empty for static widgets (clock, greeting).
   * Can contain multiple entries for merge/join operations.
   */
  dataSources: WidgetDataSource[];

  /**
   * Transform pipeline applied to the raw data before rendering. Contains an ordered
   * array of steps (filter, sort, aggregate, computed_field, etc.) that produce the
   * final {@link DataTable} passed to the display component.
   */
  pipeline: TransformPipeline;

  /**
   * Display-specific options passed to the rendering component as `options` in
   * {@link WidgetRenderProps}. The shape depends on the display type. For example,
   * a bar chart might have `{ color: "#6366f1" }` while a table might have
   * `{ striped: true, compact: false }`.
   */
  displayOptions: Record<string, unknown>;

  /**
   * Whether this widget stores per-instance interactive state in `chrome.storage.local`.
   * When `true`, the system manages a `widget-<type>:<instanceId>` storage key.
   * Used by chat, notes, card-benefits, timer, and stopwatch widgets.
   */
  hasInteractiveState: boolean;

  /** Optional visual style overrides. Merged with theme defaults. */
  style?: WidgetStyle;

  /** Unix timestamp (ms) when this widget was created. */
  createdAt: number;

  /** Unix timestamp (ms) when this widget was last modified. */
  updatedAt: number;
}

/**
 * Props passed to every data-driven widget display component. This is the primary
 * interface between the widget system and individual display implementations.
 *
 * **Lifecycle:**
 * 1. `useWidgetData` fetches data from connector storage via TanStack Query
 * 2. The transform pipeline processes raw data into a {@link DataTable}
 * 3. `WidgetShell` passes the result as `data` along with status and callbacks
 * 4. The display component renders the data (or a loading/error state)
 *
 * **Handling null data:**
 * `data` is `null` when no connector is bound, data has not loaded yet, or the
 * pipeline produced no results. Display components should render an empty/placeholder
 * state when `data` is null or `data.rows` is empty.
 *
 * @example
 * function MyGauge({ data, options, dataStatus, dimensions }: WidgetRenderProps) {
 *   if (!data || data.rows.length === 0) {
 *     return <div className="text-surface-500">No data</div>;
 *   }
 *
 *   const valueField = (options.valueField as string) ?? Object.keys(data.fields)[0];
 *   const value = Number(data.rows[0]?.[valueField ?? ""] ?? 0);
 *
 *   return (
 *     <div style={{ width: dimensions.width, height: dimensions.height }}>
 *       <span>{value}</span>
 *     </div>
 *   );
 * }
 */
export interface WidgetRenderProps {
  /** The full widget configuration, including layout, style, and data source bindings. */
  config: WidgetConfig;

  /**
   * The processed data table after the transform pipeline has run. `null` when:
   * - No data sources are configured
   * - Data is still loading for the first time
   * - All connector fetches failed and no cached data exists
   * - The pipeline produced an error
   *
   * When non-null, `data.rows` may still be empty (e.g. all records filtered out).
   */
  data: DataTable | null;

  /**
   * Display-specific options from {@link WidgetConfig.displayOptions}. The display
   * component reads its configuration from here (e.g. `options.color`,
   * `options.valueField`, `options.showLegend`). Values are `unknown` and must
   * be cast by the component.
   */
  options: Record<string, unknown>;

  /**
   * Current data freshness status:
   * - `"loading"` -- Initial fetch in progress, no data available yet
   * - `"fresh"` -- Data was recently fetched and is within its cache window
   * - `"stale"` -- Data exists but is past its expiry (still usable as fallback)
   * - `"error"` -- The most recent fetch failed; `error` prop has details
   */
  dataStatus: "loading" | "fresh" | "stale" | "error";

  /**
   * Error details when `dataStatus` is `"error"`. Contains a human-readable
   * message and optionally identifies which connector instance failed.
   */
  error?: { message: string; connectorInstanceId?: ConnectorInstanceId };

  /**
   * Current pixel dimensions of the widget content area (excluding header and
   * padding). Updated via ResizeObserver. Useful for responsive rendering,
   * especially in chart components that need explicit width/height.
   */
  dimensions: { width: number; height: number };

  /**
   * Whether the widget is currently in edit mode. Reserved for future use;
   * currently always `false` at render time.
   */
  isEditing: boolean;

  /**
   * Callback to trigger an immediate data refresh for all connected data sources.
   * Calls `refetch()` on each TanStack Query behind the widget.
   */
  onRequestRefresh: () => void;

  /**
   * Callback to persist a display option change. Writes the key-value pair into
   * `WidgetConfig.displayOptions` and triggers a store update. Useful for widgets
   * that let users toggle settings inline (e.g. switching chart axes).
   *
   * @param key - The option key to update
   * @param value - The new value
   */
  onUpdateOption?: (key: string, value: unknown) => void;

  /**
   * Per-instance interactive state for widgets with `hasInteractiveState: true`.
   * Loaded from `chrome.storage.local` under the key `widget-<type>:<instanceId>`.
   * Used by chat (message history), notes (editor content), etc.
   */
  interactiveState?: Record<string, unknown>;

  /**
   * Callback to update interactive state. Performs a shallow merge with the
   * existing state and persists to `chrome.storage.local`.
   *
   * @param patch - Key-value pairs to merge into the current interactive state
   */
  onUpdateInteractiveState?: (patch: Record<string, unknown>) => void;
}

/**
 * Static metadata describing a display type's identity, category, expected data
 * shape, and default sizing. Used by the WidgetPicker and settings panel to
 * present available display types and configure sensible defaults.
 *
 * @example
 * const manifest: DisplayTypeManifest = {
 *   typeId: "bar-chart",
 *   displayName: "Bar Chart",
 *   description: "Vertical bar chart for comparing values across categories",
 *   icon: "bar-chart-3",
 *   category: "data-display",
 *   expectedDataShape: "multi-row",
 *   defaultSize: { w: 5, h: 3 },
 *   minSize: { w: 3, h: 2 },
 * };
 */
export interface DisplayTypeManifest {
  /** Unique identifier matching a {@link DisplayType} value. */
  typeId: DisplayType;

  /** Human-readable name shown in the WidgetPicker UI. */
  displayName: string;

  /** Short description shown below the display name in the picker. */
  description: string;

  /** Lucide icon name displayed next to the display type in the UI. */
  icon: string;

  /**
   * Category for grouping in the WidgetPicker:
   * - `"data-display"` -- Renders data from connectors (charts, tables, lists)
   * - `"interactive"` -- Has its own mutable state (chat, notes, timer)
   * - `"static"` -- No external data, self-contained (clock, greeting)
   */
  category: "data-display" | "interactive" | "static";

  /**
   * Describes what shape of {@link DataTable} this display expects:
   * - `"single-value"` -- One row, one key field (e.g. NumberCard)
   * - `"single-row"` -- One row, multiple fields (e.g. weather detail)
   * - `"multi-row"` -- Many rows (e.g. table, list, bar chart)
   * - `"time-series"` -- Rows ordered by a datetime field (e.g. line chart)
   * - `"none"` -- No data needed (static/interactive widgets)
   */
  expectedDataShape: "single-value" | "single-row" | "multi-row" | "time-series" | "none";

  /** Default grid size when the widget is first added to the dashboard. */
  defaultSize: { w: number; h: number };

  /** Minimum grid size the widget can be resized to. */
  minSize: { w: number; h: number };

  /** Maximum grid size the widget can be resized to. Optional. */
  maxSize?: { w: number; h: number };
}

/**
 * Pairs a {@link DisplayTypeManifest} with its React component for registration
 * in the display type registry. This is the structure used to register new
 * widget display types with the system.
 *
 * @example
 * import { MyGauge } from "./MyGauge";
 *
 * const registration: DisplayTypeRegistration = {
 *   manifest: {
 *     typeId: "my-gauge",
 *     displayName: "Gauge",
 *     description: "A circular gauge for single values",
 *     icon: "gauge",
 *     category: "data-display",
 *     expectedDataShape: "single-value",
 *     defaultSize: { w: 2, h: 2 },
 *     minSize: { w: 1, h: 1 },
 *   },
 *   component: MyGauge,
 * };
 */
export interface DisplayTypeRegistration {
  /** Static metadata about this display type. */
  manifest: DisplayTypeManifest;

  /** The React component that renders this display type. Receives {@link WidgetRenderProps}. */
  component: React.ComponentType<WidgetRenderProps>;
}
