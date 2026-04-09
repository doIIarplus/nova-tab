import { TrendingUp, TrendingDown } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";

export function NumberCard({ data, options }: WidgetRenderProps) {
  const valueField = (options.valueField as string) ?? Object.keys(data?.fields ?? {})[0] ?? "";
  const format = (options.format as string) ?? "number";
  const prefix = (options.prefix as string) ?? "";
  const suffix = (options.suffix as string) ?? "";
  const decimals = (options.decimals as number) ?? 0;
  const subtitle = (options.subtitle as string) ?? "";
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

  let color = "text-surface-100";
  if (colorThresholds) {
    for (const t of colorThresholds) {
      const aboveMin = t.min === null || numValue >= t.min;
      const belowMax = t.max === null || numValue <= t.max;
      if (aboveMin && belowMax) {
        color = "";
        break;
      }
    }
  }

  const thresholdColor = colorThresholds?.find((t) => {
    const aboveMin = t.min === null || numValue >= t.min;
    const belowMax = t.max === null || numValue <= t.max;
    return aboveMin && belowMax;
  })?.color;

  return (
    <div className="h-full flex flex-col items-center justify-center gap-1">
      <div
        className={cn("text-4xl font-semibold tracking-tight", !thresholdColor && "text-surface-100")}
        style={thresholdColor ? { color: thresholdColor } : undefined}
      >
        {prefix}
        {displayValue}
        {suffix}
      </div>
      {subtitle && (
        <p className="text-sm text-surface-400">{subtitle}</p>
      )}
    </div>
  );
}
