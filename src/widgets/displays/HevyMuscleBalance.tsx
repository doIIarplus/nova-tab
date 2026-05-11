import { useMemo } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import {
  groupByWeek,
  weekStartIso,
  canonicalMuscle,
  MUSCLE_GROUP_LABELS,
  type MuscleGroup,
} from "./hevy-shared.js";

/**
 * Stacked bars per ISO week showing working volume by primary muscle group.
 * Requires `enrichWithMuscles` enabled on the Hevy connector.
 *
 * Display options:
 * - `weeks` (default 8)
 * - `secondaryCredit` (0–1, default 0.5)
 * - `volumeMetric` ("tonnage" | "sets", default "tonnage")
 * - `weekStartsOn` (0=Sun, 1=Mon, default 1)
 */
const MUSCLE_PALETTE: Partial<Record<MuscleGroup, string>> = {
  chest: "#ef4444",
  back: "#3b82f6",
  lats: "#0ea5e9",
  traps: "#06b6d4",
  shoulders: "#eab308",
  biceps: "#22c55e",
  triceps: "#10b981",
  forearms: "#84cc16",
  abs: "#f97316",
  obliques: "#fb923c",
  quadriceps: "#a855f7",
  hamstrings: "#8b5cf6",
  glutes: "#ec4899",
  calves: "#d946ef",
  neck: "#94a3b8",
};

export function HevyMuscleBalance({ data, options }: WidgetRenderProps) {
  const weeks = Math.max(2, Number(options.weeks ?? 8) || 8);
  const secondaryCredit = Math.max(0, Math.min(1, Number(options.secondaryCredit ?? 0.5)));
  const metric = (options.volumeMetric as string) || "tonnage";
  const weekStartsOn = (Number(options.weekStartsOn ?? 1) === 0 ? 0 : 1) as 0 | 1;

  const { rows, muscles } = useMemo(() => {
    if (!data || data.rows.length === 0) {
      return { rows: [] as Record<string, number | string>[], muscles: [] as MuscleGroup[] };
    }
    const buckets = groupByWeek(data.rows, "date", weekStartsOn);
    const weekKeys: string[] = [];
    const cursor = new Date();
    for (let i = 0; i < weeks; i++) {
      weekKeys.unshift(weekStartIso(cursor, weekStartsOn));
      cursor.setDate(cursor.getDate() - 7);
    }
    const muscleSet = new Set<MuscleGroup>();
    const rows = weekKeys.map((week) => {
      const bucket = buckets.get(week) ?? [];
      const totals = new Map<MuscleGroup, number>();
      for (const r of bucket) {
        const t = String(r.setType ?? "normal");
        if (t === "warmup") continue;
        const credit = metric === "sets" ? 1 : (typeof r.volume === "number" ? r.volume : 0);
        if (credit <= 0) continue;
        const primary = canonicalMuscle(String(r.primaryMuscle ?? ""));
        if (primary) {
          totals.set(primary, (totals.get(primary) ?? 0) + credit);
          muscleSet.add(primary);
        }
        const sec = String(r.secondaryMuscles ?? "");
        if (sec) {
          for (const part of sec.split(",")) {
            const m = canonicalMuscle(part);
            if (m) {
              totals.set(m, (totals.get(m) ?? 0) + credit * secondaryCredit);
              muscleSet.add(m);
            }
          }
        }
      }
      const out: Record<string, number | string> = { week, label: shortWeek(week) };
      for (const [m, v] of totals) out[m] = Math.round(v);
      return out;
    });
    return { rows, muscles: [...muscleSet] };
  }, [data, weeks, secondaryCredit, metric, weekStartsOn]);

  const empty = !data || rows.every((r) => Object.keys(r).length <= 2);
  if (empty) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-base text-center px-2">
        No muscle data — enable “Tag muscle groups” on the Hevy connector
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      <div className="flex items-baseline justify-between flex-shrink-0">
        <span className="text-sm font-semibold text-surface-100">Muscle Balance</span>
        <span className="text-xs text-surface-400">{metric}</span>
      </div>
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--color-surface-400)" }} stroke="rgba(255,255,255,0.1)" />
            <YAxis tick={{ fontSize: 11, fill: "var(--color-surface-400)" }} stroke="rgba(255,255,255,0.1)" />
            <Tooltip
              contentStyle={{
                backgroundColor: "var(--color-surface-900)",
                border: "1px solid var(--color-surface-700)",
                borderRadius: 6,
                fontSize: 12,
              }}
              formatter={(v, name) => [Number(v).toLocaleString(), MUSCLE_GROUP_LABELS[name as MuscleGroup] ?? String(name)]}
            />
            {muscles.map((m) => (
              <Bar key={m} dataKey={m} stackId="m" fill={MUSCLE_PALETTE[m] ?? "#6b7280"} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-surface-300 flex-shrink-0">
        {muscles.map((m) => (
          <span key={m} className="inline-flex items-center gap-1 font-medium">
            <span className="inline-block w-2 h-2 rounded-sm" style={{ backgroundColor: MUSCLE_PALETTE[m] ?? "#6b7280" }} />
            {MUSCLE_GROUP_LABELS[m]}
          </span>
        ))}
      </div>
    </div>
  );
}

function shortWeek(weekStartIsoStr: string): string {
  const d = new Date(weekStartIsoStr + "T00:00:00");
  return d.toLocaleDateString([], { month: "numeric", day: "numeric" });
}
