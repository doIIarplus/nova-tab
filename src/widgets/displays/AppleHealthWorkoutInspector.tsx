import { useMemo, useState, useEffect } from "react";
import {
  ChevronLeft, ChevronRight, Flame, Heart, Clock,
  Footprints, Bike, Waves, Dumbbell, Activity as ActivityIcon,
} from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import {
  formatDurationShort,
  formatHealthDistance,
  formatPace,
  workoutIconKey,
} from "./health-helpers.js";
import { cn } from "@/lib/cn.js";

/**
 * Interactive drill-down for Apple Health workouts. Primary stats up top
 * (duration, calories, distance if present) and a compact HR strip below.
 * Navigates workouts with prev/next, shows a trailing kcal bar strip.
 *
 * Consumes the unified Apple Health table and self-filters to `kind="workout"`.
 */

interface Workout {
  id: string;
  name: string;
  start: string;
  end: string;
  durationSec: number | null;
  avgHR: number | null;
  maxHR: number | null;
  calories: number | null;
  distance: number | null;
  distanceUnits: string;
  elevationUp: number | null;
}

const WORKOUT_ICONS: Record<string, React.ReactNode> = {
  run: <Footprints size={20} className="text-emerald-400" />,
  walk: <Footprints size={20} className="text-blue-400" />,
  bike: <Bike size={20} className="text-amber-400" />,
  swim: <Waves size={20} className="text-sky-400" />,
  row: <Waves size={20} className="text-cyan-400" />,
  yoga: <ActivityIcon size={20} className="text-purple-400" />,
  strength: <Dumbbell size={20} className="text-accent-400" />,
  hiit: <ActivityIcon size={20} className="text-orange-400" />,
  generic: <ActivityIcon size={20} className="text-surface-300" />,
};

