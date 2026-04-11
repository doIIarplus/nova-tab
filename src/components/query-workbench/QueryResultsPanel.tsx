import { useState, useMemo } from "react";
import {
  Table, List, BarChart3, LineChart, PieChart, Grid3x3,
  Calendar, AlignLeft,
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
  { id: "table", label: "Table", icon: <Table size={12} /> },
  { id: "bar", label: "Bar", icon: <BarChart3 size={12} /> },
  { id: "line", label: "Line", icon: <LineChart size={12} /> },
  { id: "pie", label: "Pie", icon: <PieChart size={12} /> },
  { id: "heatmap", label: "Heat", icon: <Grid3x3 size={12} /> },
  { id: "list", label: "List", icon: <List size={12} /> },
  { id: "calendar", label: "Cal", icon: <Calendar size={12} /> },
  { id: "timeline", label: "Time", icon: <AlignLeft size={12} /> },
];

interface QueryResultsPanelProps {
  data: DataTable | null;
  isLoading: boolean;
  error: string | null;
  durationMs: number | null;
}

export function QueryResultsPanel({ data, isLoading, error, durationMs }: QueryResultsPanelProps) {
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

  if (error) {
    return (
      <div className="h-full flex items-center justify-center p-4">
        <div className="text-center">
          <p className="text-sm text-red-400 mb-1">Query Error</p>
          <p className="text-xs text-surface-400 max-w-md font-mono">{error}</p>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="flex items-center gap-2 text-surface-400">
          <div className="w-4 h-4 border-2 border-accent-400 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Running query...</span>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        Run a query to see results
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
      <div className="flex items-center gap-0.5 px-3 py-1.5 border-b border-surface-800/50 shrink-0">
        {vizTabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "flex items-center gap-1 px-2 py-1 text-[10px] rounded-md transition-colors cursor-pointer",
              activeTab === tab.id
                ? "bg-surface-800 text-surface-200"
                : "text-surface-500 hover:text-surface-300 hover:bg-surface-800/50",
              suggestedTab === tab.id && activeTab !== tab.id && "ring-1 ring-accent-500/30",
            )}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
        {durationMs !== null && (
          <span className="ml-auto text-[10px] text-surface-600">
            {data.rows.length.toLocaleString()} rows &middot; {durationMs}ms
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
