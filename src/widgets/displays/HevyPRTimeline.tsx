import { useMemo, useState } from "react";
import { Trophy, TrendingUp, ChevronRight } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { cn } from "@/lib/cn.js";
import { computeExercisePRs, formatRelative, formatShort, type PRRecord } from "./hevy-shared.js";
import { SectionHeading } from "./health-helpers.js";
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
const ALL_TYPES = ["1rm", "volume", "reps"] as const;

export function HevyPRTimeline({ data, options }: WidgetRenderProps) {
  const windowDays = Math.max(7, Number(options.windowDays ?? 365) || 365);
  // Stable string key: a fresh default array every render used to defeat
  // the memo below and re-walk every set on each re-render.
  const typesKey =
    Array.isArray(options.prTypes) && options.prTypes.length > 0
      ? (options.prTypes as string[]).join(",")
      : ALL_TYPES.join(",");

  const [selected, setSelected] = useState<string | null>(null);

  const prs = useMemo<PRRecord[]>(() => {
    if (!data || data.rows.length === 0) return [];
    const allowed = new Set(typesKey.split(","));
    const cutoff = Date.now() - windowDays * 86400000;
    const { allPRs } = computeExercisePRs(data.rows);
    return allPRs
      .filter((p) => allowed.has(p.type))
      .filter((p) => {
        const t = new Date(p.date).getTime();
        return !isNaN(t) && t >= cutoff;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [data, windowDays, typesKey]);

  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={Trophy}
        title="No PR data"
        hint="Bind the Hevy connector (sets mode) in widget settings"
      />
    );
  }
  if (prs.length === 0) {
    return (
      <EmptyState
        icon={Trophy}
        title={`No PRs in the last ${windowDays}d`}
        hint="New bests show up here as soon as you beat a previous session"
      />
    );
  }

  return (
    <>
      <div className="h-full flex flex-col gap-2 overflow-hidden">
        <SectionHeading
          icon={<Trophy size={14} className="text-amber-400" aria-hidden />}
          meta={`${prs.length} in ${windowDays}d`}
        >
          PR timeline
        </SectionHeading>
        <ul className="flex-1 min-h-0 overflow-auto pr-1">
          {prs.map((pr, i) => {
            const delta = pr.previousBest != null ? pr.value - pr.previousBest : null;
            const pct = delta != null && pr.previousBest ? (delta / pr.previousBest) * 100 : null;
            return (
              <li
                key={`${pr.exercise}-${pr.date}-${pr.type}-${i}`}
                className="border-b border-surface-800/40 last:border-0"
              >
                <button
                  type="button"
                  onClick={() => setSelected(pr.exercise)}
                  className="w-full flex items-center gap-2 py-1.5 px-2 rounded-lg text-left hover:bg-surface-800/60 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
                >
                  <Trophy size={14} className={cn("flex-shrink-0", typeColor(pr.type))} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm text-surface-100 font-medium truncate">{pr.exercise}</div>
                    <div className="text-xs text-surface-400 tabular-nums" title={formatShort(pr.date)}>
                      <span className={cn("font-semibold", typeColor(pr.type))}>{typeLabel(pr.type)}</span>
                      <span className="ml-2">{formatRelative(pr.date)}</span>
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div className="text-xl font-light tabular-nums text-surface-50 leading-none">
                      {Math.round(pr.value)}
                      <span className="text-xs text-surface-400 ml-1">{prSuffix(pr)}</span>
                    </div>
                    {pct != null && pct > 0 && (
                      <div className="text-xs text-success-default tabular-nums mt-1 flex items-center justify-end gap-0.5 font-medium">
                        <TrendingUp size={12} aria-hidden />+{pct.toFixed(1)}%
                      </div>
                    )}
                  </div>
                  <ChevronRight size={14} className="text-surface-500 flex-shrink-0" aria-hidden />
                </button>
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
  if (t === "volume") return "Set volume";
  return "Reps";
}

function typeColor(t: PRRecord["type"]): string {
  if (t === "1rm") return "text-warning-default";
  if (t === "volume") return "text-success-default";
  return "text-info-default";
}

function prSuffix(pr: PRRecord): string {
  if (pr.type === "reps") return "reps";
  return pr.unit;
}
