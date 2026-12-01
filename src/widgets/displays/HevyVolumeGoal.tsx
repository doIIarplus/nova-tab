import { useMemo } from "react";
import { Target } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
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
const VOLUME_COLOR = "var(--color-accent-500)";
const WORKOUTS_COLOR = "var(--color-success-default)";

export function HevyVolumeGoal({ data, options, dimensions }: WidgetRenderProps) {
  const volumeGoal = Math.max(1, Number(options.volumeGoal ?? 20000) || 20000);
  const workoutsGoal = Math.max(1, Number(options.workoutsGoal ?? 3) || 3);
  const weekStartsOn = (Number(options.weekStartsOn ?? 1) === 0 ? 0 : 1) as 0 | 1;

  const { volume, workouts, weekLabel, unit } = useMemo(() => {
    const wk = weekStartIso(new Date(), weekStartsOn);
    if (!data || data.rows.length === 0) {
      return { volume: 0, workouts: 0, weekLabel: formatWeekRange(wk), unit: "lbs" };
    }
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
        hint="Bind the Hevy connector (sets mode) in widget settings"
      />
    );
  }

  const volPct = Math.min(1, volume / volumeGoal);
  const woPct = Math.min(1, workouts / workoutsGoal);

  // Fixed-geometry SVG scaled to the space available (it used to be a hard
  // 180px square that overflowed short widgets).
  const VB = 180;
  const center = VB / 2;
  const outerR = 70;
  const innerR = 50;
  const stroke = 12;
  const outerC = 2 * Math.PI * outerR;
  const innerC = 2 * Math.PI * innerR;
  const size = Math.max(96, Math.min(VB, dimensions.width - 32, dimensions.height - 120));

  return (
    <div className="h-full flex flex-col items-center justify-center gap-3 overflow-hidden">
      <div className="text-xs text-surface-400 tabular-nums font-medium">{weekLabel}</div>
      <div className="relative flex-shrink-0" style={{ width: size, height: size }}>
        <svg
          viewBox={`0 0 ${VB} ${VB}`}
          width={size}
          height={size}
          role="img"
          aria-label={`Volume ${Math.round(volPct * 100)}% of goal, ${workouts} of ${workoutsGoal} workouts`}
        >
          <circle cx={center} cy={center} r={outerR} fill="none" style={{ stroke: "var(--color-surface-800)" }} strokeWidth={stroke} />
          {volPct > 0 && (
            <circle
              cx={center}
              cy={center}
              r={outerR}
              fill="none"
              style={{ stroke: VOLUME_COLOR }}
              strokeWidth={stroke}
              strokeDasharray={`${outerC * volPct} ${outerC}`}
              strokeLinecap="round"
              transform={`rotate(-90 ${center} ${center})`}
            />
          )}
          <circle cx={center} cy={center} r={innerR} fill="none" style={{ stroke: "var(--color-surface-800)" }} strokeWidth={stroke} />
          {woPct > 0 && (
            <circle
              cx={center}
              cy={center}
              r={innerR}
              fill="none"
              style={{ stroke: WORKOUTS_COLOR }}
              strokeWidth={stroke}
              strokeDasharray={`${innerC * woPct} ${innerC}`}
              strokeLinecap="round"
              transform={`rotate(-90 ${center} ${center})`}
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-light tracking-tight tabular-nums text-surface-50 leading-none">
            {Math.round((volume / volumeGoal) * 100)}%
          </span>
          <span className="text-xs text-surface-400 mt-1 font-medium">of volume goal</span>
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-surface-300 font-medium tabular-nums">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: VOLUME_COLOR }} aria-hidden />
          {volume.toLocaleString()} / {volumeGoal.toLocaleString()} {unit}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: WORKOUTS_COLOR }} aria-hidden />
          {workouts} / {workoutsGoal} workouts
        </span>
      </div>
    </div>
  );
}
