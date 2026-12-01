import { useMemo, useState, useEffect, useId } from "react";
import { Flame, Activity, Clock, Zap } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import {
  computeDailyStreak,
  ACTIVITY_RING_COLORS,
  DateNavHeader,
  formatDateLabel,
  localDayKey,
} from "./health-helpers.js";
import { EmptyState } from "./EmptyState.js";
import { cn } from "@/lib/cn.js";

/**
 * Apple-Watch-style three-ring activity display. Consumes the unified
 * Apple Health table and reads three metrics simultaneously — Move
 * (active_energy), Exercise (apple_exercise_time), and Stand
 * (apple_stand_hour) — with prev/next date navigation.
 *
 * Metric names and goals are all overridable so users with different
 * Health Auto Export configurations can map to whatever their exports
 * produce.
 *
 * Display options:
 * - `moveMetric`     (string) — Move metric name. Default: "active_energy"
 * - `exerciseMetric` (string) — Exercise metric. Default: "apple_exercise_time"
 * - `standMetric`    (string) — Stand metric. Default: "apple_stand_hour"
 * - `moveGoal`       (number) — Move goal (kcal). Default: 500
 * - `exerciseGoal`   (number) — Exercise goal (min). Default: 30
 * - `standGoal`      (number) — Stand goal (hrs). Default: 8
 * - `moveColor`      (string) — hex. Default: ACTIVITY_RING_COLORS.move
 * - `exerciseColor`  (string) — hex. Default: ACTIVITY_RING_COLORS.exercise
 * - `standColor`     (string) — hex. Default: ACTIVITY_RING_COLORS.stand
 */

interface DayActivity {
  date: string;
  move: number;
  exercise: number;
  stand: number;
}

