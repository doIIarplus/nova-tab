import { useState, useMemo } from "react";
import {
  Table, List, BarChart3, LineChart, PieChart, Grid3x3,
  Calendar, AlignLeft, AlertCircle, Play, SearchX, Loader2,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { DataTable } from "@/core/types/common.js";
import type { WidgetRenderProps, WidgetConfig } from "@/core/types/widget.js";

import { TableDisplay } from "@/widgets/displays/TableDisplay.js";
import { ListDisplay } from "@/widgets/displays/ListDisplay.js";
import { BarChartDisplay } from "@/widgets/displays/BarChartDisplay.js";
import { LineChartDisplay } from "@/widgets/displays/LineChartDisplay.js";
import { PieChartDisplay } from "@/widgets/displays/PieChartDisplay.js";
import { HeatmapDisplay } from "@/widgets/displays/HeatmapDisplay.js";
import { CalendarView } from "@/widgets/displays/CalendarView.js";
import { Timeline } from "@/widgets/displays/Timeline.js";

type VizTab = "table" | "bar" | "line" | "pie" | "heatmap" | "list" | "calendar" | "timeline";

const vizTabs: { id: VizTab; label: string; icon: React.ReactNode }[] = [
  { id: "table", label: "Table", icon: <Table size={14} /> },
  { id: "bar", label: "Bar", icon: <BarChart3 size={14} /> },
  { id: "line", label: "Line", icon: <LineChart size={14} /> },
  { id: "pie", label: "Pie", icon: <PieChart size={14} /> },
  { id: "heatmap", label: "Heatmap", icon: <Grid3x3 size={14} /> },
  { id: "list", label: "List", icon: <List size={14} /> },
  { id: "calendar", label: "Calendar", icon: <Calendar size={14} /> },
  { id: "timeline", label: "Timeline", icon: <AlignLeft size={14} /> },
];

interface QueryResultsPanelProps {
  data: DataTable | null;
  isLoading: boolean;
  error: string | null;
  durationMs: number | null;
  /** True when nothing is selected yet — tailors the empty state. */
  noSources?: boolean;
  onRun?: () => void;
}

export function QueryResultsPanel({ data, isLoading, error, durationMs, noSources, onRun }: QueryResultsPanelProps) {
  const [activeTab, setActiveTab] = useState<VizTab>("table");

  // Auto-detect best viz based on data shape
  const suggestedTab = useMemo<VizTab>(() => {
    if (!data || data.rows.length === 0) return "table";
    const fields = Object.entries(data.fields);
    const hasDatetime = fields.some(([, f]) => f.type === "datetime");
    const hasNumeric = fields.some(([, f]) => f.type === "number" || f.type === "currency");
    const hasString = fields.some(([, f]) => f.type === "string");
    const numericCount = fields.filter(([, f]) => f.type === "number" || f.type === "currency").length;
    const stringCount = fields.filter(([, f]) => f.type === "string").length;

    if (stringCount >= 2 && numericCount >= 1 && data.rows.length <= 200) return "heatmap";
    if (hasDatetime && hasNumeric) return "line";
    if (hasString && hasNumeric && data.rows.length <= 30) return "bar";
    if (hasString && hasNumeric && fields.length === 2) return "pie";
    return "table";
  }, [data]);

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center" role="status">
        <div className="flex items-center gap-2 text-surface-400">
          <Loader2 size={16} className="animate-spin text-accent-400" />
          <span className="text-sm">Running query…</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex items-center justify-center p-4" role="alert">
        <div className="max-w-lg w-full rounded-xl bg-danger-muted ring-1 ring-danger-subtle p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-danger-default mb-1">
            <AlertCircle size={16} />
            The query didn't run
          </div>
          <p className="text-sm text-surface-200 font-mono break-words">{error}</p>
          <p className="text-xs text-surface-400 mt-2">
            Check table and column names against the sidebar, fix the query, then run it again.
          </p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-2 text-center p-4">
        <Play size={20} className="text-surface-500" />
        <p className="text-sm font-medium text-surface-300">
          {noSources ? "Results appear here" : "Run the query to see results"}
        </p>
        <p className="text-xs text-surface-500">
          {noSources
            ? "Choose data above, then run your query."
            : "Run uses cached data. Fetch live pulls fresh data from the API first."}
        </p>
        {!noSources && onRun && (
          <button
            onClick={onRun}
            className="mt-1 flex items-center gap-1 h-7 px-2 text-xs font-medium rounded-lg bg-surface-800 hover:bg-surface-700 text-surface-100 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
          >
            <Play size={12} /> Run
          </button>
        )}
      </div>
    );
  }

  if (data.rows.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-2 text-center p-4">
        <SearchX size={20} className="text-surface-500" />
        <p className="text-sm font-medium text-surface-300">No rows match</p>
        <p className="text-xs text-surface-500 max-w-sm">
          Loosen the filters or time range, or use Fetch live if the cached data is out of date.
        </p>
        {durationMs !== null && (
          <p className="text-xs text-surface-500 tabular-nums">Ran in {durationMs.toLocaleString()} ms</p>
        )}
      </div>
    );
  }

  const fields = Object.keys(data.fields);
  const numericFields = fields.filter((f) => {
    const t = data.fields[f]?.type;
    return t === "number" || t === "currency";
  });
  const stringFields = fields.filter((f) => {
    const t = data.fields[f]?.type;
    return t === "string" || t === "richtext";
  });
  const dateFields = fields.filter((f) => data.fields[f]?.type === "datetime");

  const renderProps: WidgetRenderProps = {
    config: {} as WidgetConfig,
    data,
    options: buildVizOptions(activeTab, fields, numericFields, stringFields, dateFields),
    dataStatus: "fresh",
    dimensions: { width: 800, height: 400 },
    isEditing: false,
    onRequestRefresh: () => {},
  };

  return (
    <div className="h-full flex flex-col">
      {/* Viz tabs */}
      <div className="flex items-center gap-0.5 px-3 py-1.5 border-b border-surface-800/50 shrink-0 overflow-x-auto" role="tablist" aria-label="Result view">
        {vizTabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            title={suggestedTab === tab.id && activeTab !== tab.id ? "Suggested for this data" : undefined}
            className={cn(
              "flex items-center gap-1 px-2 h-7 text-xs rounded-md transition-colors cursor-pointer shrink-0",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
              activeTab === tab.id
                ? "bg-surface-800 text-surface-100 font-medium"
                : "text-surface-400 hover:text-surface-200 hover:bg-surface-800/50",
              suggestedTab === tab.id && activeTab !== tab.id && "ring-1 ring-accent-500/40 text-accent-400",
            )}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
        {durationMs !== null && (
          <span className="ml-auto pl-3 text-xs text-surface-400 tabular-nums shrink-0">
            {data.rows.length.toLocaleString()} row{data.rows.length === 1 ? "" : "s"} &middot; {durationMs.toLocaleString()} ms
          </span>
        )}
      </div>

      {/* Viz content */}
      <div className="flex-1 overflow-hidden p-2">
        <div className="h-full bg-surface-900/30 rounded-lg overflow-hidden">
          {getVizComponent(activeTab, renderProps)}
        </div>
      </div>
    </div>
  );
}

