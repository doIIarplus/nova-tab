import { LineChart, Line, ResponsiveContainer } from "recharts";
import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { useChartColors } from "./useChartColors.js";

export function NumberCard({ data, options }: WidgetRenderProps) {
  const chart = useChartColors();
  const valueField = (options.valueField as string) ?? Object.keys(data?.fields ?? {})[0] ?? "";
  const format = (options.format as string) ?? "number";
  const prefix = (options.prefix as string) ?? "";
  const suffix = (options.suffix as string) ?? "";
  const decimals = (options.decimals as number) ?? 0;
  const subtitle = (options.subtitle as string) ?? "";
  const trendField = (options.trendField as string) ?? "";
  const colorThresholds = options.colorThresholds as
    | { min: number | null; max: number | null; color: string }[]
    | undefined;

  const rawValue = data?.rows[0]?.[valueField] ?? 0;
  const numValue = Number(rawValue) || 0;

  let displayValue: string;
  if (format === "currency") {
    displayValue = numValue.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  } else if (format === "percent") {
    displayValue = (numValue * 100).toFixed(decimals) + "%";
  } else {
    displayValue = numValue.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }

  const thresholdColor = colorThresholds?.find((t) => {
    const aboveMin = t.min === null || numValue >= t.min;
    const belowMax = t.max === null || numValue <= t.max;
    return aboveMin && belowMax;
  })?.color;

  // Sparkline data: use trendField across all rows if available and >1 row
  const sparklineData =
    trendField && data && data.rows.length > 1
      ? data.rows.map((row) => ({ v: Number(row[trendField]) || 0 }))
      : null;

  // Determine sparkline color from trend direction
  const sparklineColor = sparklineData
    ? sparklineData[sparklineData.length - 1]!.v >= sparklineData[0]!.v
      ? "#22c55e"
      : "#ef4444"
    : chart.tick.fill;

  return (
    <div className="h-full flex flex-col items-center justify-center gap-1 relative">
      {sparklineData && (
        <div className="absolute inset-0 opacity-20 pointer-events-none">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={sparklineData}>
              <Line
                type="monotone"
                dataKey="v"
                stroke={sparklineColor}
                strokeWidth={1.5}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <div
        className={cn("text-4xl font-semibold tracking-tight relative", !thresholdColor && "text-surface-100")}
        style={thresholdColor ? { color: thresholdColor } : undefined}
      >
        {prefix}
        {displayValue}
        {suffix}
      </div>
      {subtitle && (
        <p className="text-sm text-surface-400 relative">{subtitle}</p>
      )}
    </div>
  );
}
