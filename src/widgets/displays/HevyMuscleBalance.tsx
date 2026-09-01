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
import { Dumbbell } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import {
  groupByWeek,
  weekStartIso,
  canonicalMuscle,
  MUSCLE_GROUP_LABELS,
  type MuscleGroup,
} from "./hevy-shared.js";
import { useChartColors } from "./useChartColors.js";
import { ChartTooltip } from "./ChartTooltip.js";
import { EmptyState } from "./EmptyState.js";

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
export function HevyMuscleBalance({ data, options }: WidgetRenderProps) {
  const chart = useChartColors();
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
      <EmptyState
        icon={Dumbbell}
        title="No muscle data"
        hint="Enable “Tag muscle groups” on the Hevy connector"
      />
    );
  }

  const colorFor = (m: MuscleGroup) =>
    chart.palette[muscles.indexOf(m) % chart.palette.length]!;

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      <div className="flex items-baseline justify-between flex-shrink-0">
        <span className="text-sm font-semibold text-surface-100">Muscle Balance</span>
        <span className="text-xs text-surface-400">{metric}</span>
      </div>
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
            <CartesianGrid stroke={chart.grid} vertical={false} />
            <XAxis dataKey="label" tick={chart.tick} stroke={chart.axisLine.stroke} />
            <YAxis tick={chart.tick} stroke={chart.axisLine.stroke} />
            <Tooltip
              cursor={{ fill: chart.grid, fillOpacity: 0.35 }}
              content={<ChartTooltip valueFormatter={(v) => Number(v).toLocaleString()} />}
            />
            {muscles.map((m) => (
              <Bar key={m} dataKey={m} name={MUSCLE_GROUP_LABELS[m]} stackId="m" fill={colorFor(m)} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-surface-300 flex-shrink-0">
        {muscles.map((m) => (
          <span key={m} className="inline-flex items-center gap-1 font-medium">
            <span className="inline-block w-2 h-2 rounded-sm" style={{ backgroundColor: colorFor(m) }} />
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
