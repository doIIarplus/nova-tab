import { useChartColors } from "./useChartColors.js";

const defaultNumberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

/** Default value rendering: thousands separators + at most 2 decimals for numbers. */
function defaultFormat(value: number | string): string {
  if (typeof value === "number") {
    return Number.isFinite(value) ? defaultNumberFormat.format(value) : "—";
  }
  return String(value);
}

/**
 * Shared Recharts tooltip content. Pass as `content={<ChartTooltip />}` (with
 * an optional `valueFormatter`) instead of hand-rolling per-widget tooltip
 * markup or `contentStyle` objects — keeps typography, radius, and theme
 * colors consistent across every chart.
 */
export function ChartTooltip({
  active,
  payload,
  label,
  labelFormatter,
  valueFormatter,
}: {
  active?: boolean;
  payload?: { name?: string; value?: number | string; color?: string; dataKey?: string }[];
  label?: string | number;
  labelFormatter?: (label: string | number) => string;
  valueFormatter?: (value: number | string, name: string) => string;
}) {
  const chart = useChartColors();
  if (!active || !payload || payload.length === 0) return null;
  const shownLabel =
    label != null ? (labelFormatter ? labelFormatter(label) : String(label)) : null;
  return (
    <div
      style={{
        background: chart.tooltip.background,
        border: chart.tooltip.border,
        borderRadius: chart.tooltip.borderRadius,
        color: chart.tooltip.color,
        fontSize: chart.tooltip.fontSize,
      }}
      className="px-2.5 py-1.5 shadow-md shadow-black/30 max-w-[280px]"
    >
      {shownLabel != null && shownLabel !== "" && (
        <div className="font-medium mb-0.5 tabular-nums truncate">{shownLabel}</div>
      )}
      {payload.map((p, i) => {
        const name = p.name ?? String(p.dataKey ?? "");
        const value =
          p.value != null
            ? valueFormatter
              ? valueFormatter(p.value, name)
              : defaultFormat(p.value)
            : "—";
        return (
          <div key={`${name}-${i}`} className="flex items-center gap-1.5 tabular-nums">
            {p.color && (
              <span
                className="inline-block w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: p.color }}
              />
            )}
            {name && <span className="opacity-70 truncate">{name}</span>}
            <span className="font-medium ml-auto pl-2">{value}</span>
          </div>
        );
      })}
    </div>
  );
}
