import { useMemo, useState } from "react";
import { AlertTriangle, ChevronRight } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { computeExercisePRs, formatShort, groupByExercise } from "./hevy-shared.js";
import { ExerciseDetailModal } from "./HevyExerciseDetail.js";

/**
 * Lists exercises whose est-1RM hasn't improved in ≥ N weeks AND have ≥ M
 * sessions in the window. Surfaces stagnation candidates.
 *
 * Display options:
 * - `staleWeeks` (default 6)
 * - `minSessions` (default 3)
 * - `windowDays` (default 120)
 */
export function HevyPlateauFlags({ data, options }: WidgetRenderProps) {
  const staleWeeks = Math.max(1, Number(options.staleWeeks ?? 6) || 6);
  const minSessions = Math.max(1, Number(options.minSessions ?? 3) || 3);
  const windowDays = Math.max(7, Number(options.windowDays ?? 120) || 120);

  const [selected, setSelected] = useState<string | null>(null);

  const flags = useMemo(() => {
    if (!data || data.rows.length === 0) return [];
    const cutoff = Date.now() - windowDays * 86400000;
    const inWindow = data.rows.filter((r) => {
      const t = new Date(String(r.date ?? "")).getTime();
      return !isNaN(t) && t >= cutoff;
    });
    const grouped = groupByExercise(inWindow);
    const { byExercise } = computeExercisePRs(inWindow);
    const out: { exercise: string; current: number; weeksSincePR: number; lastPRDate: string; sessions: number; unit: string }[] = [];
    for (const [exercise, exRows] of grouped) {
      const summary = byExercise.get(exercise);
      if (!summary?.current || summary.sessions < minSessions) continue;
      const last1RMpr = [...summary.prs].reverse().find((p) => p.type === "1rm");
      if (!last1RMpr) continue;
      const ageMs = Date.now() - new Date(last1RMpr.date).getTime();
      const weeksSince = Math.floor(ageMs / (7 * 86400000));
      if (weeksSince < staleWeeks) continue;
      out.push({
        exercise,
        current: Math.round(summary.current.best1RM),
        weeksSincePR: weeksSince,
        lastPRDate: last1RMpr.date,
        sessions: summary.sessions,
        unit: summary.unit,
      });
      // Suppress: the variable `exRows` is intentionally referenced via grouped iteration.
      void exRows;
    }
    return out.sort((a, b) => b.weeksSincePR - a.weeksSincePR);
  }, [data, staleWeeks, minSessions, windowDays]);

  if (!data || flags.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-base text-center px-2">
        No plateaus — keep cooking
      </div>
    );
  }

  return (
    <>
      <div className="h-full flex flex-col gap-2 overflow-hidden">
        <div className="flex items-center justify-between flex-shrink-0">
          <span className="text-sm font-semibold text-surface-100 flex items-center gap-1.5">
            <AlertTriangle size={14} className="text-amber-400" />
            Plateaus
          </span>
          <span className="text-xs text-surface-400">≥ {staleWeeks}w no PR</span>
        </div>
        <ul className="flex-1 min-h-0 overflow-auto pr-1 space-y-1">
          {flags.map((f) => (
            <li
              key={f.exercise}
              onClick={() => setSelected(f.exercise)}
              className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-surface-800/60 cursor-pointer border-b border-surface-800/40 last:border-0"
            >
              <div className="min-w-0 flex-1">
                <div className="text-sm text-surface-100 font-medium truncate">{f.exercise}</div>
                <div className="text-xs text-surface-400 tabular-nums">
                  Last PR: {formatShort(f.lastPRDate)} · {f.sessions} session{f.sessions === 1 ? "" : "s"}
                </div>
              </div>
              <div className="text-right flex-shrink-0">
                <div className="text-sm tabular-nums text-surface-100 font-medium">
                  {f.current}<span className="text-xs text-surface-500 ml-1 font-normal">{f.unit}</span>
                </div>
                <div className="text-xs text-amber-400 tabular-nums mt-0.5 font-medium">{f.weeksSincePR}w</div>
              </div>
              <ChevronRight size={14} className="text-surface-500 flex-shrink-0" />
            </li>
          ))}
        </ul>
      </div>
      {selected && (
        <ExerciseDetailModal
          exercise={selected}
          rows={data.rows}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}
