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
  SLEEP_STAGE_LABELS,
  HEALTH_COLORS,
  localDayKey,
} from "./health-helpers.js";
import { EmptyState } from "./EmptyState.js";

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
const RIBBON_STAGES = ["deep", "core", "rem"] as const;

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
    // Bucket by night, then by source. Fragmented sessions from the SAME
    // source sum (woke at 3am, fell back asleep); the same night reported by
    // two sources (Watch + a sleep app) must not — that would double the
    // total. We keep the source with the most recorded sleep for each night.
    const byDay = new Map<string, Map<string, Night>>();
    for (const r of data.rows) {
      if (r.kind !== undefined && r.kind !== "metric") continue;
      if (r.name !== undefined && r.name !== "sleep_analysis") continue;
      const day = localDayKey(r.date);
      if (!day) continue;
      const source = String(r.source ?? "");
      const deep = Number(r.deep ?? 0) || 0;
      const core = Number(r.core ?? 0) || 0;
      const rem = Number(r.rem ?? 0) || 0;
      const awake = Number(r.awake ?? 0) || 0;
      // totalSleep is the canonical figure; sources without stage data
      // (phones, older watches) only report `asleep`.
      const total =
        Number(r.totalSleep ?? 0) || Number(r.asleep ?? 0) || deep + core + rem;
      const bedtime = String(r.sleepStart || r.inBedStart || "");
      const wake = String(r.sleepEnd || r.inBedEnd || "");
      let sources = byDay.get(day);
      if (!sources) {
        sources = new Map();
        byDay.set(day, sources);
      }
      const prev = sources.get(source);
      if (!prev) {
        sources.set(source, { date: day, deep, core, rem, awake, total, bedtime, wake });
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
    const out: Night[] = [];
    for (const sources of byDay.values()) {
      let best: Night | null = null;
      for (const n of sources.values()) if (!best || n.total > best.total) best = n;
      if (best && best.total > 0) out.push(best);
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }, [data]);

  const [selectedDate, setSelectedDate] = useState<string>("");

  useEffect(() => {
    if (nights.length > 0 && !nights.some((n) => n.date === selectedDate)) {
      setSelectedDate(nights[nights.length - 1]!.date);
    }
  }, [nights, selectedDate]);

  const foundIdx = nights.findIndex((n) => n.date === selectedDate);
  const selectedIdx = foundIdx >= 0 ? foundIdx : nights.length - 1;

  // 7-night rolling baseline (prior nights only, so the selected bar stands
  // out). Must run before any early return — hooks can't be conditional.
  const baseline = useMemo(() => {
    if (selectedIdx <= 0) return null;
    const prior = nights.slice(Math.max(0, selectedIdx - 7), selectedIdx);
    if (prior.length === 0) return null;
    return prior.reduce((a, n) => a + n.total, 0) / prior.length;
  }, [nights, selectedIdx]);

  if (!data || nights.length === 0) {
    return (
      <EmptyState
        icon={Moon}
        title="No sleep data"
        hint="Bind Apple Health with the sleep_analysis metric"
      />
    );
  }

  const selected = nights[selectedIdx]!;
  const canPrev = selectedIdx > 0;
  const canNext = selectedIdx < nights.length - 1;

  const maxBars = Math.max(7, Math.floor(dimensions.width / 30));
  const shown = nights.slice(-maxBars);
  const maxTotal = Math.max(...shown.map((n) => n.total), 1);

  const chartHeight = Math.max(64, dimensions.height - 260);
  const baselineY =
    baseline != null ? chartHeight - (baseline / maxTotal) * chartHeight : null;

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      {/* Header with date navigation + bedtime/wake range */}
      <DateNavHeader
        icon={<Moon size={16} style={{ color: HEALTH_COLORS.sleep }} />}
        label={formatDateLabel(selected.date)}
        sub={
          selected.bedtime || selected.wake
            ? `${formatClockTime(selected.bedtime)} → ${formatClockTime(selected.wake)}`
            : undefined
        }
        prevLabel="Previous night"
        nextLabel="Next night"
        canPrev={canPrev}
        canNext={canNext}
        onPrev={() => setSelectedDate(nights[selectedIdx - 1]!.date)}
        onNext={() => setSelectedDate(nights[selectedIdx + 1]!.date)}
      />

      {/* Hero: total sleep with delta vs 7-day avg */}
      <div className="flex flex-col items-center gap-1 flex-shrink-0">
        <span className="text-xs text-surface-300 font-medium">Total sleep</span>
        <span className="text-4xl tabular-nums font-light tracking-tight text-surface-50 leading-none">
          {formatHoursShort(selected.total)}
        </span>
        <DeltaChip
          current={selected.total}
          baseline={baseline}
          unit="h"
          decimals={1}
          suffix="vs 7d avg"
        />
      </div>

      {/* Stage composition as hours + % of total */}
      <div className="grid grid-cols-3 gap-2 flex-shrink-0">
        <StageStat
          label={SLEEP_STAGE_LABELS.deep}
          hours={selected.deep}
          total={selected.total}
          bar={STAGE_COLORS.deep}
          targetMin={13}
          targetMax={23}
        />
        <StageStat
          label={SLEEP_STAGE_LABELS.rem}
          hours={selected.rem}
          total={selected.total}
          bar={STAGE_COLORS.rem}
          targetMin={20}
          targetMax={25}
        />
        <StageStat
          label={SLEEP_STAGE_LABELS.core}
          hours={selected.core}
          total={selected.total}
          bar={STAGE_COLORS.core}
        />
      </div>

      {/* Stacked bar ribbon with baseline line overlay */}
      <div className="flex-1 min-h-0 flex flex-col justify-end gap-2">
        <div className="relative flex-shrink-0" style={{ height: chartHeight }}>
          <div className="absolute inset-0 flex items-end gap-1 px-0.5">
            {shown.map((n) => {
              const h = (n.total / maxTotal) * chartHeight;
              const isSelected = n.date === selected.date;
              const sum = n.deep + n.core + n.rem;
              const label = `${formatDateLabel(n.date)}: ${formatHoursShort(n.total)}`;
              return (
                <button
                  key={n.date}
                  type="button"
                  onClick={() => setSelectedDate(n.date)}
                  aria-label={label}
                  aria-pressed={isSelected}
                  title={label}
                  className={cn(
                    "flex-1 min-w-0 flex flex-col justify-end rounded-t-md overflow-hidden transition-opacity duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                    isSelected ? "opacity-100" : "opacity-60 hover:opacity-90",
                  )}
                  style={{ height: h }}
                >
                  {sum > 0 ? (
                    <>
                      <div style={{ height: (n.rem / sum) * h, background: STAGE_COLORS.rem }} />
                      <div style={{ height: (n.core / sum) * h, background: STAGE_COLORS.core }} />
                      <div style={{ height: (n.deep / sum) * h, background: STAGE_COLORS.deep }} />
                    </>
                  ) : (
                    // No stage breakdown (e.g. phone-only tracking) — plain bar.
                    <div className="h-full bg-surface-600" />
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
              <span className="absolute right-0 -top-5 text-xs text-surface-400 tabular-nums bg-surface-900/80 px-1 rounded-md">
                7d avg {formatHoursShort(baseline ?? 0)}
              </span>
            </div>
          )}
        </div>

        {/* Legend */}
        <div className="flex items-center justify-center gap-4 text-xs text-surface-300 flex-shrink-0">
          {RIBBON_STAGES.map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <span
                className="inline-block w-2 h-2 rounded-full"
                style={{ backgroundColor: STAGE_COLORS[k] }}
                aria-hidden
              />
              {SLEEP_STAGE_LABELS[k]}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