export function AppleHealthWorkoutInspector({ data }: WidgetRenderProps) {
  const workouts = useMemo<Workout[]>(() => {
    if (!data || data.rows.length === 0) return [];
    const out: Workout[] = [];
    for (const r of data.rows) {
      if (r.kind !== undefined && r.kind !== "workout") continue;
      const start = String(r.date ?? "");
      if (!start) continue;
      out.push({
        id: String(r.workoutId ?? start),
        name: String(r.name ?? "Workout"),
        start,
        end: String(r.end ?? ""),
        durationSec: typeof r.durationSec === "number" ? r.durationSec : null,
        avgHR: typeof r.avg === "number" ? r.avg : null,
        maxHR: typeof r.max === "number" ? r.max : null,
        calories: typeof r.calories === "number" ? r.calories : null,
        distance: typeof r.distance === "number" ? r.distance : null,
        distanceUnits: String(r.distanceUnits ?? ""),
        elevationUp: typeof r.elevationUp === "number" ? r.elevationUp : null,
      });
    }
    return out.sort((a, b) => a.start.localeCompare(b.start));
  }, [data]);

  const [selectedId, setSelectedId] = useState<string>("");

  useEffect(() => {
    if (workouts.length > 0 && !workouts.some((w) => w.id === selectedId)) {
      setSelectedId(workouts[workouts.length - 1]!.id);
    }
  }, [workouts, selectedId]);

  if (!data || workouts.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-base text-center px-2">
        No workouts — bind Apple Health workout-summary source
      </div>
    );
  }

  const idx = workouts.findIndex((w) => w.id === selectedId);
  const safeIdx = idx >= 0 ? idx : workouts.length - 1;
  const current = workouts[safeIdx]!;
  const canPrev = safeIdx > 0;
  const canNext = safeIdx < workouts.length - 1;

  const trend = workouts.slice(Math.max(0, safeIdx - 6), safeIdx + 1);
  const maxCals = Math.max(...trend.map((w) => w.calories ?? 0), 1);

  const icon = WORKOUT_ICONS[workoutIconKey(current.name)] ?? WORKOUT_ICONS.generic;
  const distStr = formatHealthDistance(current.distance, current.distanceUnits);
  const distanceMeters = toMeters(current.distance, current.distanceUnits);
  const pace = formatPace(current.durationSec, distanceMeters);

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      {/* Navigation with workout-type icon */}
      <div className="flex items-center justify-between flex-shrink-0">
        <button
          type="button"
          onClick={() => canPrev && setSelectedId(workouts[safeIdx - 1]!.id)}
          disabled={!canPrev}
          className="p-1.5 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronLeft size={20} />
        </button>
        <div className="flex flex-col items-center min-w-0 px-1">
          <div className="flex items-center gap-2 min-w-0">
            {icon}
            <span className="text-base text-surface-100 font-semibold truncate">
              {current.name}
            </span>
          </div>
          <span className="text-xs text-surface-400">
            {formatDateTime(current.start)}
          </span>
        </div>
        <button
          type="button"
          onClick={() => canNext && setSelectedId(workouts[safeIdx + 1]!.id)}
          disabled={!canNext}
          className="p-1.5 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronRight size={20} />
        </button>
      </div>

      {/* Primary stats hero: duration + calories + distance (if present).
          These are the "what did I do?" numbers; HR goes to the secondary row. */}
      <div className="flex items-start justify-around flex-shrink-0 py-1">
        <HeroStat
          icon={<Clock size={14} className="text-surface-300" />}
          label="Duration"
          value={formatDurationShort(current.durationSec)}
        />
        <HeroStat
          icon={<Flame size={14} className="text-orange-400" />}
          label="Calories"
          value={current.calories != null ? Math.round(current.calories).toLocaleString() : "—"}
          unit="kcal"
        />
        {distStr ? (
          <HeroStat
            icon={<Footprints size={14} className="text-emerald-400" />}
            label="Distance"
            value={distStr}
            sub={pace || undefined}
          />
        ) : null}
      </div>

      {/* Secondary: HR stats (avg / peak) shown side-by-side, more compact. */}
      {(current.avgHR != null || current.maxHR != null) && (
        <div className="grid grid-cols-2 gap-2 flex-shrink-0">
          <SecondaryStat
            icon={<Heart size={14} className="text-red-400" />}
            label="Avg HR"
            value={current.avgHR != null ? Math.round(current.avgHR) : "—"}
            unit="bpm"
          />
          <SecondaryStat
            icon={<Heart size={14} className="text-red-500" />}
            label="Peak HR"
            value={current.maxHR != null ? Math.round(current.maxHR) : "—"}
            unit="bpm"
          />
        </div>
      )}

      {/* Mini trend — last 7 workouts ending at selected, clickable. */}
      {trend.length > 1 && (
        <div className="flex-1 min-h-0 flex flex-col justify-end gap-1 px-0.5">
          <div className="text-xs text-surface-300 font-medium">
            Recent kcal
          </div>
          <div className="flex items-end gap-1 h-10">
            {trend.map((w) => {
              const h = Math.max(4, ((w.calories ?? 0) / maxCals) * 36);
              const isSelected = w.id === current.id;
              return (
                <button
                  type="button"
                  key={w.id}
                  onClick={() => setSelectedId(w.id)}
                  className={cn(
                    "flex-1 rounded-sm transition-all cursor-pointer",
                    isSelected ? "opacity-100" : "opacity-60 hover:opacity-85",
                  )}
                  style={{
                    height: h,
                    backgroundColor: isSelected ? "#f97316" : "#57534e",
                  }}
                  title={`${formatDateTime(w.start)}: ${Math.round(w.calories ?? 0)} kcal`}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function HeroStat({
  icon,
  label,
  value,
  unit,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  unit?: string;
  sub?: string;
}) {
  return (
    <div className="flex flex-col items-center">
      <div className="flex items-center gap-1 text-xs text-surface-300 font-medium">
        {icon}
        {label}
      </div>
      <div className="text-2xl font-light tabular-nums text-surface-100 mt-1 leading-none">
        {value}
        {unit && <span className="text-sm text-surface-500 ml-1">{unit}</span>}
      </div>
      {sub && (
        <div className="text-xs text-surface-400 tabular-nums mt-1">{sub}</div>
      )}
    </div>
  );
}

function SecondaryStat({
  icon,
  label,
  value,
  unit,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  unit?: string;
}) {
  return (
    <div className="rounded-md bg-surface-800/40 px-3 py-1.5 flex items-center justify-between">
      <div className="flex items-center gap-1.5 text-xs text-surface-300 font-medium">
        {icon}
        {label}
      </div>
      <div className="text-base font-semibold tabular-nums text-surface-100">
        {value}
        {unit && <span className="text-xs text-surface-500 ml-1 font-normal">{unit}</span>}
      </div>
    </div>
  );
}

/** Convert raw distance + unit string to meters for pace math. */
function toMeters(qty: number | null, units: string): number | null {
  if (qty == null || !(qty > 0)) return null;
  const u = (units ?? "").toLowerCase();
  if (u.startsWith("km")) return qty * 1000;
  if (u === "m") return qty;
  if (u === "mi" || u.startsWith("mile")) return qty * 1609.344;
  if (u === "ft" || u === "feet") return qty * 0.3048;
  return qty; // assume meters if unknown
}

function formatDateTime(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 16);
  return d.toLocaleString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
