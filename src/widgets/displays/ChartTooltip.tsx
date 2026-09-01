import { useChartColors } from "./useChartColors.js";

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
      className="px-2.5 py-1.5 shadow-lg"
    >
      {shownLabel != null && shownLabel !== "" && (
        <div className="font-medium mb-0.5">{shownLabel}</div>
      )}
      {payload.map((p, i) => {
        const name = p.name ?? String(p.dataKey ?? "");
        const value =
          p.value != null
            ? valueFormatter
              ? valueFormatter(p.value, name)
              : String(p.value)
            : "—";
        return (
          <div key={`${name}-${i}`} className="flex items-center gap-1.5 tabular-nums">
            {p.color && (
              <span
                className="inline-block w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: p.color }}
              />
            )}
            {name && <span className="opacity-70">{name}</span>}
            <span className="font-medium">{value}</span>
          </div>
        );
      })}
    </div>
  );
}
