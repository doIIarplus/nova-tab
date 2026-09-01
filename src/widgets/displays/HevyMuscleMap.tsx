import { useEffect, useMemo, useRef, useState } from "react";
import Model from "react-body-highlighter";
import { ChevronLeft, ChevronRight, Dumbbell } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { cn } from "@/lib/cn.js";
import {
  groupByWeek,
  weekStartIso,
  formatWeekRange,
  canonicalMuscle,
  MUSCLE_GROUP_LABELS,
  HEVY_MUSCLE_GROUPS,
  type MuscleGroup,
} from "./hevy-shared.js";
import {
  CANONICAL_TO_HIGHLIGHTER,
  MUSCLE_VIEW,
  MUSCLE_ANCHORS_FRONT,
  MUSCLE_ANCHORS_BACK,
  type HighlighterMuscle,
} from "./anatomy/muscle-anatomy.js";
import { useChartColors } from "./useChartColors.js";
import { EmptyState } from "./EmptyState.js";

/**
 * Signature widget — front + back human silhouette colored by weekly working
 * volume per muscle, with leader-line labels showing tonnage. Footer chip
 * row surfaces muscles that weren't hit this week.
 *
 * Display options:
 * - `weekStartsOn` (0=Sun, 1=Mon, default 1)
 * - `secondaryCredit` (0–1, default 0.5)
 * - `view` ("both" | "front" | "back", default "both")
 * - `metric` ("volume" | "sets", default "volume")
 */

const HIGHLIGHT_COLORS = [
  "#fde68a",
  "#fbbf24",
  "#f59e0b",
  "#ea580c",
  "#dc2626",
];

