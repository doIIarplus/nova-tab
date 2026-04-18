import { useMemo, useState, useEffect } from "react";
import { ChevronLeft, ChevronRight, Dumbbell, Trophy } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { cn } from "@/lib/cn.js";
import { formatDurationShort } from "./health-helpers.js";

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

        // PR detection — compare top set e1rm vs prior best (strictly greater)
        const prev = exerciseBestE1rm.get(ex.title);
        if (top?.e1rm != null && (prev == null || top.e1rm > prev)) {
          top.isPR = true;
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
      <div className="h-full flex items-center justify-center text-surface-500 text-base text-center px-2">
        No Hevy workouts — bind Hevy connector (sets mode)
      </div>
    );
  }

  const idx = workouts.findIndex((w) => w.id === selectedId);
  const safeIdx = idx >= 0 ? idx : workouts.length - 1;
  const current = workouts[safeIdx]!;
  const canPrev = safeIdx > 0;
  const canNext = safeIdx < workouts.length - 1;

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      {/* Header with navigation */}
      <div className="flex items-center justify-between flex-shrink-0">
        <button
          type="button"
          onClick={() => canPrev && setSelectedId(workouts[safeIdx - 1]!.id)}
          disabled={!canPrev}
          className="p-1.5 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronLeft size={20} />
        </button>
        <div className="flex flex-col items-center min-w-0 px-1">
          <div className="flex items-center gap-2 text-base text-surface-100 font-semibold truncate">
            <Dumbbell size={16} className="text-accent-400 flex-shrink-0" />
            <span className="truncate">{current.title}</span>
          </div>
          <div className="text-xs text-surface-400 tabular-nums mt-0.5">
            {formatDate(current.date)}
            {current.durationSec > 0 && ` · ${formatDurationShort(current.durationSec)}`}
          </div>
        </div>
        <button
          type="button"
          onClick={() => canNext && setSelectedId(workouts[safeIdx + 1]!.id)}
          disabled={!canNext}
          className="p-1.5 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronRight size={20} />
        </button>
      </div>

      {/* Summary: volume, sets, reps, exercises (4-up). */}
      <div className="grid grid-cols-4 gap-2 flex-shrink-0">
        <SummaryCell
          value={Math.round(current.totalVolume).toLocaleString()}
          unit={current.weightUnit}
          label="Volume"
        />
        <SummaryCell value={current.totalSets} label="Sets" />
        <SummaryCell value={current.totalReps} label="Reps" />
        <SummaryCell value={current.exercises.length} label="Exercises" />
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
          return (
            <div key={ex.title}>
              <div className="flex items-center justify-between mb-1 gap-2">
                <div className="text-sm font-semibold text-surface-200 truncate flex items-center gap-1.5">
                  {hasPR && (
                    <Trophy
                      size={14}
                      className="text-amber-400 fill-amber-400 flex-shrink-0"
                    />
                  )}
                  <span className="truncate">{ex.title}</span>
                </div>
                {(volDelta != null || e1rmDelta != null) && (
                  <div className="flex items-center gap-2 text-xs tabular-nums flex-shrink-0">
                    {volPct != null && (
                      <span
                        className={cn(
                          "font-medium",
                          volDelta! > 0
                            ? "text-emerald-400"
                            : volDelta! < 0
                              ? "text-orange-400"
                              : "text-surface-400",
                        )}
                      >
                        Vol {volDelta! >= 0 ? "+" : "−"}
                        {Math.abs(Math.round(volPct))}%
                      </span>
                    )}
                    {e1rmDelta != null && Math.abs(e1rmDelta) >= 1 && (
                      <span
                        className={cn(
                          "font-medium",
                          e1rmDelta > 0 ? "text-emerald-400" : "text-orange-400",
                        )}
                      >
                        1RM {e1rmDelta > 0 ? "+" : "−"}
                        {Math.round(Math.abs(e1rmDelta))}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-0.5">
                {ex.sets.map((s) => {
                  const tone = setTypeTone(s.setType);
                  return (
                    <div
                      key={s.setIndex}
                      className={cn(
                        "flex items-center justify-between text-sm tabular-nums px-2 py-1 rounded",
                        s.isPR ? "bg-amber-900/20 ring-1 ring-amber-500/30" : tone.row,
                      )}
                    >
                      <span className={cn("w-6 text-right font-medium", s.isPR ? "text-amber-300" : tone.label)}>
                        {s.setIndex + 1}
                      </span>
                      <span className={cn("flex-1 text-center text-xs", s.isPR ? "text-amber-300" : tone.label)}>
                        {s.isPR
                          ? "PR"
                          : s.setType !== "normal" && s.setType !== "failure"
                            ? s.setType
                            : ""}
                      </span>
                      <span className={cn("flex-1 text-right font-medium", s.isPR ? "text-amber-100" : "text-surface-100")}>
                        {s.weight != null ? `${s.weight} ${current.weightUnit}` : "—"}
                      </span>
                      <span className={cn("flex-1 text-right font-medium", s.isPR ? "text-amber-100" : "text-surface-100")}>
                        × {s.reps ?? "—"}
                      </span>
                      {s.rpe != null && (
                        <span className="w-10 text-right text-surface-400">
                          @{s.rpe}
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

/** Compact summary cell used in the 4-up top row. */
function SummaryCell({
  value,
  unit,
  label,
}: {
  value: string | number;
  unit?: string;
  label: string;
}) {
  return (
    <div className="flex flex-col items-center rounded-md bg-surface-800/40 py-1.5 px-1">
      <span className="text-lg tabular-nums font-light text-surface-100 leading-none">
        {value}
        {unit && <span className="text-xs text-surface-500 ml-1">{unit}</span>}
      </span>
      <span className="text-xs text-surface-300 mt-1 font-medium">{label}</span>
    </div>
  );
}

function setTypeTone(type: string): { row: string; label: string } {
  switch (type) {
    case "warmup":
      return { row: "bg-surface-800/30", label: "text-surface-500" };
    case "failure":
      return { row: "bg-red-900/20", label: "text-red-400" };
    case "dropset":
      return { row: "bg-amber-900/20", label: "text-amber-400" };
    default:
      return { row: "hover:bg-surface-800/40", label: "text-surface-500" };
  }
}

function formatDate(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}
