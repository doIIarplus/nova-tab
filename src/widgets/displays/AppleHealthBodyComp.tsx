import { useMemo, useState } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { Scale, TrendingUp } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { rollingMean, DeltaChip, formatDateLabel, localDayKey } from "./health-helpers.js";
import { KG_TO_LBS, isoDay } from "./hevy-shared.js";
import { useChartColors } from "./useChartColors.js";
import { ChartTooltip } from "./ChartTooltip.js";
import { EmptyState } from "./EmptyState.js";
import { cn } from "@/lib/cn.js";

/**
 * Body composition tracker — weight, body fat %, and BMI over time.
 * Consumes the unified Apple Health table and filters to the three
 * body-composition metrics. Shows latest values with rolling-average
 * deltas and a multi-axis trend chart.
 *
 * Display options:
 * - `weightMetric`   (string)  — metric name for weight.        Default: "weight_body_mass"
 * - `bodyFatMetric`   (string)  — metric name for body fat %.    Default: "body_fat_percentage"
 * - `bmiMetric`       (string)  — metric name for BMI.           Default: "body_mass_index"
 * - `weightUnit`      (string)  — "lb" or "kg".                  Default: "lb"
 * - `weightGoal`      (number)  — optional goal weight for reference line
 * - `bodyFatGoal`     (number)  — optional goal body fat % for reference line
 * - `bmiGoal`         (number)  — optional goal BMI for reference line
 * - `chartDays`       (number)  — number of days shown in chart. Default: 90
 * - `weightColor`     (string)  — color for weight line.   Default: theme palette blue
 * - `bodyFatColor`    (string)  — color for body fat line. Default: theme warning
 * - `bmiColor`        (string)  — color for BMI line.      Default: theme palette violet
 * - `coachTone`       (string)  — "direct" (default) or "neutral" messaging tone
 */

interface DayEntry {
  date: string;
  weight: number | null;
  bodyFat: number | null;
  bmi: number | null;
}

type Metric = "weight" | "bodyFat" | "bmi";

const METRIC_LABELS: Record<Metric, string> = {
  weight: "Weight",
  bodyFat: "Body fat",
  bmi: "BMI",
};

/** Optional numeric option: "", null, 0 or junk → null (an empty settings
 *  field used to become a goal line at 0). */
