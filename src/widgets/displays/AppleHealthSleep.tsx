import { useMemo, useState, useEffect } from "react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { Moon, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { formatHoursShort, formatClockTime, DeltaChip } from "./health-helpers.js";

/**
 * Apple Health sleep composition display. Health Auto Export gives per-night
 * totals (deep/core/rem/awake in hours), so a true stage-by-stage hypnogram
 * isn't possible — instead we show a stacked-bar "sleep ribbon" where each
 * column is a night and the bar height is total sleep split by stage. A
 * dashed line marks the 7-day rolling average total.
 *
 * Consumes the `sleep_analysis` metric from the apple-health-drive connector.
 */

const STAGE_COLORS = {
  deep: "#3730a3", // indigo-800
  core: "#60a5fa", // blue-400
  rem: "#a855f7", // purple-500
  awake: "#f59e0b", // amber-500
} as const;

const STAGE_LABELS = {
  deep: "Deep",
  core: "Core",
  rem: "REM",
} as const;

interface Night {
  date: string;
  deep: number;
  core: number;
  rem: number;
  awake: number;
  total: number;
  bedtime: string;
  wake: string;
}

export function AppleHealthSleep({ data, dimensions }: WidgetRenderProps) {
  const nights = useMemo<Night[]>(() => {
    if (!data || data.rows.length === 0) return [];
    const out: Night[] = [];
    for (const r of data.rows) {
      if (r.kind !== undefined && r.kind !== "metric") continue;
      if (r.name !== undefined && r.name !== "sleep_analysis") continue;
      const rawDate = (r.date ?? "") as string;
      if (!rawDate) continue;
      const day = rawDate.slice(0, 10);
      const deep = Number(r.deep ?? 0) || 0;
      const core = Number(r.core ?? 0) || 0;
      const rem = Number(r.rem ?? 0) || 0;
      const awake = Number(r.awake ?? 0) || 0;
      const total = Number(r.totalSleep ?? deep + core + rem) || 0;
      out.push({
        date: day,
        deep,
        core,
        rem,
        awake,
        total,
        bedtime: (r.sleepStart ?? r.inBedStart ?? "") as string,
        wake: (r.sleepEnd ?? r.inBedEnd ?? "") as string,
      });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }, [data]);

  const [selectedDate, setSelectedDate] = useState<string>("");

  useEffect(() => {
    if (nights.length > 0) {
      const last = nights[nights.length - 1]!.date;
      if (!nights.some((n) => n.date === selectedDate)) {
        setSelectedDate(last);
      }
    }
  }, [nights, selectedDate]);

  if (!data || nights.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-base text-center px-2">
        No sleep data — bind Apple Health (sleep_analysis rows)
      </div>
    );
  }

  const selected = nights.find((n) => n.date === selectedDate) ?? nights[nights.length - 1]!;
  const selectedIdx = nights.findIndex((n) => n.date === selected.date);
  const canPrev = selectedIdx > 0;
  const canNext = selectedIdx >= 0 && selectedIdx < nights.length - 1;

  // 7-day rolling baseline (prior nights only, so the selected bar stands out).
  const baseline = useMemo(() => {
    const start = Math.max(0, selectedIdx - 7);
    const prior = nights.slice(start, selectedIdx);
    if (prior.length === 0) return null;
    const sum = prior.reduce((a, n) => a + n.total, 0);
    return sum / prior.length;
  }, [nights, selectedIdx]);

  const maxBars = Math.max(7, Math.floor(dimensions.width / 30));
  const shown = nights.slice(-maxBars);
  const maxTotal = Math.max(...shown.map((n) => n.total), 1);

  const chartHeight = Math.max(70, dimensions.height - 230);
  const baselineY =
    baseline != null ? chartHeight - (baseline / maxTotal) * chartHeight : null;

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      {/* Header with date navigation + bedtime/wake range */}
      <div className="flex items-center justify-between flex-shrink-0">
        <button
          type="button"
          onClick={() => canPrev && setSelectedDate(nights[selectedIdx - 1]!.date)}
          disabled={!canPrev}
          className="p-1.5 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronLeft size={20} />
        </button>
        <div className="flex flex-col items-center min-w-0 px-1">
          <div className="flex items-center gap-2 text-base text-surface-100 font-medium">
            <Moon size={20} className="text-indigo-400" />
            <span>{formatDateLabel(selected.date)}</span>
          </div>
          {(selected.bedtime || selected.wake) && (
            <div className="text-xs text-surface-400 tabular-nums mt-0.5">
              {formatClockTime(selected.bedtime)} → {formatClockTime(selected.wake)}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => canNext && setSelectedDate(nights[selectedIdx + 1]!.date)}
          disabled={!canNext}
          className="p-1.5 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronRight size={20} />
        </button>
      </div>

      {/* Hero: total sleep with delta vs 7-day avg */}
      <div className="flex flex-col items-center gap-1 flex-shrink-0">
        <span className="text-xs text-surface-300 font-medium">Total Sleep</span>
        <span className="text-4xl tabular-nums font-light text-surface-100 leading-none">
          {formatHoursShort(selected.total)}
        </span>
        <DeltaChip
          current={selected.total}
          baseline={baseline}
          unit="h"
          decimals={1}
        />
      </div>

      {/* Stage composition as hours + % of total */}
      <div className="grid grid-cols-3 gap-2 flex-shrink-0">
        <StageStat
          label="Deep"
          hours={selected.deep}
          total={selected.total}
          color="text-indigo-300"
          bar={STAGE_COLORS.deep}
          targetMin={13}
          targetMax={23}
        />
        <StageStat
          label="REM"
          hours={selected.rem}
          total={selected.total}
          color="text-purple-300"
          bar={STAGE_COLORS.rem}
          targetMin={20}
          targetMax={25}
        />
        <StageStat
          label="Core"
          hours={selected.core}
          total={selected.total}
          color="text-blue-300"
          bar={STAGE_COLORS.core}
        />
      </div>

      {/* Stacked bar ribbon with baseline line overlay */}
      <div className="flex-1 min-h-0 flex flex-col gap-2">
        <div className="relative" style={{ height: chartHeight }}>
          <div
            className="absolute inset-0 flex items-end gap-1 px-0.5"
          >
            {shown.map((n) => {
              const h = (n.total / maxTotal) * chartHeight;
              const isSelected = n.date === selected.date;
              const sum = n.deep + n.core + n.rem;
              return (
                <button
                  key={n.date}
                  onClick={() => setSelectedDate(n.date)}
                  className={cn(
                    "flex-1 flex flex-col justify-end rounded-t-sm transition-opacity cursor-pointer",
                    isSelected ? "opacity-100" : "opacity-65 hover:opacity-90",
                  )}
                  title={`${n.date}: ${formatHoursShort(n.total)}`}
                  style={{ height: h }}
                >
                  {sum > 0 && (
                    <>
                      <div
                        style={{ height: (n.rem / sum) * h, background: STAGE_COLORS.rem }}
                        className="rounded-t-sm"
                      />
                      <div style={{ height: (n.core / sum) * h, background: STAGE_COLORS.core }} />
                      <div style={{ height: (n.deep / sum) * h, background: STAGE_COLORS.deep }} />
                    </>
                  )}
                </button>
              );
            })}
          </div>
          {baselineY != null && (
            <div
              className="absolute left-0 right-0 border-t border-dashed border-surface-400/60 pointer-events-none"
              style={{ top: baselineY }}
            >
              <span className="absolute right-0 -top-4 text-xs text-surface-400 tabular-nums bg-surface-900/80 px-1 rounded">
                7d avg {formatHoursShort(baseline ?? 0)}
              </span>
            </div>
          )}
        </div>

        {/* Legend */}
        <div className="flex items-center justify-center gap-4 text-xs text-surface-300 flex-shrink-0">
          {(Object.keys(STAGE_LABELS) as (keyof typeof STAGE_LABELS)[]).map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <span
                className="inline-block w-2.5 h-2.5 rounded-sm"
                style={{ backgroundColor: STAGE_COLORS[k] }}
              />
              {STAGE_LABELS[k]}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Compact stage breakdown cell: label, % of total, hours, colored bar,
 *  optional "on target" status (for REM and Deep which have target windows). */
function StageStat({
  label,
  hours,
  total,
  color,
  bar,
  targetMin,
  targetMax,
}: {
  label: string;
  hours: number;
  total: number;
  color: string;
  bar: string;
  targetMin?: number;
  targetMax?: number;
}) {
  const pct = total > 0 ? (hours / total) * 100 : 0;
  let status: { label: string; tone: string } | null = null;
  if (targetMin != null && targetMax != null && total > 0) {
    if (pct < targetMin) status = { label: "Low", tone: "text-amber-400" };
    else if (pct > targetMax) status = { label: "High", tone: "text-amber-400" };
    else status = { label: "On target", tone: "text-emerald-400" };
  }
  return (
    <div className="flex flex-col rounded-md bg-surface-800/40 py-2 px-2">
      <div className="flex items-baseline justify-between">
        <span className="text-xs text-surface-300 font-medium">{label}</span>
        <span className="text-xs text-surface-400 tabular-nums">
          {total > 0 ? `${Math.round(pct)}%` : "—"}
        </span>
      </div>
      <div className={cn("text-xl tabular-nums font-light leading-none mt-1", color)}>
        {formatHoursShort(hours)}
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-surface-700/60 overflow-hidden">
        <div
          className="h-full rounded-full"
          style={{ width: `${Math.min(100, pct)}%`, backgroundColor: bar }}
        />
      </div>
      {status && (
        <div className={cn("text-xs mt-1 font-medium", status.tone)}>
          {status.label}
        </div>
      )}
    </div>
  );
}

function formatDateLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((date.getTime() - today.getTime()) / 86400000);
  if (diffDays === 0) return "Last night";
  if (diffDays === -1) return "Yesterday";
  return date.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
