/**
 * Widget data-contract documentation.
 *
 * Each entry describes the DataTable shape a widget expects so users can
 * build derived datasets or swap connectors without breaking their dashboard.
 */

export interface FieldDoc {
  name: string;
  type: "string" | "number" | "datetime" | "boolean" | "any";
  required: boolean;
  description: string;
}

export interface OptionDoc {
  name: string;
  type: string;
  defaultValue?: string;
  description: string;
}

export interface WidgetDoc {
  id: string;
  label: string;
  category: "Charts" | "Data" | "Specialized" | "Interactive";
  summary: string;
  /** "dynamic" = any fields via options, "fixed" = specific field names expected */
  dataShape: "dynamic" | "fixed" | "none";
  dataShapeNote: string;
  fields: FieldDoc[];
  options: OptionDoc[];
  notes?: string[];
}

// ────────────────────────────────────────────────────────────
// Registry
// ────────────────────────────────────────────────────────────

export const WIDGET_DOCS: WidgetDoc[] = [
  /* ── Charts ─────────────────────────────────────────── */
  {
    id: "bar-chart",
    label: "Bar Chart",
    category: "Charts",
    summary: "Grouped or stacked bar chart with optional dual Y-axes and reference lines.",
    dataShape: "dynamic",
    dataShapeNote:
      "Fields are mapped via display options. Any field structure works as long as xField is categorical and yFields are numeric.",
    fields: [
      { name: "(xField)", type: "any", required: true, description: "Categorical X-axis values (dates, names, categories)" },
      { name: "(yFields[])", type: "number", required: true, description: "One or more numeric series to plot as bars" },
    ],
    options: [
      { name: "xField", type: "string", description: "Field for the X-axis" },
      { name: "yFields", type: "string[]", description: "Fields to plot as bar series" },
      { name: "barMode", type: '"grouped" | "stacked"', defaultValue: "grouped", description: "Bar arrangement" },
      { name: "colors", type: "string[]", description: "Colors per series" },
      { name: "showDataLabels", type: "boolean", defaultValue: "false", description: "Show values on bars" },
      { name: "showLegend", type: "boolean", description: "Show legend (auto if > 1 series)" },
      { name: "chartTitle", type: "string", description: "Title above chart" },
      { name: "yAxes", type: "{ fields, position }[]", description: "Dual Y-axis configuration" },
      { name: "targets", type: "{ label, value, color }[]", description: "Horizontal reference lines" },
    ],
  },
  {
    id: "line-chart",
    label: "Line Chart",
    category: "Charts",
    summary: "Line or area chart with multiple series, stacking, dual axes, and reference lines.",
    dataShape: "dynamic",
    dataShapeNote:
      "Fields are mapped via display options. xField is typically a date, yFields are numeric series.",
    fields: [
      { name: "(xField)", type: "any", required: true, description: "X-axis values (usually dates)" },
      { name: "(yFields[])", type: "number", required: true, description: "Numeric series to plot as lines" },
    ],
    options: [
      { name: "xField", type: "string", description: "Field for X-axis" },
      { name: "yFields", type: "string[]", description: "Fields to plot as line series" },
      { name: "areaMode", type: "boolean", defaultValue: "false", description: "Fill area under lines" },
      { name: "stackMode", type: "boolean", defaultValue: "false", description: "Stack areas" },
      { name: "colors", type: "string[]", description: "Colors per series" },
      { name: "showDataLabels", type: "boolean", defaultValue: "false", description: "Show values on points" },
      { name: "showLegend", type: "boolean", description: "Show legend" },
      { name: "chartTitle", type: "string", description: "Title above chart" },
      { name: "yAxes", type: "{ fields, position }[]", description: "Dual Y-axis configuration" },
      { name: "targets", type: "{ label, value, color }[]", description: "Horizontal reference lines" },
    ],
  },
  {
    id: "pie-chart",
    label: "Pie Chart",
    category: "Charts",
    summary: "Pie/donut chart with labels and optional data labels.",
    dataShape: "dynamic",
    dataShapeNote: "Needs one field for slice labels and one for slice values.",
    fields: [
      { name: "(nameField)", type: "string", required: true, description: "Slice label" },
      { name: "(valueField)", type: "number", required: true, description: "Slice size" },
    ],
    options: [
      { name: "nameField", type: "string", description: "Field for slice labels (default: first field)" },
      { name: "valueField", type: "string", description: "Field for slice values (default: second field)" },
      { name: "colors", type: "string[]", description: "Colors per slice" },
      { name: "showLegend", type: "boolean", defaultValue: "true", description: "Show legend" },
      { name: "showDataLabels", type: "boolean", defaultValue: "false", description: "Show percentages" },
      { name: "chartTitle", type: "string", description: "Title above chart" },
    ],
  },
  {
    id: "heatmap",
    label: "Heatmap",
    category: "Charts",
    summary: "Grid of colored cells showing intensity across two categorical dimensions.",
    dataShape: "dynamic",
    dataShapeNote: "Requires three fields: two categorical axes and one numeric value.",
    fields: [
      { name: "(xField)", type: "string", required: true, description: "X-axis categories (e.g. day of week)" },
      { name: "(yField)", type: "string", required: true, description: "Y-axis categories (e.g. hour)" },
      { name: "(valueField)", type: "number", required: true, description: "Intensity value" },
    ],
    options: [
      { name: "xField", type: "string", description: "Field for X labels" },
      { name: "yField", type: "string", description: "Field for Y labels" },
      { name: "valueField", type: "string", description: "Field for cell values" },
      { name: "colorScale", type: '"blue" | "green" | "red" | "purple" | "orange"', defaultValue: "blue", description: "Color scale" },
    ],
  },

  /* ── Data ────────────────────────────────────────────── */
  {
    id: "number-card",
    label: "Number Card",
    category: "Data",
    summary: "Large single-value display with optional sparkline trend and color thresholds.",
    dataShape: "dynamic",
    dataShapeNote: "Reads a single numeric field from the last row. Any field structure works.",
    fields: [
      { name: "(valueField)", type: "number", required: true, description: "The numeric value to display" },
      { name: "(trendField)", type: "number", required: false, description: "Values across all rows for sparkline" },
    ],
    options: [
      { name: "valueField", type: "string", description: "Field for main value (default: first field)" },
      { name: "trendField", type: "string", description: "Field for sparkline trend" },
      { name: "format", type: '"number" | "currency" | "percent"', defaultValue: "number", description: "Number format" },
      { name: "prefix", type: "string", description: "Text before value (e.g. $)" },
      { name: "suffix", type: "string", description: "Text after value (e.g. %)" },
      { name: "decimals", type: "number", defaultValue: "0", description: "Decimal places" },
      { name: "subtitle", type: "string", description: "Text below the value" },
    ],
  },
  {
    id: "table",
    label: "Table",
    category: "Data",
    summary: "Sortable data table with type-aware formatting. Renders any fields.",
    dataShape: "dynamic",
    dataShapeNote: "Displays all fields by default. Use the columns option to select specific fields.",
    fields: [
      { name: "(any)", type: "any", required: false, description: "All fields are auto-rendered as columns" },
    ],
    options: [
      { name: "columns", type: "string[]", description: "Subset of fields to show (default: all)" },
      { name: "striped", type: "boolean", defaultValue: "true", description: "Alternating row colors" },
      { name: "compact", type: "boolean", defaultValue: "false", description: "Reduced padding" },
    ],
  },
  {
    id: "list",
    label: "List",
    category: "Data",
    summary: "Vertical list of items with title, subtitle, and right-aligned value.",
    dataShape: "dynamic",
    dataShapeNote: "Maps three fields to title, subtitle, and right text.",
    fields: [
      { name: "(titleField)", type: "any", required: true, description: "Main text per row" },
      { name: "(subtitleField)", type: "any", required: false, description: "Secondary text" },
      { name: "(rightField)", type: "any", required: false, description: "Right-aligned text" },
    ],
    options: [
      { name: "titleField", type: "string", description: "Field for row title (default: first field)" },
      { name: "subtitleField", type: "string", description: "Field for subtitle" },
      { name: "rightField", type: "string", description: "Field for right side value" },
    ],
  },
  {
    id: "markdown",
    label: "Markdown",
    category: "Data",
    summary: "Renders Markdown or HTML content from data or a static string.",
    dataShape: "dynamic",
    dataShapeNote: "Reads a single text field from the first row. Also supports static content.",
    fields: [
      { name: "(contentField)", type: "string", required: false, description: "Markdown/HTML text (default field: responseText)" },
    ],
    options: [
      { name: "contentField", type: "string", defaultValue: "responseText", description: "Field containing markdown" },
      { name: "staticContent", type: "string", description: "Fallback static markdown" },
      { name: "fontFamily", type: '"sans" | "serif" | "mono" | "cursive"', defaultValue: "sans", description: "Font family" },
      { name: "fontSize", type: '"xs" | "sm" | "base" | "lg" | "xl" | "2xl"', defaultValue: "sm", description: "Text size" },
      { name: "textAlign", type: '"left" | "center" | "right"', defaultValue: "left", description: "Alignment" },
    ],
  },
  {
    id: "calendar-view",
    label: "Calendar",
    category: "Data",
    summary: "Week-view calendar showing events by time. Supports all-day events, meet links, and event creation/deletion.",
    dataShape: "fixed",
    dataShapeNote: "Expects rows with date, title, and optionally end date and all-day flag. Field names are configurable but default to Google Calendar's schema.",
    fields: [
      { name: "startTime", type: "datetime", required: true, description: "Event start (ISO string). Configurable via dateField option." },
      { name: "endTime", type: "datetime", required: false, description: "Event end (ISO string). Configurable via endDateField option." },
      { name: "title", type: "string", required: true, description: "Event title. Configurable via titleField option." },
      { name: "isAllDay", type: "boolean", required: false, description: "All-day event flag. Configurable via allDayField option." },
      { name: "location", type: "string", required: false, description: "Location text" },
      { name: "description", type: "string", required: false, description: "Event description (HTML supported)" },
      { name: "organizer", type: "string", required: false, description: "Organizer name" },
      { name: "meetLink", type: "string", required: false, description: "Google Meet URL" },
      { name: "id", type: "string", required: false, description: "Event ID (for deletion)" },
    ],
    options: [
      { name: "dateField", type: "string", defaultValue: "startTime", description: "Field for event start" },
      { name: "endDateField", type: "string", defaultValue: "endTime", description: "Field for event end" },
      { name: "titleField", type: "string", defaultValue: "title", description: "Field for event title" },
      { name: "allDayField", type: "string", defaultValue: "isAllDay", description: "Field for all-day flag" },
      { name: "daysToShow", type: "5 | 7", defaultValue: "7", description: "Visible days" },
      { name: "weekStartsOn", type: "0 | 1", defaultValue: "0", description: "0 = Sunday, 1 = Monday" },
    ],
  },
  {
    id: "timeline",
    label: "Timeline",
    category: "Data",
    summary: "Chronological list of events grouped by date with optional category coloring.",
    dataShape: "fixed",
    dataShapeNote: "Expects rows with a date field and a title field. Groups rows by date automatically.",
    fields: [
      { name: "startTime", type: "datetime", required: true, description: "Date/time for grouping. Configurable via startField option." },
      { name: "title", type: "string", required: true, description: "Event title. Configurable via titleField option." },
      { name: "(categoryField)", type: "string", required: false, description: "Category for color-coding events" },
    ],
    options: [
      { name: "startField", type: "string", defaultValue: "startTime", description: "Field for date/time" },
      { name: "titleField", type: "string", defaultValue: "title", description: "Field for title" },
      { name: "categoryField", type: "string", description: "Field for category coloring" },
      { name: "categoryColors", type: "Record<string, string>", description: "Map of category names to colors" },
    ],
  },

  /* ── Specialized ────────────────────────────────────── */
  {
    id: "weather",
    label: "Weather",
    category: "Specialized",
    summary: "Current conditions and 6-day forecast. Designed for Open-Meteo data but works with any source matching this schema.",
    dataShape: "fixed",
    dataShapeNote:
      "Row 0 = current/today. Rows 1-6 = forecast days. Field names must match exactly.",
    fields: [
      { name: "weatherCode", type: "number", required: true, description: "WMO weather code (0=clear, 61=rain, 71=snow, 95=thunder, etc.)" },
      { name: "tempMax", type: "number", required: true, description: "High temperature" },
      { name: "tempMin", type: "number", required: true, description: "Low temperature" },
      { name: "tempCurrent", type: "number", required: false, description: "Current temperature (row 0 only)" },
      { name: "feelsLike", type: "number", required: false, description: "Feels-like temperature" },
      { name: "humidity", type: "number", required: false, description: "Humidity percentage" },
      { name: "windSpeed", type: "number", required: false, description: "Wind speed" },
      { name: "uvIndex", type: "number", required: false, description: "UV index" },
      { name: "isDay", type: "boolean", required: false, description: "true = day, false = night (affects icons)" },
      { name: "weatherDescription", type: "string", required: false, description: "Human-readable condition text" },
      { name: "location", type: "string", required: false, description: "Location name" },
      { name: "date", type: "datetime", required: false, description: "Date (forecast rows)" },
      { name: "precipProbability", type: "number", required: false, description: "Rain probability % (forecast rows)" },
    ],
    options: [
      { name: "temperatureUnit", type: '"celsius" | "fahrenheit"', defaultValue: "fahrenheit", description: "Temperature display unit" },
    ],
    notes: [
      "WMO weather codes: 0-1 = clear, 2-3 = cloudy, 45-48 = fog, 51-57 = drizzle, 61-67 = rain, 71-77 = snow, 80-86 = showers, 95+ = thunderstorm",
    ],
  },
  {
    id: "air-quality",
    label: "Air Quality",
    category: "Specialized",
    summary: "Displays the worst AQI reading across multiple pollutants with a color-coded gauge.",
    dataShape: "fixed",
    dataShapeNote:
      "Each row represents one pollutant reading. The widget finds the row with the highest AQI.",
    fields: [
      { name: "aqi", type: "number", required: true, description: "Air Quality Index value (0-500)" },
      { name: "parameter", type: "string", required: false, description: "Pollutant name (e.g. PM2.5, O3)" },
      { name: "location", type: "string", required: false, description: "Monitoring location name" },
      { name: "reportingArea", type: "string", required: false, description: "Reporting area (fallback for location)" },
    ],
    options: [],
    notes: [
      "AQI ranges: 0-50 = Good, 51-100 = Moderate, 101-150 = Unhealthy for Sensitive, 151-200 = Unhealthy, 201-300 = Very Unhealthy, 301+ = Hazardous",
    ],
  },
  {
    id: "stock",
    label: "Stock Ticker",
    category: "Specialized",
    summary: "Stock price sparkline with change indicator. Accepts any data source matching the expected schema, or self-fetches from Alpha Vantage as a fallback.",
    dataShape: "fixed",
    dataShapeNote:
      "Preferred mode: connect any data source with stock price fields. Fallback: set symbols in display options and link an Alpha Vantage connector for the API key. Rows are grouped by the symbol/ticker field for multi-stock display.",
    fields: [
      { name: "date", type: "datetime", required: true, description: "Trading date" },
      { name: "close", type: "number", required: true, description: "Closing price" },
      { name: "open", type: "number", required: false, description: "Opening price" },
      { name: "high", type: "number", required: false, description: "Daily high" },
      { name: "low", type: "number", required: false, description: "Daily low" },
      { name: "volume", type: "number", required: false, description: "Trading volume" },
      { name: "symbol", type: "string", required: false, description: "Ticker symbol (for multi-stock grouping). Also accepts 'ticker' as an alias." },
    ],
    options: [
      { name: "symbols", type: "string", description: "Comma-separated tickers for Alpha Vantage self-fetch mode (e.g. AAPL, GOOGL). Ignored when pipeline data is present." },
    ],
    notes: [
      "If the data source provides rows with 'date' and 'close' fields, those are used directly — any API or manual dataset works.",
      "Alpha Vantage self-fetch activates only when no pipeline data is available and 'symbols' is configured.",
      "Multiple tickers: group by 'symbol' or 'ticker' field. If absent, all rows are treated as one stock labeled 'STOCK'.",
    ],
  },
  {
    id: "oura",
    label: "Oura Ring",
    category: "Specialized",
    summary: "Health metrics from Oura Ring — auto-detects whether data is sleep, activity, readiness, or heart rate.",
    dataShape: "fixed",
    dataShapeNote:
      "The widget auto-detects the data type from available fields. Provide one type per widget instance.",
    fields: [
      { name: "date", type: "datetime", required: false, description: "Date of reading" },
      { name: "score", type: "number", required: false, description: "Overall score (sleep/activity/readiness)" },
      // Sleep
      { name: "totalSleep", type: "number", required: false, description: "Total sleep in hours (sleep type)" },
      { name: "deepSleep", type: "number", required: false, description: "Deep sleep hours" },
      { name: "remSleep", type: "number", required: false, description: "REM sleep hours" },
      { name: "efficiency", type: "number", required: false, description: "Sleep efficiency %" },
      { name: "averageHR", type: "number", required: false, description: "Average heart rate during sleep" },
      { name: "averageHRV", type: "number", required: false, description: "HRV in ms" },
      { name: "lowestHR", type: "number", required: false, description: "Lowest heart rate" },
      // Activity
      { name: "steps", type: "number", required: false, description: "Step count (activity type)" },
      { name: "activeCalories", type: "number", required: false, description: "Active calories burned" },
      { name: "totalCalories", type: "number", required: false, description: "Total calories" },
      // Readiness
      { name: "hrvBalance", type: "number", required: false, description: "HRV balance score (readiness type)" },
      { name: "restingHeartRate", type: "number", required: false, description: "Resting HR" },
      { name: "recoveryIndex", type: "number", required: false, description: "Recovery index" },
      // Heart rate
      { name: "bpm", type: "number", required: false, description: "Heart rate BPM (heart rate type)" },
      { name: "timestamp", type: "datetime", required: false, description: "Reading timestamp (heart rate)" },
    ],
    options: [],
    notes: [
      "Detection priority: totalSleep present → sleep, steps present → activity, hrvBalance present → readiness, bpm present → heart rate.",
      "Shows 7-day trend sparkline for score/steps/bpm fields.",
    ],
  },
  {
    id: "accounts",
    label: "Accounts",
    category: "Specialized",
    summary: "Financial accounts overview with net worth, credit utilization, and category grouping.",
    dataShape: "fixed",
    dataShapeNote:
      "Expects balance records from SimpleFIN or Plaid. Filters to rows where recordType = 'balance' or is absent.",
    fields: [
      { name: "accountId", type: "string", required: true, description: "Unique account identifier (alt: id)" },
      { name: "accountName", type: "string", required: true, description: "Display name (alt: name)" },
      { name: "institution", type: "string", required: false, description: "Bank/institution name (alt: institutionName)" },
      { name: "accountType", type: "string", required: false, description: "Account type (alt: accountSubtype). Used for categorization." },
      { name: "balanceCurrent", type: "number", required: true, description: "Current balance (alt: balance)" },
      { name: "balanceAvailable", type: "number", required: false, description: "Available balance (alt: availableBalance)" },
      { name: "balanceLimit", type: "number", required: false, description: "Credit limit (for utilization display)" },
      { name: "currency", type: "string", required: false, description: "Currency code (default: USD)" },
      { name: "mask", type: "string", required: false, description: "Last 4 digits of card/account" },
      { name: "recordType", type: "string", required: false, description: "Set to 'balance' — other types are filtered out" },
    ],
    options: [
      { name: "selectedAccounts", type: "string[]", description: "Account IDs to display (default: all)" },
      { name: "showNetWorth", type: "boolean", defaultValue: "true", description: "Show net worth summary" },
      { name: "showUtilization", type: "boolean", defaultValue: "true", description: "Show credit utilization" },
      { name: "showCategories", type: "boolean", defaultValue: "true", description: "Group accounts by category" },
      { name: "categoryOverrides", type: "Record<string, string>", description: "Override auto-detected categories" },
    ],
    notes: [
      "Accounts are auto-classified as Asset, Liability, or Investment based on the accountType field.",
      "Net worth = total assets + investments - total liabilities.",
    ],
  },
  {
    id: "credit-cards",
    label: "Credit Cards",
    category: "Specialized",
    summary: "Visual credit card display with balance, available credit, and card styling.",
    dataShape: "fixed",
    dataShapeNote: "Expects balance records from SimpleFIN or Plaid. Shows a card visual per account.",
    fields: [
      { name: "accountId", type: "string", required: true, description: "Unique account identifier" },
      { name: "accountName", type: "string", required: false, description: "Card name" },
      { name: "institution", type: "string", required: false, description: "Card issuer" },
      { name: "balance", type: "number", required: true, description: "Current balance" },
      { name: "availableBalance", type: "number", required: false, description: "Available credit" },
      { name: "mask", type: "string", required: false, description: "Last 4 digits" },
      { name: "recordType", type: "string", required: false, description: "Must be 'balance'" },
    ],
    options: [
      { name: "selectedAccounts", type: "string[]", description: "Account IDs to display" },
    ],
  },
];

/** Look up docs for a specific widget type */
export function getWidgetDoc(displayTypeId: string): WidgetDoc | undefined {
  return WIDGET_DOCS.find((d) => d.id === displayTypeId);
}

/** All categories in display order */
export const DOC_CATEGORIES = ["Charts", "Data", "Specialized"] as const;
