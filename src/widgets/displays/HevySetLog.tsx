import { useMemo, useState, useEffect } from "react";
import { Dumbbell, Trophy, TrendingUp, TrendingDown } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { cn } from "@/lib/cn.js";
import { DateNavHeader, StatTile } from "./health-helpers.js";
import { setTypeTone, formatDate, formatRelative } from "./hevy-shared.js";
import { EmptyState } from "./EmptyState.js";

/**
 * Nested set-log view for Hevy workouts. Expects rows from the Hevy connector
 * in "sets" mode: one row per set with workoutId, exerciseTitle, setIndex,
 * setType, weight, reps, rpe. Groups rows into workout → exercise → set and
 * lets the user navigate between workouts with prev/next.
 *
 * Set-type visual cues:
 * - warmup  → muted gray
 * - normal  → default
 * - failure → red accent
 * - dropset → amber accent
 */

interface SetRow {
  setIndex: number;
  setType: string;
  weight: number | null;
  reps: number | null;
  rpe: number | null;
  volume: number | null;
  e1rm: number | null;
  /** True if this set is the best est-1RM this exercise has ever hit in the
   *  dataset — gets a little trophy in the UI. */
  isPR?: boolean;
}

interface ExerciseGroup {
  title: string;
  sets: SetRow[];
  topSet: SetRow | null;
  /** Prior-session stats for "vs last time" comparison row. */
  prevTopE1rm: number | null;
  prevTotalVolume: number | null;
}

interface WorkoutGroup {
  id: string;
  title: string;
  date: string;
  exercises: ExerciseGroup[];
  totalVolume: number;
  totalSets: number;
  totalReps: number;
  weightUnit: string;
  durationSec: number;
}

