/**
 * Unique identifier for a connector type (e.g. "gmail", "custom-api", "open-meteo").
 * Each connector class has exactly one typeId, shared across all instances.
 *
 * @example
 * const typeId: ConnectorTypeId = "open-meteo";
 */
export type ConnectorTypeId = string;

/**
 * Unique identifier for a specific connector instance configured by the user.
 * Multiple instances of the same connector type can exist (e.g. two Custom API connectors
 * hitting different endpoints).
 *
 * @example
 * const instanceId: ConnectorInstanceId = "custom-api-1712345678-a1b2";
 */
export type ConnectorInstanceId = string;

/**
 * Unique identifier for a widget instance on the dashboard.
 * Generated when a widget is added via the WidgetPicker.
 *
 * @example
 * const widgetId: WidgetInstanceId = "number-card-1712345678-x9y0";
 */
export type WidgetInstanceId = string;

/**
 * Identifies a display type used to render a widget (e.g. "table", "bar-chart", "clock").
 * Maps to a registered component in WidgetShell.tsx.
 *
 * @example
 * const display: DisplayTypeId = "line-chart";
 */
export type DisplayTypeId = string;

/**
 * Describes a single field (column) in a {@link DataTable} or {@link NormalizedDataSet}.
 * Field descriptors tell widgets how to interpret and format values.
 *
 * @example
 * // A currency field for account balances
 * const balanceField: DataFieldDescriptor = {
 *   type: "currency",
 *   label: "Balance",
 *   description: "Current account balance in USD",
 *   currencyCode: "USD",
 * };
 *
 * @example
 * // A datetime field for event start times
 * const dateField: DataFieldDescriptor = {
 *   type: "datetime",
 *   label: "Start Time",
 *   description: "Event start in ISO 8601 format",
 * };
 */
export interface DataFieldDescriptor {
  /**
   * The semantic type of this field. Determines how widgets render and format the value.
   *
   * - `"string"` - Plain text
   * - `"number"` - Numeric value (integer or float)
   * - `"boolean"` - True/false flag
   * - `"datetime"` - ISO 8601 date/time string (stored as string in records)
   * - `"currency"` - Monetary value; pair with {@link currencyCode}
   * - `"url"` - Clickable URL
   * - `"richtext"` - HTML or markdown content
   * - `"array"` - Array value (not recommended for NormalizedRecord; prefer flattening)
   * - `"object"` - Object value (not recommended for NormalizedRecord; prefer flattening)
   */
  type:
    | "string"
    | "number"
    | "boolean"
    | "datetime"
    | "currency"
    | "url"
    | "richtext"
    | "array"
    | "object";

  /** Human-readable column header displayed in tables and chart axes. */
  label: string;

  /** Optional longer description shown in tooltips or the settings panel. */
  description?: string;

  /**
   * ISO 4217 currency code (e.g. "USD", "EUR"). Only relevant when {@link type} is `"currency"`.
   *
   * @example "USD"
   */
  currencyCode?: string;
}

/**
 * A single flat data record. All values must be primitives or null -- no nested
 * objects or arrays. This constraint ensures records can pass through the transform
 * pipeline (filter, sort, aggregate, computed fields) without special handling.
 *
 * Keys correspond to field names defined in the accompanying
 * `Record<string, DataFieldDescriptor>` schema.
 *
 * @example
 * const record: NormalizedRecord = {
 *   date: "2025-04-11",
 *   location: "New York",
 *   tempMax: 72,
 *   tempMin: 58,
 *   isDay: true,
 *   sunrise: "2025-04-11T06:32:00",
 * };
 */
export type NormalizedRecord = Record<string, string | number | boolean | null>;

/**
 * The standard data structure consumed by data-driven widgets. Produced by the
 * transform pipeline from one or more {@link NormalizedDataSet} sources.
 *
 * A DataTable is conceptually a typed spreadsheet: `fields` describes the columns
 * and `rows` contains the data.
 *
 * @example
 * const table: DataTable = {
 *   fields: {
 *     name: { type: "string", label: "Name" },
 *     value: { type: "number", label: "Amount" },
 *   },
 *   rows: [
 *     { name: "Checking", value: 5200 },
 *     { name: "Savings", value: 18400 },
 *   ],
 * };
 */
export interface DataTable {
  /** Column definitions keyed by field name. */
  fields: Record<string, DataFieldDescriptor>;

  /** Ordered array of data records. Each record's keys match the keys in {@link fields}. */
  rows: NormalizedRecord[];
}
