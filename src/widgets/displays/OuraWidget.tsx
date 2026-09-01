import { useState, useEffect, useMemo } from "react";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, ReferenceArea,
} from "recharts";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { cn } from "@/lib/cn.js";
import { Moon, Activity, Zap, Heart } from "lucide-react";
import { useChartColors } from "./useChartColors.js";
import { EmptyState } from "./EmptyState.js";
import {
  formatHoursShort,
  formatClockTime,
  rollingMean,
  scoreBand,
  DeltaChip,
  DateNavHeader,
  StageStat,
  SLEEP_STAGE_COLORS,
  SLEEP_STAGE_LABELS,
  formatDateLabel,
} from "./health-helpers.js";

/** SVG ring gauge component */
function ScoreRing({
  score,
  label,
  color,
  icon,
  size = 120,
}: {
  score: number | null;
  label?: string;
  color: string;
  icon?: React.ReactNode;
  size?: number;
}) {
  const strokeWidth = 8;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = score != null ? Math.min(score / 100, 1) : 0;
  const dashOffset = circumference * (1 - progress);

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-surface-800"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: "stroke-dashoffset 0.8s ease" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          {icon}
          <span className="text-5xl font-light tabular-nums text-surface-100 leading-none">
            {score ?? "—"}
          </span>
        </div>
      </div>
      {label && <span className="text-sm text-surface-300 font-medium">{label}</span>}
    </div>
  );
}

export function OuraWidget({ data }: WidgetRenderProps) {
  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={Activity}
        title="No Oura data"
        hint="Connect an Oura Ring source"
      />
    );
  }

  const fields = Object.keys(data.fields);
  // Prefer the `dataset` provenance column stamped by the service worker;
  // fall back to duck-typing field names for data cached before stamping.
  const datasetKind = String(data.rows[0]?.dataset ?? "");
  const isHeartRate = datasetKind === "heart_rate" || fields.includes("bpm");
  const isSleepStages = datasetKind === "sleep" || fields.includes("sleepPhases");

  if (isHeartRate) return <HeartRateView data={data} />;
  if (isSleepStages) return <SleepStagesView data={data} />;
  return <DailyRollupView data={data} fields={fields} datasetKind={datasetKind} />;
}

/** Daily score + stats view for daily_sleep / daily_activity / daily_readiness.
 *
 *  Design: the score ring is the hero. Beneath it is a quality band label
 *  ("Optimal"/"Good"/"Fair") so the raw number has context. Then 3 prioritized
 *  supporting stats (the ones a user actually glances for — total sleep,
 *  steps, resting HR) with DeltaChips comparing to the 7-day baseline.
 *  History navigation is secondary — a row of 7 trend bars at the bottom
 *  that users can click to jump to that day. */
