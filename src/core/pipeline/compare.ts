/**
 * Value comparison helpers shared by the pipeline engine and the SQL engine.
 *
 * Connector data is loosely typed in practice: filter values typed into the
 * UI arrive as strings ("5", "true"), connectors emit numbers, and dates come
 * in two shapes — date-only (`2026-11-30`, from Oura / Fitbit / Open-Meteo /
 * Frankfurter …) and full ISO datetimes (`2026-11-30T05:00:00.000Z`, from
 * date macros and most APIs). Comparing those with raw `===` / `<` silently
 * drops rows, so every comparison goes through these helpers:
 *
 * - number vs numeric string → numeric comparison
 * - boolean vs "true"/"false" → boolean comparison
 * - two date-like strings → timestamp comparison, with date-only strings
 *   read as *local* midnight (matching how the date macros resolve)
 * - everything else → plain string comparison
 */

type Scalar = string | number | boolean | null | undefined;
type Row = Record<string, string | number | boolean | null>;

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_LIKE_RE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const NUMERIC_RE = /^\s*[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?\s*$/i;

/**
 * Parse a date string, treating bare `YYYY-MM-DD` as local midnight instead
 * of UTC midnight (which `new Date("2026-11-30")` does, shifting the day
 * backwards for everyone west of UTC). Returns NaN for unparseable input.
 */
export function parseDateLoose(value: string): number {
  const m = DATE_ONLY_RE.exec(value);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  }
  return new Date(value).getTime();
}

/** `parseDateLoose` as a Date (Invalid Date when unparseable). */
export function toLocalDate(value: string | number | boolean | null | undefined): Date {
  if (typeof value === "number") return new Date(value);
  if (typeof value !== "string" || value === "") return new Date(NaN);
  return new Date(parseDateLoose(value));
}

export function isDateLike(value: unknown): value is string {
  return typeof value === "string" && DATE_LIKE_RE.test(value);
}

function asNumber(v: Scalar): number | null {
  if (typeof v === "number") return Number.isNaN(v) ? null : v;
  if (typeof v === "string" && NUMERIC_RE.test(v)) return Number(v);
  return null;
}

function asBoolean(v: Scalar): boolean | null {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (s === "true") return true;
    if (s === "false") return false;
  }
  return null;
}

/**
 * Compare two values. Returns negative / 0 / positive, or `null` when either
 * side is null/undefined (SQL-style: comparisons with null are unknown).
 */
export function compareValues(a: Scalar, b: Scalar): number | null {
  if (a === null || a === undefined || b === null || b === undefined) return null;
  if (a === b) return 0;

  // Booleans (possibly as "true"/"false" strings)
  if (typeof a === "boolean" || typeof b === "boolean") {
    const ab = asBoolean(a);
    const bb = asBoolean(b);
    if (ab !== null && bb !== null) return ab === bb ? 0 : ab ? 1 : -1;
  }

  // Numbers (possibly as numeric strings)
  if (typeof a === "number" || typeof b === "number") {
    const an = asNumber(a);
    const bn = asNumber(b);
    if (an !== null && bn !== null) return an - bn;
  }

  if (typeof a === "string" && typeof b === "string") {
    // Dates in mixed precision (date-only vs datetime)
    if (isDateLike(a) && isDateLike(b)) {
      const at = parseDateLoose(a);
      const bt = parseDateLoose(b);
      if (!Number.isNaN(at) && !Number.isNaN(bt)) return at - bt;
    }
    // Two numeric strings compare numerically ("10" > "9")
    const an = asNumber(a);
    const bn = asNumber(b);
    if (an !== null && bn !== null) return an - bn;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  // Mixed types that couldn't be coerced — fall back to string order so the
  // comparator stays consistent (never "a < b and b < a").
  const as = String(a);
  const bs = String(b);
  return as < bs ? -1 : as > bs ? 1 : 0;
}

/** Loose equality using the same coercion rules as {@link compareValues}. */
export function valuesEqual(a: Scalar, b: Scalar): boolean {
  if ((a === null || a === undefined) && (b === null || b === undefined)) return true;
  const c = compareValues(a, b);
  return c === 0;
}

const collator =
  typeof Intl !== "undefined"
    ? new Intl.Collator(undefined, { numeric: true, sensitivity: "base" })
    : null;

/**
 * Comparator for sorting: like {@link compareValues} but strings use a
 * case-insensitive, numeric-aware collation ("item 2" < "Item 10"), and
 * the caller decides where nulls go.
 */
export function compareForSort(a: Scalar, b: Scalar): number {
  if (typeof a === "string" && typeof b === "string" && collator) {
    if (isDateLike(a) && isDateLike(b)) {
      const at = parseDateLoose(a);
      const bt = parseDateLoose(b);
      if (!Number.isNaN(at) && !Number.isNaN(bt)) return at - bt;
    }
    return collator.compare(a, b);
  }
  return compareValues(a, b) ?? 0;
}

/** Normalize a value for use as a hash/join key so `5` and `"5"` match. */
export function keyOf(v: Scalar): string {
  if (v === null || v === undefined) return "\u0000null";
  if (typeof v === "number") return `n:${v}`;
  if (typeof v === "boolean") return `b:${v}`;
  const n = asNumber(v);
  if (n !== null) return `n:${n}`;
  const b = asBoolean(v);
  if (b !== null) return `b:${b}`;
  return `s:${v}`;
}

/** Multi-key row comparator shared by sort and window steps. Nulls and
 *  blanks always sort last regardless of direction; strings use a
 *  case-insensitive, numeric-aware collation; dates compare by time. */
export function compareRowsBy(
  a: Row,
  b: Row,
  sorts: { field: string; direction: "asc" | "desc" }[],
): number {
  for (const { field, direction } of sorts) {
    const av = a[field];
    const bv = b[field];
    const aNull = av === null || av === undefined || av === "";
    const bNull = bv === null || bv === undefined || bv === "";
    if (aNull && bNull) continue;
    if (aNull) return 1;
    if (bNull) return -1;
    const cmp = compareForSort(av, bv);
    if (cmp === 0) continue;
    return direction === "desc" ? -cmp : cmp;
  }
  return 0;
}
