import { useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, TrendingUp } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { computeExercisePRs, formatRelative, formatShort, parseLocalDate } from "./hevy-shared.js";
import { SectionHeading } from "./health-helpers.js";
import { ExerciseDetailModal } from "./HevyExerciseDetail.js";
import { EmptyState } from "./EmptyState.js";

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
      const d = parseLocalDate(r.date);
      return d != null && d.getTime() >= cutoff;
    });
    const { byExercise } = computeExercisePRs(inWindow);
    const out: { exercise: string; current: number; weeksSincePR: number; lastPRDate: string; sessions: number; unit: string }[] = [];
    for (const [exercise, summary] of byExercise) {
      if (!summary.current || summary.sessions < minSessions) continue;
      // Weeks since the best est-1RM in the window was set. (The first
      // session is a baseline rather than a "PR" event, so read the date off
      // the running best instead of the PR list.)
      const bestDate = summary.current.bestDate;
      const t = parseLocalDate(bestDate)?.getTime();
      if (t == null) continue;
      const weeksSince = Math.floor((Date.now() - t) / (7 * 86400000));
      if (weeksSince < staleWeeks) continue;
      out.push({
        exercise,
        current: Math.round(summary.current.best1RM),
        weeksSincePR: weeksSince,
        lastPRDate: bestDate,
        sessions: summary.sessions,
        unit: summary.unit,
      });
    }
    return out.sort((a, b) => b.weeksSincePR - a.weeksSincePR);
  }, [data, staleWeeks, minSessions, windowDays]);

  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="No lift data"
        hint="Bind the Hevy connector (sets mode) in widget settings"
      />
    );
  }
  if (flags.length === 0) {
    return (
      <EmptyState
        icon={TrendingUp}
        title="No plateaus"
        hint={`Every lift with ${minSessions}+ sessions has set a best in the last ${staleWeeks} weeks`}
      />
    );
  }

  return (
    <>
      <div className="h-full flex flex-col gap-2 overflow-hidden">
        <SectionHeading
          icon={<AlertTriangle size={14} className="text-warning-default" aria-hidden />}
          meta={`≥ ${staleWeeks}w without a PR`}
        >
          Plateaus
        </SectionHeading>
        <ul className="flex-1 min-h-0 overflow-auto pr-1">
          {flags.map((f) => (
            <li key={f.exercise} className="border-b border-surface-800/40 last:border-0">
              <button
                type="button"
                onClick={() => setSelected(f.exercise)}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left hover:bg-surface-800/60 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-surface-100 font-medium truncate">{f.exercise}</div>
                  <div className="text-xs text-surface-400 tabular-nums truncate" title={formatShort(f.lastPRDate)}>
                    Best set {formatRelative(f.lastPRDate)} · {f.sessions} session{f.sessions === 1 ? "" : "s"}
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <div className="text-sm tabular-nums text-surface-100 font-medium">
                    {f.current}
                    <span className="text-xs text-surface-400 ml-1 font-normal">{f.unit}</span>
                  </div>
                  <div className="text-xs text-warning-default tabular-nums mt-0.5 font-medium">
                    {f.weeksSincePR}w stalled
                  </div>
                </div>
                <ChevronRight size={14} className="text-surface-500 flex-shrink-0" aria-hidden />
              </button>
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
