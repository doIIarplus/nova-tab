import { useMemo } from "react";
import { LayoutGrid } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { useChartColors } from "./useChartColors.js";
import { EmptyState } from "./EmptyState.js";

export function HeatmapDisplay({ data, options }: WidgetRenderProps) {
  const chart = useChartColors();
  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={LayoutGrid}
        title="No data"
        hint="Link a data source in widget settings"
      />
    );
  }

  const xField = (options.xField as string) ?? Object.keys(data.fields)[0] ?? "";
  const yField = (options.yField as string) ?? Object.keys(data.fields)[1] ?? "";
  const valueField = (options.valueField as string) ?? Object.keys(data.fields)[2] ?? "";
  const colorScale = (options.colorScale as string) ?? "blue";

  const { xLabels, yLabels, grid, minVal, maxVal } = useMemo(() => {
    const xs = new Set<string>();
    const ys = new Set<string>();
    const map = new Map<string, number>();
    let min = Infinity;
    let max = -Infinity;

    for (const row of data.rows) {
      const x = String(row[xField] ?? "");
      const y = String(row[yField] ?? "");
      const v = Number(row[valueField]) || 0;
      xs.add(x);
      ys.add(y);
      map.set(`${x}||${y}`, v);
      if (v < min) min = v;
      if (v > max) max = v;
    }

    return {
      xLabels: Array.from(xs),
      yLabels: Array.from(ys),
      grid: map,
      minVal: min === Infinity ? 0 : min,
      maxVal: max === -Infinity ? 1 : max,
    };
  }, [data.rows, xField, yField, valueField]);

  const getColor = (value: number) => {
    const range = maxVal - minVal || 1;
    const ratio = Math.max(0, Math.min(1, (value - minVal) / range));
    const alpha = 0.1 + ratio * 0.8;

    const base =
      colorScale === "green" ? chart.positive
        : colorScale === "red" ? chart.negative
          : colorScale === "orange" ? chart.warning
            : colorScale === "purple" ? (chart.palette[5] ?? chart.accent)
              : chart.accent;
    return `color-mix(in oklab, ${base} ${Math.round(alpha * 100)}%, transparent)`;
  };

  return (
    <div className="h-full w-full overflow-auto p-2 flex items-center justify-center">
      <div className="inline-grid gap-px" style={{
        gridTemplateColumns: `auto repeat(${xLabels.length}, minmax(32px, 1fr))`,
      }}>
        {/* Header row */}
        <div />
        {xLabels.map((x) => (
          <div key={x} className="px-1 py-0.5 text-xs text-surface-500 text-center truncate font-mono">
            {x}
          </div>
        ))}

        {/* Data rows */}
        {yLabels.map((y) => (
          <>
            <div key={`label-${y}`} className="px-1 py-0.5 text-xs text-surface-500 text-right truncate font-mono flex items-center justify-end">
              {y}
            </div>
            {xLabels.map((x) => {
              const value = grid.get(`${x}||${y}`) ?? 0;
              return (
                <div
                  key={`${x}-${y}`}
                  className={cn(
                    "min-w-[32px] min-h-[24px] rounded-sm flex items-center justify-center",
                    "text-xs font-mono text-surface-200 cursor-default",
                    "transition-opacity hover:opacity-80",
                  )}
                  style={{ backgroundColor: getColor(value) }}
                  title={`${xField}: ${x}, ${yField}: ${y}, ${valueField}: ${value}`}
                >
                  {value !== 0 ? (Number.isInteger(value) ? value : value.toFixed(1)) : ""}
                </div>
              );
            })}
          </>
        ))}
      </div>
    </div>
  );
}
