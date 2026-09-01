import { useMemo } from "react";
import { Dumbbell, Clock } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { groupByWorkout, formatRelative } from "./hevy-shared.js";
import { EmptyState } from "./EmptyState.js";

/**
 * Compact card showing the most recent workout: title, when, duration, total
 * volume, and the top set per exercise.
 *
 * Display options:
 * - `topSetMetric` ("e1rm" | "volume" | "weight", default "e1rm")
 */
export function HevyLastWorkout({ data, options }: WidgetRenderProps) {
  const topSetMetric = ((options.topSetMetric as string) || "e1rm") as "e1rm" | "volume" | "weight";

  const workout = useMemo(() => {
    if (!data || data.rows.length === 0) return null;
    const all = groupByWorkout(data.rows);
    if (all.length === 0) return null;
    const w = all[all.length - 1]!;
    // Per-exercise top set
    const byExercise = new Map<string, typeof w.sets>();
    for (const s of w.sets) {
      const t = String(s.exerciseTitle ?? "Exercise");
      const list = byExercise.get(t) ?? [];
      list.push(s);
      byExercise.set(t, list);
    }
    const exercises = [...byExercise.entries()].map(([title, sets]) => {
      const working = sets.filter((s) => String(s.setType ?? "normal") !== "warmup");
      let top = working[0] ?? null;
      for (const s of working) {
        const a = (s as any)[fieldFor(topSetMetric)] ?? 0;
        const b = (top as any)?.[fieldFor(topSetMetric)] ?? 0;
        if (typeof a === "number" && typeof b === "number" && a > b) top = s;
      }
      return { title, top, setCount: working.length };
    });
    let totalVol = 0;
    for (const s of w.sets) {
      if (typeof s.volume === "number") totalVol += s.volume;
    }
    return { ...w, exercises, totalVol };
  }, [data, topSetMetric]);

  if (!workout) {
    return (
      <EmptyState
        icon={Dumbbell}
        title="No workouts"
        hint="Bind the Hevy connector in widget settings"
      />
    );
  }

  const durationMin = Math.round(workout.durationSec / 60);

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      <div className="flex items-center justify-between flex-shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-base font-semibold text-surface-100">
            <Dumbbell size={16} className="text-accent-400 flex-shrink-0" />
            <span className="truncate">{workout.title}</span>
          </div>
          <div className="text-xs text-surface-400 tabular-nums mt-0.5 flex items-center gap-2">
            <span>{formatRelative(workout.date)}</span>
            {durationMin > 0 && (
              <span className="flex items-center gap-1">
                <Clock size={14} /> {durationMin} min
              </span>
            )}
          </div>
        </div>
        <div className="text-right flex-shrink-0">
          <div className="text-xl font-light tabular-nums text-surface-100 leading-none">
            {Math.round(workout.totalVol).toLocaleString()}
          </div>
          <div className="text-xs text-surface-500 mt-1">{workout.weightUnit} total</div>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-auto pr-1 space-y-1.5">
        {workout.exercises.map((ex) => {
          const top = ex.top;
          if (!top) return null;
          const w = typeof top.weight === "number" ? top.weight : null;
          const r = typeof top.reps === "number" ? top.reps : null;
          const e = typeof top.estimated1RM === "number" ? top.estimated1RM : null;
          return (
            <div key={ex.title} className="flex items-baseline justify-between gap-2 py-1 border-b border-surface-800/40 last:border-0">
              <span className="text-sm text-surface-200 truncate font-medium">{ex.title}</span>
              <span className="text-sm tabular-nums text-surface-100 flex-shrink-0">
                {w != null ? `${w} × ${r ?? "—"}` : "—"}
                {e != null && <span className="text-xs text-surface-500 ml-2">e1RM {Math.round(e)}</span>}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function fieldFor(m: "e1rm" | "volume" | "weight"): string {
  if (m === "e1rm") return "estimated1RM";
  return m;
}
