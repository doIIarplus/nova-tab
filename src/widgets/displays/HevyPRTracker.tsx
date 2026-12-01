import { useMemo } from "react";
import { Trophy, TrendingUp, Sparkles } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { isoDay, formatShort, formatRelative, localDayKey, computeExercisePRs } from "./hevy-shared.js";
import { SectionHeading } from "./health-helpers.js";
import { EmptyState } from "./EmptyState.js";

/**
 * PR leaderboard driven by estimated 1RM. Expects Hevy connector in "sets"
 * mode with an `estimated1RM` column (Epley formula, working sets only).
 *
 * Two sections:
 *   1. "Recent PRs" — exercises whose all-time best was hit in the last 30
 *      days, sorted most-recent first. This is what a lifter actually wants
 *      to glance at ("what did I just smash?").
 *   2. "All-time records" — the top-N by absolute est-1RM, the classic
 *      leaderboard.
 *
 * Display options:
 * - `topN` (number) — how many all-time exercises to show, default 8
 * - `recentDays` (number) — window for "recent" section, default 30
 */

interface ExercisePR {
  exercise: string;
  best1RM: number;
  bestWeight: number | null;
  bestReps: number | null;
  bestDate: string;
  previousBest: number | null;
  sessions: number;
  unit: string;
}

export function HevyPRTracker({ data, options }: WidgetRenderProps) {
  const topN = Number(options.topN ?? 8) || 8;
  const recentDays = Number(options.recentDays ?? 30) || 30;

  // Shared session-level PR walk: `previousBest` is the best of all EARLIER
  // sessions (it used to include warm-up-ish earlier sets of the same
  // workout, so "+0.4%" deltas compared a PR against its own session).
  const prs = useMemo<ExercisePR[]>(() => {
    if (!data || data.rows.length === 0) return [];
    const { byExercise } = computeExercisePRs(data.rows);
    const out: ExercisePR[] = [];
    for (const s of byExercise.values()) {
      if (!s.current) continue;
      out.push({
        exercise: s.exercise,
        best1RM: s.current.best1RM,
        bestWeight: s.current.bestWeight,
        bestReps: s.current.bestReps,
        bestDate: s.current.bestDate,
        previousBest: s.current.previousBest,
        sessions: s.sessions,
        unit: s.unit,
      });
    }
    return out.sort((a, b) => b.best1RM - a.best1RM);
  }, [data]);

  // "Recent" = PRs hit within the last `recentDays` days, sorted most recent
  // first. A lift you've only logged once has no previous best to beat, so
  // it isn't a PR yet.
  const recentPRs = useMemo<ExercisePR[]>(() => {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - recentDays);
    const cutoffStr = isoDay(cutoff);
    return prs
      .filter((p) => p.previousBest != null && localDayKey(p.bestDate) >= cutoffStr)
      .sort((a, b) => b.bestDate.localeCompare(a.bestDate));
  }, [prs, recentDays]);

  const allTime = useMemo<ExercisePR[]>(() => prs.slice(0, topN), [prs, topN]);

  if (!data || prs.length === 0) {
    return (
      <EmptyState
        icon={Trophy}
        title="No PR data"
        hint="Bind the Hevy connector (sets mode) in widget settings"
      />
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden gap-3">
      {/* Recent PRs banner */}
      {recentPRs.length > 0 && (
        <div className="flex-shrink-0 flex flex-col gap-1.5">
          <SectionHeading
            icon={<Sparkles size={14} className="text-success-default" aria-hidden />}
            meta={`last ${recentDays}d`}
          >
            Recent PRs
          </SectionHeading>
          <ul className="flex flex-col gap-1">
            {recentPRs.slice(0, 3).map((pr) => (
              <li
                key={`recent-${pr.exercise}`}
                className="flex items-center gap-2 rounded-lg bg-success-muted ring-1 ring-success-subtle px-2 py-1.5"
              >
                <Trophy size={14} className="text-amber-400 fill-amber-400 flex-shrink-0" aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-surface-100 font-medium truncate">{pr.exercise}</div>
                  <div className="text-xs text-surface-400 tabular-nums truncate">
                    {pr.bestWeight ?? "—"} {pr.unit} × {pr.bestReps ?? "—"} ·{" "}
                    <span className="text-success-default font-semibold">
                      {formatRelative(pr.bestDate)}
                    </span>
                  </div>
                </div>
                <div className="text-xl font-light text-surface-50 tabular-nums flex-shrink-0 leading-none">
                  {Math.round(pr.best1RM)}
                  <span className="text-xs text-surface-400 ml-1">{pr.unit}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* All-time leaderboard */}
      <div className="flex flex-col gap-1.5 min-h-0 flex-1">
        <SectionHeading icon={<Trophy size={14} className="text-amber-400" aria-hidden />} meta="est. 1RM">
          All-time records
        </SectionHeading>
        <div className="flex-1 min-h-0 overflow-auto pr-1">
          <ol>
            {allTime.map((pr, i) => {
              const delta = pr.previousBest != null ? pr.best1RM - pr.previousBest : null;
              const pctDelta =
                delta != null && pr.previousBest ? (delta / pr.previousBest) * 100 : null;
              return (
                <li
                  key={pr.exercise}
                  className="flex items-center gap-2.5 py-1.5 border-b border-surface-800/40 last:border-0"
                >
                  <span className="w-6 text-right text-sm text-surface-400 tabular-nums flex-shrink-0 font-medium">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm text-surface-100 font-medium truncate">{pr.exercise}</div>
                    <div className="text-xs text-surface-300 tabular-nums mt-0.5 truncate">
                      {pr.bestWeight ?? "—"} {pr.unit} × {pr.bestReps ?? "—"}
                      <span className="text-surface-400" title={formatShort(pr.bestDate)}>
                        {" "}· {formatRelative(pr.bestDate)}
                      </span>
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div className="text-xl font-light text-surface-50 tabular-nums leading-none">
                      {Math.round(pr.best1RM)}
                      <span className="text-xs text-surface-400 ml-1">{pr.unit}</span>
                    </div>
                    {delta != null && delta > 0 && pctDelta != null && (
                      <div className="flex items-center justify-end gap-0.5 text-xs text-success-default tabular-nums mt-1 font-medium">
                        <TrendingUp size={12} aria-hidden />+{pctDelta.toFixed(1)}%
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}
