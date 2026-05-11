import { useMemo } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  CartesianGrid,
} from "recharts";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { groupByWeek, weekStartIso, formatWeekRange } from "./hevy-shared.js";

/**
 * Weekly working volume bars (last N weeks). Defaults to total volume per
 * week with a dotted average overlay.
 *
 * Display options:
 * - `weeks` (default 12)
 * - `metric` ("volume" | "sets" | "workouts" | "duration", default "volume")
 * - `weekStartsOn` (0=Sun, 1=Mon, default 1)
 */
export function HevyWeeklyVolume({ data, options }: WidgetRenderProps) {
  const weeks = Math.max(2, Number(options.weeks ?? 12) || 12);
  const metric = (options.metric as string) || "volume";
  const weekStartsOn = (Number(options.weekStartsOn ?? 1) === 0 ? 0 : 1) as 0 | 1;

  const { rows, avg, weightUnit } = useMemo(() => {
    if (!data || data.rows.length === 0) {
      return { rows: [] as { week: string; label: string; value: number }[], avg: 0, weightUnit: "lbs" };
    }
    const buckets = groupByWeek(data.rows, "date", weekStartsOn);
    const weekKeys: string[] = [];
    const cursor = new Date();
    for (let i = 0; i < weeks; i++) {
      weekKeys.unshift(weekStartIso(cursor, weekStartsOn));
      cursor.setDate(cursor.getDate() - 7);
    }
    let weightUnit = "lbs";
    const rows = weekKeys.map((week) => {
      const setRows = buckets.get(week) ?? [];
      let value = 0;
      const workoutIds = new Set<string>();
      let durationSec = 0;
      for (const r of setRows) {
        if (r.weightUnits) weightUnit = String(r.weightUnits);
        if (typeof r.volume === "number") value += r.volume;
        const wid = String(r.workoutId ?? "");
        if (wid) workoutIds.add(wid);
        if (typeof r.durationSeconds === "number") durationSec += r.durationSeconds;
      }
      let v: number;
      if (metric === "sets") v = setRows.length;
      else if (metric === "workouts") v = workoutIds.size;
      else if (metric === "duration") v = Math.round(durationSec / 60);
      else v = Math.round(value);
      return { week, label: shortWeekLabel(week), value: v };
    });
    const total = rows.reduce((s, r) => s + r.value, 0);
    return { rows, avg: rows.length > 0 ? total / rows.length : 0, weightUnit };
  }, [data, weeks, metric, weekStartsOn]);

  if (!data || rows.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-base text-center px-2">
        No volume data — bind Hevy connector
      </div>
    );
  }

  const unitLabel =
    metric === "volume"
      ? weightUnit
      : metric === "duration"
        ? "min"
        : metric === "workouts"
          ? "workouts"
          : "sets";

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      <div className="flex items-baseline justify-between flex-shrink-0">
        <span className="text-sm font-semibold text-surface-100 capitalize">{metric} per week</span>
        <span className="text-xs text-surface-400 tabular-nums">avg {Math.round(avg).toLocaleString()} {unitLabel}</span>
      </div>
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--color-surface-400)" }} stroke="rgba(255,255,255,0.1)" />
            <YAxis tick={{ fontSize: 11, fill: "var(--color-surface-400)" }} stroke="rgba(255,255,255,0.1)" tickFormatter={(v) => formatTick(v)} />
            <Tooltip
              cursor={{ fill: "rgba(255,255,255,0.04)" }}
              contentStyle={{
                backgroundColor: "var(--color-surface-900)",
                border: "1px solid var(--color-surface-700)",
                borderRadius: 6,
                fontSize: 12,
              }}
              formatter={(v) => [`${Number(v).toLocaleString()} ${unitLabel}`, metric]}
              labelFormatter={(label, payload) => {
                const week = (payload?.[0]?.payload as { week?: string } | undefined)?.week;
                return week ? formatWeekRange(week) : String(label ?? "");
              }}
            />
            <ReferenceLine y={avg} stroke="var(--color-accent-500)" strokeDasharray="3 3" />
            <Bar dataKey="value" fill="var(--color-accent-500)" radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function shortWeekLabel(weekStartIsoStr: string): string {
  const d = new Date(weekStartIsoStr + "T00:00:00");
  return d.toLocaleDateString([], { month: "numeric", day: "numeric" });
}

function formatTick(v: number): string {
  if (v >= 1000) return `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`;
  return String(v);
}
