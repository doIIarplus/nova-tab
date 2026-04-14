import { useState, useEffect, useMemo } from "react";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, ReferenceArea,
} from "recharts";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { cn } from "@/lib/cn.js";
import { Moon, Activity, Zap, Heart, ChevronLeft, ChevronRight } from "lucide-react";
import { useChartColors } from "./useChartColors.js";

/** SVG ring gauge component */
function ScoreRing({
  score,
  label,
  color,
  icon,
  size = 90,
}: {
  score: number | null;
  label: string;
  color: string;
  icon: React.ReactNode;
  size?: number;
}) {
  const strokeWidth = 6;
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
          <span className="text-xl font-light tabular-nums text-surface-200 mt-0.5">
            {score ?? "—"}
          </span>
        </div>
      </div>
      <span className="text-xs text-surface-400 uppercase tracking-wider">{label}</span>
    </div>
  );
}

function StatRow({ label, value, unit }: { label: string; value: string | number | null; unit?: string }) {
  if (value == null) return null;
  return (
    <div className="flex items-center justify-between py-1 border-b border-surface-800/50 last:border-0">
      <span className="text-[13px] text-surface-400">{label}</span>
      <span className="text-[13px] text-surface-200 tabular-nums font-medium">
        {typeof value === "number" ? value.toFixed(1) : value}
        {unit && <span className="text-surface-500 ml-0.5">{unit}</span>}
      </span>
    </div>
  );
}

export function OuraWidget({ data }: WidgetRenderProps) {
  if (!data || data.rows.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        No Oura data — connect an Oura Ring source
      </div>
    );
  }

  const fields = Object.keys(data.fields);
  const isSleepStages = fields.includes("sleepPhases");
  const isHeartRate = fields.includes("bpm");

  if (isHeartRate) return <HeartRateView data={data} />;
  if (isSleepStages) return <SleepStagesView data={data} />;
  return <DailyRollupView data={data} fields={fields} />;
}

/** Daily score + stats view for daily_sleep / daily_activity / daily_readiness,
 *  with a prev/next day selector on top so history is navigable. */
