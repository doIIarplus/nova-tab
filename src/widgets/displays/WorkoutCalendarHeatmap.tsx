import { useMemo } from "react";
import type { WidgetRenderProps } from "@/core/types/widget.js";

/**
 * GitHub contributions-style workout heatmap. One cell per day, colored by
 * intensity. Columns are ISO weeks (Mon-first), rows are weekdays.
 *
 * Works with any dataset that has a `date` field. For the unified Apple
 * Health table, filters to `kind="workout"` so metric samples don't count.
 * For Hevy (no `kind` column) every row is passed through.
 *
 * Display options:
 * - `dateField`      (string) — default "date"
 * - `intensityField` (string) — default "" which means "1 per row"
 * - `weeks`          (number) — trailing weeks to show, default 26
 * - `color`          (string) — base color hex, default "#22c55e"
 */
export function WorkoutCalendarHeatmap({ data, options, dimensions }: WidgetRenderProps) {
  const dateField = (options.dateField as string) || "date";
  const intensityField = (options.intensityField as string) || "";
  const weeks = Number(options.weeks ?? 26) || 26;
  const color = (options.color as string) || "#22c55e";

  const byDay = useMemo(() => {
    const out = new Map<string, { count: number; intensity: number }>();
    if (!data || data.rows.length === 0) return out;
    for (const row of data.rows) {
      // For the Apple Health unified table, only count workout rows.
      // Hevy and other sources without a `kind` column pass through.
      if (row.kind !== undefined && row.kind !== "workout") continue;
      const raw = row[dateField] as string | undefined;
      if (!raw) continue;
      const day = raw.slice(0, 10);
      const intensityRaw = intensityField ? row[intensityField] : 1;
      const intensity = typeof intensityRaw === "number" ? intensityRaw : Number(intensityRaw) || 1;
      const existing = out.get(day);
      if (existing) {
        existing.count += 1;
        existing.intensity += intensity;
      } else {
        out.set(day, { count: 1, intensity });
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
      <div className="h-full flex items-center justify-center text-surface-500 text-base text-center px-2">
        No workouts in range
      </div>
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

  const totalWorkouts = [...byDay.values()].reduce((a, c) => a + c.count, 0);
  const activeDays = byDay.size;
  const streak = computeCurrentStreak(byDay);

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
      <div className="flex items-center justify-around flex-shrink-0">
        <Stat label="Workouts" value={totalWorkouts} />
        <Stat label="Active days" value={activeDays} />
        <Stat label="Streak" value={streak} />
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
                  const bg = cell.count === 0
                    ? "rgba(255,255,255,0.04)"
                    : alphaColor(color, 0.25 + frac * 0.75);
                  return (
                    <div
                      key={cell.day}
                      className="rounded-[2px]"
                      style={{
                        width: cellSize,
                        height: cellSize,
                        backgroundColor: bg,
                        boxShadow: cell.isToday ? "inset 0 0 0 1px rgba(255,255,255,0.6)" : undefined,
                      }}
                      title={`${cell.day}${cell.count > 0 ? ` · ${cell.count} workout${cell.count > 1 ? "s" : ""}` : " · rest"}`}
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
            className="inline-block rounded-[2px]"
            style={{
              width: 10,
              height: 10,
              backgroundColor:
                f === 0 ? "rgba(255,255,255,0.04)" : alphaColor(color, 0.25 + f * 0.75),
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
    <div className="flex items-baseline gap-1.5">
      <span className="text-xl tabular-nums font-light text-surface-100 leading-none">{value}</span>
      <span className="text-xs text-surface-300 font-medium">{label}</span>
    </div>
  );
}

function isoDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function alphaColor(hex: string, alpha: number): string {
  // hex expected to be "#rrggbb"
  const h = hex.replace("#", "");
  if (h.length !== 6) return hex;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function computeCurrentStreak(byDay: Map<string, { count: number; intensity: number }>): number {
  let streak = 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const cursor = new Date(today);
  for (let i = 0; i < 365; i++) {
    const key = isoDay(cursor);
    if (byDay.has(key)) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      // Allow today to be a rest day — start counting from yesterday
      if (i === 0) {
        cursor.setDate(cursor.getDate() - 1);
        continue;
      }
      break;
    }
  }
  return streak;
}
