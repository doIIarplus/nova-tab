import { useMemo, useState, useEffect } from "react";
import { Dumbbell, Sun, ChevronLeft, ChevronRight } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { formatDurationShort } from "./health-helpers.js";
import { cn } from "@/lib/cn.js";

/**
 * Donut chart of time spent in HR zones.
 *
 * Tries two data sources in order:
 *   1. `kind="workout-sample"` + `series="heartRateData"` — per-second HR
 *      samples from the most recent workout. Only available when
 *      "Include per-second workout samples" is enabled on the connector.
 *   2. `kind="metric"` + `name="heart_rate"` — hourly-ish HR samples from
 *      the most recent day. Always available if Health Auto Export includes
 *      the heart_rate metric (default).
 *
 * Zones are computed from the user's max HR using the classic 5-zone model:
 *   Z1 50-60%  Z2 60-70%  Z3 70-80%  Z4 80-90%  Z5 90-100%
 *
 * Display options:
 * - `maxHR` (number)  — manual max HR; if omitted we use 220 - age
 * - `age`   (number)  — used when `maxHR` is not set, default 30
 */

const ZONE_COLORS = ["#64748b", "#3b82f6", "#10b981", "#f59e0b", "#ef4444"];
const ZONE_LABELS = ["Z1", "Z2", "Z3", "Z4", "Z5"];
const ZONE_DESC = ["Recovery", "Aerobic", "Tempo", "Threshold", "Max"];

