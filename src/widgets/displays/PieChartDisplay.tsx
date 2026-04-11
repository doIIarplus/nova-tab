import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import type { WidgetRenderProps } from "@/core/types/widget.js";

const DEFAULT_COLORS = [
  "#6366f1", "#22c55e", "#f59e0b", "#ef4444", "#8b5cf6",
  "#06b6d4", "#ec4899", "#14b8a6", "#f97316", "#a855f7",
];

export function PieChartDisplay({ data, options }: WidgetRenderProps) {
  if (!data || data.rows.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        No data
      </div>
    );
  }

  const nameField = (options.nameField as string) ?? Object.keys(data.fields)[0] ?? "";
  const valueField = (options.valueField as string) ?? Object.keys(data.fields)[1] ?? "";
  const colors = (options.colors as string[]) ?? DEFAULT_COLORS;
  const showLegend = (options.showLegend as boolean) ?? true;
  const showDataLabels = (options.showDataLabels as boolean) ?? false;

  const chartTitle = (options.chartTitle as string) ?? "";

  const chartData = data.rows.map((row) => ({
    name: String(row[nameField] ?? ""),
    value: Number(row[valueField] ?? 0),
  }));

  return (
    <div className="h-full w-full flex flex-col">
      {chartTitle && (
        <div className="text-center text-xs font-medium text-surface-300 pb-1 flex-shrink-0">
          {chartTitle}
        </div>
      )}
      <div className="flex-1 min-h-0">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
          <Pie
            data={chartData}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            outerRadius="75%"
            innerRadius="45%"
            paddingAngle={2}
            strokeWidth={0}
            label={showDataLabels ? { fill: "#9ca3af", fontSize: 10 } : false}
          >
            {chartData.map((_, i) => (
              <Cell key={i} fill={colors[i % colors.length]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{
              background: "rgba(15,15,25,0.95)",
              border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: 8,
              color: "#e5e7eb",
              fontSize: 12,
            }}
          />
          {showLegend && (
            <Legend
              wrapperStyle={{ fontSize: 11, color: "#9ca3af" }}
            />
          )}
        </PieChart>
      </ResponsiveContainer>
      </div>
    </div>
  );
}