function optionalNumber(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Convert a weight sample into the display unit. Health Auto Export reports
 *  whatever unit the phone uses (`units: "kg" | "lb" | "lbs"`), which used to
 *  be shown verbatim under the configured unit label. */
function toDisplayWeight(val: number, rawUnits: unknown, display: string): number {
  const from = String(rawUnits ?? "").toLowerCase();
  const toKg = display.toLowerCase().startsWith("kg");
  if (from.startsWith("kg") && !toKg) return val * KG_TO_LBS;
  if ((from === "lb" || from === "lbs" || from.startsWith("pound")) && toKg) return val / KG_TO_LBS;
  return val;
}

export function AppleHealthBodyComp({
  data,
  options,
  dimensions,
}: WidgetRenderProps) {
  const weightMetric = (options.weightMetric as string) || "weight_body_mass";
  const bodyFatMetric =
    (options.bodyFatMetric as string) || "body_fat_percentage";
  const bmiMetric = (options.bmiMetric as string) || "body_mass_index";
  const weightUnit = (options.weightUnit as string) || "lb";
  const weightGoal = optionalNumber(options.weightGoal);
  const bodyFatGoal = optionalNumber(options.bodyFatGoal);
  const bmiGoal = optionalNumber(options.bmiGoal);
  const chartDays = Number(options.chartDays ?? 90) || 90;
  const chart = useChartColors();
  const weightColor = (options.weightColor as string) || chart.palette[4]!;
  const bodyFatColor = (options.bodyFatColor as string) || chart.warning;
  const bmiColor = (options.bmiColor as string) || chart.palette[5]!;
  const tone = (options.coachTone as string) ?? "direct";

  // ── Aggregate rows into per-day entries ──────────────────────
  const days = useMemo<DayEntry[]>(() => {
    if (!data || data.rows.length === 0) return [];
    const byDay = new Map<string, DayEntry>();

    for (const row of data.rows) {
      if (row.kind !== undefined && row.kind !== "metric") continue;
      const name = row.name;
      if (name !== weightMetric && name !== bodyFatMetric && name !== bmiMetric) continue;
      // Local calendar day (dates arrive as UTC ISO strings).
      const day = localDayKey(row.date);
      if (!day) continue;
      const rawVal = row.qty;
      let val = typeof rawVal === "number" ? rawVal : Number(rawVal);
      if (isNaN(val) || val <= 0) continue;

      let entry = byDay.get(day);
      if (!entry) {
        entry = { date: day, weight: null, bodyFat: null, bmi: null };
        byDay.set(day, entry);
      }
      if (name === weightMetric) {
        entry.weight = toDisplayWeight(val, row.units, weightUnit);
      } else if (name === bodyFatMetric) {
        // Some exporters send a 0–1 fraction; body fat under 1% isn't real.
        if (val < 1) val *= 100;
        entry.bodyFat = val;
      } else {
        entry.bmi = val;
      }
    }

    // Only keep days that have at least one body-comp measurement
    return [...byDay.values()]
      .filter((d) => d.weight != null || d.bodyFat != null || d.bmi != null)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [data, weightMetric, bodyFatMetric, bmiMetric, weightUnit]);

  // ── Active metric tab ────────────────────────────────────────
  const [selectedMetric, setActiveMetric] = useState<Metric>("weight");

  // ── Determine which metrics actually have data ───────────────
  const hasWeight = days.some((d) => d.weight != null);
  const hasBodyFat = days.some((d) => d.bodyFat != null);
  const hasBmi = days.some((d) => d.bmi != null);
  const availableMetrics = useMemo(() => {
    const m: Metric[] = [];
    if (hasWeight) m.push("weight");
    if (hasBodyFat) m.push("bodyFat");
    if (hasBmi) m.push("bmi");
    return m;
  }, [hasWeight, hasBodyFat, hasBmi]);
  // Without weight samples (body-fat-only scale, say) the default "weight"
  // tab rendered "—" and an empty chart with no tab to switch away from.
  const activeMetric: Metric = availableMetrics.includes(selectedMetric)
    ? selectedMetric
    : (availableMetrics[0] ?? "weight");

  // ── Chart data — last N days ─────────────────────────────────
  const chartData = useMemo(() => {
    if (days.length === 0) return [];
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - chartDays);
    const cutoffStr = isoDay(cutoff);
    return days
      .filter((d) => d.date >= cutoffStr)
      .map((d) => ({
        date: d.date,
        label: formatChartDate(d.date),
        weight: d.weight,
        bodyFat: d.bodyFat,
        bmi: d.bmi,
      }));
  }, [days, chartDays]);

  // ── Empty state ──────────────────────────────────────────────
  if (!data || days.length === 0) {
    return (
      <EmptyState
        icon={Scale}
        title="No body composition data"
        hint="Bind Apple Health (weight_body_mass / body_fat_percentage / body_mass_index)"
      />
    );
  }

  // ── Latest values + deltas ───────────────────────────────────
  // Each metric uses its OWN latest reading: a BMI-only day after the last
  // weigh-in used to blank the weight hero ("—") and its delta.
  const latestOf = (m: Metric) => {
    for (let i = days.length - 1; i >= 0; i--) {
      const v = days[i]![m];
      if (v != null) return { date: days[i]!.date, value: v };
    }
    return null;
  };
  /** Mean of the metric's previous 7 readings (not 7 calendar rows, which
   *  may be mostly other metrics' days). */
  const baselineOf = (m: Metric) => {
    const series = days
      .filter((d) => d[m] != null)
      .map((d) => ({ date: d.date, value: d[m] }));
    const last = series[series.length - 1];
    return last ? rollingMean(series, last.date, 7) : null;
  };
  const latestWeight = latestOf("weight");
  const latestBodyFat = latestOf("bodyFat");
  const latestBmi = latestOf("bmi");

  // Weight ~7 days ago: most recent reading in the 5–10 day window before latest
  const weightWeekAgo = latestWeight
    ? findWeightNDaysAgo(days, latestWeight.date, 7, 5, 10)
    : null;
  const weightWeekChange =
    latestWeight != null && weightWeekAgo != null
      ? latestWeight.value - weightWeekAgo
      : null;

  // ── Config per active metric ─────────────────────────────────
  const metricConfig: Record<
    Metric,
    {
      color: string;
      value: number | null;
      /** Day of `value` (each metric's own latest reading). */
      date: string;
      baseline: number | null;
      unit: string;
      decimals: number;
      goal: number | null;
      higherIsBetter: boolean;
    }
  > = {
    weight: {
      color: weightColor,
      value: latestWeight?.value ?? null,
      date: latestWeight?.date ?? "",
      baseline: baselineOf("weight"),
      unit: weightUnit,
      decimals: 1,
      goal: weightGoal,
      higherIsBetter: false,
    },
    bodyFat: {
      color: bodyFatColor,
      value: latestBodyFat?.value ?? null,
      date: latestBodyFat?.date ?? "",
      baseline: baselineOf("bodyFat"),
      unit: "%",
      decimals: 1,
      goal: bodyFatGoal,
      higherIsBetter: false,
    },
    bmi: {
      color: bmiColor,
      value: latestBmi?.value ?? null,
      date: latestBmi?.date ?? "",
      baseline: baselineOf("bmi"),
      unit: "",
      decimals: 1,
      goal: bmiGoal,
      higherIsBetter: false,
    },
  };

  const active = metricConfig[activeMetric];
  const compact = dimensions.width < 320;

  // ── All-time stats ───────────────────────────────────────────
  const allTimeValues = days
    .map((d) => d[activeMetric])
    .filter((v): v is number => v != null);
  const allTimeHigh = allTimeValues.length > 0 ? Math.max(...allTimeValues) : null;
  const allTimeLow = allTimeValues.length > 0 ? Math.min(...allTimeValues) : null;
  const totalChange =
    allTimeValues.length >= 2
      ? allTimeValues[allTimeValues.length - 1]! - allTimeValues[0]!
      : null;

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      {/* ── Metric tabs ──────────────────────────────────────── */}
      {availableMetrics.length > 1 && (
        <div className="flex gap-1 flex-shrink-0">
          {availableMetrics.map((m) => {
            const cfg = metricConfig[m];
            return (
              <button
                key={m}
                type="button"
                onClick={() => setActiveMetric(m)}
                aria-pressed={activeMetric === m}
                className={cn(
                  "flex-1 min-w-0 truncate px-2 py-1.5 rounded-lg text-sm font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                  activeMetric === m
                    ? "bg-surface-700/80 text-surface-50"
                    : "text-surface-400 hover:text-surface-200 hover:bg-surface-800/40",
                )}
              >
                <span
                  className="inline-block w-2 h-2 rounded-full mr-1.5"
                  style={{ backgroundColor: cfg.color }}
                  aria-hidden
                />
                {METRIC_LABELS[m]}
              </button>
            );
          })}
        </div>
      )}

      {/* ── Hero stat ────────────────────────────────────────── */}
      <div className="flex items-baseline flex-wrap gap-x-3 gap-y-1 flex-shrink-0 px-1">
        <div className="flex items-baseline gap-1.5">
          <span className="text-3xl font-light tracking-tight tabular-nums text-surface-50 leading-none">
            {active.value != null ? active.value.toFixed(active.decimals) : "—"}
          </span>
          {active.unit && (
            <span className="text-sm text-surface-400">{active.unit}</span>
          )}
        </div>
        <DeltaChip
          current={active.value}
          baseline={active.baseline}
          unit={active.unit}
          higherIsBetter={active.higherIsBetter}
          decimals={active.decimals}
        />
      </div>

      {/* ── Date label ───────────────────────────────────────── */}
      <div className="text-xs text-surface-500 px-1 flex-shrink-0 tabular-nums">
        {active.date ? formatDateLabel(active.date) : "—"}
        {totalChange != null && (
          <span className="ml-2 text-surface-400">
            {totalChange > 0 ? "+" : totalChange < 0 ? "−" : ""}
            {Math.abs(totalChange).toFixed(active.decimals)}
            {active.unit ? ` ${active.unit}` : ""} overall
          </span>
        )}
      </div>

      {/* ── BMI flavor text ──────────────────────────────────── */}
      {latestBmi != null && (() => {
        const flavor = bmiFlavor(latestBmi.value, tone);
        return (
          <div
            className={cn(
              "text-sm font-medium px-1 flex-shrink-0 leading-tight",
              flavor.color,
            )}
          >
            {flavor.text}
          </div>
        );
      })()}

      {/* ── Weekly weight trend flavor ───────────────────────── */}
      {weightWeekChange != null && (() => {
        const flavor = weightTrendFlavor(weightWeekChange, weightUnit, tone);
        return (
          <div
            className={cn(
              "text-sm font-medium px-1 flex-shrink-0 leading-tight",
              flavor.color,
            )}
          >
            {flavor.text}
          </div>
        );
      })()}

      {/* ── Trend chart ──────────────────────────────────────── */}
      <div className="flex-1 min-h-0">
        {chartData.length >= 2 ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chartData}
              margin={{ top: 4, right: 8, bottom: 0, left: compact ? -10 : 4 }}
            >
              <CartesianGrid
                strokeDasharray={chart.gridDash}
                stroke={chart.grid}
                vertical={false}
              />
              <XAxis
                dataKey="label"
                tick={chart.tick}
                tickLine={false}
                axisLine={false}
                interval="preserveStartEnd"
                minTickGap={40}
              />
              <YAxis
                tick={chart.tick}
                tickLine={false}
                axisLine={false}
                domain={["auto", "auto"]}
                width={compact ? 32 : 44}
              />
              <Tooltip
                content={
                  <ChartTooltip
                    valueFormatter={(value) => {
                      const n = typeof value === "number" ? value : Number(value);
                      return isNaN(n)
                        ? "—"
                        : `${n.toFixed(active.decimals)}${active.unit ? ` ${active.unit}` : ""}`;
                    }}
                  />
                }
              />
              <Line
                type="monotone"
                dataKey={activeMetric}
                name={METRIC_LABELS[activeMetric]}
                stroke={active.color}
                strokeWidth={2}
                dot={chartData.length <= 30}
                activeDot={{ r: 4, strokeWidth: 0 }}
                connectNulls
              />
              {active.goal != null && (
                <ReferenceLine
                  y={active.goal}
                  stroke={active.color}
                  strokeDasharray="6 4"
                  strokeOpacity={0.5}
                  label={{
                    value: "Goal",
                    position: "right",
                    fill: active.color,
                    fontSize: 12,
                    opacity: 0.7,
                  }}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <EmptyState
            icon={TrendingUp}
            title="Not enough data for a trend"
            hint="Need at least 2 data points"
          />
        )}
      </div>

      {/* ── Summary row ──────────────────────────────────────── */}
      {allTimeHigh != null && allTimeLow != null && (
        <div className="flex items-center justify-between text-xs text-surface-400 px-1 flex-shrink-0">
          <span className="tabular-nums">
            Low: {allTimeLow.toFixed(active.decimals)}
            {active.unit ? ` ${active.unit}` : ""}
          </span>
          <span className="tabular-nums">
            High: {allTimeHigh.toFixed(active.decimals)}
            {active.unit ? ` ${active.unit}` : ""}
          </span>
          <span className="tabular-nums">
            {chartData.length} readings ({chartDays}d)
          </span>
        </div>
      )}
    </div>
  );
}