export function AppleHealthHRZones({ data, options, dimensions }: WidgetRenderProps) {
  const age = Number(options.age ?? 30) || 30;
  const maxHROverride = Number(options.maxHR ?? 0) || 0;
  const maxHR = maxHROverride > 0 ? maxHROverride : 220 - age;

  // Enumerate all days that have HR data (from workouts or daily heart_rate
  // metric), so prev/next navigation can step through them.
  const availableDays = useMemo<string[]>(() => {
    if (!data || data.rows.length === 0) return [];
    const days = new Set<string>();
    for (const r of data.rows) {
      const kind = r.kind;
      const isWS = kind === undefined || kind === "workout-sample";
      const isMetric = kind === undefined || kind === "metric";
      if (isWS && (r.series === undefined || r.series === "heartRateData")) {
        const d = String(r.date ?? "").slice(0, 10);
        if (d) days.add(d);
        continue;
      }
      if (isMetric && (r.name === undefined || r.name === "heart_rate")) {
        const d = String(r.date ?? "").slice(0, 10);
        if (d) days.add(d);
      }
    }
    return [...days].sort();
  }, [data]);

  const [selectedDate, setSelectedDate] = useState<string>("");

  useEffect(() => {
    if (availableDays.length > 0 && !availableDays.includes(selectedDate)) {
      setSelectedDate(availableDays[availableDays.length - 1]!);
    }
  }, [availableDays, selectedDate]);

  const zones = useMemo(() => {
    const empty = {
      seconds: [0, 0, 0, 0, 0],
      totalSeconds: 0,
      label: "",
      source: "" as "workout" | "daily" | "",
      avg: 0,
      peak: 0,
    };
    if (!data || data.rows.length === 0 || !selectedDate) return empty;

    // ── Pass 1: per-workout samples (preferred) ──
    const wsSamples = data.rows.filter((r) => {
      if (r.kind !== undefined && r.kind !== "workout-sample") return false;
      if (r.series !== undefined && r.series !== "heartRateData") return false;
      return String(r.date ?? "").slice(0, 10) === selectedDate;
    });

    if (wsSamples.length > 0) {
      let bestId = "";
      let bestDate = "";
      for (const r of wsSamples) {
        const id = String(r.workoutId ?? "");
        const d = String(r.date ?? "");
        if (!id) continue;
        if (d > bestDate) {
          bestId = id;
          bestDate = d;
        }
      }
      if (bestId) {
        const matching = wsSamples.filter((r) => String(r.workoutId ?? "") === bestId);
        const z = classifyWithTime(matching, maxHR, 1);
        if (z.totalSeconds > 0) {
          return {
            ...z,
            label: String(matching[0]?.name ?? "Latest workout"),
            source: "workout" as const,
          };
        }
      }
    }

    // ── Pass 2: heart_rate metric rows (fallback) ──
    const hrMetric = data.rows.filter((r) => {
      if (r.kind !== undefined && r.kind !== "metric") return false;
      if (r.name !== undefined && r.name !== "heart_rate") return false;
      return String(r.date ?? "").slice(0, 10) === selectedDate;
    });

    if (hrMetric.length > 0) {
      const gap = medianGapSeconds(hrMetric);
      const z = classifyWithTime(hrMetric, maxHR, gap);
      if (z.totalSeconds > 0) {
        return {
          ...z,
          label: formatDayLabel(selectedDate),
          source: "daily" as const,
        };
      }
    }

    return empty;
  }, [data, maxHR, selectedDate]);

  if (!data || availableDays.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-base text-center px-2">
        No HR data — bind Apple Health with the heart_rate metric (or enable per-second workout samples for richer zones)
      </div>
    );
  }

  const idx = availableDays.indexOf(selectedDate);
  const safeIdx = idx >= 0 ? idx : availableDays.length - 1;
  const canPrev = safeIdx > 0;
  const canNext = safeIdx < availableDays.length - 1;

  // Donut sizing
  const size = Math.min(dimensions.width - 20, dimensions.height - 180, 180);
  const strokeWidth = Math.max(12, Math.round(size / 9));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;
  const segments = zones.seconds.map((sec, i) => {
    const frac = sec / zones.totalSeconds;
    const length = frac * circumference;
    const seg = {
      color: ZONE_COLORS[i]!,
      length,
      offset: -offset,
      frac,
    };
    offset += length;
    return seg;
  });

  const dominant = zones.seconds.indexOf(Math.max(...zones.seconds));
  const isWorkout = zones.source === "workout";

  return (
    <div className="h-full flex flex-col items-center gap-3 overflow-hidden">
      <div className="w-full flex items-center justify-between flex-shrink-0">
        <button
          type="button"
          onClick={() => canPrev && setSelectedDate(availableDays[safeIdx - 1]!)}
          disabled={!canPrev}
          className="p-1.5 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronLeft size={20} />
        </button>
        <div className="flex items-center gap-2 text-sm text-surface-200 font-medium min-w-0 flex-1 justify-center truncate px-1">
          {zones.totalSeconds > 0 ? (
            <>
              {isWorkout ? (
                <Dumbbell size={16} className="text-accent-400 flex-shrink-0" />
              ) : (
                <Sun size={16} className="text-amber-400 flex-shrink-0" />
              )}
              <span className="truncate">{zones.label}</span>
              <span
                className={cn(
                  "text-xs px-1.5 py-0.5 rounded-md font-semibold flex-shrink-0",
                  isWorkout
                    ? "bg-accent-900/40 text-accent-300"
                    : "bg-amber-900/40 text-amber-300",
                )}
              >
                {isWorkout ? "Workout" : "All-day"}
              </span>
            </>
          ) : (
            <span className="truncate">{formatDayLabel(selectedDate)}</span>
          )}
        </div>
        <button
          type="button"
          onClick={() => canNext && setSelectedDate(availableDays[safeIdx + 1]!)}
          disabled={!canNext}
          className="p-1.5 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronRight size={20} />
        </button>
      </div>

      {zones.totalSeconds === 0 ? (
        <div className="flex-1 flex items-center justify-center text-surface-500 text-base text-center px-2">
          No HR samples for {formatDayLabel(selectedDate)}
        </div>
      ) : (<>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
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
          {segments.map(
            (seg, i) =>
              seg.frac > 0 && (
                <circle
                  key={i}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${seg.length} ${circumference}`}
                  strokeDashoffset={seg.offset}
                />
              ),
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-4xl tabular-nums font-light text-surface-100 leading-none">
            {zones.avg}
          </span>
          <span className="text-xs text-surface-300 mt-1 font-medium">
            avg bpm
          </span>
          <span className="text-xs text-surface-400 mt-0.5 tabular-nums">
            peak {zones.peak}
          </span>
        </div>
      </div>

      {/* Zone legend: minutes per zone + % */}
      <div className="w-full flex flex-col gap-1 flex-shrink-0 px-1">
        {ZONE_LABELS.map((label, i) => {
          const sec = zones.seconds[i]!;
          const frac = sec / zones.totalSeconds;
          const isDominant = i === dominant;
          return (
            <div
              key={label}
              className="flex items-center gap-2 text-sm tabular-nums"
            >
              <span
                className="inline-block w-3 h-3 rounded-sm flex-shrink-0"
                style={{ backgroundColor: ZONE_COLORS[i] }}
              />
              <span className="text-surface-200 w-7 font-medium">{label}</span>
              <span className="text-surface-400 flex-1 truncate text-xs">{ZONE_DESC[i]}</span>
              <span
                className={cn(
                  "w-14 text-right",
                  isDominant ? "text-surface-100 font-semibold" : "text-surface-300",
                )}
              >
                {sec > 0 ? formatDurationShort(sec) : "—"}
              </span>
              <span
                className={cn(
                  "w-10 text-right text-xs",
                  isDominant ? "text-surface-100 font-semibold" : "text-surface-500",
                )}
              >
                {Math.round(frac * 100)}%
              </span>
            </div>
          );
        })}
      </div>
      </>)}
    </div>
  );
}

/** Median gap in seconds between consecutive timestamps in a set of rows.
 *  Used to estimate how much time each sample represents when samples are
 *  sparse (daily heart_rate rather than per-second workout data). Clamped
 *  to at least 60s to avoid zero-duration samples. */
function medianGapSeconds(
  rows: { date?: string | number | boolean | null }[],
): number {
  const times: number[] = [];
  for (const r of rows) {
    const t = new Date(String(r.date ?? "")).getTime();
    if (!isNaN(t)) times.push(t);
  }
  times.sort((a, b) => a - b);
  if (times.length < 2) return 300;
  const gaps: number[] = [];
  for (let i = 1; i < times.length; i++) {
    const g = (times[i]! - times[i - 1]!) / 1000;
    if (g > 0 && g < 3600) gaps.push(g);
  }
  if (gaps.length === 0) return 300;
  gaps.sort((a, b) => a - b);
  return Math.max(60, gaps[Math.floor(gaps.length / 2)]!);
}

/** Classify a batch of HR rows into 5-zone seconds. Each sample is assumed
 *  to represent `secondsPerSample` of time in its zone. */
function classifyWithTime(
  rows: {
    avg?: string | number | boolean | null;
    qty?: string | number | boolean | null;
    max?: string | number | boolean | null;
  }[],
  maxHR: number,
  secondsPerSample: number,
): { seconds: number[]; totalSeconds: number; avg: number; peak: number } {
  const seconds = [0, 0, 0, 0, 0];
  let sum = 0;
  let peak = 0;
  let n = 0;
  for (const r of rows) {
    const bpm =
      typeof r.avg === "number" ? r.avg :
      typeof r.qty === "number" ? r.qty :
      typeof r.max === "number" ? r.max : null;
    if (bpm == null || bpm <= 0) continue;
    const pct = bpm / maxHR;
    let zone = 0;
    if (pct >= 0.9) zone = 4;
    else if (pct >= 0.8) zone = 3;
    else if (pct >= 0.7) zone = 2;
    else if (pct >= 0.6) zone = 1;
    seconds[zone]! += secondsPerSample;
    sum += bpm;
    if (bpm > peak) peak = bpm;
    n += 1;
  }
  const totalSeconds = seconds.reduce((a, b) => a + b, 0);
  return {
    seconds,
    totalSeconds,
    avg: n > 0 ? Math.round(sum / n) : 0,
    peak: Math.round(peak),
  };
}

function formatDayLabel(isoDay: string): string {
  const [y, m, d] = isoDay.split("-").map(Number);
  if (!y || !m || !d) return isoDay;
  const date = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((date.getTime() - today.getTime()) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === -1) return "Yesterday";
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}