function buildVizOptions(
  tab: VizTab,
  fields: string[],
  numericFields: string[],
  stringFields: string[],
  dateFields: string[],
): Record<string, unknown> {
  switch (tab) {
    case "table":
      return { columns: fields, striped: true };
    case "bar":
      return {
        xField: stringFields[0] ?? fields[0],
        yFields: numericFields.length > 0 ? numericFields.slice(0, 4) : [fields[1] ?? fields[0]],
      };
    case "line":
      return {
        xField: dateFields[0] ?? stringFields[0] ?? fields[0],
        yFields: numericFields.length > 0 ? numericFields.slice(0, 4) : [fields[1] ?? fields[0]],
      };
    case "pie":
      return {
        nameField: stringFields[0] ?? fields[0],
        valueField: numericFields[0] ?? fields[1] ?? fields[0],
        showLegend: true,
      };
    case "heatmap":
      return {
        xField: stringFields[0] ?? fields[0],
        yField: stringFields[1] ?? fields[1] ?? fields[0],
        valueField: numericFields[0] ?? fields[2] ?? fields[0],
      };
    case "list":
      return {
        titleField: stringFields[0] ?? fields[0],
        subtitleField: stringFields[1],
        rightField: numericFields[0] ?? dateFields[0],
      };
    case "calendar":
      return {
        dateField: dateFields[0] ?? fields[0],
        titleField: stringFields[0] ?? fields[0],
      };
    case "timeline":
      return {
        startField: dateFields[0] ?? fields[0],
        titleField: stringFields[0] ?? fields[0],
      };
    default:
      return {};
  }
}

function getVizComponent(tab: VizTab, props: WidgetRenderProps): React.ReactNode {
  switch (tab) {
    case "table": return <TableDisplay {...props} />;
    case "bar": return <BarChartDisplay {...props} />;
    case "line": return <LineChartDisplay {...props} />;
    case "pie": return <PieChartDisplay {...props} />;
    case "heatmap": return <HeatmapDisplay {...props} />;
    case "list": return <ListDisplay {...props} />;
    case "calendar": return <CalendarView {...props} />;
    case "timeline": return <Timeline {...props} />;
    default: return null;
  }
}
