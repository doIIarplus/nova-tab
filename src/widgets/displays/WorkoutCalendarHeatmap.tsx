import { useMemo } from "react";
import { CalendarDays } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { isoDay, alphaColor, computeWorkoutStreak, localDayKey, formatDate } from "./hevy-shared.js";
import { useChartColors } from "./useChartColors.js";
import { EmptyState } from "./EmptyState.js";

/**
 * GitHub contributions-style workout heatmap. One cell per day, colored by
 * intensity. Columns are weeks (Sun-first, like GitHub), rows are weekdays.
 *
 * Works with any dataset that has a `date` field. For the unified Apple
 * Health table, filters to `kind="workout"` so metric samples don't count.
 * For Hevy (no `kind` column) every row is passed through, de-duplicated by
 * workout so sets mode counts sessions, not sets.
 *
 * Display options:
 * - `dateField`      (string) — default "date"
 * - `intensityField` (string) — default "" which means "1 per row"
 * - `weeks`          (number) — trailing weeks to show, default 26
 * - `color`          (string) — base color hex, defaults to the theme positive green
 */
export function WorkoutCalendarHeatmap({ data, options, dimensions }: WidgetRenderProps) {
  const chart = useChartColors();
  const dateField = (options.dateField as string) || "date";
  const intensityField = (options.intensityField as string) || "";
  const weeks = Number(options.weeks ?? 26) || 26;
  const color = (options.color as string) || chart.positive;

  const byDay = useMemo(() => {
    const out = new Map<string, { count: number; intensity: number }>();
    if (!data || data.rows.length === 0) return out;
    const seenWorkouts = new Set<string>();
    for (const row of data.rows) {
      // For the Apple Health unified table, only count workout rows.
      // Hevy and other sources without a `kind` column pass through.
      if (row.kind !== undefined && row.kind !== "workout") continue;
      // Local calendar day — `raw.slice(0, 10)` took the UTC date, so an
      // evening session landed on tomorrow's cell.
      const day = localDayKey(row[dateField]);
      if (!day) continue;
      const intensityRaw = intensityField ? row[intensityField] : 1;
      const intensity = typeof intensityRaw === "number" ? intensityRaw : Number(intensityRaw) || 1;
      // Hevy sets mode emits one row per SET; count each workout once
      // (intensity still accumulates per row when an intensity field is set).
      const wid = row.workoutId ?? (row.kind === undefined ? row.id : undefined);
      const isNewWorkout = wid == null || wid === "" || !seenWorkouts.has(String(wid));
      if (wid != null && wid !== "") seenWorkouts.add(String(wid));
      const existing = out.get(day);
      if (existing) {
        if (isNewWorkout) existing.count += 1;
        existing.intensity += intensityField ? intensity : isNewWorkout ? 1 : 0;
      } else {
        out.set(day, { count: 1, intensity: intensityField ? intensity : 1 });
      }
    }
    return out;
  }, [data, dateField, intensityField]);

  const grid = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    // Find the Sunday ending the current ISO week (so current week fills up)
    const dayOfWeek = today.getDay(); // 0=Sun
    const endOfWeek = new Date(today);
    endOfWeek.setDate(today.getDate() + (6 - dayOfWeek));

    const totalDays = weeks * 7;
    const start = new Date(endOfWeek);
    start.setDate(endOfWeek.getDate() - totalDays + 1);

    // Build week columns (week 0 is oldest, so columns flow left->right chronologically)
    const columns: { day: string; count: number; intensity: number; isToday: boolean }[][] = [];
    const todayKey = isoDay(today);

    for (let w = 0; w < weeks; w++) {
      const week: typeof columns[number] = [];
      for (let d = 0; d < 7; d++) {
        const date = new Date(start);
        date.setDate(start.getDate() + w * 7 + d);
        const key = isoDay(date);
        const entry = byDay.get(key);
        week.push({
          day: key,
          count: entry?.count ?? 0,
          intensity: entry?.intensity ?? 0,
          isToday: key === todayKey,
        });
      }
      columns.push(week);
    }

    const maxIntensity = Math.max(
      ...columns.flat().map((c) => c.intensity),
      1,
    );
    return { columns, maxIntensity };
  }, [byDay, weeks]);

  if (!data || byDay.size === 0) {
    return (
      <EmptyState
        icon={CalendarDays}
        title="No workouts in range"
        hint="Bind a connector with workout data in widget settings"
      />
    );
  }

  // Size cells to fill available space, leaving room for month labels, legend,
  // weekday labels, and the stats header
  const cellSize = Math.max(
    8,
    Math.min(
      Math.floor((dimensions.width - 40) / weeks) - 2,
      Math.floor((dimensions.height - 120) / 7) - 2,
    ),
  );
  const cellGap = Math.max(1, Math.floor(cellSize / 5));

  // Stats describe the visible range (they used to total the whole dataset,
  // so "Workouts" disagreed with the grid right below it).
  const visible = grid.columns.flat().filter((c) => c.count > 0);
  const totalWorkouts = visible.reduce((a, c) => a + c.count, 0);
  const activeDays = visible.length;
  const streak = computeWorkoutStreak(new Set(byDay.keys()));

  // Month labels: for each week column, if its first day's month differs from
  // the prior column's, we label that column. Empty string otherwise. This
  // gives the classic GitHub contributions-style month band.
  const monthLabels: string[] = [];
  let lastMonth = -1;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  for (const week of grid.columns) {
    const firstDay = week[0]?.day;
    if (!firstDay) {
      monthLabels.push("");
      continue;
    }
    const m = parseInt(firstDay.slice(5, 7), 10) - 1;
    if (m !== lastMonth) {
      monthLabels.push(months[m] ?? "");
      lastMonth = m;
    } else {
      monthLabels.push("");
    }
  }

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      {/* Stats bar */}
      <div className="flex items-center justify-around gap-3 flex-shrink-0">
        <Stat label="Workouts" value={totalWorkouts} />
        <Stat label="Active days" value={activeDays} />
        <Stat label="Day streak" value={streak} />
      </div>

      {/* Heatmap grid */}
      <div className="flex-1 min-h-0 flex gap-2">
        {/* Weekday labels (Mon, Wed, Fri) — reserve top space for month band */}
        <div
          className="flex flex-col text-xs text-surface-300 shrink-0 font-medium"
          style={{ gap: cellGap, paddingTop: 16 }}
        >
          {["", "Mon", "", "Wed", "", "Fri", ""].map((l, i) => (
            <div key={i} style={{ height: cellSize, lineHeight: `${cellSize}px` }}>
              {l}
            </div>
          ))}
        </div>

        {/* Month labels + grid stack */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Month band */}
          <div
            className="flex text-xs text-surface-300 font-medium"
            style={{ gap: cellGap, height: 16, lineHeight: "16px" }}
          >
            {monthLabels.map((m, i) => (
              <div
                key={i}
                className="text-left"
                style={{ width: cellSize, minWidth: cellSize }}
              >
                {m}
              </div>
            ))}
          </div>

          {/* Grid */}
          <div className="flex" style={{ gap: cellGap }}>
            {grid.columns.map((week, wIdx) => (
              <div
                key={wIdx}
                className="flex flex-col"
                style={{ gap: cellGap }}
              >
                {week.map((cell) => {
                  const frac = cell.intensity > 0 ? cell.intensity / grid.maxIntensity : 0;
                  return (
                    <div
                      key={cell.day}
                      className={cell.count === 0 ? "rounded-[2px] bg-surface-800/50" : "rounded-[2px]"}
                      style={{
                        width: cellSize,
                        height: cellSize,
                        backgroundColor:
                          cell.count === 0 ? undefined : alphaColor(color, 0.25 + frac * 0.75),
                        boxShadow: cell.isToday
                          ? "inset 0 0 0 1px var(--color-surface-300)"
                          : undefined,
                      }}
                      title={`${formatDate(cell.day)}${cell.count > 0 ? ` · ${cell.count} workout${cell.count > 1 ? "s" : ""}` : " · rest"}`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Intensity legend */}
      <div className="flex items-center justify-end gap-1.5 text-xs text-surface-400 font-medium flex-shrink-0">
        <span>Less</span>
        {[0, 0.3, 0.55, 0.8, 1].map((f, i) => (
          <span
            key={i}
            className={f === 0 ? "inline-block rounded-[2px] bg-surface-800/50" : "inline-block rounded-[2px]"}
            style={{
              width: 10,
              height: 10,
              backgroundColor: f === 0 ? undefined : alphaColor(color, 0.25 + f * 0.75),
            }}
          />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-baseline gap-1.5 min-w-0">
      <span className="text-xl tabular-nums font-light text-surface-50 leading-none">
        {value.toLocaleString()}
      </span>
      <span className="text-xs text-surface-300 font-medium truncate">{label}</span>
    </div>
  );
}

