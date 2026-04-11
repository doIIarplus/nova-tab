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
import type { WidgetRenderProps } from "@/core/types/widget.js";

const DEFAULT_COLORS = ["#6366f1", "#22c55e", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#f97316", "#ec4899"];

export function BarChartDisplay({ data, options }: WidgetRenderProps) {
  if (!data || data.rows.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        No data
      </div>
    );
  }

  const xField = (options.xField as string) ?? Object.keys(data.fields)[0] ?? "";
  // Support both single yField (legacy) and yFields array
  const yFields: string[] = (options.yFields as string[])
    ?? (options.yField ? [options.yField as string] : [Object.keys(data.fields)[1] ?? ""]);
  const colors = (options.colors as string[]) ?? (options.color ? [options.color as string] : DEFAULT_COLORS);
  const barMode = (options.barMode as string) ?? "grouped";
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
          <BarChart
            data={data.rows as Record<string, unknown>[]}
            margin={{ top: 8, right: 12, bottom: 4, left: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
            <XAxis
              dataKey={xField}
              tick={{ fill: "#9ca3af", fontSize: 11 }}
              axisLine={{ stroke: "rgba(255,255,255,0.1)" }}
              tickLine={false}
            />
            <YAxis
              yAxisId="left-0"
              tick={{ fill: "#9ca3af", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={40}
            />
            {hasRightAxis && (
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={{ fill: "#9ca3af", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={40}
              />
            )}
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
                  fontSize: 10,
                  position: "insideTopRight",
                }}
              />
            ))}
            {yFields.map((field, i) => (
              <Bar
                key={field}
                dataKey={field}
                fill={colors[i % colors.length]}
                radius={[4, 4, 0, 0]}
                yAxisId={fieldToAxis.get(field) ?? "left-0"}
                stackId={barMode === "stacked" ? "stack" : undefined}
              >
                {showDataLabels && (
                  <LabelList
                    dataKey={field}
                    position="top"
                    style={{ fill: "#9ca3af", fontSize: 10 }}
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
