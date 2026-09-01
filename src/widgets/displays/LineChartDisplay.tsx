import {
  LineChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
} from "recharts";
import { LineChart as LineChartIcon } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { useChartColors } from "./useChartColors.js";
import { ChartTooltip } from "./ChartTooltip.js";
import { EmptyState } from "./EmptyState.js";

export function LineChartDisplay({ data, options }: WidgetRenderProps) {
  const chart = useChartColors();
  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={LineChartIcon}
        title="No data"
        hint="Link a data source in widget settings"
      />
    );
  }

  const xField = (options.xField as string) ?? Object.keys(data.fields)[0] ?? "";
  const yFields = (options.yFields as string[]) ?? [Object.keys(data.fields)[1] ?? ""];
  const colors = (options.colors as string[]) ?? chart.palette;
  const areaMode = (options.areaMode as boolean) ?? false;
  const stackMode = (options.stackMode as boolean) ?? false;
  const showDataLabels = (options.showDataLabels as boolean) ?? false;
  const showLegend = (options.showLegend as boolean) ?? yFields.length > 1;
  const chartTitle = (options.chartTitle as string) ?? "";
  const yAxes = options.yAxes as { fields: string[]; position: "left" | "right" }[] | undefined;
  const targets = (options.targets as { label: string; value: number; color: string }[]) ?? [];

  // Build axis assignment map
  const fieldToAxis = new Map<string, string>();
  if (yAxes) {
    yAxes.forEach((axis, i) => {
      const axisId = axis.position === "right" ? "right" : `left-${i}`;
      for (const f of axis.fields) fieldToAxis.set(f, axisId);
    });
  }

  const hasRightAxis = yAxes?.some((a) => a.position === "right");

  return (
    <div className="h-full w-full flex flex-col">
      {chartTitle && (
        <div className="text-center text-xs font-medium text-surface-300 pb-1 flex-shrink-0">
          {chartTitle}
        </div>
      )}
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data.rows as Record<string, unknown>[]}
            margin={{ top: 8, right: 12, bottom: 4, left: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
            <XAxis
              dataKey={xField}
              tick={chart.tick}
              axisLine={chart.axisLine}
              tickLine={false}
            />
            <YAxis
              yAxisId="left-0"
              tick={chart.tick}
              axisLine={false}
              tickLine={false}
              width={40}
            />
            {hasRightAxis && (
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={chart.tick}
                axisLine={false}
                tickLine={false}
                width={40}
              />
            )}
            <Tooltip content={<ChartTooltip />} />
            {showLegend && (
              <Legend wrapperStyle={chart.legend} />
            )}
            {targets.map((t, i) => (
              <ReferenceLine
                key={`target-${i}`}
                y={t.value}
                yAxisId="left-0"
                stroke={t.color}
                strokeDasharray="6 3"
                strokeWidth={1.5}
                label={{
                  value: t.label,
                  fill: t.color,
                  fontSize: 12,
                  position: "insideTopRight",
                }}
              />
            ))}
            {yFields.map((field, i) => {
              const color = colors[i % colors.length]!;
              const axisId = fieldToAxis.get(field) ?? "left-0";

              if (areaMode) {
                return (
                  <Area
                    key={field}
                    type="monotone"
                    dataKey={field}
                    stroke={color}
                    fill={color}
                    fillOpacity={0.15}
                    strokeWidth={2}
                    yAxisId={axisId}
                    stackId={stackMode ? "stack" : undefined}
                    dot={false}
                    activeDot={{ r: 4 }}
                    label={showDataLabels ? chart.label : undefined}
                  />
                );
              }

              return (
                <Line
                  key={field}
                  type="monotone"
                  dataKey={field}
                  stroke={color}
                  strokeWidth={2}
                  yAxisId={axisId}
                  dot={false}
                  activeDot={{ r: 4 }}
                  label={showDataLabels ? chart.label : undefined}
                />
              );
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
