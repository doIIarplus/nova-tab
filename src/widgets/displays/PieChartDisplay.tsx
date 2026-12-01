import { useMemo } from "react";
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
import { formatNumber, toFiniteNumber } from "./display-format.js";

/** Beyond this many slices, the tail is folded into "Other" (palette has 8 hues). */
const MAX_SLICES = 8;

export function PieChartDisplay({ data, options, dimensions }: WidgetRenderProps) {
  const chart = useChartColors();
  const fieldKeys = data ? Object.keys(data.fields) : [];
  const nameField = (options.nameField as string) ?? fieldKeys[0] ?? "";
  const valueField = (options.valueField as string) ?? fieldKeys[1] ?? "";

  // Pie slices must be positive finite numbers — negative / NaN values render
  // as broken arcs. Long tails become an "Other" slice so colors don't repeat.
  const { chartData, total } = useMemo(() => {
    const slices = (data?.rows ?? [])
      .map((row) => ({
        name: String(row[nameField] ?? "") || "(blank)",
        value: toFiniteNumber(row[valueField]) ?? 0,
      }))
      .filter((s) => s.value > 0);
    let out = slices;
    if (slices.length > MAX_SLICES) {
      const sorted = [...slices].sort((a, b) => b.value - a.value);
      const head = sorted.slice(0, MAX_SLICES - 1);
      const rest = sorted.slice(MAX_SLICES - 1).reduce((sum, s) => sum + s.value, 0);
      out = [...head, { name: "Other", value: rest }];
    }
    return { chartData: out, total: out.reduce((sum, s) => sum + s.value, 0) };
  }, [data, nameField, valueField]);

  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={PieChartIcon}
        title="No data"
        hint="Link a data source in widget settings"
      />
    );
  }

  if (chartData.length === 0) {
    return (
      <EmptyState
        icon={PieChartIcon}
        title="Nothing to plot"
        hint="The value field has no positive numbers — pick another in widget settings"
      />
    );
  }

  const colors = (options.colors as string[]) ?? chart.palette;
  const showDataLabels = (options.showDataLabels as boolean) ?? false;
  const chartTitle = (options.chartTitle as string) ?? "";

  // Legend placement adapts to the cell: beside the donut when wide, below
  // when tall, hidden when the cell is too small to fit both.
  const tooSmallForLegend = dimensions.height < 150 || dimensions.width < 180;
  const showLegend = ((options.showLegend as boolean) ?? true) && !tooSmallForLegend;
  const legendRight = dimensions.width > dimensions.height * 1.4;

  const pctOf = (v: number) => (total > 0 ? Math.round((v / total) * 100) : 0);

  return (
    <div className="h-full w-full flex flex-col">
      {chartTitle && (
        <div className="text-center text-xs font-medium text-surface-300 pb-1 flex-shrink-0 truncate">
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
              cx={showLegend && legendRight ? "40%" : "50%"}
              cy="50%"
              outerRadius="80%"
              innerRadius="50%"
              paddingAngle={chartData.length > 1 ? 2 : 0}
              strokeWidth={0}
              label={showDataLabels ? { ...chart.label } : false}
              labelLine={false}
            >
              {chartData.map((slice, i) => (
                <Cell key={`${slice.name}-${i}`} fill={colors[i % colors.length]} />
              ))}
            </Pie>
            <Tooltip
              content={
                <ChartTooltip
                  valueFormatter={(v) => {
                    const n = toFiniteNumber(v);
                    return n == null ? String(v) : `${formatNumber(n)} · ${pctOf(n)}%`;
                  }}
                />
              }
            />
            {showLegend && (
              <Legend
                wrapperStyle={{ ...chart.legend, lineHeight: "20px" }}
                iconType="circle"
                iconSize={8}
                layout={legendRight ? "vertical" : "horizontal"}
                align={legendRight ? "right" : "center"}
                verticalAlign={legendRight ? "middle" : "bottom"}
                formatter={(value, entry) => {
                  const v = toFiniteNumber((entry as { payload?: { value?: unknown } })?.payload?.value);
                  return (
                    <span style={{ color: chart.legend.color }} className="tabular-nums">
                      {value}
                      {v != null && <span style={{ opacity: 0.7 }}> {pctOf(v)}%</span>}
                    </span>
                  );
                }}
              />
            )}
          </PieChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
