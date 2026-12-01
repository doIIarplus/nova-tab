import { LineChart, Line, ResponsiveContainer, YAxis } from "recharts";
import { Hash, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { useChartColors } from "./useChartColors.js";
import { EmptyState } from "./EmptyState.js";
import { formatCurrency, toFiniteNumber } from "./display-format.js";

/**
 * Pick the largest hero size whose rendered string still fits the cell.
 * Tabular digits at font-light are ~0.6em wide; 1x1 cells used to clip a
 * 4xl "$1,234,567" outright.
 */
function heroSizeClass(text: string, width: number, height: number): string {
  const chars = Math.max(1, text.length);
  const fits = (px: number) => chars * px * 0.6 <= width - 8 && px * 1.25 <= height;
  if (fits(36)) return "text-4xl";
  if (fits(30)) return "text-3xl";
  if (fits(24)) return "text-2xl";
  if (fits(20)) return "text-xl";
  return "text-lg";
}

export function NumberCard({ data, options, dataStatus, dimensions }: WidgetRenderProps) {
  const chart = useChartColors();
  const valueField = (options.valueField as string) ?? Object.keys(data?.fields ?? {})[0] ?? "";
  const format = (options.format as string) ?? "number";
  const prefix = (options.prefix as string) ?? "";
  const suffix = (options.suffix as string) ?? "";
  const decimals = Math.min(6, Math.max(0, Number(options.decimals ?? 0) || 0));
  const subtitle = (options.subtitle as string) ?? "";
  const trendField = (options.trendField as string) ?? "";
  const colorThresholds = options.colorThresholds as
    | { min: number | null; max: number | null; color: string }[]
    | undefined;

  if ((!data || data.rows.length === 0) && dataStatus !== "loading") {
    return (
      <EmptyState
        icon={Hash}
        title="No data"
        hint={dimensions.height >= 120 ? "Link a data source in widget settings" : undefined}
      />
    );
  }

  // Distinguish "no data yet" from a genuine zero — never fabricate a 0.
  const numValue = toFiniteNumber(data?.rows[0]?.[valueField]);
  const hasValue = numValue != null;

  let displayValue: string;
  if (numValue == null) {
    displayValue = "—";
  } else if (format === "currency" && !prefix && !suffix) {
    // No user-supplied symbol: let Intl place the right one for the field's currency.
    const code = data?.fields[valueField]?.currencyCode;
    displayValue = formatCurrency(numValue, code ?? "USD", { decimals });
  } else if (format === "percent") {
    displayValue =
      (numValue * 100).toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }) + "%";
  } else {
    displayValue = numValue.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }
  const fullText = hasValue ? `${prefix}${displayValue}${suffix}` : displayValue;

  const thresholdColor = numValue == null ? undefined : colorThresholds?.find((t) => {
    const aboveMin = t.min === null || numValue >= t.min;
    const belowMax = t.max === null || numValue <= t.max;
    return aboveMin && belowMax;
  })?.color;

  // Sparkline: trendField across all rows. Missing points stay gaps (null)
  // instead of plunging to a fabricated 0.
  const sparklineData =
    trendField && data && data.rows.length > 1
      ? data.rows.map((row) => ({ v: toFiniteNumber(row[trendField]) }))
      : null;
  const trendPoints = sparklineData?.filter((p): p is { v: number } => p.v != null) ?? [];
  const first = trendPoints[0]?.v;
  const last = trendPoints[trendPoints.length - 1]?.v;
  const trend =
    first != null && last != null && trendPoints.length > 1
      ? { dir: last > first ? 1 : last < first ? -1 : 0, pct: first !== 0 ? ((last - first) / Math.abs(first)) * 100 : null }
      : null;

  const sparklineColor =
    trend == null ? chart.tick.fill : trend.dir >= 0 ? chart.positive : chart.negative;

  const heroClass = heroSizeClass(fullText, dimensions.width, dimensions.height);
  const showSubtitle = subtitle && dimensions.height >= 72;
  const showTrend = trend != null && dimensions.height >= 96;
  const TrendIcon = trend == null ? Minus : trend.dir > 0 ? TrendingUp : trend.dir < 0 ? TrendingDown : Minus;

  return (
    <div className="h-full flex flex-col items-center justify-center gap-1 relative overflow-hidden">
      {sparklineData && (
        <div className="absolute inset-0 opacity-25 pointer-events-none" aria-hidden>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={sparklineData} margin={{ top: 4, right: 0, bottom: 4, left: 0 }}>
              <YAxis hide domain={["dataMin", "dataMax"]} />
              <Line
                type="monotone"
                dataKey="v"
                stroke={sparklineColor}
                strokeWidth={1.5}
                dot={false}
                connectNulls
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <div
        className={cn(
          heroClass,
          "font-light tabular-nums tracking-tight relative max-w-full truncate leading-tight",
          !thresholdColor && (hasValue ? "text-surface-50" : "text-surface-500"),
        )}
        style={thresholdColor ? { color: thresholdColor } : undefined}
        title={fullText}
        aria-live="polite"
      >
        {fullText}
      </div>
      {(showSubtitle || showTrend) && (
        <div className="flex items-center gap-2 relative max-w-full min-w-0">
          {showTrend && trend && (
            <span
              className={cn(
                "inline-flex items-center gap-0.5 text-xs font-medium tabular-nums shrink-0",
                trend.dir > 0 ? "text-success-default" : trend.dir < 0 ? "text-danger-default" : "text-surface-400",
              )}
            >
              <TrendIcon size={12} aria-hidden />
              {trend.pct != null
                ? `${trend.pct > 0 ? "+" : ""}${trend.pct.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`
                : trend.dir > 0 ? "Up" : trend.dir < 0 ? "Down" : "Flat"}
            </span>
          )}
          {showSubtitle && (
            <p className="text-sm text-surface-400 truncate">{subtitle}</p>
          )}
        </div>
      )}
    </div>
  );
}
