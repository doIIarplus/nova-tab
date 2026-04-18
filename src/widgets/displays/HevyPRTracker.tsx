import { useMemo } from "react";
import { Trophy, TrendingUp, Sparkles } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";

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

  const prs = useMemo<ExercisePR[]>(() => {
    if (!data || data.rows.length === 0) return [];
    const byExercise = new Map<
      string,
      { date: string; e1rm: number; weight: number | null; reps: number | null; unit: string }[]
    >();

    for (const row of data.rows) {
      const e1rm = typeof row.estimated1RM === "number" ? row.estimated1RM : null;
      if (e1rm == null || e1rm <= 0) continue;
      const exercise = String(row.exerciseTitle ?? "");
      if (!exercise) continue;
      const list = byExercise.get(exercise) ?? [];
      list.push({
        date: String(row.date ?? ""),
        e1rm,
        weight: typeof row.weight === "number" ? row.weight : null,
        reps: typeof row.reps === "number" ? row.reps : null,
        unit: String(row.weightUnits ?? "lbs"),
      });
      byExercise.set(exercise, list);
    }

    const out: ExercisePR[] = [];
    for (const [exercise, sets] of byExercise) {
      sets.sort((a, b) => a.date.localeCompare(b.date));
      let bestIdx = 0;
      for (let i = 1; i < sets.length; i++) {
        if (sets[i]!.e1rm > sets[bestIdx]!.e1rm) bestIdx = i;
      }
      const best = sets[bestIdx]!;
      let prevBest: number | null = null;
      for (let i = 0; i < bestIdx; i++) {
        const v = sets[i]!.e1rm;
        if (prevBest == null || v > prevBest) prevBest = v;
      }
      out.push({
        exercise,
        best1RM: best.e1rm,
        bestWeight: best.weight,
        bestReps: best.reps,
        bestDate: best.date,
        previousBest: prevBest,
        sessions: sets.length,
        unit: best.unit,
      });
    }

    return out.sort((a, b) => b.best1RM - a.best1RM);
  }, [data]);

  // "Recent" = PRs hit within the last `recentDays` days, sorted most recent
  // first. The user cares a lot more about "what did I just PR?" than
  // "what's my all-time #5 deadlift?" when they glance at this widget.
  const recentPRs = useMemo<ExercisePR[]>(() => {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - recentDays);
    const cutoffStr = toIso(cutoff);
    return prs
      .filter((p) => p.bestDate >= cutoffStr)
      .sort((a, b) => b.bestDate.localeCompare(a.bestDate));
  }, [prs, recentDays]);

  const allTime = useMemo<ExercisePR[]>(() => prs.slice(0, topN), [prs, topN]);

  if (!data || prs.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-base text-center px-2">
        No PR data — bind Hevy connector (sets mode)
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden gap-2">
      {/* Recent PRs banner */}
      {recentPRs.length > 0 && (
        <div className="flex-shrink-0">
          <div className="flex items-center gap-2 text-sm text-surface-200 font-semibold pb-1.5">
            <Sparkles size={16} className="text-emerald-400" />
            Recent PRs
            <span className="text-xs text-surface-500 font-normal">
              · last {recentDays}d
            </span>
          </div>
          <ul className="flex flex-col gap-1">
            {recentPRs.slice(0, 3).map((pr) => (
              <li
                key={`recent-${pr.exercise}`}
                className="flex items-center gap-2 rounded-md bg-emerald-900/20 ring-1 ring-emerald-500/20 px-2 py-1.5"
              >
                <Trophy size={14} className="text-amber-400 fill-amber-400 flex-shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-surface-100 font-medium truncate">
                    {pr.exercise}
                  </div>
                  <div className="text-xs text-surface-400 tabular-nums">
                    {pr.bestWeight ?? "—"} {pr.unit} × {pr.bestReps ?? "—"} ·{" "}
                    <span className="text-emerald-500 font-semibold">
                      {formatRelative(pr.bestDate)}
                    </span>
                  </div>
                </div>
                <div className="text-xl font-semibold text-accent-500 tabular-nums flex-shrink-0">
                  {Math.round(pr.best1RM)}
                  <span className="text-xs text-surface-500 ml-0.5 font-normal">
                    {pr.unit}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* All-time leaderboard */}
      <div className="flex flex-col min-h-0 flex-1">
        <div className="flex items-center gap-2 text-sm text-surface-200 font-semibold pb-1.5 flex-shrink-0">
          <Trophy size={16} className="text-amber-400" />
          All-time Records
        </div>
        <div className="flex-1 min-h-0 overflow-auto pr-1">
          <ol className="space-y-1">
            {allTime.map((pr, i) => {
              const delta =
                pr.previousBest != null ? pr.best1RM - pr.previousBest : null;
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
                    <div className="text-sm text-surface-100 font-medium truncate">
                      {pr.exercise}
                    </div>
                    <div className="text-xs text-surface-300 tabular-nums mt-0.5">
                      {pr.bestWeight ?? "—"} {pr.unit} × {pr.bestReps ?? "—"}
                      <span className="text-surface-500"> · {formatShort(pr.bestDate)}</span>
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div className="text-xl font-semibold text-accent-500 tabular-nums leading-none">
                      {Math.round(pr.best1RM)}
                      <span className="text-xs text-surface-500 ml-1 font-normal">
                        {pr.unit}
                      </span>
                    </div>
                    {delta != null && delta > 0 && pctDelta != null && (
                      <div className="flex items-center justify-end gap-1 text-xs text-emerald-400 tabular-nums mt-1 font-medium">
                        <TrendingUp size={12} />+{pctDelta.toFixed(1)}%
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

function toIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatShort(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

function formatRelative(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 10);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - d.getTime()) / 86400000);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return `${diff}d ago`;
  if (diff < 30) return `${Math.floor(diff / 7)}w ago`;
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}
