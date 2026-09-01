import { useMemo, useState } from "react";
import { Trophy, TrendingUp } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { cn } from "@/lib/cn.js";
import { computeExercisePRs, formatShort, type PRRecord } from "./hevy-shared.js";
import { ExerciseDetailModal } from "./HevyExerciseDetail.js";
import { EmptyState } from "./EmptyState.js";

/**
 * Reverse-chronological feed of new all-time PRs (1RM, volume, reps). Click
 * an entry to open the per-exercise deep-dive modal.
 *
 * Display options:
 * - `windowDays` (default 365)
 * - `prTypes` (string[] subset of ["1rm","volume","reps"], default all)
 */
export function HevyPRTimeline({ data, options }: WidgetRenderProps) {
  const windowDays = Math.max(7, Number(options.windowDays ?? 365) || 365);
  const allowedTypes = (Array.isArray(options.prTypes) && options.prTypes.length > 0
    ? (options.prTypes as string[])
    : ["1rm", "volume", "reps"]) as ("1rm" | "volume" | "reps")[];

  const [selected, setSelected] = useState<string | null>(null);

  const prs = useMemo<PRRecord[]>(() => {
    if (!data || data.rows.length === 0) return [];
    const cutoff = Date.now() - windowDays * 86400000;
    const { allPRs } = computeExercisePRs(data.rows);
    return allPRs
      .filter((p) => allowedTypes.includes(p.type))
      .filter((p) => {
        const t = new Date(p.date).getTime();
        return !isNaN(t) && t >= cutoff;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [data, windowDays, allowedTypes]);

  if (!data || prs.length === 0) {
    return (
      <EmptyState
        icon={Trophy}
        title={`No PRs in last ${windowDays}d`}
        hint="Bind the Hevy connector (sets mode) in widget settings"
      />
    );
  }

  return (
    <>
      <div className="h-full flex flex-col gap-2 overflow-hidden">
        <div className="flex items-baseline justify-between flex-shrink-0">
          <span className="text-sm font-semibold text-surface-100">PR Timeline</span>
          <span className="text-xs text-surface-400 tabular-nums">{prs.length} in last {windowDays}d</span>
        </div>
        <ul className="flex-1 min-h-0 overflow-auto pr-1 space-y-1">
          {prs.map((pr, i) => {
            const delta =
              pr.previousBest != null ? pr.value - pr.previousBest : null;
            const pct =
              delta != null && pr.previousBest ? (delta / pr.previousBest) * 100 : null;
            return (
              <li
                key={`${pr.exercise}-${pr.date}-${pr.type}-${i}`}
                onClick={() => setSelected(pr.exercise)}
                className="flex items-center gap-2 py-1.5 px-2 rounded-md hover:bg-surface-800/60 cursor-pointer border-b border-surface-800/40 last:border-0"
              >
                <Trophy size={14} className={cn("flex-shrink-0", typeColor(pr.type))} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-surface-100 font-medium truncate">{pr.exercise}</div>
                  <div className="text-xs text-surface-400 tabular-nums">
                    <span className={cn("font-semibold", typeColor(pr.type))}>{typeLabel(pr.type)}</span>
                    <span className="ml-2">{formatShort(pr.date)}</span>
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <div className="text-base font-semibold tabular-nums text-surface-100 leading-none">
                    {Math.round(pr.value)}
                    <span className="text-xs text-surface-500 ml-1 font-normal">{prSuffix(pr)}</span>
                  </div>
                  {pct != null && pct > 0 && (
                    <div className="text-xs text-emerald-400 tabular-nums mt-0.5 flex items-center justify-end gap-0.5 font-medium">
                      <TrendingUp size={12} />+{pct.toFixed(1)}%
                    </div>
                  )}
                </div>
              </li>
            );
          })}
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

function typeLabel(t: PRRecord["type"]): string {
  if (t === "1rm") return "1RM";
  if (t === "volume") return "Volume";
  return "Reps";
}

function typeColor(t: PRRecord["type"]): string {
  if (t === "1rm") return "text-amber-400";
  if (t === "volume") return "text-emerald-400";
  return "text-blue-400";
}

function prSuffix(pr: PRRecord): string {
  if (pr.type === "1rm") return pr.unit;
  if (pr.type === "volume") return pr.unit;
  return "reps";
}