/** Most recent weight reading from a window N±tolerance days before the
 *  anchor date. Returns null if no reading falls in the window. */
function findWeightNDaysAgo(
  days: DayEntry[],
  anchorDate: string,
  target: number,
  minDays: number,
  maxDays: number,
): number | null {
  const anchor = new Date(anchorDate + "T00:00:00");
  if (isNaN(anchor.getTime())) return null;
  let best: { diff: number; value: number } | null = null;
  for (const d of days) {
    if (d.weight == null) continue;
    const dt = new Date(d.date + "T00:00:00");
    if (isNaN(dt.getTime())) continue;
    const daysBack = Math.round((anchor.getTime() - dt.getTime()) / 86400000);
    if (daysBack < minDays || daysBack > maxDays) continue;
    const diff = Math.abs(daysBack - target);
    if (!best || diff < best.diff) best = { diff, value: d.weight };
  }
  return best?.value ?? null;
}

/** Weekly weight change flavor — positive = gained, negative = lost.
 *  Thresholds scale with unit (lb vs kg). `tone` picks between the default
 *  "direct" copy and neutral, factual equivalents of the same data. */
function weightTrendFlavor(
  change: number,
  unit: string,
  tone = "direct",
): { text: string; color: string } {
  const isKg = unit.toLowerCase().startsWith("kg");
  const big = isKg ? 1.5 : 3;
  const small = isKg ? 0.5 : 1;
  const abs = Math.abs(change);
  const amount = `${abs.toFixed(1)} ${unit}`;
  const neutral = tone === "neutral";
  if (change <= -big)
    return {
      text: neutral
        ? `Down ${amount} this week — a fast rate of loss.`
        : `Down ${amount} this week — melting off. Keep it up.`,
      color: "text-success-default",
    };
  if (change <= -small)
    return {
      text: neutral
        ? `Down ${amount} this week.`
        : `Down ${amount} this week. Trending right.`,
      color: "text-success-default",
    };
  if (change < small) return { text: "Holding steady this week.", color: "text-surface-300" };
  if (change < big)
    return {
      text: neutral
        ? `Up ${amount} this week.`
        : `Up ${amount} this week — watch the snacks.`,
      color: "text-warning-default",
    };
  return {
    text: neutral
      ? `Up ${amount} this week — a fast rate of gain.`
      : `Up ${amount} in a week, fatass. Stop eating like shit.`,
    color: "text-warning-strong",
  };
}