export function AppleHealthRing({ data, options, dimensions }: WidgetRenderProps) {
  const moveMetric = (options.moveMetric as string) || "active_energy";
  const exerciseMetric = (options.exerciseMetric as string) || "apple_exercise_time";
  const standMetric = (options.standMetric as string) || "apple_stand_hour";
  const moveGoal = Number(options.moveGoal ?? 500) || 500;
  const exerciseGoal = Number(options.exerciseGoal ?? 30) || 30;
  const standGoal = Number(options.standGoal ?? 8) || 8;
  const moveColor = (options.moveColor as string) || ACTIVITY_RING_COLORS.move;
  const exerciseColor = (options.exerciseColor as string) || ACTIVITY_RING_COLORS.exercise;
  const standColor = (options.standColor as string) || ACTIVITY_RING_COLORS.stand;

  const days = useMemo<DayActivity[]>(() => {
    if (!data || data.rows.length === 0) return [];
    const byDay = new Map<string, DayActivity>();
    for (const row of data.rows) {
      if (row.kind !== undefined && row.kind !== "metric") continue;
      const name = row.name;
      // Only the three ring metrics create days — otherwise a morning with
      // just a step_count sample becomes an all-zero "latest" day.
      if (name !== moveMetric && name !== exerciseMetric && name !== standMetric) continue;
      // Local calendar day: dates arrive as UTC ISO strings, so slicing
      // would bucket local-midnight daily totals onto the wrong day.
      const day = localDayKey(row.date);
      if (!day) continue;
      const rawVal = row.qty;
      let val = typeof rawVal === "number" ? rawVal : Number(rawVal);
      if (isNaN(val)) continue;
      // Health Auto Export can be configured to export energy in kJ.
      if (name === moveMetric && String(row.units ?? "").toLowerCase() === "kj") val /= 4.184;

      let entry = byDay.get(day);
      if (!entry) {
        entry = { date: day, move: 0, exercise: 0, stand: 0 };
        byDay.set(day, entry);
      }
      if (name === moveMetric) entry.move += val;
      else if (name === exerciseMetric) entry.exercise += val;
      else entry.stand += val;
    }
    return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [data, moveMetric, exerciseMetric, standMetric]);

  const [selectedDate, setSelectedDate] = useState<string>("");
  // Per-instance prefix for SVG <clipPath>/<filter> ids: two ring widgets on
  // one page (or equal radii on different days) must not share ids, or one
  // widget's leading-edge shadow gets clipped by the other's geometry.
  const idPrefix = `ahr${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  useEffect(() => {
    if (days.length > 0 && !days.some((d) => d.date === selectedDate)) {
      setSelectedDate(days[days.length - 1]!.date);
    }
  }, [days, selectedDate]);

  const moveStreak = useMemo(() => {
    if (days.length === 0) return 0;
    const hit = new Set(
      days.filter((d) => d.move >= moveGoal).map((d) => d.date),
    );
    return computeDailyStreak(hit);
  }, [days, moveGoal]);

  if (!data || days.length === 0) {
    return (
      <EmptyState
        icon={Activity}
        title="No activity data"
        hint="Bind Apple Health (active_energy / apple_exercise_time / apple_stand_hour)"
      />
    );
  }

  const idx = days.findIndex((d) => d.date === selectedDate);
  const safeIdx = idx >= 0 ? idx : days.length - 1;
  const current = days[safeIdx]!;
  const canPrev = safeIdx > 0;
  const canNext = safeIdx < days.length - 1;

  const allThreeToday =
    current.move >= moveGoal &&
    current.exercise >= exerciseGoal &&
    current.stand >= standGoal;

  // Ring sizing — three concentric rings with small gap
  const totalSize = Math.min(dimensions.width - 20, dimensions.height - 200, 200);
  const strokeWidth = Math.max(10, Math.round(totalSize / 10));
  const gap = 4;
  const cx = totalSize / 2;
  const cy = totalSize / 2;

  const r1 = (totalSize - strokeWidth) / 2; // Move (outer)
  const r2 = r1 - strokeWidth - gap; // Exercise (middle)
  const r3 = r2 - strokeWidth - gap; // Stand (inner)

  const c1 = 2 * Math.PI * r1;
  const c2 = 2 * Math.PI * r2;
  const c3 = 2 * Math.PI * r3;

  const moveProgress = current.move / moveGoal;
  const exerciseProgress = current.exercise / exerciseGoal;
  const standProgress = current.stand / standGoal;

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      {/* Date picker + streak badge */}
      <DateNavHeader
        label={formatDateLabel(current.date)}
        sub={
          moveStreak > 1 ? (
            <span className="inline-flex items-center gap-1 text-xs text-warning-default font-semibold">
              <Zap size={12} className="fill-current" aria-hidden />
              {moveStreak}-day move streak
            </span>
          ) : allThreeToday ? (
            <span className="text-xs text-success-default font-semibold">
              All rings closed
            </span>
          ) : undefined
        }
        canPrev={canPrev}
        canNext={canNext}
        onPrev={() => setSelectedDate(days[safeIdx - 1]!.date)}
        onNext={() => setSelectedDate(days[safeIdx + 1]!.date)}
      />

      {/* Three rings */}
      {totalSize > 40 && (
        <div className="flex-1 min-h-0 flex items-center justify-center">
          <svg
            width={totalSize}
            height={totalSize}
            className="-rotate-90"
            style={{ overflow: "visible" }}
            role="img"
            aria-label={`Move ${Math.round(moveProgress * 100)}%, Exercise ${Math.round(exerciseProgress * 100)}%, Stand ${Math.round(standProgress * 100)}%`}
          >
            <defs>
              <filter id={`${idPrefix}-blur`} x="-100%" y="-100%" width="300%" height="300%">
                <feGaussianBlur stdDeviation="2.5" />
              </filter>
            </defs>
            <ActivityRing idPrefix={`${idPrefix}-m`} blurId={`${idPrefix}-blur`} cx={cx} cy={cy} r={r1} color={moveColor} progress={moveProgress} strokeWidth={strokeWidth} />
            {r2 > 0 && <ActivityRing idPrefix={`${idPrefix}-e`} blurId={`${idPrefix}-blur`} cx={cx} cy={cy} r={r2} color={exerciseColor} progress={exerciseProgress} strokeWidth={strokeWidth} />}
            {r3 > 0 && <ActivityRing idPrefix={`${idPrefix}-s`} blurId={`${idPrefix}-blur`} cx={cx} cy={cy} r={r3} color={standColor} progress={standProgress} strokeWidth={strokeWidth} />}
          </svg>
        </div>
      )}

      {/* Stat rows */}
      <div className="flex flex-col gap-1.5 flex-shrink-0">
        <RingStat
          color={moveColor}
          icon={<Flame size={16} />}
          label="Move"
          value={Math.round(current.move)}
          goal={moveGoal}
          unit="kcal"
        />
        <RingStat
          color={exerciseColor}
          icon={<Activity size={16} />}
          label="Exercise"
          value={Math.round(current.exercise)}
          goal={exerciseGoal}
          unit="min"
        />
        <RingStat
          color={standColor}
          icon={<Clock size={16} />}
          label="Stand"
          value={Math.round(current.stand)}
          goal={standGoal}
          unit="hr"
        />
      </div>
    </div>
  );
}

const HEX_RE = /^#[0-9a-f]{6}$/i;

/** Linear blend of two #rrggbb colors. Non-hex input (a user-supplied named
 *  or oklch color) is returned as-is instead of producing "#NaNNaNNaN". */
function lerpHex(a: string, b: string, t: number): string {
  if (!HEX_RE.test(a) || !HEX_RE.test(b)) return a;
  const r1 = parseInt(a.slice(1, 3), 16), g1 = parseInt(a.slice(3, 5), 16), b1 = parseInt(a.slice(5, 7), 16);
  const r2 = parseInt(b.slice(1, 3), 16), g2 = parseInt(b.slice(3, 5), 16), b2 = parseInt(b.slice(5, 7), 16);
  const c = (v1: number, v2: number) => Math.round(v1 + (v2 - v1) * t).toString(16).padStart(2, "0");
  return `#${c(r1, r2)}${c(g1, g2)}${c(b1, b2)}`;
}

function darkenHex(hex: string, amount: number): string {
  return lerpHex(hex, "#000000", amount);
}

function ActivityRing({
  idPrefix,
  blurId,
  cx,
  cy,
  r,
  color,
  progress,
  strokeWidth,
}: {
  idPrefix: string;
  blurId: string;
  cx: number;
  cy: number;
  r: number;
  color: string;
  progress: number;
  strokeWidth: number;
}) {
  const circumference = 2 * Math.PI * r;
  const baseProgress = Math.min(progress, 1);
  const lapped = progress > 1;
  const overlapProgress = lapped ? Math.min(progress - 1, 1) : 0;

  const capR = strokeWidth / 2;
  const startX = cx + r;
  const startY = cy;

  const endAngle = 2 * Math.PI * progress;
  const endX = cx + r * Math.cos(endAngle);
  const endY = cy + r * Math.sin(endAngle);

  // Leading direction along the arc at the endpoint
  const leadX = -Math.sin(endAngle);
  const leadY = Math.cos(endAngle);

  // Shadow offset in the leading direction
  const shadowDist = capR * 0.5;
  const shadowX = endX + shadowDist * leadX;
  const shadowY = endY + shadowDist * leadY;

  // Annular clip to contain shadow within the ring track
  const outerR = r + capR;
  const innerR = r - capR;
  const clipId = `${idPrefix}-track`;
  const hpClipId = `${idPrefix}-lead`;
  const hpDist = 200;

  const darkColor = darkenHex(color, 0.15);
  const SEGS = 24;
  // Physical angle where the cap sits on the circle
  const physCapAngle = endAngle % (2 * Math.PI);

  return (
    <g>
      <clipPath id={clipId}>
        <path
          fillRule="evenodd"
          d={`M${cx},${cy - outerR}A${outerR},${outerR} 0 1,1 ${cx},${cy + outerR}A${outerR},${outerR} 0 1,1 ${cx},${cy - outerR}Z M${cx},${cy - innerR}A${innerR},${innerR} 0 1,0 ${cx},${cy + innerR}A${innerR},${innerR} 0 1,0 ${cx},${cy - innerR}Z`}
        />
      </clipPath>
      <clipPath id={hpClipId}>
        <circle cx={endX + hpDist * leadX} cy={endY + hpDist * leadY} r={hpDist} />
      </clipPath>
      {/* Background track */}
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeOpacity={0.2} strokeWidth={strokeWidth} />
      {/* Main arc — discrete segments colored by angular distance from cap */}
      {Array.from({ length: SEGS }, (_, i) => {
        const segLen = (baseProgress / SEGS) * circumference;
        const startPos = (i / SEGS) * baseProgress * circumference;
        const midAngle = ((i + 0.5) / SEGS) * baseProgress * 2 * Math.PI;
        const t = (Math.cos(midAngle - physCapAngle) + 1) / 2;
        return (
          <circle
            key={`b${i}`}
            cx={cx} cy={cy} r={r}
            fill="none"
            stroke={lerpHex(darkColor, color, t)}
            strokeWidth={strokeWidth}
            strokeLinecap="butt"
            strokeDasharray={`${segLen + 0.5} ${circumference}`}
            strokeDashoffset={-startPos}
          />
        );
      })}
      {/* Overlap arc — same segment approach */}
      {lapped && Array.from({ length: SEGS }, (_, i) => {
        const segLen = (overlapProgress / SEGS) * circumference;
        const startPos = (i / SEGS) * overlapProgress * circumference;
        const midAngle = ((i + 0.5) / SEGS) * overlapProgress * 2 * Math.PI;
        const t = (Math.cos(midAngle - physCapAngle) + 1) / 2;
        return (
          <circle
            key={`l${i}`}
            cx={cx} cy={cy} r={r}
            fill="none"
            stroke={lerpHex(darkColor, color, t)}
            strokeWidth={strokeWidth}
            strokeLinecap="butt"
            strokeDasharray={`${segLen + 0.5} ${circumference}`}
            strokeDashoffset={-startPos}
          />
        );
      })}
      {/* Trailing edge cap — colored to match its position */}
      {progress > 0.02 && (
        <circle cx={startX} cy={startY} r={capR} fill={lerpHex(darkColor, color, (Math.cos(0 - physCapAngle) + 1) / 2)} />
      )}
      {/* Leading edge shadow — clipped to ring track AND leading half-plane */}
      {progress > 0.02 && (
        <g clipPath={`url(#${clipId})`}>
          <circle
            cx={shadowX}
            cy={shadowY}
            r={capR + 1}
            fill="black"
            opacity="0.5"
            filter={`url(#${blurId})`}
            clipPath={`url(#${hpClipId})`}
          />
        </g>
      )}
      {/* Leading edge cap */}
      {progress > 0.02 && (
        <circle cx={endX} cy={endY} r={capR} fill={color} />
      )}
    </g>
  );
}

function RingStat({
  color,
  icon,
  label,
  value,
  goal,
  unit,
}: {
  color: string;
  icon: React.ReactNode;
  label: string;
  value: number;
  goal: number;
  unit: string;
}) {
  const pct = goal > 0 ? (value / goal) * 100 : 0;
  const closed = pct >= 100;
  return (
    <div className="flex items-center gap-2 text-sm min-w-0">
      <span style={{ color }} className="flex-shrink-0 flex">
        {icon}
      </span>
      <span className="text-surface-200 w-16 flex-shrink-0 font-medium">{label}</span>
      <div className="flex-1 min-w-[48px] flex items-center gap-2">
        <div className="flex-1 h-1.5 rounded-full bg-surface-700/60 overflow-hidden">
          <div
            className="h-full rounded-full transition-[width] duration-200 ease-out"
            style={{ width: `${Math.min(100, pct)}%`, backgroundColor: color }}
          />
        </div>
        <span
          className={cn(
            "text-sm tabular-nums font-semibold w-11 text-right",
            closed ? "text-success-default" : "text-surface-100",
          )}
        >
          {Math.round(pct)}%
        </span>
      </div>
      {/* Fixed w-20 used to wrap "1,240 / 500 kcal" onto two lines. */}
      <span className="text-xs text-surface-400 tabular-nums text-right flex-shrink-0 whitespace-nowrap">
        {value.toLocaleString()} / {goal.toLocaleString()} {unit}
      </span>
    </div>
  );
}
