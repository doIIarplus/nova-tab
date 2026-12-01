/**
 * Shared value parsing / formatting for data display widgets (STYLE_GUIDE §11).
 *
 * Centralizes the subtle bits every widget used to get slightly wrong:
 * - Date-only strings ("2026-11-30") are *calendar dates*. `new Date("2026-11-30")`
 *   parses them as UTC midnight, which is the previous evening anywhere west of
 *   Greenwich — all-day calendar events and daily forecasts landed on the wrong day.
 * - Numbers get thousands separators; money is locale-aware Intl with a safe
 *   fallback for unknown currency codes (Intl throws a RangeError otherwise).
 */

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_LIKE =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

export function isDateOnlyString(v: unknown): v is string {
  return typeof v === "string" && DATE_ONLY.test(v.trim());
}

/** True for ISO-8601-looking date / datetime strings. */
export function looksLikeIsoDate(v: unknown): v is string {
  return typeof v === "string" && ISO_LIKE.test(v.trim());
}

/**
 * Parse a date-ish value into a Date, or null when missing/invalid.
 * Date-only strings are parsed as LOCAL midnight (see module comment).
 */
export function parseDateValue(v: unknown): Date | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  if (typeof v === "number") {
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }
  const s = String(v).trim();
  if (DATE_ONLY.test(s)) {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y!, m! - 1, d!);
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

/** Coerce to a finite number; null for missing / NaN / Infinity / booleans. */
export function toFiniteNumber(v: unknown): number | null {
  if (v == null || v === "" || typeof v === "boolean") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

// ─── Numbers & money ───────────────────────────────────────

const numberFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const compactFmt = new Intl.NumberFormat(undefined, {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** 1234.567 → "1,234.57" */
export function formatNumber(n: number): string {
  return numberFmt.format(n);
}

/** 1234567 → "1.2M"; values under 1,000 keep normal formatting. */
export function formatCompactNumber(n: number): string {
  return Math.abs(n) < 1000 ? numberFmt.format(n) : compactFmt.format(n);
}

const currencyCache = new Map<string, Intl.NumberFormat>();

function currencyFormatter(currency: string, compact: boolean, decimals: number): Intl.NumberFormat {
  const code = (currency || "USD").toUpperCase();
  const key = `${code}|${compact ? 1 : 0}|${decimals}`;
  let f = currencyCache.get(key);
  if (!f) {
    const opts: Intl.NumberFormatOptions = compact
      ? { style: "currency", notation: "compact", maximumFractionDigits: 1 }
      : { style: "currency", minimumFractionDigits: decimals, maximumFractionDigits: decimals };
    try {
      f = new Intl.NumberFormat(undefined, { ...opts, currency: code });
    } catch {
      // Unknown / malformed ISO code — format as USD rather than crash the widget.
      f = new Intl.NumberFormat(undefined, { ...opts, currency: "USD" });
    }
    currencyCache.set(key, f);
  }
  return f;
}

/**
 * Locale-aware money. `compact` → "$1.2K" (values under 1,000 stay full).
 * `decimals` defaults to 2.
 */
export function formatCurrency(
  n: number,
  currency = "USD",
  opts?: { compact?: boolean; decimals?: number },
): string {
  const compact = Boolean(opts?.compact) && Math.abs(n) >= 1000;
  const decimals = Math.min(6, Math.max(0, opts?.decimals ?? 2));
  return currencyFormatter(currency, compact, decimals).format(n);
}

// ─── Dates ─────────────────────────────────────────────────

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const monthDayFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const monthYearFmt = new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric" });
const weekdayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const fullDateFmt = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
});
const fullDateTimeFmt = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function startOfDayMs(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Whole calendar days from `now` to `d` (negative = past). DST-safe. */
export function calendarDayDiff(d: Date, now = new Date()): number {
  return Math.round((startOfDayMs(d) - startOfDayMs(now)) / 86_400_000);
}

/**
 * Relative for recent, absolute for old (§11):
 * "3:15 PM" (today, timed) · "Today" · "Yesterday" · "Tomorrow" · "Thu" ·
 * "3d ago" · "2w ago" · "Mar 15" · "Jan 2025".
 */
export function formatRelativeDate(d: Date, opts?: { hasTime?: boolean; now?: Date }): string {
  const now = opts?.now ?? new Date();
  const diff = calendarDayDiff(d, now);
  if (diff === 0) return opts?.hasTime ? timeFmt.format(d) : "Today";
  if (diff === -1) return "Yesterday";
  if (diff === 1) return "Tomorrow";
  if (diff > 1 && diff < 7) return weekdayFmt.format(d);
  if (diff < -1 && diff > -7) return `${-diff}d ago`;
  if (diff <= -7 && diff > -28) return `${Math.round(-diff / 7)}w ago`;
  if (d.getFullYear() === now.getFullYear()) return monthDayFmt.format(d);
  return monthYearFmt.format(d);
}

/** Absolute, precise: "Nov 30, 2026" or "Nov 30, 2026, 3:15 PM". */
export function formatDateTime(d: Date, hasTime: boolean): string {
  return hasTime ? fullDateTimeFmt.format(d) : fullDateFmt.format(d);
}

export function formatTime(d: Date): string {
  return timeFmt.format(d);
}

// ─── Chart axis helpers ────────────────────────────────────

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/**
 * Build tick + tooltip-label formatters for a category (x) axis. When every
 * value is an ISO date, ticks become "Nov 30" / "3 PM" / "Nov 26" depending on
 * the span; otherwise long labels are truncated so they don't collide.
 */
export function makeCategoryFormatter(values: unknown[]): {
  tick: (v: unknown) => string;
  full: (v: unknown) => string;
} {
  const present = values.filter((v) => v != null && v !== "");
  const allDates = present.length > 0 && present.every((v) => looksLikeIsoDate(v));

  if (allDates) {
    const times = present
      .map((v) => parseDateValue(v)?.getTime())
      .filter((t): t is number => t != null);
    const span = times.length ? Math.max(...times) - Math.min(...times) : 0;
    const hasTime = present.some((v) => !isDateOnlyString(v));

    let tickFmt: Intl.DateTimeFormat;
    let fullFmt: Intl.DateTimeFormat;
    if (hasTime && span < 2 * 86_400_000) {
      tickFmt = timeFmt;
      fullFmt = new Intl.DateTimeFormat(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
    } else if (span > 400 * 86_400_000) {
      tickFmt = new Intl.DateTimeFormat(undefined, { month: "short", year: "2-digit" });
      fullFmt = fullDateFmt;
    } else {
      tickFmt = monthDayFmt;
      fullFmt = new Intl.DateTimeFormat(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    }
    const wrap = (f: Intl.DateTimeFormat) => (v: unknown) => {
      const d = parseDateValue(v);
      return d ? f.format(d) : String(v ?? "");
    };
    return { tick: wrap(tickFmt), full: wrap(fullFmt) };
  }

  return {
    tick: (v) => truncate(String(v ?? ""), 14),
    full: (v) => String(v ?? ""),
  };
}

/** Y-axis tick: compact so a 40px gutter never clips "1,234,567". */
export function formatAxisNumber(v: unknown): string {
  const n = toFiniteNumber(v);
  return n == null ? String(v ?? "") : formatCompactNumber(n);
}