function DailyRollupView({
  data,
  fields,
  datasetKind,
}: {
  data: NonNullable<WidgetRenderProps["data"]>;
  fields: string[];
  datasetKind: string;
}) {
  const isSleep =
    datasetKind === "daily_sleep" ||
    fields.includes("totalSleepScore") ||
    fields.includes("totalSleep");
  const isActivity = datasetKind === "daily_activity" || fields.includes("steps");
  const isReadiness = datasetKind === "daily_readiness" || fields.includes("recoveryIndex");

  // Sort rows by date ascending so trend/baseline math is correct regardless
  // of how the connector emits them.
  const sortedRows = useMemo(() => {
    return [...data.rows].sort((a, b) =>
      String(a.date ?? "").localeCompare(String(b.date ?? "")),
    );
  }, [data.rows]);

  const availableDates = useMemo(() => {
    const set = new Set<string>();
    for (const r of sortedRows) {
      const d = (r.date ?? "") as string;
      if (d) set.add(d.slice(0, 10));
    }
    return Array.from(set).sort();
  }, [sortedRows]);

  const [selectedDate, setSelectedDate] = useState<string>(
    () => availableDates[availableDates.length - 1] ?? "",
  );

  useEffect(() => {
    if (availableDates.length > 0 && !availableDates.includes(selectedDate)) {
      setSelectedDate(availableDates[availableDates.length - 1]!);
    }
  }, [availableDates, selectedDate]);

  const selected = useMemo(() => {
    const match = sortedRows.find(
      (r) => String(r.date ?? "").slice(0, 10) === selectedDate,
    );
    return match ?? sortedRows[sortedRows.length - 1]!;
  }, [sortedRows, selectedDate]);

  // 7-day trend ending at (and including) selected, for the bottom bar strip
  const trend = useMemo(() => {
    const keyed = sortedRows.map((r) => ({
      date: String(r.date ?? "").slice(0, 10),
      score: (r.score ?? 0) as number,
    }));
    const endIdx = keyed.findIndex((r) => r.date === selectedDate);
    const end = endIdx >= 0 ? endIdx + 1 : keyed.length;
    const start = Math.max(0, end - 7);
    return keyed.slice(start, end);
  }, [sortedRows, selectedDate]);

  // Baseline: 7-day rolling mean of a field, ending BEFORE selected date.
  const baseline = useMemo(() => {
    const series = (field: string) =>
      sortedRows.map((r) => ({
        date: String(r.date ?? "").slice(0, 10),
        value: (r[field] ?? null) as number | null,
      }));
    return {
      score: rollingMean(series("score"), selectedDate),
      totalSleepScore: rollingMean(series("totalSleepScore"), selectedDate),
      efficiencyScore: rollingMean(series("efficiencyScore"), selectedDate),
      restfulnessScore: rollingMean(series("restfulnessScore"), selectedDate),
      steps: rollingMean(series("steps"), selectedDate),
      activeCalories: rollingMean(series("activeCalories"), selectedDate),
      highActivity: rollingMean(series("highActivity"), selectedDate),
      restingHeartRate: rollingMean(series("restingHeartRate"), selectedDate),
      hrvBalance: rollingMean(series("hrvBalance"), selectedDate),
      recoveryIndex: rollingMean(series("recoveryIndex"), selectedDate),
    };
  }, [sortedRows, selectedDate]);

  const idx = availableDates.indexOf(selectedDate);
  const canPrev = idx > 0;
  const canNext = idx >= 0 && idx < availableDates.length - 1;
  const goPrev = () => canPrev && setSelectedDate(availableDates[idx - 1]!);
  const goNext = () => canNext && setSelectedDate(availableDates[idx + 1]!);

  const score = selected.score as number | null;
  const band = scoreBand(score);
  const chart = useChartColors();

  const headerIcon =
    isSleep ? <Moon size={20} className="text-indigo-400" />
    : isActivity ? <Activity size={20} className="text-emerald-400" />
    : isReadiness ? <Zap size={20} className="text-blue-400" />
    : undefined;

  const ringColor = isSleep
    ? chart.accent
    : isActivity
      ? chart.palette[6]!
      : chart.palette[4]!;

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      {/* Date selector */}
      <DateNavHeader
        icon={headerIcon}
        label={selectedDate ? formatDateLabel(selectedDate) : "—"}
        canPrev={canPrev}
        canNext={canNext}
        onPrev={goPrev}
        onNext={goNext}
      />

      {/* Hero: score ring + quality band + delta vs 7-day avg */}
      <div className="flex flex-col items-center gap-1 flex-shrink-0">
        <ScoreRing score={score} color={ringColor} size={130} />
        <div className={cn("text-sm font-semibold mt-1", band.color)}>{band.label}</div>
        <DeltaChip current={score} baseline={baseline.score} />
      </div>

      {/* Three prioritized supporting stats */}
      <div className="grid grid-cols-3 gap-2 flex-shrink-0">
        {isSleep && (
          <>
            {/* daily_sleep only carries contributor sub-scores (1–100), not
                durations — durations live in the Sleep Stages data type. */}
            <PriorityStat
              label="Sleep time"
              value={
                selected.totalSleepScore != null
                  ? `${Math.round(selected.totalSleepScore as number)}`
                  : "—"
              }
              delta={<DeltaChip current={selected.totalSleepScore as number | null} baseline={baseline.totalSleepScore} />}
            />
            <PriorityStat
              label="Efficiency"
              value={
                selected.efficiencyScore != null
                  ? `${Math.round(selected.efficiencyScore as number)}`
                  : "—"
              }
              delta={<DeltaChip current={selected.efficiencyScore as number | null} baseline={baseline.efficiencyScore} />}
            />
            <PriorityStat
              label="Restfulness"
              value={
                selected.restfulnessScore != null
                  ? `${Math.round(selected.restfulnessScore as number)}`
                  : "—"
              }
              delta={<DeltaChip current={selected.restfulnessScore as number | null} baseline={baseline.restfulnessScore} />}
            />
          </>
        )}
        {isActivity && (
          <>
            <PriorityStat
              label="Steps"
              value={
                selected.steps != null
                  ? (selected.steps as number).toLocaleString()
                  : "—"
              }
              delta={<DeltaChip current={selected.steps as number | null} baseline={baseline.steps} />}
            />
            <PriorityStat
              label="Active"
              value={
                selected.activeCalories != null
                  ? Math.round(selected.activeCalories as number).toString()
                  : "—"
              }
              unit="kcal"
              delta={<DeltaChip current={selected.activeCalories as number | null} baseline={baseline.activeCalories} unit="kcal" />}
            />
            <PriorityStat
              label="High"
              value={
                selected.highActivity != null
                  ? `${Math.round(selected.highActivity as number)}m`
                  : "—"
              }
              delta={<DeltaChip current={selected.highActivity as number | null} baseline={baseline.highActivity} unit="m" />}
            />
          </>
        )}
        {isReadiness && (
          <>
            <PriorityStat
              label="Resting HR"
              value={
                selected.restingHeartRate != null
                  ? `${Math.round(selected.restingHeartRate as number)}`
                  : "—"
              }
              unit="bpm"
              delta={<DeltaChip current={selected.restingHeartRate as number | null} baseline={baseline.restingHeartRate} unit="bpm" higherIsBetter={false} />}
            />
            <PriorityStat
              label="HRV Balance"
              value={
                selected.hrvBalance != null
                  ? `${Math.round(selected.hrvBalance as number)}`
                  : "—"
              }
              delta={<DeltaChip current={selected.hrvBalance as number | null} baseline={baseline.hrvBalance} />}
            />
            <PriorityStat
              label="Recovery"
              value={
                selected.recoveryIndex != null
                  ? `${Math.round(selected.recoveryIndex as number)}`
                  : "—"
              }
              delta={<DeltaChip current={selected.recoveryIndex as number | null} baseline={baseline.recoveryIndex} />}
            />
          </>
        )}
      </div>

      {/* Mini trend — last 7 days. Clickable for quick navigation. */}
      {trend.length > 1 && (
        <div className="flex flex-col gap-1 px-1 flex-shrink-0">
          <div className="flex items-center justify-between text-xs text-surface-400">
            <span>Last {trend.length} days</span>
          </div>
          <div className="flex items-end gap-1 h-10">
            {trend.map((t, i) => {
              const max = Math.max(...trend.map((x) => x.score), 1);
              const h = Math.max(6, (t.score / max) * 40);
              const isSelected = t.date === selectedDate;
              return (
                <button
                  key={`bar-${i}`}
                  type="button"
                  onClick={() => setSelectedDate(t.date)}
                  className={cn(
                    "flex-1 rounded-sm transition-all cursor-pointer hover:opacity-100",
                    isSelected ? "opacity-100" : "opacity-60 hover:opacity-85",
                  )}
                  style={{
                    height: h,
                    backgroundColor: isSelected ? ringColor : "var(--color-surface-600)",
                  }}
                  title={`${t.date}: ${t.score}`}
                />
              );
            })}
          </div>
          <div className="flex items-center gap-1">
            {trend.map((t, i) => {
              const day = parseInt(t.date.slice(-2), 10);
              const isSelected = t.date === selectedDate;
              return (
                <span
                  key={`lbl-${i}`}
                  className={cn(
                    "flex-1 text-center text-xs tabular-nums leading-none",
                    isSelected ? "text-surface-100 font-semibold" : "text-surface-400",
                  )}
                >
                  {isNaN(day) ? "" : day}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/** Big-value stat cell for the daily rollup. Groups a label (small),
 *  a primary value (large), optional unit, and a DeltaChip beneath. */
function PriorityStat({
  label,
  value,
  unit,
  delta,
}: {
  label: string;
  value: string;
  unit?: string;
  delta?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-md bg-surface-800/40 py-2 px-1.5">
      <span className="text-xs text-surface-300 font-medium">{label}</span>
      <span className="text-xl tabular-nums font-light text-surface-100 mt-0.5 leading-none">
        {value}
        {unit && <span className="text-sm text-surface-500 ml-1">{unit}</span>}
      </span>
      {delta && <div className="mt-1">{delta}</div>}
    </div>
  );
}

/* ── Heart rate helpers ── */

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatHourTick(v: number): string {
  const h = Math.floor(v / 60);
  if (h === 0 || h === 24) return "12a";
  if (h === 12) return "12p";
  return h < 12 ? `${h}a` : `${h - 12}p`;
}

/** Pick nice hour ticks within a [min, max] minutes-of-day domain */
function computeHourTicks(domain: [number, number]): number[] {
  const span = domain[1] - domain[0];
  if (span <= 0) return [];
  const interval =
    span > 18 * 60 ? 4 * 60
    : span > 10 * 60 ? 3 * 60
    : span > 6 * 60 ? 2 * 60
    : 60;
  const first = Math.ceil(domain[0] / interval) * interval;
  const ticks: number[] = [];
  for (let t = first; t <= domain[1]; t += interval) ticks.push(t);
  return ticks;
}

function formatMinuteAsTime(v: number): string {
  const h = Math.floor(v / 60);
  const m = v % 60;
  const ampm = h < 12 ? "AM" : "PM";
  const hr = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${hr}:${String(m).padStart(2, "0")} ${ampm}`;
}

interface HeartRateTooltipPayload {
  t: number;
  bpm: number;
}

function HeartRateTooltip({ active, payload }: {
  active?: boolean;
  payload?: { payload: HeartRateTooltipPayload }[];
}) {
  if (!active || !payload?.length) return null;
  const p = payload[0]!.payload;
  return (
    <div className="rounded-lg border border-surface-700/60 bg-surface-900/95 backdrop-blur px-3 py-2 shadow-xl">
      <div className="text-sm text-surface-300 tabular-nums">{formatMinuteAsTime(p.t)}</div>
      <div className="flex items-baseline gap-2 mt-1">
        <Heart size={16} className="text-red-400" />
        <span className="text-xl font-semibold text-surface-100 tabular-nums">{p.bpm}</span>
        <span className="text-sm text-surface-400">bpm</span>
      </div>
    </div>
  );
}

/** 24-hour heart rate view with date selector and hover chart */
function HeartRateView({ data }: { data: NonNullable<WidgetRenderProps["data"]> }) {
  const rows = data.rows;
  const chart = useChartColors();

  // Group all bpm samples by local-date key once, so we can compute both the
  // selected day's points and the 7-day baseline without re-scanning `rows`.
  const byDay = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const r of rows) {
      const ts = (r.timestamp ?? "") as string;
      const bpm = r.bpm as number | null;
      if (!ts || bpm == null) continue;
      const d = new Date(ts);
      if (isNaN(d.getTime())) continue;
      const key = toLocalDateKey(d);
      const arr = map.get(key) ?? [];
      arr.push(bpm);
      map.set(key, arr);
    }
    return map;
  }, [rows]);

  const availableDates = useMemo(() => {
    return Array.from(byDay.keys()).sort();
  }, [byDay]);

  const [selectedDate, setSelectedDate] = useState<string>(
    () => availableDates[availableDates.length - 1] ?? toLocalDateKey(new Date()),
  );

  // Clamp selection when dataset changes (e.g., refresh brings in new days)
  useEffect(() => {
    if (availableDates.length > 0 && !availableDates.includes(selectedDate)) {
      setSelectedDate(availableDates[availableDates.length - 1]!);
    }
  }, [availableDates, selectedDate]);

  // Points for the selected day: minutes-since-midnight + bpm
  const dayPoints = useMemo(() => {
    const points: HeartRateTooltipPayload[] = [];
    for (const r of rows) {
      const ts = (r.timestamp ?? "") as string;
      const bpm = r.bpm as number | null;
      if (!ts || bpm == null) continue;
      const d = new Date(ts);
      if (isNaN(d.getTime())) continue;
      if (toLocalDateKey(d) !== selectedDate) continue;
      points.push({ t: d.getHours() * 60 + d.getMinutes(), bpm });
    }
    return points.sort((a, b) => a.t - b.t);
  }, [rows, selectedDate]);

  const stats = useMemo(() => {
    if (dayPoints.length === 0) return { min: null, avg: null, max: null };
    const vals = dayPoints.map((p) => p.bpm);
    return {
      min: Math.min(...vals),
      max: Math.max(...vals),
      avg: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length),
    };
  }, [dayPoints]);

  // 7-day baseline — mean of each prior day's min/avg/max (not a pooled mean
  // across all raw samples, so a single long workout day can't skew it).
  const baseline = useMemo(() => {
    const idx = availableDates.indexOf(selectedDate);
    if (idx <= 0) return { min: null, avg: null, max: null };
    const start = Math.max(0, idx - 7);
    const prior = availableDates.slice(start, idx);
    const mins: number[] = [];
    const avgs: number[] = [];
    const maxs: number[] = [];
    for (const key of prior) {
      const vals = byDay.get(key);
      if (!vals || vals.length === 0) continue;
      mins.push(Math.min(...vals));
      maxs.push(Math.max(...vals));
      avgs.push(vals.reduce((a, b) => a + b, 0) / vals.length);
    }
    const mean = (arr: number[]) =>
      arr.length === 0 ? null : arr.reduce((a, b) => a + b, 0) / arr.length;
    return { min: mean(mins), avg: mean(avgs), max: mean(maxs) };
  }, [availableDates, byDay, selectedDate]);

  const idx = availableDates.indexOf(selectedDate);
  const canPrev = idx > 0;
  const canNext = idx >= 0 && idx < availableDates.length - 1;
  const goPrev = () => canPrev && setSelectedDate(availableDates[idx - 1]!);
  const goNext = () => canNext && setSelectedDate(availableDates[idx + 1]!);

  // Tight x-domain fitted to the actual data — the right edge is the last
  // reading (which for today is effectively "now") so the line is flush.
  const xDomain: [number, number] = useMemo(() => {
    if (dayPoints.length === 0) return [0, 1440];
    return [dayPoints[0]!.t, dayPoints[dayPoints.length - 1]!.t];
  }, [dayPoints]);
  const xTicks = useMemo(() => computeHourTicks(xDomain), [xDomain]);

  // Y-domain padded by 10% of range for headroom
  const yDomain = useMemo((): [number, number] => {
    if (!stats.min || !stats.max) return [40, 120];
    const pad = Math.max(5, Math.round((stats.max - stats.min) * 0.15));
    return [Math.max(0, stats.min - pad), stats.max + pad];
  }, [stats.min, stats.max]);

  return (
    <div className="h-full flex flex-col gap-3">
      {/* Date selector */}
      <DateNavHeader
        icon={<Heart size={20} className="text-red-400" />}
        label={formatDateLabel(selectedDate)}
        canPrev={canPrev}
        canNext={canNext}
        onPrev={goPrev}
        onNext={goNext}
      />

      {/* Stats: Resting (min), Avg, Peak (max) with delta vs 7-day baseline.
          For HR, lower is generally calmer/more recovered → higherIsBetter=false. */}
      <div className="grid grid-cols-3 gap-2 flex-shrink-0">
        <HRStat
          label="Resting"
          value={stats.min}
          baseline={baseline.min}
          color="text-blue-300"
        />
        <HRStat
          label="Avg"
          value={stats.avg}
          baseline={baseline.avg}
          color="text-surface-100"
        />
        <HRStat
          label="Peak"
          value={stats.max}
          baseline={baseline.max}
          color="text-red-300"
        />
      </div>

      {/* Chart */}
      <div className="flex-1 min-h-0">
        {dayPoints.length === 0 ? (
          <EmptyState icon={Heart} title="No readings on this day" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dayPoints} margin={{ top: 6, right: 8, bottom: 2, left: 0 }}>
              <defs>
                <linearGradient id="hrGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={chart.negative} stopOpacity={0.45} />
                  <stop offset="100%" stopColor={chart.negative} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} vertical={false} />
              <XAxis
                dataKey="t"
                type="number"
                domain={xDomain}
                ticks={xTicks}
                tickFormatter={formatHourTick}
                tick={chart.tick}
                axisLine={chart.axisLine}
                tickLine={false}
                allowDataOverflow
                interval={0}
                padding={{ left: 0, right: 0 }}
              />
              <YAxis
                tick={chart.tick}
                axisLine={false}
                tickLine={false}
                width={36}
                domain={yDomain}
                allowDecimals={false}
              />
              {stats.avg != null && (
                <ReferenceLine
                  y={stats.avg}
                  stroke={chart.grid}
                  strokeDasharray="2 4"
                  strokeWidth={1}
                />
              )}
              {baseline.avg != null && (
                <ReferenceLine
                  y={Math.round(baseline.avg)}
                  stroke={chart.tick.fill}
                  strokeDasharray="4 4"
                  strokeOpacity={0.6}
                  strokeWidth={1}
                  label={{
                    value: "7d avg",
                    position: "right",
                    fill: chart.tick.fill,
                    fontSize: 12,
                  }}
                />
              )}
              <Tooltip
                content={<HeartRateTooltip />}
                cursor={{ stroke: chart.negative, strokeWidth: 1, strokeDasharray: "3 3" }}
              />
              <Area
                type="monotone"
                dataKey="bpm"
                stroke={chart.negative}
                strokeWidth={1.75}
                fill="url(#hrGradient)"
                activeDot={{
                  r: 4,
                  stroke: chart.negative,
                  strokeWidth: 2,
                  fill: "var(--color-surface-50)",
                }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

function StatBlock({ label, value, color, unit }: { label: string; value: number | null; color: string; unit?: string }) {
  return (
    <div className="flex flex-col items-center rounded-md bg-surface-800/40 py-2 px-1.5">
      <span className={cn("text-2xl tabular-nums font-light leading-tight", color)}>
        {value != null ? value : "—"}
        {value != null && unit && <span className="text-sm text-surface-500 ml-1">{unit}</span>}
      </span>
      <span className="text-xs text-surface-300 mt-1 font-medium">{label}</span>
    </div>
  );
}

/** HR-specific stat cell with baseline delta. Color is the big value's tint;
 *  lower is better for resting and avg (parasympathetic recovery), peak is
 *  more ambiguous but we still flag higher-than-baseline as neutral-to-bad. */
function HRStat({
  label,
  value,
  baseline,
  color,
}: {
  label: string;
  value: number | null;
  baseline: number | null;
  color: string;
}) {
  return (
    <div className="flex flex-col items-center rounded-md bg-surface-800/40 py-2 px-1.5">
      <span className="text-xs text-surface-300 font-medium">{label}</span>
      <span className={cn("text-2xl tabular-nums font-light leading-none mt-0.5", color)}>
        {value != null ? value : "—"}
      </span>
      <div className="mt-1 h-4">
        <DeltaChip
          current={value}
          baseline={baseline}
          unit="bpm"
          higherIsBetter={false}
        />
      </div>
    </div>
  );
}

/* ── Sleep stages helpers ── */

type SleepStage = 1 | 2 | 3 | 4;

const STAGE_LABEL: Record<SleepStage, string> = {
  1: SLEEP_STAGE_LABELS.deep,
  2: SLEEP_STAGE_LABELS.light,
  3: SLEEP_STAGE_LABELS.rem,
  4: SLEEP_STAGE_LABELS.awake,
};

/** Oura hypnogram stages mapped onto the canonical shared sleep-stage
 *  palette (Oura "light" = SLEEP_STAGE_COLORS.light). */
const STAGE_COLOR: Record<SleepStage, string> = {
  1: SLEEP_STAGE_COLORS.deep,
  2: SLEEP_STAGE_COLORS.light,
  3: SLEEP_STAGE_COLORS.rem,
  4: SLEEP_STAGE_COLORS.awake,
};

function formatClockShort(ms: number): string {
  const d = new Date(ms);
  const h = d.getHours();
  const m = d.getMinutes();
  const ampm = h < 12 ? "a" : "p";
  const hr = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return m === 0 ? `${hr}${ampm}` : `${hr}:${String(m).padStart(2, "0")}${ampm}`;
}

function formatClockLong(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

interface SleepPoint {
  t: number;
  stage: SleepStage;
}

function SleepStageTooltip({ active, payload }: {
  active?: boolean;
  payload?: { payload: SleepPoint }[];
}) {
  if (!active || !payload?.length) return null;
  const p = payload[0]!.payload;
  const stage = p.stage;
  const label = STAGE_LABEL[stage] ?? "";
  const color = STAGE_COLOR[stage] ?? "var(--color-surface-200)";
  return (
    <div className="rounded-lg border border-surface-700/60 bg-surface-900/95 backdrop-blur px-3 py-2 shadow-xl">
      <div className="text-sm text-surface-300 tabular-nums">{formatClockLong(p.t)}</div>
      <div className="flex items-baseline gap-2 mt-1">
        <span className="inline-block w-3 h-3 rounded-sm" style={{ background: color }} />
        <span className="text-lg font-semibold tabular-nums" style={{ color }}>{label}</span>
      </div>
    </div>
  );
}

/** Nightly sleep-stages view with date selector and hypnogram */
function SleepStagesView({ data }: { data: NonNullable<WidgetRenderProps["data"]> }) {
  const rows = data.rows;
  const chart = useChartColors();

  // Unique sleep-day keys (Oura's "day" already represents the wake date)
  const availableDates = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      const d = (r.date ?? "") as string;
      if (d) set.add(d);
    }
    return Array.from(set).sort();
  }, [rows]);

  const [selectedDate, setSelectedDate] = useState<string>(
    () => availableDates[availableDates.length - 1] ?? "",
  );

  useEffect(() => {
    if (availableDates.length > 0 && !availableDates.includes(selectedDate)) {
      setSelectedDate(availableDates[availableDates.length - 1]!);
    }
  }, [availableDates, selectedDate]);

  // All sessions that map to the selected wake day
  const sessions = useMemo(
    () => rows.filter((r) => ((r.date ?? "") as string) === selectedDate),
    [rows, selectedDate],
  );

  // Expand each session's hypnogram into {t, stage} points. Each char = 5 min.
  const points = useMemo<SleepPoint[]>(() => {
    const all: SleepPoint[] = [];
    for (const s of sessions) {
      const phases = (s.sleepPhases ?? "") as string;
      const startIso = (s.bedtimeStart ?? "") as string;
      if (!phases || !startIso) continue;
      const start = new Date(startIso).getTime();
      if (isNaN(start)) continue;
      for (let i = 0; i < phases.length; i++) {
        const n = parseInt(phases[i]!, 10);
        if (n < 1 || n > 4 || isNaN(n)) continue;
        all.push({ t: start + i * 5 * 60 * 1000, stage: n as SleepStage });
      }
      // Extend the last sample so stepAfter draws its final segment
      const lastN = parseInt(phases[phases.length - 1] ?? "", 10);
      if (lastN >= 1 && lastN <= 4) {
        all.push({ t: start + phases.length * 5 * 60 * 1000, stage: lastN as SleepStage });
      }
    }
    return all.sort((a, b) => a.t - b.t);
  }, [sessions]);

  // Primary session (for the summary row)
  const summary = sessions[0];

  const xDomain: [number, number] = useMemo(() => {
    if (points.length === 0) return [0, 1];
    return [points[0]!.t, points[points.length - 1]!.t];
  }, [points]);

  const xTicks = useMemo<number[]>(() => {
    if (points.length === 0) return [];
    const span = xDomain[1] - xDomain[0];
    const hourMs = 3600000;
    const hours = span / hourMs;
    const interval = hours > 10 ? 2 * hourMs : hourMs;
    // Round start up to the next whole hour
    const startDate = new Date(xDomain[0]);
    startDate.setMinutes(0, 0, 0);
    let first = startDate.getTime();
    if (first < xDomain[0]) first += hourMs;
    const ticks: number[] = [];
    for (let t = first; t <= xDomain[1]; t += interval) ticks.push(t);
    return ticks;
  }, [xDomain, points.length]);

  const idx = availableDates.indexOf(selectedDate);
  const canPrev = idx > 0;
  const canNext = idx >= 0 && idx < availableDates.length - 1;
  const goPrev = () => canPrev && setSelectedDate(availableDates[idx - 1]!);
  const goNext = () => canNext && setSelectedDate(availableDates[idx + 1]!);

  const stageTickFormatter = (v: number) => STAGE_LABEL[v as SleepStage] ?? "";

  return (
    <div className="h-full flex flex-col gap-3">
      {/* Date selector */}
      <DateNavHeader
        icon={<Moon size={20} className="text-indigo-400" />}
        label={selectedDate ? formatDateLabel(selectedDate) : "—"}
        sub={
          summary?.bedtimeStart && summary?.bedtimeEnd
            ? `${formatClockTime(summary.bedtimeStart as string)} → ${formatClockTime(summary.bedtimeEnd as string)}`
            : undefined
        }
        canPrev={canPrev}
        canNext={canNext}
        onPrev={goPrev}
        onNext={goNext}
      />

      {/* Hero: total sleep, then three stage cards with hours + % of total.
          Target ranges per typical adult guidelines: Deep 13-23%, REM 20-25%. */}
      {summary && (
        <div className="flex items-center justify-center gap-4 flex-shrink-0">
          <div className="flex flex-col items-center">
            <span className="text-xs text-surface-300 font-medium">Total</span>
            <span className="text-3xl tabular-nums font-light text-surface-100 leading-none mt-1">
              {formatHoursShort(summary.totalSleep as number | null)}
            </span>
            <span className={cn("text-xs mt-1 font-semibold", scoreBand(summary.score as number | null).color)}>
              {scoreBand(summary.score as number | null).label || (summary.score != null ? `Score ${summary.score}` : "")}
            </span>
          </div>
        </div>
      )}

      {/* Stage breakdown: hours + % of total with target status pill */}
      <div className="grid grid-cols-3 gap-2 flex-shrink-0">
        <StageStat
          label="Deep"
          hours={((summary?.deepSleep ?? null) as number | null) ?? 0}
          total={((summary?.totalSleep ?? null) as number | null) ?? 0}
          targetMin={13}
          targetMax={23}
          color="text-indigo-300"
          bar={SLEEP_STAGE_COLORS.deep}
        />
        <StageStat
          label="REM"
          hours={((summary?.remSleep ?? null) as number | null) ?? 0}
          total={((summary?.totalSleep ?? null) as number | null) ?? 0}
          targetMin={20}
          targetMax={25}
          color="text-purple-300"
          bar={SLEEP_STAGE_COLORS.rem}
        />
        <StageStat
          label="Light"
          hours={((summary?.lightSleep ?? null) as number | null) ?? 0}
          total={((summary?.totalSleep ?? null) as number | null) ?? 0}
          color="text-blue-300"
          bar={SLEEP_STAGE_COLORS.light}
        />
      </div>

      {/* Hypnogram */}
      <div className="flex-1 min-h-0">
        {points.length === 0 ? (
          <EmptyState icon={Moon} title="No sleep data on this day" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 6, right: 8, bottom: 2, left: 0 }}>
              <defs>
                <linearGradient id="sleepFillGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-surface-100)" stopOpacity={0.85} />
                  <stop offset="100%" stopColor={chart.accent} stopOpacity={0.55} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} vertical={false} />
              {/* Stage lane backgrounds — color-coded horizontal strips so the
                  continuous step line reads as "which stage" at a glance */}
              <ReferenceArea y1={3.5} y2={4.5} fill={STAGE_COLOR[4]} fillOpacity={0.14} strokeOpacity={0} ifOverflow="extendDomain" />
              <ReferenceArea y1={2.5} y2={3.5} fill={STAGE_COLOR[3]} fillOpacity={0.14} strokeOpacity={0} />
              <ReferenceArea y1={1.5} y2={2.5} fill={STAGE_COLOR[2]} fillOpacity={0.14} strokeOpacity={0} />
              <ReferenceArea y1={0.5} y2={1.5} fill={STAGE_COLOR[1]} fillOpacity={0.18} strokeOpacity={0} />
              <XAxis
                dataKey="t"
                type="number"
                domain={xDomain}
                ticks={xTicks}
                tickFormatter={formatClockShort}
                tick={chart.tick}
                axisLine={chart.axisLine}
                tickLine={false}
                interval={0}
                padding={{ left: 0, right: 0 }}
              />
              <YAxis
                type="number"
                domain={[0.5, 4.5]}
                ticks={[1, 2, 3, 4]}
                tickFormatter={stageTickFormatter}
                tick={chart.tick}
                axisLine={false}
                tickLine={false}
                width={52}
                allowDecimals={false}
              />
              <Tooltip
                content={<SleepStageTooltip />}
                cursor={{ stroke: chart.grid, strokeWidth: 1, strokeDasharray: "3 3" }}
              />
              <Area
                type="stepAfter"
                dataKey="stage"
                stroke="var(--color-surface-50)"
                strokeWidth={2.25}
                fill="url(#sleepFillGrad)"
                isAnimationActive={false}
                activeDot={{
                  r: 3.5,
                  stroke: "var(--color-surface-50)",
                  strokeWidth: 2,
                  fill: "var(--color-surface-50)",
                }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
