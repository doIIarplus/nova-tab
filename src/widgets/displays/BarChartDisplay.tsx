import { useMemo } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  LabelList,
} from "recharts";
import { BarChart3 } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { useChartColors } from "./useChartColors.js";
import { ChartTooltip } from "./ChartTooltip.js";
import { EmptyState } from "./EmptyState.js";
import {
  formatAxisNumber,
  formatNumber,
  makeCategoryFormatter,
  toFiniteNumber,
} from "./display-format.js";

export function BarChartDisplay({ data, options, dimensions }: WidgetRenderProps) {
  const chart = useChartColors();
  const fieldKeys = data ? Object.keys(data.fields) : [];

  const xField = (options.xField as string) ?? fieldKeys[0] ?? "";
  // Support both single yField (legacy) and yFields array. An empty array
  // (all series unticked) falls back like "unset" instead of drawing nothing.
  const rawYFields = options.yFields as string[] | undefined;
  const yFields: string[] =
    rawYFields && rawYFields.length > 0
      ? rawYFields
      : options.yField
        ? [options.yField as string]
        : [fieldKeys[1] ?? ""];
  const yKey = yFields.join("\u0000");

  // Coerce series values to finite numbers once: custom APIs often return
  // numeric strings, and NaN/"" would otherwise break the axis domain.
  const { rows, hasNumeric, formatter } = useMemo(() => {
    const src = data?.rows ?? [];
    let numeric = false;
    const out = src.map((row) => {
      const r: Record<string, unknown> = { ...row };
      for (const f of yFields) {
        const n = toFiniteNumber(row[f]);
        if (n != null) numeric = true;
        r[f] = n;
      }
      return r;
    });
    return {
      rows: out,
      hasNumeric: numeric,
      formatter: makeCategoryFormatter(src.map((r) => r[xField])),
    };
    // yKey stands in for yFields (a fresh array each render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, xField, yKey]);

  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={BarChart3}
        title="No data"
        hint="Link a data source in widget settings"
      />
    );
  }

  if (!hasNumeric) {
    return (
      <EmptyState
        icon={BarChart3}
        title="Nothing to plot"
        hint="The selected value field has no numbers — pick another in widget settings"
      />
    );
  }

  const colors = (options.colors as string[]) ?? (options.color ? [options.color as string] : chart.palette);
  const barMode = (options.barMode as string) ?? "grouped";
  const showDataLabels = (options.showDataLabels as boolean) ?? false;
  const chartTitle = (options.chartTitle as string) ?? "";
  const yAxes = options.yAxes as { fields: string[]; position: "left" | "right" }[] | undefined;
  const targets = (options.targets as { label: string; value: number; color: string }[]) ?? [];

  // Small cells (< 140px tall, §8) drop the y-axis and legend so the bars
  // themselves stay readable; the tooltip still carries exact values.
  const isSmall = dimensions.height < 140 || dimensions.width < 200;
  const showLegend = !isSmall && ((options.showLegend as boolean) ?? yFields.length > 1);

  // Build axis assignment map. Only one left and one right <YAxis> are
  // rendered, so every left-positioned group maps to "left-0" — a series
  // pointing at a non-existent "left-1" axis makes Recharts throw.
  const fieldToAxis = new Map<string, string>();
  if (yAxes) {
    for (const axis of yAxes) {
      const axisId = axis.position === "right" ? "right" : "left-0";
      for (const f of axis.fields ?? []) fieldToAxis.set(f, axisId);
    }
  }

  const hasRightAxis = yAxes?.some((a) => a.position === "right");

  return (
    <div className="h-full w-full flex flex-col">
      {chartTitle && (
        <div className="text-center text-xs font-medium text-surface-300 pb-1 flex-shrink-0 truncate">
          {chartTitle}
        </div>
      )}
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={rows}
            margin={{ top: 8, right: hasRightAxis ? 0 : 8, bottom: 0, left: 0 }}
          >
            <CartesianGrid strokeDasharray={chart.gridDash} stroke={chart.grid} vertical={false} />
            <XAxis
              dataKey={xField}
              tick={chart.tick}
              axisLine={chart.axisLine}
              tickLine={false}
              tickFormatter={formatter.tick}
              minTickGap={12}
              interval="preserveStartEnd"
              hide={dimensions.height < 80}
            />
            <YAxis
              yAxisId="left-0"
              tick={chart.tick}
              axisLine={false}
              tickLine={false}
              width={44}
              tickFormatter={formatAxisNumber}
              hide={isSmall}
            />
            {hasRightAxis && (
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={chart.tick}
                axisLine={false}
                tickLine={false}
                width={44}
                tickFormatter={formatAxisNumber}
                hide={isSmall}
              />
            )}
            <Tooltip
              content={<ChartTooltip labelFormatter={formatter.full} />}
              cursor={{ fill: chart.grid, fillOpacity: 0.5 }}
            />
            {showLegend && (
              <Legend
                wrapperStyle={chart.legend}
                iconType="circle"
                iconSize={8}
                formatter={(value) => <span style={{ color: chart.legend.color }}>{value}</span>}
              />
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
            {yFields.map((field, i) => (
              <Bar
                key={field}
                dataKey={field}
                name={data.fields[field]?.label ?? field}
                fill={colors[i % colors.length]}
                // Stacked: only the top segment gets rounded corners.
                radius={barMode === "stacked" && i < yFields.length - 1 ? 0 : [4, 4, 0, 0]}
                maxBarSize={48}
                yAxisId={fieldToAxis.get(field) ?? "left-0"}
                stackId={barMode === "stacked" ? "stack" : undefined}
              >
                {showDataLabels && (
                  <LabelList
                    dataKey={field}
                    position="top"
                    style={chart.label}
                    formatter={(v: unknown) => {
                      const n = toFiniteNumber(v);
                      return n == null ? "" : formatNumber(n);
                    }}
                  />
                )}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
