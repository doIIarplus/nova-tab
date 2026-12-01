import { Fragment, useMemo } from "react";
import { LayoutGrid } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { useChartColors } from "./useChartColors.js";
import { EmptyState } from "./EmptyState.js";
import { formatCompactNumber, formatNumber, toFiniteNumber } from "./display-format.js";

export function HeatmapDisplay({ data, options }: WidgetRenderProps) {
  const chart = useChartColors();
  const fieldKeys = data ? Object.keys(data.fields) : [];
  const xField = (options.xField as string) ?? fieldKeys[0] ?? "";
  const yField = (options.yField as string) ?? fieldKeys[1] ?? "";
  const valueField = (options.valueField as string) ?? fieldKeys[2] ?? "";
  const colorScale = (options.colorScale as string) ?? "blue";

  // NOTE: this hook must run before any early return — it previously sat
  // below the empty-state return, so a widget whose data went from empty to
  // populated crashed with "Rendered more hooks than during the previous render".
  const { xLabels, yLabels, grid, minVal, maxVal } = useMemo(() => {
    const xs = new Set<string>();
    const ys = new Set<string>();
    const map = new Map<string, number>();
    let min = Infinity;
    let max = -Infinity;

    for (const row of data?.rows ?? []) {
      const x = String(row[xField] ?? "");
      const y = String(row[yField] ?? "");
      xs.add(x);
      ys.add(y);
      const v = toFiniteNumber(row[valueField]);
      if (v == null) continue; // missing cell, not a fabricated 0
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
  }, [data, xField, yField, valueField]);

  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={LayoutGrid}
        title="No data"
        hint="Link a data source in widget settings"
      />
    );
  }

  const base =
    colorScale === "green" ? chart.positive
      : colorScale === "red" ? chart.negative
        : colorScale === "orange" ? chart.warning
          : colorScale === "purple" ? (chart.palette[5] ?? chart.accent)
            : chart.accent;

  const ratioOf = (value: number) => {
    const range = maxVal - minVal || 1;
    return Math.max(0, Math.min(1, (value - minVal) / range));
  };
  const colorFor = (ratio: number) =>
    `color-mix(in oklab, ${base} ${Math.round((0.12 + ratio * 0.78) * 100)}%, transparent)`;

  const label = (f: string) => data.fields[f]?.label ?? f;

  return (
    <div className="h-full w-full flex flex-col gap-2 overflow-hidden">
      <div className="flex-1 min-h-0 overflow-auto flex">
        {/* m-auto centers when it fits and still scrolls from the top-left when it doesn't */}
        <div
          className="inline-grid gap-0.5 m-auto"
          style={{ gridTemplateColumns: `auto repeat(${xLabels.length}, minmax(32px, 1fr))` }}
        >
          {/* Header row */}
          <div />
          {xLabels.map((x) => (
            <div
              key={`x-${x}`}
              className="px-1 py-0.5 text-xs text-surface-400 text-center truncate tabular-nums"
              title={x}
            >
              {x}
            </div>
          ))}

          {/* Data rows */}
          {yLabels.map((y) => (
            <Fragment key={`row-${y}`}>
              <div
                className="px-1 py-0.5 text-xs text-surface-400 text-right truncate tabular-nums flex items-center justify-end max-w-[120px]"
                title={y}
              >
                {y}
              </div>
              {xLabels.map((x) => {
                const value = grid.get(`${x}||${y}`);
                if (value == null) {
                  return (
                    <div
                      key={`${x}||${y}`}
                      className="min-w-[32px] min-h-[24px] rounded-md bg-surface-800/30"
                      title={`${label(xField)}: ${x} · ${label(yField)}: ${y} · no data`}
                    />
                  );
                }
                const ratio = ratioOf(value);
                return (
                  <div
                    key={`${x}||${y}`}
                    className={cn(
                      "min-w-[32px] min-h-[24px] rounded-md flex items-center justify-center px-0.5",
                      "text-xs tabular-nums cursor-default transition-opacity duration-150 hover:opacity-80",
                      // Strong cells flip to the page color for contrast in both themes.
                      ratio > 0.55 ? "text-surface-950 font-medium" : "text-surface-100",
                    )}
                    style={{ backgroundColor: colorFor(ratio) }}
                    title={`${label(xField)}: ${x} · ${label(yField)}: ${y} · ${label(valueField)}: ${formatNumber(value)}`}
                  >
                    {value !== 0 ? formatCompactNumber(value) : ""}
                  </div>
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>

      {/* Scale legend */}
      <div className="flex items-center justify-center gap-2 text-xs text-surface-400 tabular-nums shrink-0">
        <span>{formatCompactNumber(minVal)}</span>
        <div
          className="h-2 w-24 rounded-full"
          style={{ background: `linear-gradient(to right, ${colorFor(0)}, ${colorFor(1)})` }}
          aria-hidden
        />
        <span>{formatCompactNumber(maxVal)}</span>
      </div>
    </div>
  );
}
