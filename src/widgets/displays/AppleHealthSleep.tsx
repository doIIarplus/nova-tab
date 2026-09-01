import { useMemo, useState, useEffect } from "react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { Moon } from "lucide-react";
import { cn } from "@/lib/cn.js";
import {
  formatHoursShort,
  formatClockTime,
  formatDateLabel,
  DeltaChip,
  DateNavHeader,
  StageStat,
  SLEEP_STAGE_COLORS,
} from "./health-helpers.js";

/**
 * Apple Health sleep composition display. Health Auto Export gives per-night
 * totals (deep/core/rem/awake in hours), so a true stage-by-stage hypnogram
 * isn't possible — instead we show a stacked-bar "sleep ribbon" where each
 * column is a night and the bar height is total sleep split by stage. A
 * dashed line marks the 7-day rolling average total.
 *
 * Consumes the `sleep_analysis` metric from the apple-health-drive connector.
 */

const STAGE_COLORS = SLEEP_STAGE_COLORS;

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
    // Merge by night: fragmented sessions (and duplicate rows from multiple
    // sources) for the same date sum their stage hours; the night's bedtime
    // is the earliest start and its wake the latest end.
    const byDay = new Map<string, Night>();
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
      const bedtime = (r.sleepStart ?? r.inBedStart ?? "") as string;
      const wake = (r.sleepEnd ?? r.inBedEnd ?? "") as string;
      const prev = byDay.get(day);
      if (!prev) {
        byDay.set(day, { date: day, deep, core, rem, awake, total, bedtime, wake });
      } else {
        prev.deep += deep;
        prev.core += core;
        prev.rem += rem;
        prev.awake += awake;
        prev.total += total;
        if (bedtime && (!prev.bedtime || bedtime < prev.bedtime)) prev.bedtime = bedtime;
        if (wake && (!prev.wake || wake > prev.wake)) prev.wake = wake;
      }
    }
    return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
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
      <DateNavHeader
        icon={<Moon size={20} className="text-indigo-400" />}
        label={formatDateLabel(selected.date)}
        sub={
          selected.bedtime || selected.wake
            ? `${formatClockTime(selected.bedtime)} → ${formatClockTime(selected.wake)}`
            : undefined
        }
        canPrev={canPrev}
        canNext={canNext}
        onPrev={() => setSelectedDate(nights[selectedIdx - 1]!.date)}
        onNext={() => setSelectedDate(nights[selectedIdx + 1]!.date)}
      />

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

