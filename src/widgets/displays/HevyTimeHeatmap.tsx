import { useMemo } from "react";
import { Clock } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { groupByWorkout, alphaColor } from "./hevy-shared.js";
import { useChartColors } from "./useChartColors.js";
import { EmptyState } from "./EmptyState.js";

/**
 * 24h × 7d cell grid colored by session-start frequency. Reveals when you
 * actually train.
 *
 * Display options:
 * - `weekStartsOn` (0=Sun, 1=Mon, default 1)
 * - `windowDays` (default 90)
 * - `cellColor` (hex, defaults to the theme positive green)
 */
const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function HevyTimeHeatmap({ data, options }: WidgetRenderProps) {
  const chart = useChartColors();
  const weekStartsOn = (Number(options.weekStartsOn ?? 1) === 0 ? 0 : 1) as 0 | 1;
  const windowDays = Math.max(7, Number(options.windowDays ?? 90) || 90);
  const cellColor = (options.cellColor as string) || chart.positive;

  const { matrix, max, total } = useMemo(() => {
    if (!data || data.rows.length === 0) {
      return { matrix: zeroMatrix(), max: 0, total: 0 };
    }
    const cutoff = Date.now() - windowDays * 86400000;
    const workouts = groupByWorkout(data.rows);
    const matrix = zeroMatrix();
    let max = 0;
    let total = 0;
    for (const w of workouts) {
      const t = new Date(w.date).getTime();
      if (isNaN(t) || t < cutoff) continue;
      const d = new Date(t);
      const day = d.getDay();
      const hour = d.getHours();
      const row = matrix[day]!;
      row[hour] = (row[hour] ?? 0) + 1;
      total += 1;
      if (row[hour]! > max) max = row[hour]!;
    }
    return { matrix, max, total };
  }, [data, windowDays]);

  if (!data || total === 0) {
    return (
      <EmptyState
        icon={Clock}
        title="No workout times"
        hint="Bind the Hevy connector in widget settings"
      />
    );
  }

  const dayOrder = weekStartsOn === 1
    ? [1, 2, 3, 4, 5, 6, 0]
    : [0, 1, 2, 3, 4, 5, 6];

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      <div className="flex items-baseline justify-between flex-shrink-0">
        <span className="text-sm font-semibold text-surface-100">When you train</span>
        <span className="text-xs text-surface-400 tabular-nums">{total} session{total === 1 ? "" : "s"} · {windowDays}d</span>
      </div>
      <div className="flex-1 min-h-0 flex flex-col gap-1">
        <div className="flex flex-1 min-h-0 gap-1">
          {/* Day labels */}
          <div className="flex flex-col justify-around text-xs text-surface-400 font-medium" style={{ width: 28 }}>
            {dayOrder.map((d) => (
              <span key={d} className="leading-none">{DAY_LABELS[d]}</span>
            ))}
          </div>
          {/* Grid: 24 hours × 7 days */}
          <div className="flex-1 grid" style={{ gridTemplateColumns: "repeat(24, minmax(0, 1fr))", gap: 1 }}>
            {dayOrder.flatMap((day) =>
              Array.from({ length: 24 }).map((_, hour) => {
                const v = matrix[day]![hour]!;
                const frac = max > 0 ? v / max : 0;
                return (
                  <div
                    key={`${day}-${hour}`}
                    className={v === 0 ? "rounded-sm bg-surface-800/50" : "rounded-sm"}
                    style={{
                      backgroundColor: v === 0 ? undefined : alphaColor(cellColor, 0.25 + frac * 0.75),
                      aspectRatio: "1 / 1",
                    }}
                    title={`${DAY_LABELS[day]} ${hour}:00 — ${v} session${v === 1 ? "" : "s"}`}
                  />
                );
              }),
            )}
          </div>
        </div>
        {/* Hour labels */}
        <div className="flex" style={{ marginLeft: 28 + 4 }}>
          {[0, 6, 12, 18].map((h) => (
            <span key={h} className="text-xs text-surface-400 font-medium tabular-nums" style={{ flex: 6 }}>
              {h}:00
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function zeroMatrix(): number[][] {
  return Array.from({ length: 7 }, () => Array(24).fill(0));
}
