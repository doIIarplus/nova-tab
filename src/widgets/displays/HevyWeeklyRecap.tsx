import { useMemo } from "react";
import { Dumbbell } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import type { NormalizedRecord } from "@/core/types/common.js";
import {
  groupByWeek,
  groupByWorkout,
  weekStartIso,
  formatWeekRange,
  computeExercisePRs,
  parseLocalDate,
} from "./hevy-shared.js";
import { DeltaChip, SectionHeading } from "./health-helpers.js";
import { EmptyState } from "./EmptyState.js";

/**
 * At-a-glance weekly recap. 5 stat tiles comparing the current week to the
 * prior week (or 4-week trailing avg) *at the same point in the week*:
 * workouts, sets, reps, volume, PRs.
 *
 * Display options:
 * - `weekStartsOn` (0=Sun, 1=Mon, default 1)
 * - `compareTo` ("prev-week" | "4wk-avg" | "12wk-avg", default "prev-week"; legacy "4w-avg" accepted)
 */

interface WeekStats {
  workouts: number;
  sets: number;
  reps: number;
  volume: number;
  prs: number;
  weightUnit: string;
}

const EMPTY_STATS: WeekStats = {
  workouts: 0,
  sets: 0,
  reps: 0,
  volume: 0,
  prs: 0,
  weightUnit: "lbs",
};

export function HevyWeeklyRecap({ data, options }: WidgetRenderProps) {
  const weekStartsOn = (Number(options.weekStartsOn ?? 1) === 0 ? 0 : 1) as 0 | 1;
  const compareTo = (options.compareTo as string) || "prev-week";
  // "N-week average" baselines. The settings panel saves "4wk-avg"/"12wk-avg";
  // older configs used "4w-avg" — accept both spellings.
  const avgWeeks = Number(/^(\d+)wk?-avg$/.exec(compareTo)?.[1] ?? 0);

  const { current, baseline, weekLabel } = useMemo(() => {
    if (!data || data.rows.length === 0) {
      return { current: EMPTY_STATS, baseline: EMPTY_STATS, weekLabel: "" };
    }
    const now = new Date();
    const todayWeek = weekStartIso(now, weekStartsOn);
    // How far into the current week we are. Prior weeks are cut at the same
    // offset so Monday morning isn't "−90% vs last week" on every tile.
    const elapsedMs = now.getTime() - parseLocalDate(todayWeek)!.getTime();
    const buckets = groupByWeek(data.rows, "date", weekStartsOn);

    // PRs are all-time bests, so walk the full history once and bucket the
    // PR events by week. (Running the walk on one week's rows in isolation
    // counted every lift's first set of the week as a "PR".)
    const prsByWeek = new Map<string, Set<string>>();
    for (const pr of computeExercisePRs(data.rows).allPRs) {
      const d = parseLocalDate(pr.date);
      if (!d) continue;
      const wk = weekStartIso(d, weekStartsOn);
      const set = prsByWeek.get(wk) ?? new Set<string>();
      set.add(`${pr.exercise}|${pr.date}`); // one per lift per session
      prsByWeek.set(wk, set);
    }

    const stats = (weekKey: string, cutMs: number | null): WeekStats => {
      const start = parseLocalDate(weekKey)!.getTime();
      const within = (raw: unknown) => {
        if (cutMs == null) return true;
        const t = parseLocalDate(raw)?.getTime();
        return t != null && t - start <= cutMs;
      };
      const rows: NormalizedRecord[] = (buckets.get(weekKey) ?? []).filter((r) => within(r.date));
      if (rows.length === 0) return EMPTY_STATS;
      let volume = 0;
      let reps = 0;
      let weightUnit = "lbs";
      for (const r of rows) {
        if (typeof r.volume === "number") volume += r.volume;
        if (typeof r.reps === "number") reps += r.reps;
        if (r.weightUnits) weightUnit = String(r.weightUnits);
      }
      let prs = 0;
      for (const key of prsByWeek.get(weekKey) ?? []) {
        if (within(key.slice(key.lastIndexOf("|") + 1))) prs += 1;
      }
      return {
        workouts: groupByWorkout(rows).length,
        sets: rows.length,
        reps,
        volume,
        prs,
        weightUnit,
      };
    };

    const current = stats(todayWeek, null);
    const priorWeek = (n: number) => {
      const d = new Date(now);
      d.setDate(d.getDate() - 7 * n);
      return weekStartIso(d, weekStartsOn);
    };
    let baseline: WeekStats;
    if (avgWeeks > 0) {
      const weeks = Array.from({ length: avgWeeks }, (_, i) => stats(priorWeek(i + 1), elapsedMs));
      const n = weeks.length;
      baseline = {
        workouts: weeks.reduce((a, s) => a + s.workouts, 0) / n,
        sets: weeks.reduce((a, s) => a + s.sets, 0) / n,
        reps: weeks.reduce((a, s) => a + s.reps, 0) / n,
        volume: weeks.reduce((a, s) => a + s.volume, 0) / n,
        prs: weeks.reduce((a, s) => a + s.prs, 0) / n,
        weightUnit: current.weightUnit,
      };
    } else {
      baseline = stats(priorWeek(1), elapsedMs);
    }
    return { current, baseline, weekLabel: formatWeekRange(todayWeek) };
  }, [data, weekStartsOn, avgWeeks]);

  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={Dumbbell}
        title="No Hevy workouts"
        hint="Bind the Hevy connector (sets mode) in widget settings"
      />
    );
  }

  const unit = current.weightUnit || baseline.weightUnit;
  const tiles: { label: string; value: number; baseline: number; format: (v: number) => string }[] = [
    { label: "Workouts", value: current.workouts, baseline: baseline.workouts, format: (v) => Math.round(v).toString() },
    { label: "Sets", value: current.sets, baseline: baseline.sets, format: (v) => Math.round(v).toLocaleString() },
    { label: "Reps", value: current.reps, baseline: baseline.reps, format: (v) => Math.round(v).toLocaleString() },
    { label: `Volume (${unit})`, value: current.volume, baseline: baseline.volume, format: (v) => Math.round(v).toLocaleString() },
    { label: "PRs", value: current.prs, baseline: baseline.prs, format: (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1)) },
  ];
  const compareLabel = avgWeeks > 0 ? `vs ${avgWeeks}-wk avg to date` : "vs last wk to date";

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden @container">
      <SectionHeading meta={weekLabel}>This week</SectionHeading>
      {/* Container queries, not viewport breakpoints: the widget's width is
          what matters (sm:/lg: keyed off the browser window). */}
      <div className="grid grid-cols-2 @xs:grid-cols-3 @md:grid-cols-5 gap-2 flex-1 min-h-0 auto-rows-fr">
        {tiles.map((t) => {
          const chip =
            t.baseline > 0 ? (
              <DeltaChip current={t.value} baseline={t.baseline} percent suffix="" />
            ) : null;
          return (
            <div
              key={t.label}
              className="rounded-lg bg-surface-800/40 px-2 py-2 flex flex-col justify-center gap-1 min-h-0 min-w-0"
            >
              <span className="text-xs text-surface-300 font-medium truncate">{t.label}</span>
              <span className="text-xl font-light tabular-nums text-surface-50 leading-none truncate">
                {t.format(t.value)}
              </span>
              {chip ?? (
                <span className="text-xs text-surface-400 tabular-nums truncate">
                  vs {t.format(t.baseline)}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className="text-xs text-surface-400 flex-shrink-0">{compareLabel}</div>
    </div>
  );
}
