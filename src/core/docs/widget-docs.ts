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
    label: "Bar chart",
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
    label: "Line chart",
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
    label: "Pie chart",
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
    label: "Number card",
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
    label: "Air quality",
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
    label: "Stock ticker",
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
    label: "Oura ring",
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
    label: "Credit cards",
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

  /* ── Specialized: Hevy (sets mode) ──────────────────── */
  {
    id: "hevy-set-log",
    label: "Hevy set log",
    category: "Specialized",
    summary: "Workout-by-workout set log grouped by exercise, with PR markers and change vs the previous session.",
    dataShape: "fixed",
    dataShapeNote:
      "Expects the Hevy connector in sets mode (one row per set). Rows are grouped by workoutId, then exerciseTitle, then setIndex.",
    fields: [
      { name: "workoutId", type: "string", required: true, description: "Groups sets into workouts. Rows without it are skipped." },
      { name: "date", type: "datetime", required: true, description: "Workout start time; orders workouts" },
      { name: "exerciseTitle", type: "string", required: true, description: "Exercise name; groups sets within a workout" },
      { name: "workoutTitle", type: "string", required: false, description: "Workout name in the header (default: Workout)" },
      { name: "setIndex", type: "number", required: false, description: "Zero-based set order within the exercise" },
      { name: "setType", type: "string", required: false, description: "normal, warmup, dropset, or failure (default: normal)" },
      { name: "weight", type: "number", required: false, description: "Set weight" },
      { name: "reps", type: "number", required: false, description: "Rep count" },
      { name: "rpe", type: "number", required: false, description: "RPE; the column appears when any set in the exercise has one" },
      { name: "volume", type: "number", required: false, description: "weight × reps; summed for the volume tile and comparisons" },
      { name: "estimated1RM", type: "number", required: false, description: "Est. 1RM; picks each exercise's top set and drives PR markers" },
      { name: "weightUnits", type: "string", required: false, description: "lbs or kg, per the connector's Weight Unit (values arrive pre-converted)" },
    ],
    options: [],
    notes: [
      "Opens on the most recent workout; use the arrows to step through earlier ones.",
      "A set is marked PR when it's the exercise's top est. 1RM in that workout and strictly beats every earlier workout's top set. The first logged session of an exercise is the baseline, not a PR.",
      "Vol and 1RM deltas compare against the previous session of the same exercise, excluding warm-ups. The summary tiles count every set, warm-ups included.",
    ],
  },
  {
    id: "hevy-pr-tracker",
    label: "Hevy PR tracker",
    category: "Specialized",
    summary: "Leaderboard of the best estimated 1RM per exercise, with a recent-PRs banner.",
    dataShape: "fixed",
    dataShapeNote: "Expects the Hevy connector in sets mode (one row per set). Field names must match exactly.",
    fields: [
      { name: "exerciseTitle", type: "string", required: true, description: "Exercise name" },
      { name: "estimated1RM", type: "number", required: true, description: "Est. 1RM per set (ranking value)" },
      { name: "date", type: "datetime", required: true, description: "Workout start time; orders sessions" },
      { name: "workoutId", type: "string", required: false, description: "Groups sets into sessions (falls back to date)" },
      { name: "setType", type: "string", required: false, description: "Warm-up sets are ignored" },
      { name: "weight", type: "number", required: false, description: "Shown as weight × reps for the best set" },
      { name: "reps", type: "number", required: false, description: "Shown as weight × reps for the best set" },
      { name: "weightUnits", type: "string", required: false, description: "lbs or kg, per the connector's Weight Unit (values arrive pre-converted)" },
    ],
    options: [
      { name: "topN", type: "number", defaultValue: "8", description: "Exercises in the all-time list (the picker template sets 10)" },
      { name: "recentDays", type: "number", defaultValue: "30", description: "Window for the Recent PRs banner" },
    ],
    notes: [
      "PRs are counted per session: a session's best working set must strictly beat every earlier session's best. At most one PR per lift per session, and a lift's first session is the baseline.",
      "Recent PRs shows up to 3 lifts whose all-time best was set within recentDays; the delta is vs the previous best.",
      "The connector computes est. 1RM with the Epley formula, weight × (1 + reps / 30), for normal and failure sets only.",
    ],
  },
  {
    id: "hevy-weekly-recap",
    label: "Hevy weekly recap",
    category: "Specialized",
    summary: "This week's workouts, sets, reps, volume, and PRs compared with last week or a 4-week average.",
    dataShape: "fixed",
    dataShapeNote: "Expects the Hevy connector in sets mode (one row per set). Field names must match exactly.",
    fields: [
      { name: "date", type: "datetime", required: true, description: "Workout start time; buckets sets into weeks" },
      { name: "workoutId", type: "string", required: true, description: "Distinct IDs give the workout count" },
      { name: "reps", type: "number", required: false, description: "Summed for the Reps tile" },
      { name: "volume", type: "number", required: false, description: "Summed for the Volume tile" },
      { name: "exerciseTitle", type: "string", required: false, description: "Needed for PR detection" },
      { name: "estimated1RM", type: "number", required: false, description: "Used for 1RM PR detection" },
      { name: "weight", type: "number", required: false, description: "Used for rep PR detection (weighted sets only)" },
      { name: "setType", type: "string", required: false, description: "Warm-ups are excluded from PR detection only" },
      { name: "weightUnits", type: "string", required: false, description: "lbs or kg, per the connector's Weight Unit (values arrive pre-converted)" },
    ],
    options: [
      { name: "weekStartsOn", type: "0 | 1", defaultValue: "1", description: "0 = Sunday, 1 = Monday" },
      { name: "compareTo", type: '"prev-week" | "4wk-avg" | "12wk-avg"', defaultValue: "prev-week", description: "Baseline for the deltas (last week, or an N-week average)" },
    ],
    notes: [
      "Comparisons are to date: prior weeks only count sets logged by the same point in their week, so early-week deltas aren't skewed.",
      "Sets, reps, and volume include warm-up sets.",
      "PRs counts each lift that set a new 1RM, set-volume, or rep best in a session (once per lift per session), judged against the full history.",
      "The legacy value \"4w-avg\" is still accepted as a 4-week average; any unrecognized compareTo value compares against the previous week.",
    ],
  },
  {
    id: "hevy-split-frequency",
    label: "Hevy split frequency",
    category: "Specialized",
    summary: "Sessions per workout title this week, with a mini trend over recent weeks.",
    dataShape: "fixed",
    dataShapeNote: "Expects the Hevy connector in sets mode (one row per set). Splits are the distinct workoutTitle values.",
    fields: [
      { name: "workoutId", type: "string", required: true, description: "Groups sets into workouts" },
      { name: "workoutTitle", type: "string", required: true, description: "Split name (e.g. Push, Pull, Legs)" },
      { name: "date", type: "datetime", required: true, description: "Workout start time; buckets workouts into weeks" },
    ],
    options: [
      { name: "weeksToTrend", type: "number", defaultValue: "4", description: "Weeks in the trend bars" },
      { name: "weekStartsOn", type: "0 | 1", defaultValue: "1", description: "0 = Sunday, 1 = Monday" },
    ],
    notes: [
      "Splits are sorted by total sessions across the trend window; splits not trained this week are dimmed.",
      "Rename workouts in Hevy to change how sessions group into splits.",
    ],
  },
  {
    id: "hevy-weekly-volume",
    label: "Hevy weekly volume",
    category: "Specialized",
    summary: "Weekly bars of training volume, sets, workouts, or timed-set minutes, with an average line.",
    dataShape: "fixed",
    dataShapeNote: "Expects the Hevy connector in sets mode (one row per set). Field names must match exactly.",
    fields: [
      { name: "date", type: "datetime", required: true, description: "Workout start time; buckets sets into weeks" },
      { name: "volume", type: "number", required: false, description: "Summed per week (volume metric)" },
      { name: "workoutId", type: "string", required: false, description: "Distinct IDs per week (workouts metric)" },
      { name: "durationSeconds", type: "number", required: false, description: "Per-set duration, summed per week (duration metric)" },
      { name: "weightUnits", type: "string", required: false, description: "lbs or kg, per the connector's Weight Unit (values arrive pre-converted)" },
    ],
    options: [
      { name: "weeks", type: "number", defaultValue: "12", description: "Weeks shown (minimum 2)" },
      { name: "metric", type: '"volume" | "sets" | "workouts" | "duration"', defaultValue: "volume", description: "Value per bar" },
      { name: "weekStartsOn", type: "0 | 1", defaultValue: "1", description: "0 = Sunday, 1 = Monday" },
    ],
    notes: [
      "The dashed average uses completed weeks only; the in-progress week is drawn lighter.",
      "Volume and set counts include warm-up sets.",
      "duration sums timed sets (planks, cardio), not workout length.",
    ],
  },
  {
    id: "hevy-1rm-trend",
    label: "Hevy 1RM trend",
    category: "Specialized",
    summary: "Best estimated 1RM per session for one exercise, with PR markers and a rolling average.",
    dataShape: "fixed",
    dataShapeNote: "Expects the Hevy connector in sets mode (one row per set). Field names must match exactly.",
    fields: [
      { name: "exerciseTitle", type: "string", required: true, description: "Exercise name; matched against the exercise option" },
      { name: "estimated1RM", type: "number", required: true, description: "Est. 1RM per set; the session's best is plotted" },
      { name: "date", type: "datetime", required: true, description: "Workout start time; sessions are local calendar days" },
      { name: "setType", type: "string", required: false, description: "Warm-up sets are ignored" },
      { name: "weightUnits", type: "string", required: false, description: "lbs or kg, per the connector's Weight Unit (values arrive pre-converted)" },
    ],
    options: [
      { name: "exercise", type: "string", defaultValue: '""', description: "Exact exerciseTitle. Empty = the exercise with the most sets in the window" },
      { name: "windowDays", type: "number", defaultValue: "180", description: "Days of history to plot (minimum 7)" },
      { name: "showRollingAvg", type: "boolean", defaultValue: "true", description: "Dashed 4-session average line" },
    ],
    notes: [
      "Each point is that day's best working-set est. 1RM. Days with no est. 1RM (bodyweight or timed sets) are dropped.",
      "PR markers flag sessions that beat the all-time best, including history before the window. With no earlier history, the first session is the baseline.",
      "The header delta compares the latest session with the first one in the window.",
    ],
  },
  {
    id: "hevy-last-workout",
    label: "Hevy last workout",
    category: "Specialized",
    summary: "Most recent workout with total volume and the top set for each exercise.",
    dataShape: "fixed",
    dataShapeNote: "Expects the Hevy connector in sets mode (one row per set). The workout with the latest date is shown.",
    fields: [
      { name: "workoutId", type: "string", required: true, description: "Groups sets into workouts" },
      { name: "date", type: "datetime", required: true, description: "Workout start time" },
      { name: "workoutTitle", type: "string", required: false, description: "Workout name (default: Workout)" },
      { name: "exerciseTitle", type: "string", required: false, description: "Groups sets per exercise" },
      { name: "setType", type: "string", required: false, description: "Warm-ups are excluded from top sets and the set count" },
      { name: "weight", type: "number", required: false, description: "Top-set weight" },
      { name: "reps", type: "number", required: false, description: "Top-set reps" },
      { name: "volume", type: "number", required: false, description: "Summed for the workout total" },
      { name: "estimated1RM", type: "number", required: false, description: "Shown beside each top set; drives the PR trophy" },
      { name: "weightUnits", type: "string", required: false, description: "lbs or kg, per the connector's Weight Unit (values arrive pre-converted)" },
    ],
    options: [
      { name: "topSetMetric", type: '"e1rm" | "volume" | "weight"', defaultValue: "e1rm", description: "Picks each exercise's top set by est. 1RM, set volume, or heaviest weight" },
    ],
    notes: [
      "A trophy marks exercises that set a new est. 1RM PR in this workout (session-level; a lift's first session is the baseline).",
      "The set count excludes warm-ups; total volume includes them.",
    ],
  },
  {
    id: "hevy-streak",
    label: "Hevy streak",
    category: "Specialized",
    summary: "Consecutive weeks meeting a workout goal, longest streak, and 12-week hit rate.",
    dataShape: "fixed",
    dataShapeNote: "Expects the Hevy connector in sets mode (one row per set). Workouts are counted by distinct workoutId.",
    fields: [
      { name: "workoutId", type: "string", required: true, description: "Groups sets into workouts" },
      { name: "date", type: "datetime", required: true, description: "Workout start time; buckets workouts into weeks" },
    ],
    options: [
      { name: "weeklyGoal", type: "number", defaultValue: "3", description: "Workouts per week that count as a hit" },
      { name: "weekStartsOn", type: "0 | 1", defaultValue: "1", description: "0 = Sunday, 1 = Monday" },
    ],
    notes: [
      "Every calendar week since the first logged workout is checked, so a week with no workouts breaks the streak.",
      "The current week only counts once it reaches the goal; until then it neither breaks nor extends the streak and is left out of the hit rate.",
    ],
  },
  {
    id: "hevy-muscle-balance",
    label: "Hevy muscle balance",
    category: "Specialized",
    summary: "Stacked weekly bars of working volume or sets per body region or muscle.",
    dataShape: "fixed",
    dataShapeNote:
      "Expects the Hevy connector in sets mode with \"Tag muscle groups\" enabled, which fills primaryMuscle and secondaryMuscles.",
    fields: [
      { name: "date", type: "datetime", required: true, description: "Workout start time; buckets sets into weeks" },
      { name: "primaryMuscle", type: "string", required: true, description: "Hevy muscle name (e.g. chest, upper_back)" },
      { name: "secondaryMuscles", type: "string", required: false, description: "Comma-separated Hevy muscle names" },
      { name: "volume", type: "number", required: false, description: "Set volume (tonnage metric)" },
      { name: "setType", type: "string", required: false, description: "Warm-up sets are ignored" },
    ],
    options: [
      { name: "groupBy", type: '"region" | "muscle"', defaultValue: "region", description: "Stack by body region or by individual muscle" },
      { name: "weeks", type: "number", defaultValue: "8", description: "Weeks shown (minimum 2)" },
      { name: "volumeMetric", type: '"tonnage" | "sets"', defaultValue: "tonnage", description: "Sum set volume or count sets" },
      { name: "secondaryCredit", type: "number", defaultValue: "0.5", description: "Share of each set credited to secondary muscles (0–1)" },
      { name: "weekStartsOn", type: "0 | 1", defaultValue: "1", description: "0 = Sunday, 1 = Monday" },
    ],
    notes: [
      "Regions follow ExerciseDB's body-part taxonomy: Chest, Back (upper back, lats, traps), Shoulders, Arms (biceps, triceps, forearms), Core (abs, obliques), Legs (quads, hamstrings, glutes, calves, adductors, abductors, hip flexors) and Neck. Each region has a fixed color.",
      "In muscle mode, each muscle uses its region's color at a lighter shade, so the stack still reads as regions.",
      "A set's secondary muscles that fall in the same group as its primary muscle are credited once, not twice.",
      "Hevy muscle names map to 15 groups, e.g. upper_back → Upper back, lower_back → Lats, front/side/rear_shoulders → Shoulders. Unrecognized names are dropped.",
      "In tonnage mode, sets with no volume (bodyweight, timed) add nothing.",
    ],
  },
  {
    id: "hevy-pr-timeline",
    label: "Hevy PR timeline",
    category: "Specialized",
    summary: "Newest-first feed of 1RM, set-volume, and rep PRs. Click an entry for the exercise deep-dive.",
    dataShape: "fixed",
    dataShapeNote: "Expects the Hevy connector in sets mode (one row per set). Field names must match exactly.",
    fields: [
      { name: "exerciseTitle", type: "string", required: true, description: "Exercise name" },
      { name: "date", type: "datetime", required: true, description: "Workout start time; orders sessions" },
      { name: "workoutId", type: "string", required: false, description: "Groups sets into sessions (falls back to date)" },
      { name: "estimated1RM", type: "number", required: false, description: "Used for 1RM PRs" },
      { name: "volume", type: "number", required: false, description: "Used for set-volume PRs" },
      { name: "reps", type: "number", required: false, description: "Used for rep PRs" },
      { name: "weight", type: "number", required: false, description: "Rep PRs only count weighted sets (weight > 0)" },
      { name: "setType", type: "string", required: false, description: "Warm-up sets are ignored" },
      { name: "weightUnits", type: "string", required: false, description: "lbs or kg, per the connector's Weight Unit (values arrive pre-converted)" },
    ],
    options: [
      { name: "windowDays", type: "number", defaultValue: "365", description: "Only PRs from the last N days are listed (minimum 7)" },
      { name: "prTypes", type: '("1rm" | "volume" | "reps")[]', defaultValue: '["1rm", "volume", "reps"]', description: "PR types to show; empty = all" },
    ],
    notes: [
      "Set volume is the best single set's volume; reps is the most reps on any weighted set.",
      "PRs are counted per session: at most one of each type per lift per session, and a lift's first session is the baseline.",
      "The exercise deep-dive shows a form animation from ExerciseDB, matched to the Hevy exercise name (and its muscle tags, if enabled). Weaker matches are labelled \"Closest match\"; custom exercises with no close match show none. The animation loads from ExerciseDB's CDN when the deep-dive opens.",
    ],
  },
  {
    id: "hevy-plateau-flags",
    label: "Hevy plateaus",
    category: "Specialized",
    summary: "Exercises whose best estimated 1RM hasn't improved in several weeks.",
    dataShape: "fixed",
    dataShapeNote: "Expects the Hevy connector in sets mode (one row per set). Field names must match exactly.",
    fields: [
      { name: "exerciseTitle", type: "string", required: true, description: "Exercise name" },
      { name: "estimated1RM", type: "number", required: true, description: "Est. 1RM per set" },
      { name: "date", type: "datetime", required: true, description: "Workout start time" },
      { name: "workoutId", type: "string", required: false, description: "Groups sets into sessions (falls back to date)" },
      { name: "setType", type: "string", required: false, description: "Warm-up sets are ignored" },
      { name: "weightUnits", type: "string", required: false, description: "lbs or kg, per the connector's Weight Unit (values arrive pre-converted)" },
    ],
    options: [
      { name: "staleWeeks", type: "number", defaultValue: "6", description: "Weeks without a new best before a lift is flagged" },
      { name: "minSessions", type: "number", defaultValue: "3", description: "Minimum sessions in the window to be considered" },
      { name: "windowDays", type: "number", defaultValue: "120", description: "History considered (minimum 7)" },
    ],
    notes: [
      "Only sets inside windowDays count, so the best and the session count are both within the window.",
      "Click a row for the exercise deep-dive, which includes an ExerciseDB form animation when the exercise name matches one.",
    ],
  },
  {
    id: "hevy-time-heatmap",
    label: "Hevy time heatmap",
    category: "Specialized",
    summary: "Weekday × hour grid showing when your workouts start.",
    dataShape: "fixed",
    dataShapeNote: "Expects the Hevy connector in sets mode (one row per set). Each workout counts once.",
    fields: [
      { name: "workoutId", type: "string", required: true, description: "Groups sets into workouts" },
      { name: "date", type: "datetime", required: true, description: "Workout start time; local weekday and hour pick the cell" },
    ],
    options: [
      { name: "windowDays", type: "number", defaultValue: "90", description: "Days of history (minimum 7)" },
      { name: "weekStartsOn", type: "0 | 1", defaultValue: "1", description: "Row order: 0 = Sunday first, 1 = Monday first" },
      { name: "cellColor", type: "string", description: "Cell color, any CSS color (default: theme positive green)" },
    ],
  },
  {
    id: "hevy-set-quality",
    label: "Hevy set quality",
    category: "Specialized",
    summary: "Share of warm-up, working, drop, and failure sets, plus an RPE histogram for working sets.",
    dataShape: "fixed",
    dataShapeNote: "Expects the Hevy connector in sets mode. Every row in the window counts as one set.",
    fields: [
      { name: "date", type: "datetime", required: true, description: "Workout start time; filters to the window" },
      { name: "setType", type: "string", required: false, description: "normal, warmup, dropset, or failure (default: normal)" },
      { name: "rpe", type: "number", required: false, description: "RPE logged on the set" },
    ],
    options: [
      { name: "windowDays", type: "number", defaultValue: "30", description: "Days of history (minimum 7)" },
    ],
    notes: [
      "Unknown set types still appear in the set-type bar.",
      "The RPE histogram only uses normal sets; failure and drop sets are excluded. RPE is rounded down, and anything at or below 6 shares the ≤6 bar.",
    ],
  },
  {
    id: "hevy-volume-goal",
    label: "Hevy volume goal",
    category: "Specialized",
    summary: "Dual progress ring for this week's volume and workout count against goals.",
    dataShape: "fixed",
    dataShapeNote: "Expects the Hevy connector in sets mode (one row per set). Field names must match exactly.",
    fields: [
      { name: "date", type: "datetime", required: true, description: "Workout start time; selects the current week" },
      { name: "workoutId", type: "string", required: true, description: "Distinct IDs give the workout count" },
      { name: "volume", type: "number", required: false, description: "Summed for the volume ring" },
      { name: "weightUnits", type: "string", required: false, description: "lbs or kg, per the connector's Weight Unit (values arrive pre-converted)" },
    ],
    options: [
      { name: "volumeGoal", type: "number", defaultValue: "20000", description: "Weekly volume goal, in the connector's weight unit" },
      { name: "workoutsGoal", type: "number", defaultValue: "3", description: "Weekly workouts goal" },
      { name: "weekStartsOn", type: "0 | 1", defaultValue: "1", description: "0 = Sunday, 1 = Monday" },
    ],
    notes: [
      "Volume includes warm-up sets.",
      "Switching the connector between lbs and kg changes volume by about 2.2×, so update volumeGoal to match.",
    ],
  },
  {
    id: "hevy-muscle-map",
    label: "Hevy muscle map",
    category: "Specialized",
    summary: "Front and back body diagram shaded by weekly working volume or sets per muscle, with week navigation.",
    dataShape: "fixed",
    dataShapeNote:
      "Expects the Hevy connector in sets mode with \"Tag muscle groups\" enabled, which fills primaryMuscle and secondaryMuscles.",
    fields: [
      { name: "date", type: "datetime", required: true, description: "Workout start time; buckets sets into weeks" },
      { name: "primaryMuscle", type: "string", required: true, description: "Hevy muscle name (e.g. chest, upper_back)" },
      { name: "secondaryMuscles", type: "string", required: false, description: "Comma-separated Hevy muscle names" },
      { name: "exerciseTitle", type: "string", required: false, description: "Top exercises in each muscle's tooltip" },
      { name: "volume", type: "number", required: false, description: "Set volume (volume metric)" },
      { name: "setType", type: "string", required: false, description: "Warm-up sets are ignored" },
      { name: "weightUnits", type: "string", required: false, description: "lbs or kg, per the connector's Weight Unit (values arrive pre-converted)" },
    ],
    options: [
      { name: "view", type: '"both" | "front" | "back"', defaultValue: "both", description: "Body views shown" },
      { name: "metric", type: '"volume" | "sets"', defaultValue: "volume", description: "Sum set volume or count sets" },
      { name: "secondaryCredit", type: "number", defaultValue: "0.5", description: "Share of each set credited to secondary muscles (0–1)" },
      { name: "weekStartsOn", type: "0 | 1", defaultValue: "1", description: "0 = Sunday, 1 = Monday" },
    ],
    notes: [
      "Opens on the current week, or the latest week with data if this week is empty. Muscles not trained that week are listed below the figure.",
      "The set count under each label counts primary-muscle sets only.",
      "If no row carries muscle tags, the widget asks you to enable \"Tag muscle groups\" on the connector.",
    ],
  },

  /* ── Specialized: Apple Health (Auto Export) ────────── */
  {
    id: "apple-health-ring",
    label: "Apple Health activity rings",
    category: "Specialized",
    summary: "Apple Watch-style Move, Exercise, and Stand rings for a selected day, with a move streak.",
    dataShape: "fixed",
    dataShapeNote:
      "Expects the Apple Health unified table. Reads metric rows whose name matches one of the three ring metrics; other rows are ignored.",
    fields: [
      { name: "kind", type: "string", required: false, description: "Only 'metric' rows are used when present" },
      { name: "name", type: "string", required: true, description: "Metric name; must match moveMetric, exerciseMetric, or standMetric" },
      { name: "date", type: "datetime", required: true, description: "Sample time; summed per local calendar day" },
      { name: "qty", type: "number", required: true, description: "Sample value (kcal, minutes, or hours)" },
      { name: "units", type: "string", required: false, description: "'kJ' on the move metric is converted to kcal" },
    ],
    options: [
      { name: "moveMetric", type: "string", defaultValue: "active_energy", description: "Metric name for Move" },
      { name: "exerciseMetric", type: "string", defaultValue: "apple_exercise_time", description: "Metric name for Exercise" },
      { name: "standMetric", type: "string", defaultValue: "apple_stand_hour", description: "Metric name for Stand" },
      { name: "moveGoal", type: "number", defaultValue: "500", description: "Move goal (kcal)" },
      { name: "exerciseGoal", type: "number", defaultValue: "30", description: "Exercise goal (minutes)" },
      { name: "standGoal", type: "number", defaultValue: "8", description: "Stand goal (hours)" },
      { name: "moveColor", type: "string", defaultValue: "#fa114f", description: "Move ring color" },
      { name: "exerciseColor", type: "string", defaultValue: "#a2f70e", description: "Exercise ring color" },
      { name: "standColor", type: "string", defaultValue: "#1ad6e0", description: "Stand ring color" },
    ],
    notes: [
      "Only days with at least one ring metric appear in the day navigator; it opens on the latest.",
      "The move streak counts consecutive days at or above moveGoal. An unfinished today doesn't break it.",
    ],
  },
  {
    id: "apple-health-sleep",
    label: "Apple Health sleep",
    category: "Specialized",
    summary: "Nightly total sleep with deep, REM, and core breakdown and a stacked-bar history.",
    dataShape: "fixed",
    dataShapeNote:
      "Expects sleep_analysis rows from the Apple Health unified table. Rows without kind or name also pass, so other sources with these field names work.",
    fields: [
      { name: "kind", type: "string", required: false, description: "Only 'metric' rows are used when present" },
      { name: "name", type: "string", required: false, description: "Only 'sleep_analysis' rows are used when present" },
      { name: "date", type: "datetime", required: true, description: "Night key (local calendar day)" },
      { name: "totalSleep", type: "number", required: false, description: "Total sleep in hours (alt: asleep)" },
      { name: "deep", type: "number", required: false, description: "Deep sleep hours" },
      { name: "core", type: "number", required: false, description: "Core (light) sleep hours" },
      { name: "rem", type: "number", required: false, description: "REM sleep hours" },
      { name: "sleepStart", type: "datetime", required: false, description: "Bedtime (alt: inBedStart)" },
      { name: "sleepEnd", type: "datetime", required: false, description: "Wake time (alt: inBedEnd)" },
      { name: "source", type: "string", required: false, description: "Reporting device or app; used to resolve duplicate nights" },
    ],
    options: [],
    notes: [
      "Total = totalSleep, else asleep, else deep + core + rem. Nights with no sleep are skipped.",
      "Several sessions from the same source on one night are summed (e.g. waking at 3am). When two sources report the same night, the one with more total sleep wins; they are never added together.",
      "Stage targets: deep 13–23% and REM 20–25% of total sleep. The delta compares against the mean of up to 7 prior nights.",
    ],
  },
  {
    id: "apple-health-hr-zones",
    label: "Apple Health HR zones",
    category: "Specialized",
    summary: "Time in five heart-rate zones for a day or its latest workout, with average and peak bpm.",
    dataShape: "fixed",
    dataShapeNote:
      "Prefers per-workout heartRateData samples; falls back to the day's heart_rate metric rows.",
    fields: [
      { name: "kind", type: "string", required: false, description: "'workout-sample' or 'metric'" },
      { name: "series", type: "string", required: false, description: "'heartRateData' for workout samples" },
      { name: "name", type: "string", required: false, description: "'heart_rate' on metric rows; the workout name on samples (shown as the label)" },
      { name: "date", type: "datetime", required: true, description: "Sample time; days are local calendar days" },
      { name: "avg", type: "number", required: true, description: "Heart rate in bpm (alt: qty, then max)" },
      { name: "max", type: "number", required: false, description: "Peak bpm for aggregated samples" },
      { name: "workoutId", type: "string", required: false, description: "Groups workout samples; the day's latest workout is used" },
    ],
    options: [
      { name: "age", type: "number", defaultValue: "30", description: "Used for max HR = 220 − age" },
      { name: "maxHR", type: "number", defaultValue: "0", description: "Max HR override in bpm; 0 = derive from age" },
    ],
    notes: [
      "Zones by % of max HR: Z1 below 60%, Z2 60–70%, Z3 70–80%, Z4 80–90%, Z5 90% and up.",
      "Each sample counts for the median gap between samples, so per-second and per-minute exports both give real durations.",
      "Workout samples require \"Include per-second workout samples\" on the Apple Health connector.",
    ],
  },
  {
    id: "apple-health-workout-inspector",
    label: "Apple Health workout inspector",
    category: "Specialized",
    summary: "Step through workouts: duration, calories, distance with pace or speed, and heart rate.",
    dataShape: "fixed",
    dataShapeNote: "Reads workout rows from the Apple Health unified table. Field names must match exactly.",
    fields: [
      { name: "kind", type: "string", required: false, description: "Only 'workout' rows are used when present" },
      { name: "date", type: "datetime", required: true, description: "Workout start" },
      { name: "name", type: "string", required: false, description: "Workout type (e.g. Running); picks the icon and pace vs speed" },
      { name: "workoutId", type: "string", required: false, description: "De-duplicates workouts across overlapping exports (falls back to start time)" },
      { name: "durationSec", type: "number", required: false, description: "Duration in seconds" },
      { name: "calories", type: "number", required: false, description: "Active energy in kcal" },
      { name: "avg", type: "number", required: false, description: "Average heart rate" },
      { name: "max", type: "number", required: false, description: "Peak heart rate" },
      { name: "distance", type: "number", required: false, description: "Distance in distanceUnits" },
      { name: "distanceUnits", type: "string", required: false, description: "km, mi, m, or ft; km and m give metric pace" },
    ],
    options: [],
    notes: [
      "Cycling workouts (name contains \"cycl\" or \"bike\") show average speed; others show pace.",
      "The kcal strip shows the selected workout and up to 6 before it. Click a bar to jump to that workout.",
    ],
  },
  {
    id: "apple-health-body-comp",
    label: "Apple Health body composition",
    category: "Specialized",
    summary: "Weight, body fat %, and BMI with latest values, a trend chart, goal lines, and weekly change.",
    dataShape: "fixed",
    dataShapeNote: "Reads metric rows whose name matches one of the three body metrics. Metric names are configurable.",
    fields: [
      { name: "kind", type: "string", required: false, description: "Only 'metric' rows are used when present" },
      { name: "name", type: "string", required: true, description: "Must match weightMetric, bodyFatMetric, or bmiMetric" },
      { name: "date", type: "datetime", required: true, description: "Reading time; local calendar day" },
      { name: "qty", type: "number", required: true, description: "Reading value; zero or negative values are ignored" },
      { name: "units", type: "string", required: false, description: "Weight unit as exported (kg or lb); converted to weightUnit" },
    ],
    options: [
      { name: "weightMetric", type: "string", defaultValue: "weight_body_mass", description: "Metric name for weight" },
      { name: "bodyFatMetric", type: "string", defaultValue: "body_fat_percentage", description: "Metric name for body fat %" },
      { name: "bmiMetric", type: "string", defaultValue: "body_mass_index", description: "Metric name for BMI" },
      { name: "weightUnit", type: '"lb" | "kg"', defaultValue: "lb", description: "Display unit for weight" },
      { name: "weightGoal", type: "number", description: "Goal line for weight (optional)" },
      { name: "bodyFatGoal", type: "number", description: "Goal line for body fat % (optional)" },
      { name: "bmiGoal", type: "number", description: "Goal line for BMI (optional)" },
      { name: "chartDays", type: "number", defaultValue: "90", description: "Days shown in the trend chart" },
      { name: "weightColor", type: "string", description: "Weight line color (default: theme palette)" },
      { name: "bodyFatColor", type: "string", description: "Body fat line color (default: theme warning)" },
      { name: "bmiColor", type: "string", description: "BMI line color (default: theme palette)" },
      { name: "coachTone", type: '"direct" | "neutral"', defaultValue: "direct", description: "Tone of the BMI and weekly-change messages" },
    ],
    notes: [
      "Body fat below 1 is treated as a 0–1 fraction and multiplied by 100.",
      "When a day has several readings of one metric, the last row for that day wins.",
      "The delta compares the latest reading with the mean of the previous 7 readings. Weekly change compares the latest weight with a reading 5–10 days earlier (closest to 7).",
      "Tabs appear only for metrics that have data.",
    ],
  },

  /* ── Specialized: cross-source fitness ──────────────── */
  {
    id: "health-summary",
    label: "Health summary",
    category: "Specialized",
    summary: "Plain-English daily narrative and stat cards combining Apple Health, Oura, and Hevy data.",
    dataShape: "fixed",
    dataShapeNote:
      "Bind any mix of Apple Health (Auto Export), Oura, and Hevy sources. Rows are unioned and routed by source; cards and narrative adapt to the signals present.",
    fields: [
      { name: "date", type: "datetime", required: true, description: "Row date, bucketed to the local calendar day. Rows without one are skipped." },
      { name: "dataSource", type: "string", required: false, description: "Connector type stamped by the service worker; 'oura' rows are routed by dataset" },
      { name: "dataset", type: "string", required: false, description: "Oura data type: daily_sleep, sleep, daily_readiness, or daily_activity" },
      { name: "kind", type: "string", required: false, description: "Apple Health row kind: metric or workout (workout-sample rows are ignored)" },
      { name: "name", type: "string", required: false, description: "Apple metric or workout name (metrics used are listed in the notes)" },
      { name: "qty", type: "number", required: false, description: "Apple metric value" },
      { name: "units", type: "string", required: false, description: "Apple metric unit; weight_body_mass units decide kg vs lb" },
      { name: "totalSleep", type: "number", required: false, description: "Sleep hours from Oura sleep sessions or Apple sleep_analysis (alt: asleep)" },
      { name: "score", type: "number", required: false, description: "Oura sleep or readiness score" },
      { name: "hrvBalance", type: "number", required: false, description: "Oura readiness HRV balance (contributor score)" },
      { name: "restingHeartRate", type: "number", required: false, description: "Oura readiness resting-HR contributor score (not bpm)" },
      { name: "activeCalories", type: "number", required: false, description: "Oura daily activity kcal (Move fallback)" },
      { name: "highActivity", type: "number", required: false, description: "Oura high-activity minutes (Exercise fallback)" },
      { name: "steps", type: "number", required: false, description: "Oura daily steps (fallback when Apple has no step count)" },
      { name: "durationSec", type: "number", required: false, description: "Apple workout duration" },
      { name: "calories", type: "number", required: false, description: "Apple workout kcal" },
      { name: "exerciseTitle", type: "string", required: false, description: "Marks Hevy sets-mode rows; PRs also read estimated1RM, weight, reps, volume, workoutId" },
      { name: "workoutTitle", type: "string", required: false, description: "Hevy sets-mode workout name for the Last workout card" },
      { name: "exerciseCount", type: "number", required: false, description: "Marks Hevy workouts-mode rows (with title, setCount, durationMin)" },
    ],
    options: [],
    notes: [
      "Apple metrics used: sleep_analysis, active_energy, apple_exercise_time, apple_stand_hour, step_count (or steps), weight_body_mass, body_mass_index, resting_heart_rate. Cumulative metrics are summed per day; point readings (weight, BMI, resting HR) are averaged.",
      "Sleep: Oura sleep sessions win (the longest session on the latest day); Apple sleep_analysis is used only when Oura has no hours. When several Apple sources report a night, the largest total is kept.",
      "Move and Exercise come from Apple rings first, then Oura daily_activity. The Readiness card needs Oura daily_readiness; Apple resting_heart_rate (bpm) is preferred over Oura's resting-HR score.",
      "Weight is shown in the unit Apple exports, without conversion. The 1RM PR count (7 and 30 days) uses Hevy sets mode, once per lift per session.",
      "Fitbit rows are not used.",
    ],
  },
  {
    id: "workout-calendar-heatmap",
    label: "Workout heatmap",
    category: "Specialized",
    summary: "GitHub-style calendar of workout days over recent weeks, with totals and a day streak.",
    dataShape: "fixed",
    dataShapeNote:
      "Works with any rows that have a date. Apple Health rows count only when kind = workout; Hevy and other sources without kind pass through, de-duplicated by workout.",
    fields: [
      { name: "date", type: "datetime", required: true, description: "Workout date (local calendar day). Configurable via dateField option." },
      { name: "kind", type: "string", required: false, description: "When present, only 'workout' rows count" },
      { name: "workoutId", type: "string", required: false, description: "Counts each workout once, e.g. Hevy sets mode (alt: id, for rows without kind)" },
      { name: "(intensityField)", type: "number", required: false, description: "Optional per-row value summed into cell intensity" },
    ],
    options: [
      { name: "dateField", type: "string", defaultValue: "date", description: "Field for the workout date" },
      { name: "intensityField", type: "string", defaultValue: '""', description: "Numeric field that weights cells (empty = 1 per workout)" },
      { name: "weeks", type: "number", defaultValue: "26", description: "Trailing weeks shown" },
      { name: "color", type: "string", description: "Cell color, any CSS color (default: theme positive green)" },
    ],
    notes: [
      "Columns are Sunday-first weeks ending with the current week.",
      "Workouts and Active days cover the visible range. Day streak counts consecutive days with a workout back from today; a rest day today doesn't break it.",
      "With intensityField set, values are summed per row, so Hevy sets mode adds up every set.",
    ],
  },
];

/** Look up docs for a specific widget type */
export function getWidgetDoc(displayTypeId: string): WidgetDoc | undefined {
  return WIDGET_DOCS.find((d) => d.id === displayTypeId);
}

/** All categories in display order */
export const DOC_CATEGORIES = ["Charts", "Data", "Specialized"] as const;
