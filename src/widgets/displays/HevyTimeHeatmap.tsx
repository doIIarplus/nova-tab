import { useMemo } from "react";
import { Clock } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { groupByWorkout, alphaColor, parseLocalDate } from "./hevy-shared.js";
import { SectionHeading } from "./health-helpers.js";
import { useChartColors } from "./useChartColors.js";
import { EmptyState } from "./EmptyState.js";

/**
 * 24h × 7d cell grid colored by session-start frequency. Reveals when you
 * actually train.
 *
 * Display options:
 * - `weekStartsOn` (0=Sun, 1=Mon, default 1)
 * - `windowDays` (default 90)
 * - `cellColor` (any CSS color, defaults to the theme positive green)
 */
const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const HOUR_TICKS: { hour: number; label: string }[] = [
  { hour: 0, label: "12a" },
  { hour: 6, label: "6a" },
  { hour: 12, label: "12p" },
  { hour: 18, label: "6p" },
];

function hourLabel(h: number): string {
  if (h === 0) return "12 AM";
  if (h === 12) return "12 PM";
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

export function HevyTimeHeatmap({ data, options }: WidgetRenderProps) {
  const chart = useChartColors();
  const weekStartsOn = (Number(options.weekStartsOn ?? 1) === 0 ? 0 : 1) as 0 | 1;
  const windowDays = Math.max(7, Number(options.windowDays ?? 90) || 90);
  // alphaColor uses color-mix, so this works for hex AND the oklch() token
  // the theme now resolves `positive` to (the old hex-only helper silently
  // returned a flat, alpha-less color).
  const cellColor = (options.cellColor as string) || chart.positive;

  const { matrix, max, total, peak } = useMemo(() => {
    if (!data || data.rows.length === 0) {
      return { matrix: zeroMatrix(), max: 0, total: 0, peak: null as { day: number; hour: number } | null };
    }
    const cutoff = Date.now() - windowDays * 86400000;
    const workouts = groupByWorkout(data.rows);
    const matrix = zeroMatrix();
    let max = 0;
    let total = 0;
    let peak: { day: number; hour: number } | null = null;
    for (const w of workouts) {
      const d = parseLocalDate(w.date);
      if (!d || d.getTime() < cutoff) continue;
      const day = d.getDay();
      const hour = d.getHours();
      const row = matrix[day]!;
      row[hour] = (row[hour] ?? 0) + 1;
      total += 1;
      if (row[hour]! > max) {
        max = row[hour]!;
        peak = { day, hour };
      }
    }
    return { matrix, max, total, peak };
  }, [data, windowDays]);

  if (!data || total === 0) {
    return (
      <EmptyState
        icon={Clock}
        title="No workout times"
        hint={
          data && data.rows.length > 0
            ? `No sessions in the last ${windowDays} days`
            : "Bind the Hevy connector (sets mode) in widget settings"
        }
      />
    );
  }

  const dayOrder = weekStartsOn === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      <SectionHeading
        meta={`${total} session${total === 1 ? "" : "s"} · ${windowDays}d`}
      >
        When you train
      </SectionHeading>
      {peak && (
        <div className="text-xs text-surface-400 flex-shrink-0 -mt-1">
          Most often{" "}
          <span className="text-surface-200 font-medium">
            {DAY_LABELS[peak.day]} around {hourLabel(peak.hour)}
          </span>
        </div>
      )}
      {/* One grid for labels + cells so day labels always line up with their
          row (the old flex column used justify-around against square cells
          and drifted out of alignment as the widget resized). */}
      <div
        className="flex-1 min-h-0 grid"
        style={{
          gridTemplateColumns: "28px repeat(24, minmax(0, 1fr))",
          gridTemplateRows: "repeat(7, minmax(0, 1fr)) auto",
          gap: 2,
        }}
      >
        {dayOrder.map((day, rowIdx) => (
          <div key={`row-${day}`} className="contents">
            <span
              className="text-xs text-surface-400 font-medium leading-none self-center"
              style={{ gridColumn: 1, gridRow: rowIdx + 1 }}
            >
              {DAY_LABELS[day]}
            </span>
            {Array.from({ length: 24 }).map((_, hour) => {
              const v = matrix[day]![hour]!;
              const frac = max > 0 ? v / max : 0;
              return (
                <div
                  key={`${day}-${hour}`}
                  // 2px radius: sub-12px heatmap cells (STYLE_GUIDE §4 sizes
                  // would turn them into dots); matches the calendar heatmap.
                  className={v === 0 ? "rounded-[2px] bg-surface-800/50" : "rounded-[2px]"}
                  style={{
                    gridColumn: hour + 2,
                    gridRow: rowIdx + 1,
                    minHeight: 4,
                    backgroundColor: v === 0 ? undefined : alphaColor(cellColor, 0.25 + frac * 0.75),
                  }}
                  title={`${DAY_LABELS[day]} ${hourLabel(hour)} — ${v} session${v === 1 ? "" : "s"}`}
                />
              );
            })}
          </div>
        ))}
        {/* Hour labels */}
        {HOUR_TICKS.map(({ hour, label }) => (
          <span
            key={hour}
            className="text-xs text-surface-400 font-medium tabular-nums pt-0.5"
            style={{ gridColumn: `${hour + 2} / span 6`, gridRow: 8 }}
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

function zeroMatrix(): number[][] {
  return Array.from({ length: 7 }, () => Array(24).fill(0));
}
