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
  trailingWeekKeys,
  shortWeekLabel,
  formatWeekRange,
  canonicalMuscle,
  muscleRegion,
  HEVY_MUSCLE_GROUPS,
  MUSCLE_GROUP_LABELS,
  MUSCLE_REGIONS,
  MUSCLE_REGION_LABELS,
  MUSCLE_TO_REGION,
  type MuscleGroup,
  type MuscleRegion,
} from "./hevy-shared.js";
import { SectionHeading } from "./health-helpers.js";
import { useChartColors } from "./useChartColors.js";
import { ChartTooltip } from "./ChartTooltip.js";
import { EmptyState } from "./EmptyState.js";

/** Within-region shades for "by muscle" mode: each muscle takes its region's
 *  color at a decreasing opacity, so the stack reads as region bands. */
const SHADE_OPACITY = [1, 0.72, 0.5, 0.34] as const;

/**
 * Stacked bars per ISO week showing working volume by body region (default)
 * or by individual muscle. Requires `enrichWithMuscles` enabled on the Hevy
 * connector.
 *
 * Display options:
 * - `groupBy` ("region" | "muscle", default "region")
 * - `weeks` (default 8)
 * - `secondaryCredit` (0–1, default 0.5)
 * - `volumeMetric` ("tonnage" | "sets", default "tonnage")
 * - `weekStartsOn` (0=Sun, 1=Mon, default 1)
 */
export function HevyMuscleBalance({ data, options }: WidgetRenderProps) {
  const chart = useChartColors();
  const groupBy = options.groupBy === "muscle" ? "muscle" : "region";
  const weeks = Math.max(2, Number(options.weeks ?? 8) || 8);
  const secondaryCredit = Math.max(0, Math.min(1, Number(options.secondaryCredit ?? 0.5)));
  const metric = (options.volumeMetric as string) || "tonnage";
  const weekStartsOn = (Number(options.weekStartsOn ?? 1) === 0 ? 0 : 1) as 0 | 1;

  const { rows, keys } = useMemo(() => {
    if (!data || data.rows.length === 0) {
      return { rows: [] as Record<string, number | string>[], keys: [] as string[] };
    }
    const classify = (raw: string): string | null =>
      groupBy === "region" ? muscleRegion(raw) : canonicalMuscle(raw);
    const buckets = groupByWeek(data.rows, "date", weekStartsOn);
    const weekKeys = trailingWeekKeys(weeks, weekStartsOn);
    const seen = new Set<string>();
    const rows = weekKeys.map((week) => {
      const bucket = buckets.get(week) ?? [];
      const totals = new Map<string, number>();
      const add = (key: string | null, amount: number) => {
        if (!key || amount <= 0) return;
        totals.set(key, (totals.get(key) ?? 0) + amount);
        seen.add(key);
      };
      for (const r of bucket) {
        const t = String(r.setType ?? "normal");
        if (t === "warmup") continue;
        const credit = metric === "sets" ? 1 : (typeof r.volume === "number" ? r.volume : 0);
        if (credit <= 0) continue;
        const primary = classify(String(r.primaryMuscle ?? ""));
        add(primary, credit);
        // A secondary muscle in the primary's own region (e.g. a row's lats
        // + upper back) would double-count that region — credit it once.
        const credited = new Set<string>(primary ? [primary] : []);
        const sec = String(r.secondaryMuscles ?? "");
        for (const part of sec ? sec.split(",") : []) {
          const key = classify(part);
          if (!key || credited.has(key)) continue;
          credited.add(key);
          add(key, credit * secondaryCredit);
        }
      }
      const out: Record<string, number | string> = { week, label: shortWeekLabel(week) };
      for (const [k, v] of totals) out[k] = Math.round(v);
      return out;
    });
    // Stable order (canonical taxonomy) so a series keeps its color as
    // weeks scroll in and out of the window.
    const order: readonly string[] = groupBy === "region" ? MUSCLE_REGIONS : HEVY_MUSCLE_GROUPS;
    return {
      rows,
      keys: [...seen].sort((a, b) => order.indexOf(a) - order.indexOf(b)),
    };
  }, [data, weeks, secondaryCredit, metric, weekStartsOn, groupBy]);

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

  // Colors are fixed per region (7 regions ≤ 8 palette slots), so Chest is
  // always the same color whichever regions happen to be present.
  const regionColor = (r: MuscleRegion) =>
    chart.palette[MUSCLE_REGIONS.indexOf(r) % chart.palette.length]!;
  const styleFor = (key: string): { color: string; opacity: number } => {
    if (groupBy === "region") return { color: regionColor(key as MuscleRegion), opacity: 1 };
    const region = MUSCLE_TO_REGION[key as MuscleGroup];
    const siblings = HEVY_MUSCLE_GROUPS.filter((m) => MUSCLE_TO_REGION[m] === region);
    const shade = Math.max(0, siblings.indexOf(key as MuscleGroup));
    return {
      color: regionColor(region),
      opacity: SHADE_OPACITY[Math.min(shade, SHADE_OPACITY.length - 1)]!,
    };
  };
  const labelFor = (key: string) =>
    groupBy === "region"
      ? MUSCLE_REGION_LABELS[key as MuscleRegion]
      : MUSCLE_GROUP_LABELS[key as MuscleGroup];

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      <SectionHeading meta={metric === "sets" ? "Working sets" : "Volume"}>Muscle balance</SectionHeading>
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
            <CartesianGrid stroke={chart.grid} strokeDasharray={chart.gridDash} vertical={false} />
            <XAxis dataKey="label" tick={chart.tick} stroke={chart.axisLine.stroke} minTickGap={8} />
            <YAxis tick={chart.tick} stroke={chart.axisLine.stroke} />
            <Tooltip
              cursor={{ fill: chart.grid, fillOpacity: 0.35 }}
              content={
                <ChartTooltip
                  valueFormatter={(v) => Number(v).toLocaleString()}
                  labelFormatter={(label) => {
                    const row = rows.find((r) => r.label === label);
                    return row ? formatWeekRange(String(row.week)) : String(label ?? "");
                  }}
                />
              }
            />
            {keys.map((k) => {
              const s = styleFor(k);
              return (
                <Bar key={k} dataKey={k} name={labelFor(k)} stackId="m" fill={s.color} fillOpacity={s.opacity} />
              );
            })}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-surface-300 flex-shrink-0">
        {keys.map((k) => {
          const s = styleFor(k);
          return (
            <span key={k} className="inline-flex items-center gap-1 font-medium">
              <span
                className="inline-block w-2 h-2 rounded-full"
                style={{ backgroundColor: s.color, opacity: s.opacity }}
                aria-hidden
              />
              {labelFor(k)}
            </span>
          );
        })}
      </div>
    </div>
  );
}
