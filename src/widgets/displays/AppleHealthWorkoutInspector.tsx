import { useMemo, useState, useEffect } from "react";
import {
  Flame, Heart, Clock,
  Footprints, Bike, Waves, Dumbbell, Activity as ActivityIcon,
} from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import {
  formatDurationShort,
  formatHealthDistance,
  formatPace,
  workoutIconKey,
  DateNavHeader,
  ACTIVITY_RING_COLORS,
  HEALTH_COLORS,
} from "./health-helpers.js";
import { EmptyState } from "./EmptyState.js";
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

// Activity type reads from the icon's shape; one accent hue keeps the header
// theme-native instead of a rainbow of raw palette colors.
const WORKOUT_ICONS: Record<string, React.ReactNode> = {
  run: <Footprints size={16} className="text-accent-400" />,
  walk: <Footprints size={16} className="text-accent-400" />,
  bike: <Bike size={16} className="text-accent-400" />,
  swim: <Waves size={16} className="text-accent-400" />,
  row: <Waves size={16} className="text-accent-400" />,
  yoga: <ActivityIcon size={16} className="text-accent-400" />,
  strength: <Dumbbell size={16} className="text-accent-400" />,
  hiit: <ActivityIcon size={16} className="text-accent-400" />,
  generic: <ActivityIcon size={16} className="text-surface-300" />,
};

export function AppleHealthWorkoutInspector({ data }: WidgetRenderProps) {
  const workouts = useMemo<Workout[]>(() => {
    if (!data || data.rows.length === 0) return [];
    const byId = new Map<string, Workout>();
    for (const r of data.rows) {
      if (r.kind !== undefined && r.kind !== "workout") continue;
      const start = String(r.date ?? "");
      if (!start) continue;
      const id = String(r.workoutId || start);
      // Duplicate ids (same workout in overlapping exports) broke React keys
      // and made prev/next step through the same workout twice.
      if (byId.has(id)) continue;
      byId.set(id, {
        id,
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
    return [...byId.values()].sort((a, b) => a.start.localeCompare(b.start));
  }, [data]);

  const [selectedId, setSelectedId] = useState<string>("");

  useEffect(() => {
    if (workouts.length > 0 && !workouts.some((w) => w.id === selectedId)) {
      setSelectedId(workouts[workouts.length - 1]!.id);
    }
  }, [workouts, selectedId]);

  if (!data || workouts.length === 0) {
    return (
      <EmptyState
        icon={Dumbbell}
        title="No workouts"
        hint="Bind Apple Health workout-summary source"
      />
    );
  }

  const idx = workouts.findIndex((w) => w.id === selectedId);
  const safeIdx = idx >= 0 ? idx : workouts.length - 1;
  const current = workouts[safeIdx]!;
  const canPrev = safeIdx > 0;
  const canNext = safeIdx < workouts.length - 1;

  const trend = workouts.slice(Math.max(0, safeIdx - 6), safeIdx + 1);
  const maxCals = Math.max(...trend.map((w) => w.calories ?? 0), 1);

  const iconKey = workoutIconKey(current.name);
  const icon = WORKOUT_ICONS[iconKey] ?? WORKOUT_ICONS.generic;
  const distStr = formatHealthDistance(current.distance, current.distanceUnits);
  const distanceMeters = toMeters(current.distance, current.distanceUnits);
  // Pace/speed in the same unit system as the distance (a km run used to get
  // a "/mi" pace). Cyclists think in speed, not pace.
  const metric = (current.distanceUnits ?? "").toLowerCase().startsWith("km") ||
    current.distanceUnits.toLowerCase() === "m";
  const pace =
    iconKey === "bike"
      ? formatSpeed(current.durationSec, distanceMeters, metric ? "km" : "mi")
      : formatPace(current.durationSec, distanceMeters, metric ? "km" : "mi");

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      {/* Navigation with workout-type icon */}
      <DateNavHeader
        icon={icon}
        label={current.name}
        sub={formatDateTime(current.start)}
        prevLabel="Previous workout"
        nextLabel="Next workout"
        canPrev={canPrev}
        canNext={canNext}
        onPrev={() => setSelectedId(workouts[safeIdx - 1]!.id)}
        onNext={() => setSelectedId(workouts[safeIdx + 1]!.id)}
      />

      {/* Primary stats hero: duration + calories + distance (if present).
          These are the "what did I do?" numbers; HR goes to the secondary row. */}
      <div className="flex items-start justify-around gap-2 flex-shrink-0 py-1">
        <HeroStat
          icon={<Clock size={14} className="text-surface-300" />}
          label="Duration"
          value={formatDurationShort(current.durationSec)}
        />
        <HeroStat
          icon={<Flame size={14} style={{ color: ACTIVITY_RING_COLORS.move }} />}
          label="Calories"
          value={current.calories != null ? Math.round(current.calories).toLocaleString() : "—"}
          unit="kcal"
        />
        {distStr ? (
          <HeroStat
            icon={<Footprints size={14} style={{ color: HEALTH_COLORS.activity }} />}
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
            icon={<Heart size={14} style={{ color: HEALTH_COLORS.heart }} />}
            label="Avg HR"
            value={current.avgHR != null ? Math.round(current.avgHR) : "—"}
            unit="bpm"
          />
          <SecondaryStat
            icon={<Heart size={14} className="fill-current" style={{ color: HEALTH_COLORS.heart }} />}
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
              const label = `${w.name}, ${formatDateTime(w.start)}: ${Math.round(w.calories ?? 0)} kcal`;
              return (
                <button
                  type="button"
                  key={w.id}
                  onClick={() => setSelectedId(w.id)}
                  aria-label={label}
                  aria-pressed={isSelected}
                  className={cn(
                    "flex-1 rounded-t-md transition-opacity duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                    isSelected ? "opacity-100" : "opacity-60 hover:opacity-90",
                  )}
                  style={{
                    height: h,
                    backgroundColor: isSelected
                      ? "var(--color-accent-500)"
                      : "var(--color-surface-600)",
                  }}
                  title={label}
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
    <div className="flex flex-col items-center min-w-0">
      <div className="flex items-center gap-1 text-xs text-surface-300 font-medium">
        {icon}
        {label}
      </div>
      <div className="text-2xl font-light tracking-tight tabular-nums text-surface-50 mt-1 leading-none whitespace-nowrap">
        {value}
        {unit && <span className="text-xs text-surface-500 ml-1 tracking-normal">{unit}</span>}
      </div>
      {sub && (
        <div className="text-xs text-surface-400 tabular-nums mt-1 whitespace-nowrap">{sub}</div>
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
    <div className="rounded-lg bg-surface-800/40 px-3 py-1.5 flex items-center justify-between gap-2 min-w-0">
      <div className="flex items-center gap-1.5 text-xs text-surface-300 font-medium min-w-0">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className="text-xl font-light tabular-nums text-surface-50 leading-none">
        {value}
        {unit && <span className="text-xs text-surface-500 ml-1">{unit}</span>}
      </div>
    </div>
  );
}

/** "16.4 mph" / "26.3 km/h" average speed. "" when there's nothing to show. */
function formatSpeed(
  durationSec: number | null,
  distanceMeters: number | null,
  units: "mi" | "km",
): string {
  if (!durationSec || !distanceMeters || distanceMeters < 50) return "";
  const hours = durationSec / 3600;
  const dist = units === "km" ? distanceMeters / 1000 : distanceMeters / 1609.344;
  const speed = dist / hours;
  if (!isFinite(speed) || speed <= 0) return "";
  return `${speed.toFixed(1)} ${units === "km" ? "km/h" : "mph"}`;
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
