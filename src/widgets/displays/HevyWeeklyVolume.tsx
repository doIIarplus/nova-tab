import { useMemo } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  CartesianGrid,
} from "recharts";
import { Dumbbell } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { groupByWeek, formatWeekRange, shortWeekLabel, trailingWeekKeys } from "./hevy-shared.js";
import { SectionHeading } from "./health-helpers.js";
import { useChartColors } from "./useChartColors.js";
import { ChartTooltip } from "./ChartTooltip.js";
import { EmptyState } from "./EmptyState.js";

/**
 * Weekly working volume bars (last N weeks). Defaults to total volume per
 * week with a dotted average overlay.
 *
 * Display options:
 * - `weeks` (default 12)
 * - `metric` ("volume" | "sets" | "workouts" | "duration", default "volume")
 * - `weekStartsOn` (0=Sun, 1=Mon, default 1)
 */
const METRIC_TITLES: Record<string, string> = {
  volume: "Volume per week",
  sets: "Sets per week",
  workouts: "Workouts per week",
  // Set rows only carry per-set durations (planks, cardio) — not session
  // length — so say what this actually measures.
  duration: "Timed-set minutes per week",
};

export function HevyWeeklyVolume({ data, options }: WidgetRenderProps) {
  const chart = useChartColors();
  const weeks = Math.max(2, Number(options.weeks ?? 12) || 12);
  const metric = (options.metric as string) || "volume";
  const weekStartsOn = (Number(options.weekStartsOn ?? 1) === 0 ? 0 : 1) as 0 | 1;

  const { rows, avg, weightUnit, hasAny } = useMemo(() => {
    if (!data || data.rows.length === 0) {
      return { rows: [] as { week: string; label: string; value: number }[], avg: 0, weightUnit: "lbs", hasAny: false };
    }
    const buckets = groupByWeek(data.rows, "date", weekStartsOn);
    let weightUnit = "lbs";
    const rows = trailingWeekKeys(weeks, weekStartsOn).map((week) => {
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
    // Average of COMPLETED weeks — the in-progress current week dragged the
    // line down every Monday.
    const completed = rows.slice(0, -1);
    const total = completed.reduce((s, r) => s + r.value, 0);
    return {
      rows,
      avg: completed.length > 0 ? total / completed.length : 0,
      weightUnit,
      hasAny: rows.some((r) => r.value > 0),
    };
  }, [data, weeks, metric, weekStartsOn]);

  if (!data || !hasAny) {
    return (
      <EmptyState
        icon={Dumbbell}
        title="No training data"
        hint={
          data && data.rows.length > 0
            ? `Nothing logged in the last ${weeks} weeks`
            : "Bind the Hevy connector (sets mode) in widget settings"
        }
      />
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
  const lastIdx = rows.length - 1;

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      <SectionHeading meta={`avg ${Math.round(avg).toLocaleString()} ${unitLabel}`}>
        {METRIC_TITLES[metric] ?? METRIC_TITLES.volume}
      </SectionHeading>
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
            <CartesianGrid stroke={chart.grid} strokeDasharray={chart.gridDash} vertical={false} />
            <XAxis dataKey="label" tick={chart.tick} stroke={chart.axisLine.stroke} minTickGap={8} />
            <YAxis tick={chart.tick} stroke={chart.axisLine.stroke} tickFormatter={(v) => formatTick(v)} />
            <Tooltip
              cursor={{ fill: chart.grid, fillOpacity: 0.35 }}
              content={
                <ChartTooltip
                  valueFormatter={(v) => `${Number(v).toLocaleString()} ${unitLabel}`}
                  labelFormatter={(label) => {
                    const idx = rows.findIndex((r) => r.label === label);
                    const row = rows[idx];
                    if (!row) return String(label ?? "");
                    return idx === lastIdx ? `This week (so far)` : formatWeekRange(row.week);
                  }}
                />
              }
            />
            {avg > 0 && (
              <ReferenceLine
                y={avg}
                stroke={chart.tick.fill}
                strokeDasharray="4 4"
                ifOverflow="extendDomain"
              />
            )}
            <Bar dataKey="value" name={unitLabel} fill={chart.accent} radius={[4, 4, 0, 0]}>
              {rows.map((r, i) => (
                // The in-progress week is drawn lighter so a short bar reads
                // as "not done yet", not "bad week".
                <Cell key={r.week} fillOpacity={i === lastIdx ? 0.5 : 1} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function formatTick(v: number): string {
  if (v >= 1000) return `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`;
  return String(v);
}
