import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Model from "react-body-highlighter";
import { Dumbbell } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { cn } from "@/lib/cn.js";
import {
  groupByWeek,
  weekStartIso,
  formatWeekRange,
  canonicalMuscle,
  parseLocalDate,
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
import { DateNavHeader } from "./health-helpers.js";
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

/** Sequential intensity ramp (light → full accent), theme-native. The body
 *  library applies these via inline `style.fill`, so CSS vars resolve. */
const HIGHLIGHT_COLORS = [30, 48, 64, 80, 100].map(
  (pct) => `color-mix(in oklch, var(--color-accent-500) ${pct}%, var(--color-surface-700))`,
);

/** react-body-highlighter draws into a fixed 100×200 viewBox. */
const BODY_ASPECT = 0.5;
/** Three text-xs lines (name / value / sets) at leading-tight. */
const LABEL_H = 46;

export function HevyMuscleMap({ data, options }: WidgetRenderProps) {
  const weekStartsOn = (Number(options.weekStartsOn ?? 1) === 0 ? 0 : 1) as 0 | 1;
  const secondaryCredit = Math.max(0, Math.min(1, Number(options.secondaryCredit ?? 0.5)));
  const view = ((options.view as string) || "both") as "both" | "front" | "back";
  const metric = ((options.metric as string) || "volume") as "volume" | "sets";

  // Bucket all rows by week once; used both to detect whether the dataset
  // carries muscle tags at all, and to pick a sensible default week offset
  // (the most recent week that has working sets).
  const { buckets, datasetHasMuscleData, latestWeekKey, earliestWeekKey } = useMemo(() => {
    const buckets = data ? groupByWeek(data.rows, "date", weekStartsOn) : new Map();
    let datasetHasMuscleData = false;
    let latestWeekKey = "";
    let earliestWeekKey = "";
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
        if (!earliestWeekKey || key < earliestWeekKey) earliestWeekKey = key;
      }
    }
    return { buckets, datasetHasMuscleData, latestWeekKey, earliestWeekKey };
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
    const thisWeekStart = parseLocalDate(thisWeekKey)!;
    const latestStart = parseLocalDate(latestWeekKey)!;
    const weeksDiff = Math.round(
      (latestStart.getTime() - thisWeekStart.getTime()) / (7 * 86400000),
    );
    if (weeksDiff < 0) setWeekOffset(weeksDiff);
  }, [latestWeekKey, buckets, weekStartsOn]);

  const selectedWeek = useMemo(() => {
    const cursor = new Date();
    cursor.setDate(cursor.getDate() + weekOffset * 7);
    return weekStartIso(cursor, weekStartsOn);
  }, [weekOffset, weekStartsOn]);

  const { totals, sets, exerciseData, weightUnit } = useMemo(() => {
    const totals = new Map<MuscleGroup, number>();
    const sets = new Map<MuscleGroup, number>();
    const exerciseData = new Map<MuscleGroup, Map<string, number>>();
    let weightUnit = "lbs";
    const week = buckets.get(selectedWeek) ?? [];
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
  }, [buckets, selectedWeek, secondaryCredit, metric]);

  // Highlighter data: one entry per body REGION with a 1–5 intensity. The
  // library SUMS frequencies across entries sharing a region, so emitting
  // one entry per canonical muscle double-counted the upper back ("back" +
  // "lats" both map onto it) and pinned it at max color.
  const regionData = useMemo(() => {
    const maxTotal = Math.max(...totals.values(), 1);
    const regionFrac = new Map<HighlighterMuscle, number>();
    for (const [muscle, total] of totals) {
      for (const region of CANONICAL_TO_HIGHLIGHTER[muscle] ?? []) {
        regionFrac.set(region, Math.max(regionFrac.get(region) ?? 0, total / maxTotal));
      }
    }
    return [...regionFrac].map(([region, frac]) => ({
      name: region,
      muscles: [region],
      frequency: Math.max(1, Math.ceil(frac * HIGHLIGHT_COLORS.length)),
    }));
  }, [totals]);

  if (!data) {
    return (
      <EmptyState
        icon={Dumbbell}
        title="No data"
        hint="Bind the Hevy connector (sets mode) in widget settings"
      />
    );
  }

  if (!datasetHasMuscleData) {
    return (
      <EmptyState
        icon={Dumbbell}
        title="Hevy connector needs muscle data"
        hint="Enable “Tag muscle groups” on the connector and refresh"
      />
    );
  }

  const missing: MuscleGroup[] = HEVY_MUSCLE_GROUPS.filter((m) => !totals.has(m));
  const unitLabel = metric === "sets" ? "sets" : weightUnit;
  const canPrev = !!earliestWeekKey && selectedWeek > earliestWeekKey;
  const canNext = weekOffset < 0;
  const relative =
    weekOffset === 0
      ? "This week"
      : weekOffset === -1
        ? "Last week"
        : `${-weekOffset} weeks ago`;

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      <DateNavHeader
        label={formatWeekRange(selectedWeek)}
        sub={
          <span className="inline-flex items-center gap-2">
            <span>{relative}</span>
            <span aria-hidden>·</span>
            <span>{metric === "sets" ? "Working sets" : "Volume"}</span>
            {weekOffset !== 0 && (
              <button
                type="button"
                onClick={() => setWeekOffset(0)}
                className="text-accent-400 hover:text-accent-500 font-medium rounded-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
              >
                Jump to this week
              </button>
            )}
          </span>
        }
        prevLabel="Previous week"
        nextLabel="Next week"
        canPrev={canPrev}
        canNext={canNext}
        onPrev={() => setWeekOffset((o) => o - 1)}
        onNext={() => setWeekOffset((o) => Math.min(0, o + 1))}
      />

      {/* Body silhouettes + leader labels */}
      <div className="relative flex-1 min-h-0 flex items-stretch justify-center gap-3 overflow-hidden">
        {(view === "both" || view === "front") && (
          <BodyView
            type="anterior"
            data={regionData}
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
            data={regionData}
            anchors={MUSCLE_ANCHORS_BACK}
            totals={totals}
            sets={sets}
            exerciseData={exerciseData}
            unit={unitLabel}
            sideLabel="Back"
            metric={metric}
          />
        )}
        {totals.size === 0 && (
          <div className="absolute inset-x-0 bottom-2 flex justify-center pointer-events-none">
            <span className="text-sm text-surface-300 bg-surface-900/80 rounded-lg px-3 py-1">
              No training logged this week
            </span>
          </div>
        )}
      </div>

      {/* Missing muscles footer */}
      {missing.length > 0 && totals.size > 0 && (
        <div className="flex-shrink-0 pt-2 border-t border-surface-800/50">
          <div className="text-xs text-surface-400 font-medium mb-1">
            Not trained {weekOffset === 0 ? "this week" : "that week"}
          </div>
          <div className="flex flex-wrap gap-1">
            {missing.map((m) => (
              <span key={m} className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface-800/60 text-xs text-surface-300 font-medium">
                {MUSCLE_GROUP_LABELS[m]}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Track an element's content-box size. */
function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

interface PlacedLabel {
  muscle: MuscleGroup;
  ax: number;
  ay: number;
  y: number;
  total: number;
  setCount: number;
  tooltip: string;
}

/** Spread labels vertically so none overlap: push down, then pull back up
 *  from the bottom edge if the stack overflowed. */
function spreadLabels(items: PlacedLabel[], height: number): PlacedLabel[] {
  const sorted = [...items].sort((a, b) => a.ay - b.ay);
  const half = LABEL_H / 2;
  let prev = -Infinity;
  for (const l of sorted) {
    l.y = Math.max(l.ay, prev + LABEL_H, half);
    prev = l.y;
  }
  let next = Infinity;
  for (let i = sorted.length - 1; i >= 0; i--) {
    const l = sorted[i]!;
    l.y = Math.min(l.y, next - LABEL_H, height - half);
    next = l.y;
  }
  return sorted;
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
  const [ref, { width: W, height: H }] = useElementSize<HTMLDivElement>();

  // Silhouette box: anchors are % of THIS box (the library's 1:2 viewBox),
  // not of the whole column — measuring against the column put the
  // shoulder/arm leader lines in empty space beside the body.
  const bw = Math.max(0, Math.min(H * BODY_ASPECT, W * 0.46));
  const bh = bw / BODY_ASPECT;
  const bx = (W - bw) / 2;
  const by = (H - bh) / 2;
  const labelW = bx - 8;
  const showLabels = labelW >= 48 && H > 0;

  const sideKey = type === "anterior" ? "front" : "back";
  const placed = (Object.entries(anchors) as [MuscleGroup, { x: number; y: number }][])
    .filter(([m]) => {
      const v = MUSCLE_VIEW[m];
      return (v === "both" || v === sideKey) && totals.has(m);
    })
    .map(([muscle, a]) => ({
      muscle,
      ax: bx + (a.x / 100) * bw,
      ay: by + (a.y / 100) * bh,
      y: 0,
      total: totals.get(muscle) ?? 0,
      setCount: sets.get(muscle) ?? 0,
      tooltip: topExercises(exerciseData.get(muscle), 3),
    }));
  const left = spreadLabels(placed.filter((l) => l.ax < bx + bw / 2), H);
  const right = spreadLabels(placed.filter((l) => l.ax >= bx + bw / 2), H);

  return (
    <div className="flex-1 min-w-0 flex flex-col items-center gap-1 min-h-0">
      <div className="text-xs text-surface-400 font-medium">{sideLabel}</div>
      <div ref={ref} className="relative flex-1 min-h-[160px] w-full max-w-[420px]">
        {/* Body silhouette (decorative; values are in the labels). The
            library sets cursor:pointer on every polygon — pointer-events-none
            stops it advertising a click that does nothing. */}
        {bw > 0 && (
          <div
            className="absolute pointer-events-none"
            style={{ left: bx, top: by, width: bw, height: bh }}
            aria-hidden
          >
            <Model
              type={type}
              data={data}
              bodyColor={chart.grid}
              highlightedColors={HIGHLIGHT_COLORS}
              style={{ width: "100%", height: "100%" }}
              svgStyle={{ width: "100%", height: "100%" }}
            />
          </div>
        )}
        {showLabels && (
          <>
            <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden>
              {[...left, ...right].map((l) => {
                const isLeft = l.ax < bx + bw / 2;
                const x2 = isLeft ? labelW + 2 : W - labelW - 2;
                return (
                  <g key={`line-${l.muscle}`}>
                    <line
                      x1={l.ax}
                      y1={l.ay}
                      x2={x2}
                      y2={l.y}
                      style={{ stroke: "var(--color-surface-500)" }}
                      strokeWidth={1}
                    />
                    <circle cx={l.ax} cy={l.ay} r={2} style={{ fill: "var(--color-surface-300)" }} />
                  </g>
                );
              })}
            </svg>
            {left.map((l) => (
              <LeaderLabel key={`l-${l.muscle}`} label={l} x={0} width={labelW} align="left" unit={unit} metric={metric} />
            ))}
            {right.map((l) => (
              <LeaderLabel key={`r-${l.muscle}`} label={l} x={W - labelW} width={labelW} align="right" unit={unit} metric={metric} />
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function LeaderLabel({
  label,
  x,
  width,
  align,
  unit,
  metric,
}: {
  label: PlacedLabel;
  x: number;
  width: number;
  align: "left" | "right";
  unit: string;
  metric: "volume" | "sets";
}) {
  const value = metric === "sets" ? Math.round(label.total) : Math.round(label.total).toLocaleString();
  return (
    <div
      className={cn(
        "absolute flex flex-col text-xs leading-tight",
        align === "right" ? "items-start text-left" : "items-end text-right",
      )}
      style={{ top: label.y, left: x, width, transform: "translateY(-50%)" }}
      title={label.tooltip}
    >
      <span className="font-semibold text-surface-100 truncate max-w-full">{MUSCLE_GROUP_LABELS[label.muscle]}</span>
      <span className="tabular-nums text-surface-200 font-medium truncate max-w-full">
        {value} <span className="text-surface-400">{unit}</span>
      </span>
      {metric !== "sets" && (
        <span className="tabular-nums text-surface-400 truncate max-w-full">
          {label.setCount} set{label.setCount === 1 ? "" : "s"}
        </span>
      )}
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
