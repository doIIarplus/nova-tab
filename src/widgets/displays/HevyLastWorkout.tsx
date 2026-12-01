import { useMemo } from "react";
import { Dumbbell, Trophy } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import type { NormalizedRecord } from "@/core/types/common.js";
import { groupByWorkout, formatRelative, formatDate, computeExercisePRs } from "./hevy-shared.js";
import { EmptyState } from "./EmptyState.js";

/**
 * Compact card showing the most recent workout: title, when, total volume,
 * and the top set per exercise (with a trophy when that session set a 1RM PR).
 *
 * Display options:
 * - `topSetMetric` ("e1rm" | "volume" | "weight", default "e1rm")
 */
export function HevyLastWorkout({ data, options }: WidgetRenderProps) {
  const topSetMetric = ((options.topSetMetric as string) || "e1rm") as "e1rm" | "volume" | "weight";
  const field = fieldFor(topSetMetric);

  const workout = useMemo(() => {
    if (!data || data.rows.length === 0) return null;
    const all = groupByWorkout(data.rows);
    if (all.length === 0) return null;
    const w = all[all.length - 1]!;
    // Per-exercise top set
    const byExercise = new Map<string, NormalizedRecord[]>();
    for (const s of w.sets) {
      const t = String(s.exerciseTitle ?? "Exercise");
      const list = byExercise.get(t) ?? [];
      list.push(s);
      byExercise.set(t, list);
    }
    // Exercises that hit a new all-time est-1RM in this workout.
    const prExercises = new Set(
      computeExercisePRs(data.rows)
        .allPRs.filter((p) => p.type === "1rm" && p.date === w.date)
        .map((p) => p.exercise),
    );
    const exercises = [...byExercise.entries()].map(([title, sets]) => {
      const working = sets.filter((s) => String(s.setType ?? "normal") !== "warmup");
      let top: NormalizedRecord | null = working[0] ?? null;
      for (const s of working) {
        const a = s[field];
        const b = top?.[field];
        if (typeof a === "number" && (typeof b !== "number" || a > b)) top = s;
      }
      return { title, top, setCount: working.length, isPR: prExercises.has(title) };
    });
    let totalVol = 0;
    let workingSets = 0;
    for (const s of w.sets) {
      if (typeof s.volume === "number") totalVol += s.volume;
      if (String(s.setType ?? "normal") !== "warmup") workingSets += 1;
    }
    return { ...w, exercises, totalVol, workingSets };
  }, [data, field]);

  if (!workout) {
    return (
      <EmptyState
        icon={Dumbbell}
        title="No workouts"
        hint="Bind the Hevy connector (sets mode) in widget settings"
      />
    );
  }

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      <div className="flex items-start justify-between gap-3 flex-shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-surface-100">
            <Dumbbell size={16} className="text-accent-400 flex-shrink-0" />
            <span className="truncate">{workout.title}</span>
          </div>
          {/* Set rows carry no workout end time, so no duration here — the old
              "N min" was the sum of timed sets (a plank), not the session. */}
          <div
            className="text-xs text-surface-400 tabular-nums mt-0.5 truncate"
            title={formatDate(workout.date)}
          >
            {formatRelative(workout.date)} · {workout.exercises.length} exercise
            {workout.exercises.length === 1 ? "" : "s"} · {workout.workingSets} set
            {workout.workingSets === 1 ? "" : "s"}
          </div>
        </div>
        <div className="text-right flex-shrink-0">
          <div className="text-2xl font-light tracking-tight tabular-nums text-surface-50 leading-none">
            {Math.round(workout.totalVol).toLocaleString()}
          </div>
          <div className="text-xs text-surface-400 mt-1">{workout.weightUnit} total</div>
        </div>
      </div>
      <ul className="flex-1 min-h-0 overflow-auto pr-1">
        {workout.exercises.map((ex) => {
          const top = ex.top;
          if (!top) return null;
          const w = typeof top.weight === "number" ? top.weight : null;
          const r = typeof top.reps === "number" ? top.reps : null;
          const e = typeof top.estimated1RM === "number" ? top.estimated1RM : null;
          return (
            <li
              key={ex.title}
              className="flex items-baseline justify-between gap-2 py-1.5 border-b border-surface-800/40 last:border-0"
            >
              <span className="text-sm text-surface-200 truncate font-medium flex items-center gap-1.5 min-w-0">
                {ex.isPR && (
                  <Trophy
                    size={12}
                    className="text-amber-400 fill-amber-400 flex-shrink-0"
                    aria-label="New 1RM PR"
                  />
                )}
                <span className="truncate">{ex.title}</span>
              </span>
              <span className="text-sm tabular-nums text-surface-100 flex-shrink-0">
                {w != null ? `${w} ${workout.weightUnit} × ${r ?? "—"}` : r != null ? `${r} reps` : "—"}
                {e != null && (
                  <span className="text-xs text-surface-400 ml-2">e1RM {Math.round(e)}</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function fieldFor(m: "e1rm" | "volume" | "weight"): string {
  if (m === "e1rm") return "estimated1RM";
  return m;
}
