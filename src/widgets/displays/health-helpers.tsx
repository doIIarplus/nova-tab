import type { ReactNode } from "react";
import { TrendingUp, TrendingDown, Minus, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { isoDay } from "./hevy-shared.js";

export { localDayKey, parseLocalDate } from "./hevy-shared.js";

// ─── Semantic category colors (STYLE_GUIDE §2.4–2.5) ──────────────────────
// Every health / fitness widget draws from these. Don't redefine per widget.

/** Apple-Watch activity ring palette. The only place these brand hexes live.
 *  Kept as hex: the settings panel feeds them to <input type="color">. */
export const ACTIVITY_RING_COLORS = {
  move: "#fa114f",
  exercise: "#a2f70e",
  stand: "#1ad6e0",
} as const;

/** Sleep-stage palette shared by every widget that draws stage bars/legends
 *  (Apple Health ribbon, Oura hypnogram, Health Summary). The only place
 *  these stage hexes live. Deep is a mid indigo (not near-black) so it still
 *  reads against dark widget surfaces; it stays clearly darker than REM. */
export const SLEEP_STAGE_COLORS = {
  deep: "#4338ca", // indigo-700
  core: "#60a5fa", // blue-400 (Apple "core" / Oura "light")
  light: "#60a5fa",
  rem: "#c084fc", // purple-400
  awake: "#f59e0b", // amber-500
} as const;

export const SLEEP_STAGE_LABELS = {
  deep: "Deep",
  core: "Core",
  light: "Light",
  rem: "REM",
  awake: "Awake",
} as const;

/** Five-zone heart-rate ramp (Z1 → Z5): neutral → info → success → warning →
 *  danger. CSS custom properties, so apply via `style` (SVG stroke / CSS
 *  background) and they follow the theme + light mode automatically. */
export const HR_ZONE_COLORS = [
  "var(--color-surface-500)",
  "var(--color-info-default)",
  "var(--color-success-default)",
  "var(--color-warning-default)",
  "var(--color-danger-default)",
] as const;

/** Category hues for health signals (header icons, score rings, card icons).
 *  Mid-lightness OKLCh so they hold contrast on both dark and light surfaces. */
export const HEALTH_COLORS = {
  sleep: "oklch(0.66 0.16 285)",
  activity: "oklch(0.72 0.17 150)",
  readiness: "oklch(0.70 0.13 230)",
  heart: "oklch(0.66 0.20 15)",
  body: "oklch(0.70 0.12 250)",
  strength: "oklch(0.75 0.15 70)",
} as const;

// ─── Formatting ──────────────────────────────────────────────────────────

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

/** Pace in "M:SS /mi" format from duration (sec) and distance (meters).
 *  For very short distances returns "". */
export function formatPace(
  durationSec: number | null | undefined,
  distanceMeters: number | null | undefined,
  units: "mi" | "km" = "mi",
): string {
  if (!durationSec || !distanceMeters || distanceMeters < 50) return "";
  const distance = units === "km" ? distanceMeters / 1000 : distanceMeters / 1609.344;
  if (distance <= 0) return "";
  // Round the total first so 7:59.6 becomes 8:00, not "7:60".
  const total = Math.round(durationSec / distance);
  const m = Math.floor(total / 60);
  const s = total % 60;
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
  if (score >= 85) return { label: "Optimal", color: "text-success-default" };
  if (score >= 70) return { label: "Good", color: "text-success-default" };
  if (score >= 60) return { label: "Fair", color: "text-warning-default" };
  return { label: "Pay attention", color: "text-danger-default" };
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
    ...(date.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}),
  });
}

/** Compute current daily streak from a set of active-day ISO strings.
 *  Today being a rest day doesn't break an otherwise-running streak. */
export function computeDailyStreak(activeDays: Set<string>): number {
  if (activeDays.size === 0) return 0;
  let streak = 0;
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  for (let i = 0; i < 365; i++) {
    if (activeDays.has(isoDay(cursor))) {
      streak += 1;
    } else if (i > 0) {
      break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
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

// ─── Shared building blocks ──────────────────────────────────────────────

/** Delta chip (STYLE_GUIDE §7.7): arrow + signed change + context suffix.
 *  `higherIsBetter=false` flips the color scheme (e.g. resting HR, weight).
 *  `percent` shows the change as a % of baseline instead of absolute units. */
export function DeltaChip({
  current,
  baseline,
  unit = "",
  higherIsBetter = true,
  decimals = 0,
  suffix = "vs avg",
  percent = false,
}: {
  current: number | null | undefined;
  baseline: number | null | undefined;
  unit?: string;
  higherIsBetter?: boolean;
  decimals?: number;
  suffix?: string;
  percent?: boolean;
}) {
  if (current == null || baseline == null || isNaN(current) || isNaN(baseline)) return null;
  if (percent && baseline === 0) return null;
  const diff = current - baseline;
  const magnitude = Math.abs(diff);
  const threshold = percent ? Math.abs(baseline) * 0.02 : Math.max(0.5, Math.abs(baseline) * 0.02);
  if (magnitude === 0 || magnitude < threshold) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs text-surface-400 tabular-nums whitespace-nowrap">
        <Minus size={12} aria-hidden />
        {suffix || "No change"}
      </span>
    );
  }
  const isUp = diff > 0;
  const good = higherIsBetter ? isUp : !isUp;
  const Icon = isUp ? TrendingUp : TrendingDown;
  const sign = isUp ? "+" : "−";
  const display = percent
    ? `${Math.round((magnitude / Math.abs(baseline)) * 100)}%`
    : decimals > 0
      ? magnitude.toFixed(decimals)
      : Math.round(magnitude).toLocaleString();
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-xs tabular-nums font-medium whitespace-nowrap",
        good ? "text-success-default" : "text-danger-default",
      )}
    >
      <Icon size={12} aria-hidden />
      {sign}
      {display}
      {!percent && unit && <span className="ml-0.5">{unit}</span>}
      {suffix && <span className="text-surface-500 font-normal ml-1">{suffix}</span>}
    </span>
  );
}

