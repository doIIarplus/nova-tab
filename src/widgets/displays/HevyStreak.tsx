import { useMemo } from "react";
import { Flame } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { cn } from "@/lib/cn.js";
import {
  groupByWorkout,
  weekStartIso,
  computeWeeklyStreak,
  trailingWeekKeys,
  formatWeekRange,
  parseLocalDate,
} from "./hevy-shared.js";
import { StatTile } from "./health-helpers.js";
import { EmptyState } from "./EmptyState.js";

/**
 * Streak / consistency stats: current weekly streak (consecutive weeks
 * meeting goal), longest streak, 12-week consistency %.
 *
 * Display options:
 * - `weeklyGoal` (default 3)
 * - `weekStartsOn` (0=Sun, 1=Mon, default 1)
 */
export function HevyStreak({ data, options }: WidgetRenderProps) {
  const goal = Math.max(1, Number(options.weeklyGoal ?? 3) || 3);
  const weekStartsOn = (Number(options.weekStartsOn ?? 1) === 0 ? 0 : 1) as 0 | 1;

  const stats = useMemo(() => {
    if (!data || data.rows.length === 0) {
      return { current: 0, longest: 0, consistency: 0, last12: [] as { week: string; count: number }[] };
    }
    const workouts = groupByWorkout(data.rows);
    const perWeek = new Map<string, number>();
    for (const w of workouts) {
      const d = parseLocalDate(w.date);
      if (!d) continue;
      const wk = weekStartIso(d, weekStartsOn);
      perWeek.set(wk, (perWeek.get(wk) ?? 0) + 1);
    }
    const { current, longest } = computeWeeklyStreak(perWeek, goal, weekStartsOn);

    const last12 = trailingWeekKeys(12, weekStartsOn).map((week) => ({
      week,
      count: perWeek.get(week) ?? 0,
    }));
    // The current week is still in progress — only count it once it's hit,
    // otherwise every Monday shows the hit rate dropping.
    const thisWeek = last12[last12.length - 1]!;
    const thisWeekHit = thisWeek.count >= goal;
    const considered = thisWeekHit ? last12 : last12.slice(0, -1);
    const met = considered.filter((w) => w.count >= goal).length;
    const consistency = considered.length > 0 ? Math.round((met / considered.length) * 100) : 0;
    return { current, longest, consistency, last12 };
  }, [data, goal, weekStartsOn]);

  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={Flame}
        title="No streak data"
        hint="Bind the Hevy connector (sets mode) in widget settings"
      />
    );
  }

  const maxBar = Math.max(...stats.last12.map((w) => w.count), goal);
  const goalPct = (goal / maxBar) * 100;

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      <div className="grid grid-cols-3 gap-2 flex-shrink-0">
        <StatTile
          icon={<Flame size={14} className="text-warning-default" aria-hidden />}
          label="Current"
          value={stats.current}
          unit={stats.current === 1 ? "wk" : "wks"}
        />
        <StatTile label="Longest" value={stats.longest} unit={stats.longest === 1 ? "wk" : "wks"} />
        <StatTile label="12w hit rate" value={`${stats.consistency}%`} />
      </div>
      <div className="flex-1 min-h-0 flex flex-col gap-1">
        <div className="flex items-center justify-between text-xs text-surface-400 font-medium">
          <span>Last 12 weeks</span>
          <span className="tabular-nums">Goal {goal}/wk</span>
        </div>
        {/* Percent heights need a definite-height box: each column is a
            full-height relative track with an absolutely-positioned bar.
            (The old `items-end` row collapsed every bar to its 3px min.) */}
        <div className="relative flex gap-1 flex-1 min-h-[40px]">
          <div
            className="absolute inset-x-0 border-t border-dashed border-surface-500/60 pointer-events-none"
            style={{ bottom: `${goalPct}%` }}
            aria-hidden
          />
          {stats.last12.map(({ week, count }, i) => {
            const isCurrent = i === stats.last12.length - 1;
            const label = `${isCurrent ? "This week" : formatWeekRange(week)}: ${count} workout${count === 1 ? "" : "s"}`;
            return (
              <div key={week} className="relative flex-1 min-w-0 h-full" title={label} role="img" aria-label={label}>
                <div
                  className={cn(
                    "absolute inset-x-0 bottom-0 rounded-t-md",
                    count >= goal
                      ? "bg-success-default"
                      : count > 0
                        ? "bg-accent-500/50"
                        : "bg-surface-700",
                    isCurrent && count < goal && "ring-1 ring-inset ring-accent-500/60",
                  )}
                  style={{ height: `max(3px, ${(count / maxBar) * 100}%)` }}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
