import { useMemo } from "react";
import { Flame } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { cn } from "@/lib/cn.js";
import {
  groupByWorkout,
  weekStartIso,
  computeWeeklyStreak,
} from "./hevy-shared.js";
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
      return { current: 0, longest: 0, consistency: 0, last12: [] as number[] };
    }
    const workouts = groupByWorkout(data.rows);
    const perWeek = new Map<string, number>();
    for (const w of workouts) {
      const wk = weekStartIso(new Date(w.date), weekStartsOn);
      perWeek.set(wk, (perWeek.get(wk) ?? 0) + 1);
    }
    const { current, longest } = computeWeeklyStreak(perWeek, goal);

    const last12: number[] = [];
    const cursor = new Date();
    for (let i = 0; i < 12; i++) {
      const k = weekStartIso(cursor, weekStartsOn);
      last12.unshift(perWeek.get(k) ?? 0);
      cursor.setDate(cursor.getDate() - 7);
    }
    const met = last12.filter((c) => c >= goal).length;
    const consistency = Math.round((met / 12) * 100);
    return { current, longest, consistency, last12 };
  }, [data, goal, weekStartsOn]);

  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={Flame}
        title="No streak data"
        hint="Bind the Hevy connector in widget settings"
      />
    );
  }

  const maxBar = Math.max(...stats.last12, goal);

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      <div className="grid grid-cols-3 gap-2 flex-shrink-0">
        <Stat icon={<Flame size={14} className="text-orange-400" />} value={stats.current} label="Current" suffix="wks" />
        <Stat value={stats.longest} label="Longest" suffix="wks" />
        <Stat value={`${stats.consistency}%`} label="12w hit rate" />
      </div>
      <div className="flex-1 min-h-0 flex flex-col gap-1">
        <div className="flex items-center justify-between text-xs text-surface-400 font-medium">
          <span>Last 12 weeks</span>
          <span>goal: {goal}/wk</span>
        </div>
        <div className="flex items-end gap-1 flex-1 min-h-0">
          {stats.last12.map((c, i) => (
            <div key={i} className="flex-1 flex flex-col items-center gap-1 min-w-0">
              <div
                className={cn(
                  "w-full rounded-sm",
                  c >= goal ? "bg-emerald-500" : c > 0 ? "bg-accent-500/50" : "bg-surface-700",
                )}
                style={{ height: `${(c / maxBar) * 100}%`, minHeight: 3 }}
                title={`Week ${i + 1}: ${c} workout${c === 1 ? "" : "s"}`}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Stat({
  value,
  label,
  suffix,
  icon,
}: {
  value: string | number;
  label: string;
  suffix?: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="rounded-md bg-surface-800/40 px-2 py-2 flex flex-col">
      <div className="flex items-baseline gap-1.5">
        {icon}
        <span className="text-xl font-light tabular-nums text-surface-100 leading-none">{value}</span>
        {suffix && <span className="text-xs text-surface-500">{suffix}</span>}
      </div>
      <span className="text-xs text-surface-400 mt-1 font-medium">{label}</span>
    </div>
  );
}