/** Stat cell (STYLE_GUIDE §7.6 / §12.3): label, light tabular value + unit,
 *  optional delta. Shared by every health / fitness widget so tiles match. */
export function StatTile({
  label,
  value,
  unit,
  icon,
  delta,
  align = "center",
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  unit?: string;
  icon?: ReactNode;
  delta?: ReactNode;
  align?: "center" | "start";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1 min-w-0 rounded-lg bg-surface-800/40 px-2 py-2",
        align === "center" ? "items-center text-center" : "items-start",
        className,
      )}
    >
      <div className="flex items-center gap-1.5 text-xs font-medium text-surface-300 max-w-full min-w-0">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className="text-xl font-light tabular-nums text-surface-50 leading-none max-w-full truncate">
        {value}
        {unit && <span className="text-xs font-normal text-surface-500 ml-1">{unit}</span>}
      </div>
      {delta}
    </div>
  );
}

/** In-widget section heading (STYLE_GUIDE §12.5). */
export function SectionHeading({
  icon,
  children,
  meta,
  className,
}: {
  icon?: ReactNode;
  children: ReactNode;
  meta?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 text-sm font-semibold text-surface-200 flex-shrink-0 min-w-0",
        className,
      )}
    >
      {icon}
      <span className="truncate">{children}</span>
      {meta != null && meta !== "" && (
        <span className="text-xs text-surface-500 font-normal ml-auto tabular-nums flex-shrink-0">
          {meta}
        </span>
      )}
    </div>
  );
}

/** Standard prev/next navigation header (STYLE_GUIDE §12.4) used by every
 *  day-by-day / workout-by-workout health widget:
 *  ‹ chevron | icon + label (+ optional sub line) | chevron ›. */
export function DateNavHeader({
  icon,
  label,
  sub,
  canPrev,
  canNext,
  onPrev,
  onNext,
  prevLabel = "Previous day",
  nextLabel = "Next day",
}: {
  icon?: ReactNode;
  label: string;
  sub?: ReactNode;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  prevLabel?: string;
  nextLabel?: string;
}) {
  const navBtn =
    "p-1.5 rounded-lg text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-25 disabled:cursor-not-allowed disabled:hover:bg-transparent transition-colors duration-150 cursor-pointer flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";
  return (
    <div className="flex items-center justify-between gap-1 flex-shrink-0">
      <button
        type="button"
        onClick={() => canPrev && onPrev()}
        disabled={!canPrev}
        aria-label={prevLabel}
        className={navBtn}
      >
        <ChevronLeft size={20} />
      </button>
      <div className="flex flex-col items-center min-w-0 flex-1 px-1">
        <div className="flex items-center gap-2 text-sm text-surface-100 font-semibold max-w-full min-w-0">
          {icon && <span className="flex-shrink-0 flex">{icon}</span>}
          <span className="truncate tabular-nums">{label}</span>
        </div>
        {sub != null && sub !== "" && (
          <div className="text-xs text-surface-400 tabular-nums mt-0.5 max-w-full truncate">{sub}</div>
        )}
      </div>
      <button
        type="button"
        onClick={() => canNext && onNext()}
        disabled={!canNext}
        aria-label={nextLabel}
        className={navBtn}
      >
        <ChevronRight size={20} />
      </button>
    </div>
  );
}

/** Compact stage-breakdown cell shared by the sleep widgets: color dot +
 *  label, % of total, hours, colored bar, optional "on target" status for
 *  stages with a recommended percentage window. */
export function StageStat({
  label,
  hours,
  total,
  bar,
  targetMin,
  targetMax,
}: {
  label: string;
  hours: number;
  total: number;
  /** Stage color (SLEEP_STAGE_COLORS) for the dot and progress bar. */
  bar: string;
  targetMin?: number;
  targetMax?: number;
}) {
  const pct = total > 0 ? (hours / total) * 100 : 0;
  let status: { label: string; tone: string } | null = null;
  if (targetMin != null && targetMax != null && total > 0) {
    if (pct < targetMin) status = { label: "Low", tone: "text-warning-default" };
    else if (pct > targetMax) status = { label: "High", tone: "text-warning-default" };
    else status = { label: "On target", tone: "text-success-default" };
  }
  return (
    <div className="flex flex-col min-w-0 rounded-lg bg-surface-800/40 py-2 px-2">
      <div className="flex items-baseline justify-between gap-1">
        <span className="flex items-center gap-1.5 text-xs text-surface-300 font-medium min-w-0">
          <span
            className="inline-block w-2 h-2 rounded-full flex-shrink-0"
            style={{ backgroundColor: bar }}
            aria-hidden
          />
          <span className="truncate">{label}</span>
        </span>
        <span className="text-xs text-surface-400 tabular-nums">
          {total > 0 ? `${Math.round(pct)}%` : "—"}
        </span>
      </div>
      <div className="text-xl tabular-nums font-light text-surface-50 leading-none mt-1.5 truncate">
        {formatHoursShort(hours)}
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-surface-700/60 overflow-hidden">
        <div
          className="h-full rounded-full"
          style={{ width: `${Math.min(100, pct)}%`, backgroundColor: bar }}
        />
      </div>
      {status && (
        <div className={cn("text-xs mt-1 font-medium", status.tone)}>{status.label}</div>
      )}
    </div>
  );
}
