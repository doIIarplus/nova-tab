import { useMemo } from "react";
import { TrendingUp, TrendingDown, Minus, Dumbbell } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { cn } from "@/lib/cn.js";
import {
  groupByWeek,
  groupByWorkout,
  weekStartIso,
  formatWeekRange,
  computeExercisePRs,
} from "./hevy-shared.js";
import { EmptyState } from "./EmptyState.js";

/**
 * At-a-glance weekly recap. 5 stat tiles comparing the current ISO week to
 * the prior week (or 4-week trailing avg): workouts, sets, volume, time, PRs.
 *
 * Display options:
 * - `weekStartsOn` (0=Sun, 1=Mon, default 1)
 * - `compareTo` ("prev-week" | "4w-avg", default "prev-week")
 */

interface WeekStats {
  workouts: number;
  sets: number;
  volume: number;
  durationMin: number;
  prs: number;
  weightUnit: string;
}

const EMPTY_STATS: WeekStats = {
  workouts: 0,
  sets: 0,
  volume: 0,
  durationMin: 0,
  prs: 0,
  weightUnit: "lbs",
};

export function HevyWeeklyRecap({ data, options }: WidgetRenderProps) {
  const weekStartsOn = (Number(options.weekStartsOn ?? 1) === 0 ? 0 : 1) as 0 | 1;
  const compareTo = (options.compareTo as string) || "prev-week";

  const { current, baseline, weekLabel } = useMemo(() => {
    if (!data || data.rows.length === 0) {
      return { current: EMPTY_STATS, baseline: EMPTY_STATS, weekLabel: "" };
    }
    const todayWeek = weekStartIso(new Date(), weekStartsOn);
    const buckets = groupByWeek(data.rows, "date", weekStartsOn);
    const stats = (weekKey: string): WeekStats => {
      const rows = buckets.get(weekKey) ?? [];
      if (rows.length === 0) return EMPTY_STATS;
      const workouts = groupByWorkout(rows);
      const sets = rows.length;
      let volume = 0;
      let weightUnit = "lbs";
      for (const r of rows) {
        if (typeof r.volume === "number") volume += r.volume;
        if (r.weightUnits) weightUnit = String(r.weightUnits);
      }
      const durationMin = workouts.reduce((a, w) => a + Math.round(w.durationSec / 60), 0);
      // PRs hit during this week (count of new all-time bests in this window)
      const { allPRs } = computeExercisePRs(rows);
      const prs = allPRs.length;
      return { workouts: workouts.length, sets, volume, durationMin, prs, weightUnit };
    };

    const current = stats(todayWeek);
    let baseline: WeekStats;
    if (compareTo === "4w-avg") {
      const sums: WeekStats = { ...EMPTY_STATS };
      let n = 0;
      const cursor = new Date();
      cursor.setDate(cursor.getDate() - 7);
      for (let i = 0; i < 4; i++) {
        const k = weekStartIso(cursor, weekStartsOn);
        const s = stats(k);
        sums.workouts += s.workouts;
        sums.sets += s.sets;
        sums.volume += s.volume;
        sums.durationMin += s.durationMin;
        sums.prs += s.prs;
        sums.weightUnit = s.weightUnit;
        n += 1;
        cursor.setDate(cursor.getDate() - 7);
      }
      baseline = n > 0 ? {
        workouts: sums.workouts / n,
        sets: sums.sets / n,
        volume: sums.volume / n,
        durationMin: sums.durationMin / n,
        prs: sums.prs / n,
        weightUnit: sums.weightUnit,
      } : EMPTY_STATS;
    } else {
      const prev = new Date();
      prev.setDate(prev.getDate() - 7);
      baseline = stats(weekStartIso(prev, weekStartsOn));
    }
    return { current, baseline, weekLabel: formatWeekRange(todayWeek) };
  }, [data, weekStartsOn, compareTo]);

  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={Dumbbell}
        title="No Hevy workouts"
        hint="Bind the Hevy connector in widget settings"
      />
    );
  }

  const tiles: { label: string; value: number; baseline: number; format: (v: number) => string }[] = [
    { label: "Workouts", value: current.workouts, baseline: baseline.workouts, format: (v) => Math.round(v).toString() },
    { label: "Sets", value: current.sets, baseline: baseline.sets, format: (v) => Math.round(v).toString() },
    { label: `Volume (${current.weightUnit})`, value: current.volume, baseline: baseline.volume, format: (v) => Math.round(v).toLocaleString() },
    { label: "Time (min)", value: current.durationMin, baseline: baseline.durationMin, format: (v) => Math.round(v).toString() },
    { label: "PRs", value: current.prs, baseline: baseline.prs, format: (v) => Math.round(v).toString() },
  ];

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      <div className="flex items-baseline justify-between flex-shrink-0">
        <span className="text-sm font-semibold text-surface-100">This Week</span>
        <span className="text-xs text-surface-400 tabular-nums">{weekLabel}</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 flex-1 min-h-0">
        {tiles.map((t) => {
          const delta = t.value - t.baseline;
          const pct = t.baseline > 0 ? (delta / t.baseline) * 100 : null;
          return (
            <div key={t.label} className="rounded-md bg-surface-800/40 px-2 py-2 flex flex-col justify-center min-h-0">
              <span className="text-xs text-surface-400 font-medium truncate">{t.label}</span>
              <span className="text-xl font-light tabular-nums text-surface-100 leading-tight mt-1">{t.format(t.value)}</span>
              {pct != null && Math.abs(delta) >= (t.label === "PRs" ? 1 : 0.5) && (
                <span className={cn(
                  "text-xs tabular-nums mt-1 flex items-center gap-1 font-medium",
                  delta > 0 ? "text-emerald-400" : delta < 0 ? "text-orange-400" : "text-surface-400",
                )}>
                  {delta > 0 ? <TrendingUp size={14} /> : delta < 0 ? <TrendingDown size={14} /> : <Minus size={14} />}
                  {delta > 0 ? "+" : ""}{Math.round(pct)}%
                </span>
              )}
              {(pct == null || Math.abs(delta) < (t.label === "PRs" ? 1 : 0.5)) && (
                <span className="text-xs text-surface-500 mt-1 tabular-nums font-medium">vs {t.format(t.baseline)}</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
