import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { PieChart as PieChartIcon } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { useChartColors } from "./useChartColors.js";
import { ChartTooltip } from "./ChartTooltip.js";
import { EmptyState } from "./EmptyState.js";

export function PieChartDisplay({ data, options }: WidgetRenderProps) {
  const chart = useChartColors();
  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={PieChartIcon}
        title="No data"
        hint="Link a data source in widget settings"
      />
    );
  }

  const nameField = (options.nameField as string) ?? Object.keys(data.fields)[0] ?? "";
  const valueField = (options.valueField as string) ?? Object.keys(data.fields)[1] ?? "";
  const colors = (options.colors as string[]) ?? chart.palette;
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
            label={showDataLabels ? chart.label : false}
          >
            {chartData.map((_, i) => (
              <Cell key={i} fill={colors[i % colors.length]} />
            ))}
          </Pie>
          <Tooltip content={<ChartTooltip />} />
          {showLegend && (
            <Legend wrapperStyle={chart.legend} />
          )}
        </PieChart>
      </ResponsiveContainer>
      </div>
    </div>
  );
}
