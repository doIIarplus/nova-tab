import { useMemo } from "react";
import { Dumbbell } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { cn } from "@/lib/cn.js";
import { groupByWorkout, weekStartIso, parseLocalDate, formatWeekRange } from "./hevy-shared.js";
import { EmptyState } from "./EmptyState.js";

/**
 * Per-split session count for the current week, with a 4-week mini-trend.
 * Auto-detects splits from distinct `workoutTitle` values.
 *
 * Display options:
 * - `weeksToTrend` (default 4)
 * - `weekStartsOn` (0=Sun, 1=Mon, default 1)
 */
export function HevySplitFrequency({ data, options }: WidgetRenderProps) {
  const weeksToTrend = Math.max(1, Number(options.weeksToTrend ?? 4) || 4);
  const weekStartsOn = (Number(options.weekStartsOn ?? 1) === 0 ? 0 : 1) as 0 | 1;

  const splits = useMemo(() => {
    if (!data || data.rows.length === 0) return [];
    const workouts = groupByWorkout(data.rows);
    // bucket each workout into ISO-week
    const weekKeys: string[] = [];
    const cursor = new Date();
    for (let i = 0; i < weeksToTrend; i++) {
      weekKeys.push(weekStartIso(cursor, weekStartsOn));
      cursor.setDate(cursor.getDate() - 7);
    }
    const todayWeek = weekKeys[0]!;
    // Map: title → Map<weekKey, count>
    const byTitle = new Map<string, Map<string, number>>();
    for (const w of workouts) {
      const d = parseLocalDate(w.date);
      if (!d) continue;
      const wk = weekStartIso(d, weekStartsOn);
      if (!weekKeys.includes(wk)) continue;
      let titleMap = byTitle.get(w.title);
      if (!titleMap) {
        titleMap = new Map();
        byTitle.set(w.title, titleMap);
      }
      titleMap.set(wk, (titleMap.get(wk) ?? 0) + 1);
    }
    return [...byTitle.entries()]
      .map(([title, weekMap]) => ({
        title,
        thisWeek: weekMap.get(todayWeek) ?? 0,
        trend: weekKeys.map((k) => ({ week: k, count: weekMap.get(k) ?? 0 })).reverse(),
      }))
      .sort(
        (a, b) =>
          b.trend.reduce((s, n) => s + n.count, 0) - a.trend.reduce((s, n) => s + n.count, 0),
      );
  }, [data, weeksToTrend, weekStartsOn]);

  if (!data || splits.length === 0) {
    return (
      <EmptyState
        icon={Dumbbell}
        title="No splits"
        hint="Bind the Hevy connector (sets mode) in widget settings"
      />
    );
  }

  const maxCount = Math.max(...splits.flatMap((s) => s.trend.map((t) => t.count)), 1);

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      <div className="flex items-center justify-between flex-shrink-0 text-xs text-surface-400 font-medium">
        <span>Split</span>
        <span className="tabular-nums">This week · last {weeksToTrend}w</span>
      </div>
      <div className="flex-1 min-h-0 overflow-auto pr-1 space-y-2">
        {splits.map((s) => (
          <div
            key={s.title}
            className={cn("flex items-center gap-2", s.thisWeek === 0 && "opacity-50")}
          >
            <div className="flex-1 min-w-0">
              <div className="text-sm text-surface-100 font-medium truncate">{s.title}</div>
              <div className="flex items-center gap-1 mt-1">
                {Array.from({ length: Math.max(s.thisWeek, 1) }).map((_, i) => (
                  <span
                    key={i}
                    className={cn(
                      "inline-block w-2 h-2 rounded-full",
                      i < s.thisWeek ? "bg-accent-500" : "bg-surface-700",
                    )}
                    aria-hidden
                  />
                ))}
                <span className="text-xs text-surface-400 tabular-nums ml-2 font-medium">
                  {s.thisWeek}
                </span>
              </div>
            </div>
            {/* Mini sparkline of last N weeks */}
            <div className="flex items-end gap-1 h-8 flex-shrink-0">
              {s.trend.map((t, i) => {
                const isCurrent = i === s.trend.length - 1;
                return (
                  <div
                    key={t.week}
                    className={cn(
                      "w-2 rounded-full",
                      isCurrent ? "bg-accent-500" : "bg-surface-600",
                    )}
                    style={{ height: `${(t.count / maxCount) * 100}%`, minHeight: 3 }}
                    title={`${isCurrent ? "This week" : formatWeekRange(t.week)}: ${t.count} session${t.count === 1 ? "" : "s"}`}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
