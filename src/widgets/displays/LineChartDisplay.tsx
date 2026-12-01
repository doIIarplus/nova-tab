import { useMemo } from "react";
import {
  ComposedChart,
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
import { formatAxisNumber, makeCategoryFormatter, toFiniteNumber } from "./display-format.js";

export function LineChartDisplay({ data, options, dimensions }: WidgetRenderProps) {
  const chart = useChartColors();
  const fieldKeys = data ? Object.keys(data.fields) : [];

  const xField = (options.xField as string) ?? fieldKeys[0] ?? "";
  const rawYFields = options.yFields as string[] | undefined;
  const yFields: string[] =
    rawYFields && rawYFields.length > 0 ? rawYFields : [fieldKeys[1] ?? ""];
  const yKey = yFields.join("\u0000");

  // Coerce series values to finite numbers (numeric strings from custom APIs,
  // null instead of NaN so lines show an honest gap rather than a fake 0).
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
        icon={LineChartIcon}
        title="No data"
        hint="Link a data source in widget settings"
      />
    );
  }

  if (!hasNumeric) {
    return (
      <EmptyState
        icon={LineChartIcon}
        title="Nothing to plot"
        hint="The selected value field has no numbers — pick another in widget settings"
      />
    );
  }

  const colors = (options.colors as string[]) ?? chart.palette;
  const areaMode = (options.areaMode as boolean) ?? false;
  const stackMode = (options.stackMode as boolean) ?? false;
  const showDataLabels = (options.showDataLabels as boolean) ?? false;
  const chartTitle = (options.chartTitle as string) ?? "";
  const yAxes = options.yAxes as { fields: string[]; position: "left" | "right" }[] | undefined;
  const targets = (options.targets as { label: string; value: number; color: string }[]) ?? [];

  // Small cells (< 140px tall, §8) drop the y-axis and legend.
  const isSmall = dimensions.height < 140 || dimensions.width < 200;
  const showLegend = !isSmall && ((options.showLegend as boolean) ?? yFields.length > 1);
  // Sparse series read better with point markers.
  const showDots = rows.length <= 16;

  // Only one left and one right <YAxis> exist — map every left group to
  // "left-0" (a series bound to a missing axis id makes Recharts throw).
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
        {/* ComposedChart (not LineChart) so areaMode's <Area>s always render. */}
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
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
              minTickGap={16}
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
              cursor={{ stroke: chart.axisLine.stroke, strokeWidth: 1 }}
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
            {yFields.map((field, i) => {
              const color = colors[i % colors.length]!;
              const axisId = fieldToAxis.get(field) ?? "left-0";
              const name = data.fields[field]?.label ?? field;
              const dot = showDots ? { r: 2.5, strokeWidth: 0, fill: color } : false;

              if (areaMode) {
                return (
                  <Area
                    key={field}
                    type="monotone"
                    dataKey={field}
                    name={name}
                    stroke={color}
                    fill={color}
                    fillOpacity={0.15}
                    strokeWidth={2}
                    yAxisId={axisId}
                    stackId={stackMode ? "stack" : undefined}
                    dot={dot}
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
                  name={name}
                  stroke={color}
                  strokeWidth={2}
                  yAxisId={axisId}
                  dot={dot}
                  activeDot={{ r: 4 }}
                  label={showDataLabels ? chart.label : undefined}
                />
              );
            })}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