export function HevyMuscleMap({ data, options }: WidgetRenderProps) {
  const weekStartsOn = (Number(options.weekStartsOn ?? 1) === 0 ? 0 : 1) as 0 | 1;
  const secondaryCredit = Math.max(0, Math.min(1, Number(options.secondaryCredit ?? 0.5)));
  const view = ((options.view as string) || "both") as "both" | "front" | "back";
  const metric = ((options.metric as string) || "volume") as "volume" | "sets";

  // Bucket all rows by week once; used both to detect whether the dataset
  // carries muscle tags at all, and to pick a sensible default week offset
  // (the most recent week that has working sets).
  const { buckets, datasetHasMuscleData, latestWeekKey } = useMemo(() => {
    const buckets = data ? groupByWeek(data.rows, "date", weekStartsOn) : new Map();
    let datasetHasMuscleData = false;
    let latestWeekKey = "";
    if (data) {
      for (const r of data.rows) {
        if (
          (r.primaryMuscle && canonicalMuscle(String(r.primaryMuscle))) ||
          (r.secondaryMuscles && String(r.secondaryMuscles).trim())
        ) {
          datasetHasMuscleData = true;
          break;
        }
      }
      for (const key of buckets.keys()) {
        if (key > latestWeekKey) latestWeekKey = key;
      }
    }
    return { buckets, datasetHasMuscleData, latestWeekKey };
  }, [data, weekStartsOn]);

  // Start at the current real-world week; if the dataset has no rows for it,
  // jump back to the latest week that does so the widget lands on something
  // meaningful on first render.
  const [weekOffset, setWeekOffset] = useState(0);
  const didAutoSeek = useRef(false);
  useEffect(() => {
    if (didAutoSeek.current) return;
    if (!latestWeekKey) return;
    didAutoSeek.current = true;
    const thisWeekKey = weekStartIso(new Date(), weekStartsOn);
    if (buckets.has(thisWeekKey)) return;
    const thisWeekStart = new Date(thisWeekKey + "T00:00:00");
    const latestStart = new Date(latestWeekKey + "T00:00:00");
    const weeksDiff = Math.round(
      (latestStart.getTime() - thisWeekStart.getTime()) / (7 * 86400000),
    );
    if (weeksDiff < 0) setWeekOffset(weeksDiff);
  }, [latestWeekKey, buckets, weekStartsOn]);

  const todayWeek = useMemo(() => {
    const cursor = new Date();
    cursor.setDate(cursor.getDate() + weekOffset * 7);
    return weekStartIso(cursor, weekStartsOn);
  }, [weekOffset, weekStartsOn]);

  const { totals, sets, exerciseData, weightUnit } = useMemo(() => {
    const totals = new Map<MuscleGroup, number>();
    const sets = new Map<MuscleGroup, number>();
    const exerciseData = new Map<MuscleGroup, Map<string, number>>();
    let weightUnit = "lbs";
    const week = buckets.get(todayWeek) ?? [];
    for (const r of week) {
      if (r.weightUnits) weightUnit = String(r.weightUnits);
      const t = String(r.setType ?? "normal");
      if (t === "warmup") continue;
      const credit = metric === "sets" ? 1 : (typeof r.volume === "number" ? r.volume : 0);
      if (credit <= 0) continue;
      const exTitle = String(r.exerciseTitle ?? "");
      const primary = canonicalMuscle(String(r.primaryMuscle ?? ""));
      if (primary) {
        totals.set(primary, (totals.get(primary) ?? 0) + credit);
        sets.set(primary, (sets.get(primary) ?? 0) + 1);
        if (exTitle) {
          let exMap = exerciseData.get(primary);
          if (!exMap) {
            exMap = new Map();
            exerciseData.set(primary, exMap);
          }
          exMap.set(exTitle, (exMap.get(exTitle) ?? 0) + credit);
        }
      }
      const sec = String(r.secondaryMuscles ?? "");
      if (sec) {
        for (const part of sec.split(",")) {
          const m = canonicalMuscle(part);
          if (m) {
            totals.set(m, (totals.get(m) ?? 0) + credit * secondaryCredit);
          }
        }
      }
    }
    return { totals, sets, exerciseData, weightUnit };
  }, [buckets, todayWeek, secondaryCredit, metric]);

  if (!data) {
    return (
      <EmptyState
        icon={Dumbbell}
        title="No data"
        hint="Bind the Hevy connector in widget settings"
      />
    );
  }

  if (!datasetHasMuscleData) {
    return (
      <EmptyState
        icon={Dumbbell}
        title="Hevy connector needs muscle data"
        hint="Enable “Tag muscle groups” and refresh"
      />
    );
  }

  // Build highlighter data: bucket each muscle's volume into 1–5 intensity
  // (relative to this week's max).
  const maxTotal = Math.max(...totals.values(), 1);
  const exerciseDataForLib = (() => {
    const items: { name: string; muscles: HighlighterMuscle[]; frequency: number }[] = [];
    for (const [muscle, total] of totals) {
      const frac = total / maxTotal;
      const freq = Math.max(1, Math.ceil(frac * HIGHLIGHT_COLORS.length));
      const libNames = CANONICAL_TO_HIGHLIGHTER[muscle];
      if (!libNames || libNames.length === 0) continue;
      items.push({
        name: MUSCLE_GROUP_LABELS[muscle],
        muscles: libNames,
        frequency: freq,
      });
    }
    return items;
  })();

  const missing: MuscleGroup[] = HEVY_MUSCLE_GROUPS.filter((m) => !totals.has(m));
  const weekLabel = formatWeekRange(todayWeek);
  const unitLabel = metric === "sets" ? "sets" : weightUnit;

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      {/* Top bar: week selector + view toggle */}
      <div className="flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setWeekOffset((o) => o - 1)}
            className="p-1 rounded text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 cursor-pointer"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            onClick={() => setWeekOffset(0)}
            disabled={weekOffset === 0}
            className="text-xs px-2 py-1 rounded text-surface-300 hover:bg-surface-800/60 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer font-medium"
          >
            Today
          </button>
          <button
            onClick={() => setWeekOffset((o) => o + 1)}
            disabled={weekOffset >= 0}
            className="p-1 rounded text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronRight size={16} />
          </button>
          <span className="text-xs text-surface-400 tabular-nums ml-2 font-medium">{weekLabel}</span>
        </div>
        <span className="text-xs text-surface-400 capitalize">{metric}</span>
      </div>

      {/* Body silhouettes + leader labels */}
      <div className="flex-1 min-h-0 flex items-stretch justify-center gap-3 overflow-hidden">
        {(view === "both" || view === "front") && (
          <BodyView
            type="anterior"
            data={exerciseDataForLib}
            anchors={MUSCLE_ANCHORS_FRONT}
            totals={totals}
            sets={sets}
            exerciseData={exerciseData}
            unit={unitLabel}
            sideLabel="Front"
            metric={metric}
          />
        )}
        {(view === "both" || view === "back") && (
          <BodyView
            type="posterior"
            data={exerciseDataForLib}
            anchors={MUSCLE_ANCHORS_BACK}
            totals={totals}
            sets={sets}
            exerciseData={exerciseData}
            unit={unitLabel}
            sideLabel="Back"
            metric={metric}
          />
        )}
      </div>

      {/* Missing muscles footer */}
      {missing.length > 0 && (
        <div className="flex-shrink-0 pt-2 border-t border-surface-800/50">
          <div className="text-xs text-surface-400 font-medium mb-1">Missing this week</div>
          <div className="flex flex-wrap gap-1">
            {missing.map((m) => (
              <span key={m} className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface-800/60 text-xs text-surface-400 font-medium">
                {MUSCLE_GROUP_LABELS[m]}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function BodyView({
  type,
  data,
  anchors,
  totals,
  sets,
  exerciseData,
  unit,
  sideLabel,
  metric,
}: {
  type: "anterior" | "posterior";
  data: { name: string; muscles: HighlighterMuscle[]; frequency: number }[];
  anchors: Partial<Record<MuscleGroup, { x: number; y: number }>>;
  totals: Map<MuscleGroup, number>;
  sets: Map<MuscleGroup, number>;
  exerciseData: Map<MuscleGroup, Map<string, number>>;
  unit: string;
  sideLabel: string;
  metric: "volume" | "sets";
}) {
  const chart = useChartColors();
  // Build labels for each anchored muscle that has data this week, on the
  // current side (anterior → front view, posterior → back view).
  const sideKey = type === "anterior" ? "front" : "back";
  const labels = (Object.entries(anchors) as [MuscleGroup, { x: number; y: number }][])
    .filter(([m]) => {
      const view = MUSCLE_VIEW[m];
      if (view === "both") return true;
      return view === sideKey;
    })
    .filter(([m]) => totals.has(m))
    .map(([muscle, anchor]) => ({
      muscle,
      anchor,
      total: totals.get(muscle) ?? 0,
      setCount: sets.get(muscle) ?? 0,
      tooltip: topExercises(exerciseData.get(muscle), 3),
    }))
    .sort((a, b) => a.anchor.y - b.anchor.y);

  // Distribute label rows on each side based on anchor.x < 50 (left) / > 50 (right)
  const left = labels.filter((l) => l.anchor.x < 50);
  const right = labels.filter((l) => l.anchor.x >= 50);

  return (
    <div className="flex-1 min-w-0 flex flex-col items-center gap-1 min-h-0">
      <div className="text-xs text-surface-400 font-medium">{sideLabel}</div>
      <div className="relative flex-1 min-h-0 w-full max-w-[380px]" style={{ minHeight: 220 }}>
        {/* Body silhouette */}
        <div className="absolute inset-0 flex items-center justify-center">
          <Model
            type={type}
            data={data}
            bodyColor={chart.grid}
            highlightedColors={HIGHLIGHT_COLORS}
            style={{ width: "auto", height: "100%" }}
            svgStyle={{ height: "100%", width: "auto" }}
          />
        </div>
        {/* Leader-line labels */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none" preserveAspectRatio="none">
          {labels.map((l) => {
            const ax = l.anchor.x;
            const ay = l.anchor.y;
            const isLeft = ax < 50;
            const labelX = isLeft ? 4 : 96;
            return (
              <line
                key={`line-${l.muscle}`}
                x1={`${ax}%`}
                y1={`${ay}%`}
                x2={`${labelX}%`}
                y2={`${ay}%`}
                stroke="var(--color-surface-600)"
                strokeWidth={1}
              />
            );
          })}
        </svg>
        {/* Left labels */}
        <div className="absolute inset-y-0 left-0 w-[28%] pointer-events-auto">
          {left.map((l) => (
            <LeaderLabel
              key={`l-${l.muscle}`}
              top={l.anchor.y}
              align="left"
              muscle={l.muscle}
              total={l.total}
              setCount={l.setCount}
              unit={unit}
              metric={metric}
              tooltip={l.tooltip}
            />
          ))}
        </div>
        {/* Right labels */}
        <div className="absolute inset-y-0 right-0 w-[28%] pointer-events-auto">
          {right.map((l) => (
            <LeaderLabel
              key={`r-${l.muscle}`}
              top={l.anchor.y}
              align="right"
              muscle={l.muscle}
              total={l.total}
              setCount={l.setCount}
              unit={unit}
              metric={metric}
              tooltip={l.tooltip}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function LeaderLabel({
  top,
  align,
  muscle,
  total,
  setCount,
  unit,
  metric,
  tooltip,
}: {
  top: number;
  align: "left" | "right";
  muscle: MuscleGroup;
  total: number;
  setCount: number;
  unit: string;
  metric: "volume" | "sets";
  tooltip: string;
}) {
  const value = metric === "sets" ? Math.round(total) : Math.round(total).toLocaleString();
  return (
    <div
      className={cn(
        "absolute flex flex-col text-xs leading-tight",
        align === "right" ? "items-start text-left" : "items-end text-right",
      )}
      style={{ top: `${top}%`, transform: "translateY(-50%)", maxWidth: "100%" }}
      title={tooltip}
    >
      <span className="font-semibold text-surface-100 truncate">{MUSCLE_GROUP_LABELS[muscle]}</span>
      <span className="tabular-nums text-surface-300 font-medium">
        {value} <span className="text-surface-500">{unit}</span>
      </span>
      <span className="tabular-nums text-surface-500 text-xs">{setCount} set{setCount === 1 ? "" : "s"}</span>
    </div>
  );
}

function topExercises(exMap: Map<string, number> | undefined, n: number): string {
  if (!exMap || exMap.size === 0) return "";
  return [...exMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([name, val]) => `${name}: ${Math.round(val).toLocaleString()}`)
    .join("\n");
}