function DailyRollupView({
  data,
  fields,
}: {
  data: NonNullable<WidgetRenderProps["data"]>;
  fields: string[];
}) {
  const isSleep = fields.includes("totalSleep");
  const isActivity = fields.includes("steps");
  const isReadiness = fields.includes("recoveryIndex");

  const availableDates = useMemo(() => {
    const set = new Set<string>();
    for (const r of data.rows) {
      const d = (r.date ?? "") as string;
      if (d) set.add(d);
    }
    return Array.from(set).sort();
  }, [data.rows]);

  const [selectedDate, setSelectedDate] = useState<string>(
    () => availableDates[availableDates.length - 1] ?? "",
  );

  useEffect(() => {
    if (availableDates.length > 0 && !availableDates.includes(selectedDate)) {
      setSelectedDate(availableDates[availableDates.length - 1]!);
    }
  }, [availableDates, selectedDate]);

  const selected = useMemo(() => {
    const match = data.rows.find((r) => ((r.date ?? "") as string) === selectedDate);
    return match ?? data.rows[data.rows.length - 1]!;
  }, [data.rows, selectedDate]);

  // Trend: up to 7 rows ending at (and including) the selected day
  const trend = useMemo(() => {
    const endIdx = data.rows.findIndex((r) => ((r.date ?? "") as string) === selectedDate);
    const end = endIdx >= 0 ? endIdx + 1 : data.rows.length;
    const start = Math.max(0, end - 7);
    return data.rows.slice(start, end).map((r) => ({
      date: (r.date ?? "") as string,
      score: (r.score ?? 0) as number,
    }));
  }, [data.rows, selectedDate]);

  const idx = availableDates.indexOf(selectedDate);
  const canPrev = idx > 0;
  const canNext = idx >= 0 && idx < availableDates.length - 1;
  const goPrev = () => canPrev && setSelectedDate(availableDates[idx - 1]!);
  const goNext = () => canNext && setSelectedDate(availableDates[idx + 1]!);

  const score = selected.score as number | null;

  const headerIcon =
    isSleep ? <Moon size={14} className="text-indigo-400" />
    : isActivity ? <Activity size={14} className="text-emerald-400" />
    : isReadiness ? <Zap size={14} className="text-blue-400" />
    : null;

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      {/* Date selector */}
      <div className="flex items-center justify-between flex-shrink-0">
        <button
          type="button"
          onClick={goPrev}
          disabled={!canPrev}
          title="Previous day"
          className="p-1 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronLeft size={16} />
        </button>
        <div className="flex items-center gap-1.5 text-sm text-surface-200 font-medium">
          {headerIcon}
          <span>{selectedDate ? formatDateLabel(selectedDate) : "—"}</span>
        </div>
        <button
          type="button"
          onClick={goNext}
          disabled={!canNext}
          title="Next day"
          className="p-1 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      {/* Score ring */}
      <div className="flex items-center justify-center gap-4">
        {isSleep && (
          <ScoreRing
            score={score}
            label="Sleep"
            color="#818cf8"
            icon={<Moon size={14} className="text-indigo-400" />}
          />
        )}
        {isActivity && (
          <ScoreRing
            score={score}
            label="Activity"
            color="#34d399"
            icon={<Activity size={14} className="text-emerald-400" />}
          />
        )}
        {isReadiness && (
          <ScoreRing
            score={score}
            label="Readiness"
            color="#60a5fa"
            icon={<Zap size={14} className="text-blue-400" />}
          />
        )}
      </div>

      {/* Details */}
      <div className="flex-1 min-h-0 overflow-auto px-1">
        {isSleep && (
          <>
            <StatRow label="Total Sleep" value={selected.totalSleep as number | null} unit="hrs" />
            <StatRow label="Deep Sleep" value={selected.deepSleep as number | null} unit="hrs" />
            <StatRow label="REM Sleep" value={selected.remSleep as number | null} unit="hrs" />
            <StatRow label="Efficiency" value={selected.efficiency as number | null} unit="%" />
            <StatRow label="Avg HR" value={selected.averageHR as number | null} unit="bpm" />
            <StatRow label="Avg HRV" value={selected.averageHRV as number | null} unit="ms" />
            <StatRow label="Lowest HR" value={selected.lowestHR as number | null} unit="bpm" />
          </>
        )}
        {isActivity && (
          <>
            <StatRow label="Steps" value={selected.steps as number | null} />
            <StatRow label="Active Cal" value={selected.activeCalories as number | null} unit="kcal" />
            <StatRow label="Total Cal" value={selected.totalCalories as number | null} unit="kcal" />
            <StatRow label="High Activity" value={selected.highActivity as number | null} unit="min" />
            <StatRow label="Medium Activity" value={selected.mediumActivity as number | null} unit="min" />
            <StatRow label="Low Activity" value={selected.lowActivity as number | null} unit="min" />
          </>
        )}
        {isReadiness && (
          <>
            <StatRow label="HRV Balance" value={selected.hrvBalance as number | null} />
            <StatRow label="Resting HR" value={selected.restingHeartRate as number | null} unit="bpm" />
            <StatRow label="Recovery" value={selected.recoveryIndex as number | null} />
            <StatRow label="Sleep Balance" value={selected.sleepBalance as number | null} />
            <StatRow label="Temp Deviation" value={selected.temperatureDeviation as number | null} unit="°" />
          </>
        )}
      </div>

      {/* Mini trend — last 7 days ending at selected. Day-of-month labels
          under each bar make the shifted window obvious as the user navigates. */}
      {trend.length > 1 && (
        <div className="flex flex-col gap-0.5 px-1 flex-shrink-0">
          <div className="flex items-end gap-0.5 h-6">
            {trend.map((t, i) => {
              const max = Math.max(...trend.map((x) => x.score), 1);
              const h = Math.max(4, (t.score / max) * 24);
              return (
                <div
                  key={`bar-${i}`}
                  className={cn(
                    "flex-1 rounded-sm transition-all",
                    i === trend.length - 1 ? "bg-accent-500/60" : "bg-surface-700",
                  )}
                  style={{ height: h }}
                  title={`${t.date}: ${t.score}`}
                />
              );
            })}
          </div>
          <div className="flex items-center gap-0.5">
            {trend.map((t, i) => {
              const day = parseInt(t.date.slice(-2), 10);
              const isSelected = i === trend.length - 1;
              return (
                <span
                  key={`lbl-${i}`}
                  className={cn(
                    "flex-1 text-center text-[10px] tabular-nums leading-none",
                    isSelected ? "text-accent-400 font-semibold" : "text-surface-500",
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

/* ── Heart rate helpers ── */

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDateLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((date.getTime() - today.getTime()) / 86400000);
  const pretty = date.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  if (diffDays === 0) return `Today · ${pretty}`;
  if (diffDays === -1) return `Yesterday · ${pretty}`;
  return date.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" });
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
      <div className="text-xs text-surface-400 tabular-nums">{formatMinuteAsTime(p.t)}</div>
      <div className="flex items-baseline gap-1.5 mt-0.5">
        <Heart size={13} className="text-red-400" />
        <span className="text-base font-semibold text-surface-100 tabular-nums">{p.bpm}</span>
        <span className="text-xs text-surface-500">bpm</span>
      </div>
    </div>
  );
}

/** 24-hour heart rate view with date selector and hover chart */
function HeartRateView({ data }: { data: NonNullable<WidgetRenderProps["data"]> }) {
  const rows = data.rows;
  const chart = useChartColors();

  // Unique local-date keys present in the dataset (ascending)
  const availableDates = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      const ts = (r.timestamp ?? "") as string;
      if (!ts) continue;
      const d = new Date(ts);
      if (isNaN(d.getTime())) continue;
      set.add(toLocalDateKey(d));
    }
    return Array.from(set).sort();
  }, [rows]);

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
    <div className="h-full flex flex-col gap-2">
      {/* Date selector */}
      <div className="flex items-center justify-between flex-shrink-0">
        <button
          type="button"
          onClick={goPrev}
          disabled={!canPrev}
          title="Previous day"
          className="p-1 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronLeft size={16} />
        </button>
        <div className="flex items-center gap-1.5 text-sm text-surface-200 font-medium">
          <Heart size={14} className="text-red-400" />
          <span>{formatDateLabel(selectedDate)}</span>
        </div>
        <button
          type="button"
          onClick={goNext}
          disabled={!canNext}
          title="Next day"
          className="p-1 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-1 flex-shrink-0">
        <StatBlock label="Min" value={stats.min} color="text-blue-300" />
        <StatBlock label="Avg" value={stats.avg} color="text-surface-100" />
        <StatBlock label="Max" value={stats.max} color="text-red-300" />
      </div>

      {/* Chart */}
      <div className="flex-1 min-h-0">
        {dayPoints.length === 0 ? (
          <div className="h-full flex items-center justify-center text-surface-500 text-sm">
            No readings on this day
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dayPoints} margin={{ top: 6, right: 8, bottom: 2, left: 0 }}>
              <defs>
                <linearGradient id="hrGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ef4444" stopOpacity={0.45} />
                  <stop offset="100%" stopColor="#ef4444" stopOpacity={0.02} />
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
                width={30}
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
              <Tooltip
                content={<HeartRateTooltip />}
                cursor={{ stroke: "#ef4444", strokeWidth: 1, strokeDasharray: "3 3" }}
              />
              <Area
                type="monotone"
                dataKey="bpm"
                stroke="#ef4444"
                strokeWidth={1.75}
                fill="url(#hrGradient)"
                activeDot={{ r: 4, stroke: "#ef4444", strokeWidth: 2, fill: "#fff" }}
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
    <div className="flex flex-col items-center rounded-md bg-surface-800/40 py-1.5 px-1">
      <span className={cn("text-lg tabular-nums font-light leading-tight", color)}>
        {value != null ? value : "—"}
        {value != null && unit && <span className="text-xs text-surface-500 ml-0.5">{unit}</span>}
      </span>
      <span className="text-[11px] text-surface-400 uppercase tracking-wider mt-0.5">{label}</span>
    </div>
  );
}

/* ── Sleep stages helpers ── */

type SleepStage = 1 | 2 | 3 | 4;

const STAGE_LABEL: Record<SleepStage, string> = {
  1: "Deep",
  2: "Light",
  3: "REM",
  4: "Awake",
};

const STAGE_COLOR: Record<SleepStage, string> = {
  1: "#3730a3", // indigo-800 — deep
  2: "#60a5fa", // blue-400  — light
  3: "#a855f7", // purple-500 — rem
  4: "#f59e0b", // amber-500 — awake
};

function formatClockTime(ms: number): string {
  const d = new Date(ms);
  const h = d.getHours();
  const m = d.getMinutes();
  const ampm = h < 12 ? "a" : "p";
  const hr = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return m === 0 ? `${hr}${ampm}` : `${hr}:${String(m).padStart(2, "0")}${ampm}`;
}

function formatClockTimeLong(ms: number): string {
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
  const color = STAGE_COLOR[stage] ?? "#e5e7eb";
  return (
    <div className="rounded-lg border border-surface-700/60 bg-surface-900/95 backdrop-blur px-3 py-2 shadow-xl">
      <div className="text-xs text-surface-400 tabular-nums">{formatClockTimeLong(p.t)}</div>
      <div className="flex items-baseline gap-1.5 mt-0.5">
        <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: color }} />
        <span className="text-base font-semibold tabular-nums" style={{ color }}>{label}</span>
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
    <div className="h-full flex flex-col gap-2">
      {/* Date selector */}
      <div className="flex items-center justify-between flex-shrink-0">
        <button
          type="button"
          onClick={goPrev}
          disabled={!canPrev}
          title="Previous day"
          className="p-1 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronLeft size={16} />
        </button>
        <div className="flex items-center gap-1.5 text-sm text-surface-200 font-medium">
          <Moon size={14} className="text-indigo-400" />
          <span>{selectedDate ? formatDateLabel(selectedDate) : "—"}</span>
        </div>
        <button
          type="button"
          onClick={goNext}
          disabled={!canNext}
          title="Next day"
          className="p-1 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-4 gap-1 flex-shrink-0">
        <StatBlock
          label="Total"
          value={summary ? (summary.totalSleep as number | null) : null}
          color="text-surface-100"
          unit="h"
        />
        <StatBlock
          label="Deep"
          value={summary ? (summary.deepSleep as number | null) : null}
          color="text-indigo-300"
          unit="h"
        />
        <StatBlock
          label="REM"
          value={summary ? (summary.remSleep as number | null) : null}
          color="text-purple-300"
          unit="h"
        />
        <StatBlock
          label="Light"
          value={summary ? (summary.lightSleep as number | null) : null}
          color="text-blue-300"
          unit="h"
        />
      </div>

      {/* Hypnogram */}
      <div className="flex-1 min-h-0">
        {points.length === 0 ? (
          <div className="h-full flex items-center justify-center text-surface-500 text-sm">
            No sleep data on this day
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 6, right: 8, bottom: 2, left: 0 }}>
              <defs>
                <linearGradient id="sleepFillGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#e0e7ff" stopOpacity={0.85} />
                  <stop offset="100%" stopColor="#6366f1" stopOpacity={0.55} />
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
                tickFormatter={formatClockTime}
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
                width={42}
                allowDecimals={false}
              />
              <Tooltip
                content={<SleepStageTooltip />}
                cursor={{ stroke: chart.grid, strokeWidth: 1, strokeDasharray: "3 3" }}
              />
              <Area
                type="stepAfter"
                dataKey="stage"
                stroke="#f1f5ff"
                strokeWidth={2.25}
                fill="url(#sleepFillGrad)"
                isAnimationActive={false}
                activeDot={{ r: 3.5, stroke: "#f1f5ff", strokeWidth: 2, fill: "#fff" }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
