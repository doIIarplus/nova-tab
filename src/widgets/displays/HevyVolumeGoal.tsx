import { useMemo } from "react";
import { Target } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { useChartColors } from "./useChartColors.js";
import { EmptyState } from "./EmptyState.js";
import {
  groupByWorkout,
  groupByWeek,
  weekStartIso,
  formatWeekRange,
} from "./hevy-shared.js";

/**
 * Apple-watch-style dual progress ring. Outer = volume goal. Inner = workouts
 * goal. Center text shows the larger context.
 *
 * Display options:
 * - `volumeGoal` (number; default 20000)
 * - `workoutsGoal` (number; default 3)
 * - `weekStartsOn` (0=Sun, 1=Mon, default 1)
 */
export function HevyVolumeGoal({ data, options }: WidgetRenderProps) {
  const chart = useChartColors();
  const volumeGoal = Math.max(1, Number(options.volumeGoal ?? 20000) || 20000);
  const workoutsGoal = Math.max(1, Number(options.workoutsGoal ?? 3) || 3);
  const weekStartsOn = (Number(options.weekStartsOn ?? 1) === 0 ? 0 : 1) as 0 | 1;

  const { volume, workouts, weekLabel, unit } = useMemo(() => {
    if (!data || data.rows.length === 0) {
      return { volume: 0, workouts: 0, weekLabel: "", unit: "lbs" };
    }
    const wk = weekStartIso(new Date(), weekStartsOn);
    const buckets = groupByWeek(data.rows, "date", weekStartsOn);
    const setRows = buckets.get(wk) ?? [];
    let volume = 0;
    let unit = "lbs";
    for (const r of setRows) {
      if (typeof r.volume === "number") volume += r.volume;
      if (r.weightUnits) unit = String(r.weightUnits);
    }
    const workouts = groupByWorkout(setRows).length;
    return { volume: Math.round(volume), workouts, weekLabel: formatWeekRange(wk), unit };
  }, [data, weekStartsOn]);

  if (!data) {
    return (
      <EmptyState
        icon={Target}
        title="No data"
        hint="Bind the Hevy connector in widget settings"
      />
    );
  }

  const volPct = Math.min(1, volume / volumeGoal);
  const woPct = Math.min(1, workouts / workoutsGoal);

  // SVG ring geometry
  const size = 180;
  const center = size / 2;
  const outerR = 70;
  const innerR = 50;
  const stroke = 12;
  const outerC = 2 * Math.PI * outerR;
  const innerC = 2 * Math.PI * innerR;

  return (
    <div className="h-full flex flex-col items-center justify-center gap-3 overflow-hidden">
      <div className="text-xs text-surface-400 tabular-nums font-medium">{weekLabel}</div>
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size}>
          <circle cx={center} cy={center} r={outerR} fill="none" stroke="var(--color-surface-800)" strokeWidth={stroke} />
          <circle
            cx={center}
            cy={center}
            r={outerR}
            fill="none"
            stroke="var(--color-accent-500)"
            strokeWidth={stroke}
            strokeDasharray={`${outerC * volPct} ${outerC}`}
            strokeLinecap="round"
            transform={`rotate(-90 ${center} ${center})`}
          />
          <circle cx={center} cy={center} r={innerR} fill="none" stroke="var(--color-surface-800)" strokeWidth={stroke} />
          <circle
            cx={center}
            cy={center}
            r={innerR}
            fill="none"
            stroke={chart.positive}
            strokeWidth={stroke}
            strokeDasharray={`${innerC * woPct} ${innerC}`}
            strokeLinecap="round"
            transform={`rotate(-90 ${center} ${center})`}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-light tabular-nums text-surface-100 leading-none">{Math.round(volPct * 100)}%</span>
          <span className="text-xs text-surface-400 mt-1 font-medium">of goal</span>
        </div>
      </div>
      <div className="flex gap-4 text-xs text-surface-300 font-medium tabular-nums">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-accent-500" />
          {volume.toLocaleString()} / {volumeGoal.toLocaleString()} {unit}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: chart.positive }} />
          {workouts} / {workoutsGoal} workouts
        </span>
      </div>
    </div>
  );
}