/** Flavor text + color class keyed to standard BMI categories. `tone` picks
 *  between the default "direct" copy and neutral, factual equivalents. */
function bmiFlavor(bmi: number, tone = "direct"): { text: string; color: string } {
  const neutral = tone === "neutral";
  if (bmi < 16)
    return {
      text: neutral
        ? "BMI in the severely underweight range — consider seeing a doctor."
        : "Severely underweight — go see a doctor.",
      color: "text-danger-default",
    };
  if (bmi < 18.5)
    return {
      text: neutral ? "BMI in the underweight range." : "Underweight. Eat a sandwich.",
      color: "text-warning-default",
    };
  if (bmi < 25)
    return {
      text: neutral ? "BMI in the healthy range." : "Dialed in. Keep it up.",
      color: "text-success-default",
    };
  if (bmi < 27)
    return {
      text: neutral ? "BMI slightly above the healthy range." : "A touch soft. Hit the gym.",
      color: "text-warning-default",
    };
  if (bmi < 30)
    return {
      text: neutral ? "BMI in the overweight range." : "Overweight, fatass. Get to the gym.",
      color: "text-warning-strong",
    };
  if (bmi < 35)
    return {
      text: neutral
        ? "BMI in the obese range."
        : "Obese. Put the fork down and go lift something.",
      color: "text-danger-default",
    };
  if (bmi < 40)
    return {
      text: neutral
        ? "BMI in the severely obese range."
        : "Seriously obese, fatass. The gym is calling.",
      color: "text-danger-default",
    };
  return {
    text: neutral
      ? "BMI in the very high range — worth discussing with a doctor."
      : "Morbidly obese. Please, for the love of god, go to the gym.",
    color: "text-danger-strong",
  };
}

/** "2026-04-17" → "Apr 17" */
function formatChartDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });
}
