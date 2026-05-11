import { useMemo } from "react";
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
import { formatShort, computeExercisePRs } from "./hevy-shared.js";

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
  const { sessions, prCount, unit, totalVolume } = useMemo(() => {
    const exRows = rows.filter((r) => String(r.exerciseTitle ?? "") === exercise);
    const working = exRows.filter((r) => String(r.setType ?? "normal") !== "warmup");
    const bySession = new Map<string, { date: string; e1rm: number; volume: number; sets: number; topReps: number; topWeight: number }>();
    let unit = "lbs";
    let totalVolume = 0;
    for (const s of working) {
      unit = String(s.weightUnits ?? unit);
      const day = String(s.date ?? "").slice(0, 10);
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
      if (w > cur.topWeight) {
        cur.topWeight = w;
        cur.topReps = r;
      }
      bySession.set(day, cur);
    }
    const sessions = [...bySession.values()].sort((a, b) => a.date.localeCompare(b.date));
    const { allPRs } = computeExercisePRs(exRows);
    return { sessions, prCount: allPRs.length, unit, totalVolume };
  }, [exercise, rows]);

  const last = sessions[sessions.length - 1];

  return createPortal(
    <div className="fixed inset-0 z-[210] flex items-center justify-center" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        className="relative bg-surface-900 border border-surface-700/50 rounded-2xl shadow-2xl w-[680px] max-w-[95vw] max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-surface-800">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-surface-100 truncate">{exercise}</h2>
            <p className="text-xs text-surface-400 mt-0.5 tabular-nums">
              {sessions.length} session{sessions.length === 1 ? "" : "s"} ·{" "}
              {prCount} PR{prCount === 1 ? "" : "s"} ·{" "}
              {Math.round(totalVolume).toLocaleString()} {unit} total
            </p>
          </div>
          <button onClick={onClose} className="text-surface-500 hover:text-surface-200 cursor-pointer">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex flex-col gap-4 min-h-0">
          {last && (
            <div className="grid grid-cols-3 gap-2">
              <Stat value={last.topWeight ? `${last.topWeight} × ${last.topReps}` : "—"} label="Last top set" />
              <Stat value={`${Math.round(last.e1rm)} ${unit}`} label="Last est 1RM" />
              <Stat value={Math.round(last.volume).toLocaleString()} label={`Last volume (${unit})`} />
            </div>
          )}

          <div className="h-[180px]">
            <div className="text-xs text-surface-400 mb-1 font-medium">Est. 1RM</div>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sessions} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--color-surface-400)" }} stroke="rgba(255,255,255,0.1)" tickFormatter={(d: string) => d.slice(5)} />
                <YAxis tick={{ fontSize: 11, fill: "var(--color-surface-400)" }} stroke="rgba(255,255,255,0.1)" domain={["auto", "auto"]} />
                <Tooltip contentStyle={tooltipStyle} labelFormatter={(d) => formatShort(String(d ?? ""))} />
                <Line type="monotone" dataKey="e1rm" stroke="var(--color-accent-500)" strokeWidth={2} dot={{ r: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="h-[140px]">
            <div className="text-xs text-surface-400 mb-1 font-medium">Working volume</div>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sessions} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--color-surface-400)" }} stroke="rgba(255,255,255,0.1)" tickFormatter={(d: string) => d.slice(5)} />
                <YAxis tick={{ fontSize: 11, fill: "var(--color-surface-400)" }} stroke="rgba(255,255,255,0.1)" />
                <Tooltip contentStyle={tooltipStyle} labelFormatter={(d) => formatShort(String(d ?? ""))} />
                <Bar dataKey="volume" fill="var(--color-accent-500)" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div>
            <div className="text-xs text-surface-400 mb-1 font-medium">Sessions</div>
            <ul className="space-y-1 max-h-48 overflow-y-auto pr-1">
              {[...sessions].reverse().map((s) => (
                <li key={s.date} className="flex items-baseline justify-between text-sm tabular-nums py-1 border-b border-surface-800/40 last:border-0">
                  <span className="text-surface-300">{formatShort(s.date)}</span>
                  <span className="text-surface-100">
                    {s.topWeight} × {s.topReps}
                    <span className="text-xs text-surface-500 ml-2">{s.sets} set{s.sets === 1 ? "" : "s"}</span>
                    <span className="text-xs text-accent-400 ml-2">e1RM {Math.round(s.e1rm)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="rounded-md bg-surface-800/40 px-2 py-2 flex flex-col">
      <span className="text-base font-semibold tabular-nums text-surface-100 leading-tight">{value}</span>
      <span className="text-xs text-surface-400 mt-0.5 font-medium">{label}</span>
    </div>
  );
}

const tooltipStyle = {
  backgroundColor: "var(--color-surface-900)",
  border: "1px solid var(--color-surface-700)",
  borderRadius: 6,
  fontSize: 12,
};

// Re-export for convenience
export { Trophy };