export function HevySetLog({ data }: WidgetRenderProps) {
  const workouts = useMemo<WorkoutGroup[]>(() => {
    if (!data || data.rows.length === 0) return [];
    const byId = new Map<string, WorkoutGroup>();
    for (const row of data.rows) {
      const id = String(row.workoutId ?? "");
      if (!id) continue;
      let w = byId.get(id);
      if (!w) {
        w = {
          id,
          title: String(row.workoutTitle ?? "Workout"),
          date: String(row.date ?? ""),
          exercises: [],
          totalVolume: 0,
          totalSets: 0,
          totalReps: 0,
          weightUnit: String(row.weightUnits ?? "lbs"),
          durationSec: 0,
        };
        byId.set(id, w);
      }
      const exTitle = String(row.exerciseTitle ?? "Exercise");
      let ex = w.exercises.find((e) => e.title === exTitle);
      if (!ex) {
        ex = {
          title: exTitle,
          sets: [],
          topSet: null,
          prevTopE1rm: null,
          prevTotalVolume: null,
        };
        w.exercises.push(ex);
      }
      const weight = typeof row.weight === "number" ? row.weight : null;
      const reps = typeof row.reps === "number" ? row.reps : null;
      const volume = typeof row.volume === "number" ? row.volume : null;
      const e1rm = typeof row.estimated1RM === "number" ? row.estimated1RM : null;
      ex.sets.push({
        setIndex: Number(row.setIndex ?? 0),
        setType: String(row.setType ?? "normal"),
        weight,
        reps,
        rpe: typeof row.rpe === "number" ? row.rpe : null,
        volume,
        e1rm,
      });
      w.totalSets += 1;
      w.totalVolume += volume ?? 0;
      w.totalReps += reps ?? 0;
      w.durationSec += typeof row.durationSeconds === "number" ? row.durationSeconds : 0;
    }
    const list = [...byId.values()];
    list.sort((a, b) => a.date.localeCompare(b.date));

    // Walk chronologically, tracking each exercise's running best e1rm. Mark
    // PRs inline and record prior-session volume/top-set for comparison.
    const exerciseBestE1rm = new Map<string, number>();
    const exerciseLastVolume = new Map<string, { volume: number; topE1rm: number | null }>();
    for (const w of list) {
      for (const ex of w.exercises) {
        ex.sets.sort((a, b) => a.setIndex - b.setIndex);

        // Top set by e1rm (working sets only)
        let top: SetRow | null = null;
        let workingVolume = 0;
        for (const s of ex.sets) {
          if (s.setType === "warmup") continue;
          if (s.e1rm != null && (top == null || s.e1rm > (top.e1rm ?? 0))) top = s;
          workingVolume += s.volume ?? 0;
        }
        ex.topSet = top;

        // PR detection — compare top set e1rm vs prior best (strictly
        // greater). The first time a lift appears is a baseline, not a PR —
        // otherwise every exercise in your first logged workout got a trophy.
        const prev = exerciseBestE1rm.get(ex.title);
        if (top?.e1rm != null && (prev == null || top.e1rm > prev)) {
          if (prev != null) top.isPR = true;
          exerciseBestE1rm.set(ex.title, top.e1rm);
        }

        // Prior-session stats (the session before this one)
        const lastSession = exerciseLastVolume.get(ex.title);
        if (lastSession) {
          ex.prevTotalVolume = lastSession.volume;
          ex.prevTopE1rm = lastSession.topE1rm;
        }
        exerciseLastVolume.set(ex.title, {
          volume: workingVolume,
          topE1rm: top?.e1rm ?? null,
        });
      }
    }

    return list;
  }, [data]);

  const [selectedId, setSelectedId] = useState<string>("");

  useEffect(() => {
    if (workouts.length > 0 && !workouts.some((w) => w.id === selectedId)) {
      setSelectedId(workouts[workouts.length - 1]!.id);
    }
  }, [workouts, selectedId]);

  if (!data || workouts.length === 0) {
    return (
      <EmptyState
        icon={Dumbbell}
        title="No Hevy workouts"
        hint="Bind the Hevy connector (sets mode) in widget settings"
      />
    );
  }

  const idx = workouts.findIndex((w) => w.id === selectedId);
  const safeIdx = idx >= 0 ? idx : workouts.length - 1;
  const current = workouts[safeIdx]!;
  const canPrev = safeIdx > 0;
  const canNext = safeIdx < workouts.length - 1;

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      {/* Header with navigation — same component as every other
          day/workout-stepping health widget. (No duration: set rows don't
          carry the session length; the old figure summed timed sets.) */}
      <DateNavHeader
        icon={<Dumbbell size={16} className="text-accent-400" />}
        label={current.title}
        sub={`${formatDate(current.date)} · ${formatRelative(current.date)}`}
        prevLabel="Previous workout"
        nextLabel="Next workout"
        canPrev={canPrev}
        canNext={canNext}
        onPrev={() => setSelectedId(workouts[safeIdx - 1]!.id)}
        onNext={() => setSelectedId(workouts[safeIdx + 1]!.id)}
      />

      {/* Summary: volume, sets, reps, exercises (4-up). */}
      <div className="grid grid-cols-4 gap-2 flex-shrink-0">
        <StatTile
          value={Math.round(current.totalVolume).toLocaleString()}
          unit={current.weightUnit}
          label="Volume"
        />
        <StatTile value={current.totalSets} label="Sets" />
        <StatTile value={current.totalReps.toLocaleString()} label="Reps" />
        <StatTile value={current.exercises.length} label="Exercises" />
      </div>

      {/* Exercise list */}
      <div className="flex-1 min-h-0 overflow-auto pr-1 space-y-3">
        {current.exercises.map((ex) => {
          const hasPR = ex.sets.some((s) => s.isPR);
          const currentVolume = ex.sets
            .filter((s) => s.setType !== "warmup")
            .reduce((a, s) => a + (s.volume ?? 0), 0);
          const volDelta =
            ex.prevTotalVolume != null ? currentVolume - ex.prevTotalVolume : null;
          const volPct =
            volDelta != null && ex.prevTotalVolume
              ? (volDelta / ex.prevTotalVolume) * 100
              : null;
          const e1rmDelta =
            ex.topSet?.e1rm != null && ex.prevTopE1rm != null
              ? ex.topSet.e1rm - ex.prevTopE1rm
              : null;
          // Keep the RPE column if ANY set has one, so rows stay aligned.
          const showRpe = ex.sets.some((s) => s.rpe != null);
          return (
            <div key={ex.title}>
              <div className="flex items-center justify-between mb-1 gap-2">
                <div className="text-sm font-semibold text-surface-200 truncate flex items-center gap-1.5">
                  {hasPR && (
                    <Trophy
                      size={14}
                      className="text-amber-400 fill-amber-400 flex-shrink-0"
                      aria-label="New 1RM PR"
                    />
                  )}
                  <span className="truncate">{ex.title}</span>
                </div>
                {(volPct != null || e1rmDelta != null) && (
                  <div
                    className="flex items-center gap-2 text-xs tabular-nums flex-shrink-0"
                    title="Change vs the previous session of this exercise"
                  >
                    {volPct != null && Math.round(volPct) !== 0 && (
                      <DeltaText label="Vol" value={volPct} suffix="%" />
                    )}
                    {e1rmDelta != null && Math.abs(e1rmDelta) >= 1 && (
                      <DeltaText label="1RM" value={e1rmDelta} />
                    )}
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-0.5">
                {ex.sets.map((s, i) => {
                  const tone = setTypeTone(s.setType);
                  const typeLabel = SET_TYPE_LABELS[s.setType] ?? s.setType;
                  return (
                    <div
                      key={`${s.setIndex}-${i}`}
                      className={cn(
                        "flex items-center justify-between gap-2 text-sm tabular-nums px-2 py-1 rounded-md",
                        s.isPR ? "bg-warning-muted ring-1 ring-warning-subtle" : tone.row,
                      )}
                    >
                      <span className={cn("w-6 text-right font-medium", s.isPR ? "text-warning-strong" : tone.label)}>
                        {s.setIndex + 1}
                      </span>
                      <span className={cn("flex-1 text-center text-xs font-medium", s.isPR ? "text-warning-strong" : tone.label)}>
                        {s.isPR ? "PR" : s.setType !== "normal" ? typeLabel : ""}
                      </span>
                      <span className="flex-1 text-right font-medium text-surface-100 whitespace-nowrap">
                        {s.weight != null ? `${s.weight} ${current.weightUnit}` : "—"}
                      </span>
                      <span className="w-12 text-right font-medium text-surface-100 whitespace-nowrap">
                        × {s.reps ?? "—"}
                      </span>
                      {showRpe && (
                        <span className="w-10 text-right text-surface-400">
                          {s.rpe != null ? `@${s.rpe}` : ""}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const SET_TYPE_LABELS: Record<string, string> = {
  warmup: "Warm-up",
  dropset: "Drop",
  failure: "Failure",
};

/** "Vol ↑ +12%" — arrow + sign, never color alone (STYLE_GUIDE §2.6). */
function DeltaText({ label, value, suffix = "" }: { label: string; value: number; suffix?: string }) {
  const up = value > 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 font-medium",
        up ? "text-success-default" : "text-danger-default",
      )}
    >
      {label}
      <Icon size={12} aria-hidden className="ml-0.5" />
      {up ? "+" : "−"}
      {Math.round(Math.abs(value))}
      {suffix}
    </span>
  );
}

