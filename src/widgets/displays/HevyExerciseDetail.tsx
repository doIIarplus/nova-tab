import { useEffect, useId, useMemo } from "react";
import { createPortal } from "react-dom";
import { X, Trophy } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import type { NormalizedRecord } from "@/core/types/common.js";
import { formatShort, formatMonthDay, computeExercisePRs, localDayKey } from "./hevy-shared.js";
import { StatTile } from "./health-helpers.js";
import { useChartColors } from "./useChartColors.js";
import { ChartTooltip } from "./ChartTooltip.js";
import { ExerciseMedia } from "./exercise-media/ExerciseMedia.js";

/**
 * Modal showing per-exercise deep-dive: 1RM line, working volume bars,
 * sets-by-session table, recent stats. Imported by other Hevy widgets and
 * triggered via portal — not registered in the widget grid itself.
 */
export function ExerciseDetailModal({
  exercise,
  rows,
  onClose,
}: {
  exercise: string;
  rows: NormalizedRecord[];
  onClose: () => void;
}) {
  const chart = useChartColors();
  const titleId = useId();

  // Esc closes (STYLE_GUIDE §10).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const { sessions, prCount, unit, totalVolume, primaryMuscle } = useMemo(() => {
    const exRows = rows.filter((r) => String(r.exerciseTitle ?? "") === exercise);
    // Present when the connector's "Tag muscle groups" is on; sharpens the
    // ExerciseDB match by body region.
    const primaryMuscle = String(exRows.find((r) => r.primaryMuscle)?.primaryMuscle ?? "") || null;
    const working = exRows.filter((r) => String(r.setType ?? "normal") !== "warmup");
    const bySession = new Map<string, { date: string; e1rm: number; volume: number; sets: number; topReps: number; topWeight: number }>();
    let unit = "lbs";
    let totalVolume = 0;
    for (const s of working) {
      unit = String(s.weightUnits ?? unit);
      // Local calendar day — slicing the UTC timestamp put evening sessions
      // on the next day.
      const day = localDayKey(s.date);
      if (!day) continue;
      const e1rm = typeof s.estimated1RM === "number" ? s.estimated1RM : 0;
      const v = typeof s.volume === "number" ? s.volume : 0;
      const w = typeof s.weight === "number" ? s.weight : 0;
      const r = typeof s.reps === "number" ? s.reps : 0;
      totalVolume += v;
      const cur = bySession.get(day) ?? { date: day, e1rm: 0, volume: 0, sets: 0, topReps: 0, topWeight: 0 };
      cur.e1rm = Math.max(cur.e1rm, e1rm);
      cur.volume += v;
      cur.sets += 1;
      if (w > cur.topWeight || (w === cur.topWeight && r > cur.topReps)) {
        cur.topWeight = w;
        cur.topReps = r;
      }
      bySession.set(day, cur);
    }
    const sessions = [...bySession.values()].sort((a, b) => a.date.localeCompare(b.date));
    const { allPRs } = computeExercisePRs(exRows);
    return { sessions, prCount: allPRs.length, unit, totalVolume, primaryMuscle };
  }, [exercise, rows]);

  const last = sessions[sessions.length - 1];
  const e1rmSessions = sessions.filter((s) => s.e1rm > 0);

  return createPortal(
    <div className="fixed inset-0 z-[210] flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative bg-surface-900/95 backdrop-blur-md ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60 w-[680px] max-w-full max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4 border-b border-surface-800">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-semibold text-surface-50 truncate">{exercise}</h2>
            <p className="text-sm text-surface-400 mt-1 tabular-nums">
              {sessions.length} session{sessions.length === 1 ? "" : "s"} ·{" "}
              {prCount} PR{prCount === 1 ? "" : "s"} ·{" "}
              {Math.round(totalVolume).toLocaleString()} {unit} total
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            autoFocus
            className="p-1.5 -mr-1.5 rounded-lg text-surface-400 hover:text-surface-100 hover:bg-surface-800 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
          >
            <X size={20} />
          </button>
        </div>
        <div className="px-6 py-5 overflow-y-auto flex flex-col gap-6 min-h-0">
          <div className="flex items-start gap-4">
            <ExerciseMedia title={exercise} primaryMuscle={primaryMuscle} />
            {last && (
              <div className="flex-1 min-w-0 grid grid-cols-3 gap-3">
                <StatTile
                  label="Last top set"
                  value={last.topWeight ? `${last.topWeight} × ${last.topReps}` : "—"}
                  unit={last.topWeight ? unit : undefined}
                />
                <StatTile label="Last est. 1RM" value={last.e1rm > 0 ? Math.round(last.e1rm) : "—"} unit={last.e1rm > 0 ? unit : undefined} />
                <StatTile label="Last volume" value={Math.round(last.volume).toLocaleString()} unit={unit} />
              </div>
            )}
          </div>

          {e1rmSessions.length > 1 && (
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-surface-200">Est. 1RM</h3>
              <div className="h-[180px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={e1rmSessions} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid stroke={chart.grid} strokeDasharray={chart.gridDash} vertical={false} />
                    <XAxis dataKey="date" tick={chart.tick} stroke={chart.axisLine.stroke} tickFormatter={(d: string) => formatMonthDay(d)} minTickGap={24} />
                    <YAxis tick={chart.tick} stroke={chart.axisLine.stroke} domain={["auto", "auto"]} />
                    <Tooltip
                      content={
                        <ChartTooltip
                          labelFormatter={(d) => formatShort(String(d ?? ""))}
                          valueFormatter={(v) => `${Math.round(Number(v))} ${unit}`}
                        />
                      }
                    />
                    <Line type="monotone" dataKey="e1rm" name="Est. 1RM" stroke={chart.accent} strokeWidth={2} dot={{ r: 2, fill: chart.accent }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {sessions.length > 1 && (
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-surface-200">Working volume</h3>
              <div className="h-[140px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sessions} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid stroke={chart.grid} strokeDasharray={chart.gridDash} vertical={false} />
                    <XAxis dataKey="date" tick={chart.tick} stroke={chart.axisLine.stroke} tickFormatter={(d: string) => formatMonthDay(d)} minTickGap={24} />
                    <YAxis tick={chart.tick} stroke={chart.axisLine.stroke} />
                    <Tooltip
                      cursor={{ fill: chart.grid, fillOpacity: 0.35 }}
                      content={
                        <ChartTooltip
                          labelFormatter={(d) => formatShort(String(d ?? ""))}
                          valueFormatter={(v) => `${Math.round(Number(v)).toLocaleString()} ${unit}`}
                        />
                      }
                    />
                    <Bar dataKey="volume" name="Volume" fill={chart.accent} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-surface-200">Sessions</h3>
            <ul className="max-h-48 overflow-y-auto pr-1">
              {[...sessions].reverse().map((s) => (
                <li key={s.date} className="flex items-baseline justify-between gap-3 text-sm tabular-nums py-1.5 border-b border-surface-800/40 last:border-0">
                  <span className="text-surface-300">{formatShort(s.date)}</span>
                  <span className="text-surface-100 text-right">
                    {s.topWeight ? `${s.topWeight} ${unit} × ${s.topReps}` : s.topReps ? `${s.topReps} reps` : "—"}
                    <span className="text-xs text-surface-400 ml-2">{s.sets} set{s.sets === 1 ? "" : "s"}</span>
                    {s.e1rm > 0 && (
                      <span className="text-xs text-accent-400 ml-2">e1RM {Math.round(s.e1rm)}</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Re-export for convenience
export { Trophy };
