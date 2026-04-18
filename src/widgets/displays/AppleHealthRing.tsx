import { useMemo, useState, useEffect } from "react";
import { ChevronLeft, ChevronRight, Flame, Activity, Clock, Zap } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { computeDailyStreak, ACTIVITY_RING_COLORS } from "./health-helpers.js";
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
 * - `standGoal`      (number) — Stand goal (hrs). Default: 12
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
  const standGoal = Number(options.standGoal ?? 12) || 12;
  const moveColor = (options.moveColor as string) || ACTIVITY_RING_COLORS.move;
  const exerciseColor = (options.exerciseColor as string) || ACTIVITY_RING_COLORS.exercise;
  const standColor = (options.standColor as string) || ACTIVITY_RING_COLORS.stand;

  const days = useMemo<DayActivity[]>(() => {
    if (!data || data.rows.length === 0) return [];
    const byDay = new Map<string, DayActivity>();
    for (const row of data.rows) {
      if (row.kind !== undefined && row.kind !== "metric") continue;
      const rawDate = row.date;
      if (typeof rawDate !== "string" || !rawDate) continue;
      const day = rawDate.slice(0, 10);
      const rawVal = row.qty;
      const val = typeof rawVal === "number" ? rawVal : Number(rawVal);
      if (isNaN(val)) continue;

      let entry = byDay.get(day);
      if (!entry) {
        entry = { date: day, move: 0, exercise: 0, stand: 0 };
        byDay.set(day, entry);
      }
      const name = row.name;
      if (name === moveMetric) entry.move += val;
      else if (name === exerciseMetric) entry.exercise += val;
      else if (name === standMetric) entry.stand += val;
    }
    return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [data, moveMetric, exerciseMetric, standMetric]);

  const [selectedDate, setSelectedDate] = useState<string>("");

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
      <div className="h-full flex items-center justify-center text-surface-500 text-base text-center px-2">
        No activity data — bind Apple Health (active_energy / apple_exercise_time / apple_stand_hour)
      </div>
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
      <div className="flex items-center justify-between flex-shrink-0">
        <button
          type="button"
          onClick={() => canPrev && setSelectedDate(days[safeIdx - 1]!.date)}
          disabled={!canPrev}
          className="p-1.5 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronLeft size={20} />
        </button>
        <div className="flex flex-col items-center min-w-0 px-1">
          <span className="text-base text-surface-100 font-medium">
            {formatDateLabel(current.date)}
          </span>
          {moveStreak > 1 && (
            <span className="inline-flex items-center gap-1 text-xs text-orange-400 font-semibold mt-0.5">
              <Zap size={12} className="fill-current" />
              {moveStreak}-day move streak
            </span>
          )}
          {allThreeToday && moveStreak <= 1 && (
            <span className="text-xs text-emerald-400 font-semibold mt-0.5">
              All rings closed
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => canNext && setSelectedDate(days[safeIdx + 1]!.date)}
          disabled={!canNext}
          className="p-1.5 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronRight size={20} />
        </button>
      </div>

      {/* Three rings */}
      {totalSize > 40 && (
        <div className="flex-1 min-h-0 flex items-center justify-center">
          <svg
            width={totalSize}
            height={totalSize}
            className="-rotate-90"
            style={{ overflow: "visible" }}
          >
            <defs>
              <filter id="ring-cap-blur" x="-100%" y="-100%" width="300%" height="300%">
                <feGaussianBlur stdDeviation="2.5" />
              </filter>
            </defs>
            <ActivityRing cx={cx} cy={cy} r={r1} color={moveColor} progress={moveProgress} strokeWidth={strokeWidth} />
            {r2 > 0 && <ActivityRing cx={cx} cy={cy} r={r2} color={exerciseColor} progress={exerciseProgress} strokeWidth={strokeWidth} />}
            {r3 > 0 && <ActivityRing cx={cx} cy={cy} r={r3} color={standColor} progress={standProgress} strokeWidth={strokeWidth} />}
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
          unit="hrs"
        />
      </div>
    </div>
  );
}

function lerpHex(a: string, b: string, t: number): string {
  const r1 = parseInt(a.slice(1, 3), 16), g1 = parseInt(a.slice(3, 5), 16), b1 = parseInt(a.slice(5, 7), 16);
  const r2 = parseInt(b.slice(1, 3), 16), g2 = parseInt(b.slice(3, 5), 16), b2 = parseInt(b.slice(5, 7), 16);
  const c = (v1: number, v2: number) => Math.round(v1 + (v2 - v1) * t).toString(16).padStart(2, "0");
  return `#${c(r1, r2)}${c(g1, g2)}${c(b1, b2)}`;
}

function darkenHex(hex: string, amount: number): string {
  return lerpHex(hex, "#000000", amount);
}

function ActivityRing({
  cx,
  cy,
  r,
  color,
  progress,
  strokeWidth,
}: {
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
  const clipId = `ring-clip-${Math.round(r * 10)}`;
  const hpClipId = `lead-clip-${Math.round(r * 10)}`;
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
            filter="url(#ring-cap-blur)"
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
    <div className="flex items-center gap-2 text-sm">
      <span style={{ color }} className="flex-shrink-0">
        {icon}
      </span>
      <span className="text-surface-200 w-16 flex-shrink-0 font-medium">{label}</span>
      <div className="flex-1 min-w-0 flex items-center gap-2">
        <div className="flex-1 h-1.5 rounded-full bg-surface-700/60 overflow-hidden">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${Math.min(100, pct)}%`, backgroundColor: color }}
          />
        </div>
        <span
          className={cn(
            "text-sm tabular-nums font-semibold w-10 text-right",
            closed ? "text-emerald-400" : "text-surface-100",
          )}
        >
          {Math.round(pct)}%
        </span>
      </div>
      <span className="text-xs text-surface-400 tabular-nums w-20 text-right flex-shrink-0">
        {value.toLocaleString()} / {goal.toLocaleString()} {unit}
      </span>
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
  const pretty = date.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  if (diffDays === 0) return `Today · ${pretty}`;
  if (diffDays === -1) return `Yesterday · ${pretty}`;
  return pretty;
}
