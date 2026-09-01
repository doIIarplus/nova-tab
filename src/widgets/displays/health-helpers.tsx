import type { ReactNode } from "react";
import { TrendingUp, TrendingDown, Minus, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn.js";

/** Apple-Watch activity ring palette. The only place these brand hexes live. */
export const ACTIVITY_RING_COLORS = {
  move: "#fa114f",
  exercise: "#a2f70e",
  stand: "#1ad6e0",
} as const;

/** Sleep-stage palette shared by every widget that draws stage bars/legends
 *  (Apple Health ribbon, Oura hypnogram, Health Summary). The only place
 *  these stage hexes live. */
export const SLEEP_STAGE_COLORS = {
  deep: "#3730a3", // indigo-800
  core: "#60a5fa", // blue-400 (Apple "core" / Oura "light")
  light: "#60a5fa",
  rem: "#a855f7", // purple-500
  awake: "#f59e0b", // amber-500
} as const;

export const SLEEP_STAGE_LABELS = {
  deep: "Deep",
  core: "Core",
  light: "Light",
  rem: "REM",
  awake: "Awake",
} as const;

/** "7.25" hours → "7h 15m". Handles null/undefined/invalid. */
export function formatHoursShort(h: number | null | undefined): string {
  if (h == null || isNaN(h) || h < 0) return "—";
  const totalMin = Math.round(h * 60);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

/** Seconds → "1h 23m" / "23m" / "45s". */
export function formatDurationShort(sec: number | null | undefined): string {
  if (sec == null || isNaN(sec) || sec < 0) return "—";
  const s = Math.round(sec);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${h}h` : `${h}h ${rem}m`;
}

/** ISO time → "10:42 PM". Returns "" for empty/invalid. */
export function formatClockTime(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** Meters → "5.2 km" or "3.2 mi" depending on preferred unit. */
export function formatDistance(
  meters: number | null | undefined,
  units: "mi" | "km" = "mi",
): string {
  if (meters == null || isNaN(meters) || meters < 0) return "";
  if (units === "km") {
    const km = meters / 1000;
    return km < 1 ? `${Math.round(meters)} m` : `${km.toFixed(2)} km`;
  }
  const mi = meters / 1609.344;
  return mi < 0.1 ? `${Math.round(meters * 3.281)} ft` : `${mi.toFixed(2)} mi`;
}

/** Handles both "km"/"mi" input units from Health Auto Export and converts
 *  quantity as needed. Accepts qty + unit string, returns formatted string. */
export function formatHealthDistance(
  qty: number | null | undefined,
  rawUnits: string | undefined,
): string {
  if (qty == null || isNaN(qty) || qty <= 0) return "";
  const u = (rawUnits ?? "").toLowerCase();
  if (u.startsWith("km")) return `${qty.toFixed(2)} km`;
  if (u === "mi" || u.startsWith("mile")) return `${qty.toFixed(2)} mi`;
  if (u === "m") return qty >= 1000 ? `${(qty / 1000).toFixed(2)} km` : `${Math.round(qty)} m`;
  if (u === "ft" || u === "feet") return `${Math.round(qty)} ft`;
  return `${qty.toFixed(2)} ${rawUnits ?? ""}`.trim();
}

/** Pace in "MM:SS / mi" format from duration (sec) and distance (meters).
 *  For very short distances returns "". */
export function formatPace(
  durationSec: number | null | undefined,
  distanceMeters: number | null | undefined,
  units: "mi" | "km" = "mi",
): string {
  if (!durationSec || !distanceMeters || distanceMeters < 50) return "";
  const distance = units === "km" ? distanceMeters / 1000 : distanceMeters / 1609.344;
  if (distance <= 0) return "";
  const secPerUnit = durationSec / distance;
  const m = Math.floor(secPerUnit / 60);
  const s = Math.round(secPerUnit % 60);
  return `${m}:${String(s).padStart(2, "0")} /${units}`;
}

/** Compute a simple 7-day mean of numeric values ending at (and excluding)
 *  the selected date. Used to build "vs baseline" deltas. */
export function rollingMean(
  values: { date: string; value: number | null }[],
  endDate: string,
  window = 7,
): number | null {
  const idx = values.findIndex((v) => v.date === endDate);
  if (idx < 0) return null;
  const start = Math.max(0, idx - window);
  const slice = values.slice(start, idx).filter((v) => v.value != null);
  if (slice.length === 0) return null;
  const sum = slice.reduce((a, b) => a + (b.value ?? 0), 0);
  return sum / slice.length;
}

/** A score "band" label for Oura-style 0-100 scores. */
export function scoreBand(score: number | null | undefined): {
  label: string;
  color: string;
} {
  if (score == null) return { label: "", color: "text-surface-400" };
  if (score >= 85) return { label: "Optimal", color: "text-emerald-400" };
  if (score >= 70) return { label: "Good", color: "text-emerald-300" };
  if (score >= 60) return { label: "Fair", color: "text-amber-300" };
  return { label: "Pay attention", color: "text-orange-400" };
}

/** Delta chip: "+12 vs avg" with arrow and color. `higherIsBetter=false`
 *  flips the color scheme (e.g., resting HR where lower is better). */
export function DeltaChip({
  current,
  baseline,
  unit = "",
  higherIsBetter = true,
  decimals = 0,
}: {
  current: number | null | undefined;
  baseline: number | null | undefined;
  unit?: string;
  higherIsBetter?: boolean;
  decimals?: number;
}) {
  if (current == null || baseline == null) return null;
  const diff = current - baseline;
  const magnitude = Math.abs(diff);
  const threshold = Math.max(0.5, baseline * 0.02);
  if (magnitude < threshold) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs text-surface-400 tabular-nums">
        <Minus size={12} /> vs avg
      </span>
    );
  }
  const isUp = diff > 0;
  const good = higherIsBetter ? isUp : !isUp;
  const color = good ? "text-emerald-400" : "text-orange-400";
  const Icon = isUp ? TrendingUp : TrendingDown;
  const sign = isUp ? "+" : "−";
  const display =
    decimals > 0 ? magnitude.toFixed(decimals) : Math.round(magnitude).toString();
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-xs tabular-nums font-medium",
        color,
      )}
    >
      <Icon size={12} />
      {sign}
      {display}
      {unit && <span className="ml-0.5">{unit}</span>}
      <span className="text-surface-500 font-normal ml-1">vs avg</span>
    </span>
  );
}

/** Compact "Today" / "Yesterday" / "Mon, Apr 14" label. */
export function formatDateLabel(isoDate: string): string {
  if (!isoDate) return "—";
  const clean = isoDate.slice(0, 10);
  const [y, m, d] = clean.split("-").map(Number);
  if (!y || !m || !d) return clean;
  const date = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((date.getTime() - today.getTime()) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === -1) return "Yesterday";
  return date.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/** Compute current daily streak from a set of active-day ISO strings.
 *  Today being a rest day doesn't break an otherwise-running streak. */
export function computeDailyStreak(activeDays: Set<string>): number {
  if (activeDays.size === 0) return 0;
  let streak = 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const cursor = new Date(today);
  for (let i = 0; i < 365; i++) {
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, "0");
    const d = String(cursor.getDate()).padStart(2, "0");
    const key = `${y}-${m}-${d}`;
    if (activeDays.has(key)) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      if (i === 0) {
        cursor.setDate(cursor.getDate() - 1);
        continue;
      }
      break;
    }
  }
  return streak;
}

/** Shared date-navigation header used by the day-by-day health widgets:
 *  ‹ chevron | icon + label (+ optional sub line) | chevron ›. */
export function DateNavHeader({
  icon,
  label,
  sub,
  canPrev,
  canNext,
  onPrev,
  onNext,
}: {
  icon?: ReactNode;
  label: string;
  sub?: ReactNode;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
}) {
  const navBtn =
    "p-1.5 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer";
  return (
    <div className="flex items-center justify-between flex-shrink-0">
      <button
        type="button"
        onClick={() => canPrev && onPrev()}
        disabled={!canPrev}
        aria-label="Previous day"
        className={navBtn}
      >
        <ChevronLeft size={20} />
      </button>
      <div className="flex flex-col items-center min-w-0 px-1">
        <div className="flex items-center gap-2 text-base text-surface-100 font-medium">
          {icon}
          <span>{label}</span>
        </div>
        {sub != null && sub !== "" && (
          <div className="text-xs text-surface-400 tabular-nums mt-0.5">{sub}</div>
        )}
      </div>
      <button
        type="button"
        onClick={() => canNext && onNext()}
        disabled={!canNext}
        aria-label="Next day"
        className={navBtn}
      >
        <ChevronRight size={20} />
      </button>
    </div>
  );
}

/** Compact stage-breakdown cell shared by the sleep widgets: label, % of
 *  total, hours, colored bar, optional "on target" status for stages with a
 *  recommended percentage window. */
export function StageStat({
  label,
  hours,
  total,
  color,
  bar,
  targetMin,
  targetMax,
}: {
  label: string;
  hours: number;
  total: number;
  color: string;
  bar: string;
  targetMin?: number;
  targetMax?: number;
}) {
  const pct = total > 0 ? (hours / total) * 100 : 0;
  let status: { label: string; tone: string } | null = null;
  if (targetMin != null && targetMax != null && total > 0) {
    if (pct < targetMin) status = { label: "Low", tone: "text-amber-400" };
    else if (pct > targetMax) status = { label: "High", tone: "text-amber-400" };
    else status = { label: "On target", tone: "text-emerald-400" };
  }
  return (
    <div className="flex flex-col rounded-md bg-surface-800/40 py-2 px-2">
      <div className="flex items-baseline justify-between">
        <span className="text-xs text-surface-300 font-medium">{label}</span>
        <span className="text-xs text-surface-400 tabular-nums">
          {total > 0 ? `${Math.round(pct)}%` : "—"}
        </span>
      </div>
      <div className={cn("text-xl tabular-nums font-light leading-none mt-1", color)}>
        {formatHoursShort(hours)}
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-surface-700/60 overflow-hidden">
        <div
          className="h-full rounded-full"
          style={{ width: `${Math.min(100, pct)}%`, backgroundColor: bar }}
        />
      </div>
      {status && <div className={cn("text-xs mt-1 font-medium", status.tone)}>{status.label}</div>}
    </div>
  );
}

/** Pick a lucide icon name for a given Apple Health / Hevy workout name. */
export function workoutIconKey(name: string): string {
  const n = name.toLowerCase();
  if (/run/.test(n)) return "run";
  if (/walk|hike/.test(n)) return "walk";
  if (/cycl|bike/.test(n)) return "bike";
  if (/swim/.test(n)) return "swim";
  if (/row/.test(n)) return "row";
  if (/yoga|pilates|stretch/.test(n)) return "yoga";
  if (/strength|weight|lift|functional/.test(n)) return "strength";
  if (/hiit|interval|cross/.test(n)) return "hiit";
  return "generic";
}
