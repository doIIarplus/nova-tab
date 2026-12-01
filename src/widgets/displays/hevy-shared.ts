import type { NormalizedRecord } from "@/core/types/common.js";

// ─── Date helpers ────────────────────────────────────────

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD in local time. Stable string key for day buckets. */
export function isoDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Parse a date or datetime string. Bare "YYYY-MM-DD" values are calendar
 *  dates and are parsed as LOCAL midnight — `new Date("2026-11-30")` would
 *  parse as UTC midnight, which renders as the previous day anywhere west of
 *  Greenwich. Returns null for empty / unparseable input. */
export function parseLocalDate(raw: unknown): Date | null {
  if (typeof raw !== "string" || !raw) return null;
  const s = raw.trim();
  if (DATE_ONLY_RE.test(s)) {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y!, m! - 1, d!);
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

/** Local-calendar day key ("YYYY-MM-DD") for a date or datetime value.
 *  Connectors emit full UTC timestamps (Hevy `start_time`, Apple Health
 *  `toISOString()`), so `raw.slice(0, 10)` buckets a 9pm workout or a
 *  local-midnight daily metric onto the wrong day for most time zones. */
export function localDayKey(raw: unknown): string {
  if (typeof raw !== "string" || !raw) return "";
  const s = raw.trim();
  if (DATE_ONLY_RE.test(s)) return s;
  const d = new Date(s);
  if (isNaN(d.getTime())) return s.slice(0, 10);
  return isoDay(d);
}

/** Whole local-calendar days from `a` to `b` (b − a). DST-safe. */
export function dayDiff(a: Date, b: Date): number {
  const a0 = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  const b0 = new Date(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((b0.getTime() - a0.getTime()) / 86400000);
}

/** ISO date of the start of the week containing `d`. weekStartsOn: 0=Sun, 1=Mon. */
export function weekStartIso(d: Date, weekStartsOn: 0 | 1 = 1): string {
  const day = d.getDay();
  const diff = (day - weekStartsOn + 7) % 7;
  const start = new Date(d);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - diff);
  return isoDay(start);
}

/** "Nov 30, 2026" */
export function formatShort(iso: string): string {
  if (!iso) return "";
  const d = parseLocalDate(iso);
  if (!d) return iso.slice(0, 10);
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

/** "Nov 30" (adds the year only when it isn't the current one). */
export function formatMonthDay(iso: string): string {
  if (!iso) return "";
  const d = parseLocalDate(iso);
  if (!d) return iso.slice(0, 10);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** STYLE_GUIDE §11: "Today", "Yesterday", "3d ago", "2w ago", then "Mar 15".
 *  Compares local calendar days, so an 11pm session yesterday reads
 *  "Yesterday" rather than "Today". */
export function formatRelative(iso: string): string {
  if (!iso) return "";
  const d = parseLocalDate(iso);
  if (!d) return iso.slice(0, 10);
  const diff = dayDiff(d, new Date());
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return `${diff}d ago`;
  if (diff < 30) return `${Math.floor(diff / 7)}w ago`;
  return formatMonthDay(iso);
}

/** "Mon, Nov 30" */
export function formatDate(iso: string): string {
  if (!iso) return "";
  const d = parseLocalDate(iso);
  if (!d) return iso.slice(0, 10);
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}

export function formatWeekRange(weekStartIsoStr: string): string {
  const start = parseLocalDate(weekStartIsoStr);
  if (!start) return weekStartIsoStr;
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const sameMonth = start.getMonth() === end.getMonth();
  const sameYear = start.getFullYear() === end.getFullYear();
  if (sameMonth) {
    return `${start.toLocaleDateString([], { month: "short", day: "numeric" })} – ${end.getDate()}`;
  }
  if (sameYear) {
    return `${start.toLocaleDateString([], { month: "short", day: "numeric" })} – ${end.toLocaleDateString([], { month: "short", day: "numeric" })}`;
  }
  return `${start.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })} – ${end.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}`;
}

/** Compact "11/23" label for a week-start ISO date (chart x-axis). */
export function shortWeekLabel(weekStartIsoStr: string): string {
  const d = parseLocalDate(weekStartIsoStr);
  if (!d) return weekStartIsoStr;
  return d.toLocaleDateString([], { month: "numeric", day: "numeric" });
}

/** Last `n` week-start keys ending with the current week (oldest first). */
export function trailingWeekKeys(n: number, weekStartsOn: 0 | 1 = 1): string[] {
  const keys: string[] = [];
  const cursor = new Date();
  for (let i = 0; i < n; i++) {
    keys.unshift(weekStartIso(cursor, weekStartsOn));
    cursor.setDate(cursor.getDate() - 7);
  }
  return keys;
}

// ─── Color helpers ───────────────────────────────────────

/** `color` at `alpha` opacity. Uses CSS color-mix so it works for any CSS
 *  color the theme / options hand us (hex, oklch(), var(--token)) — the
 *  chart palette now resolves to oklch() strings, not hex. */
export function alphaColor(color: string, alpha: number): string {
  const pct = Math.round(Math.max(0, Math.min(1, alpha)) * 100);
  return `color-mix(in oklch, ${color} ${pct}%, transparent)`;
}

// ─── Set-type tone (visual) ──────────────────────────────

export function setTypeTone(type: string): { row: string; label: string } {
  switch (type) {
    case "warmup":
      return { row: "bg-surface-800/30", label: "text-surface-500" };
    case "failure":
      return { row: "bg-danger-muted", label: "text-danger-default" };
    case "dropset":
      return { row: "bg-warning-muted", label: "text-warning-default" };
    default:
      return { row: "hover:bg-surface-800/40", label: "text-surface-500" };
  }
}

// ─── Bucketing ───────────────────────────────────────────

/** Group rows by ISO week-start (YYYY-MM-DD of the week's first day). */
export function groupByWeek(
  rows: NormalizedRecord[],
  dateField: string,
  weekStartsOn: 0 | 1 = 1,
): Map<string, NormalizedRecord[]> {
  const out = new Map<string, NormalizedRecord[]>();
  for (const row of rows) {
    const d = parseLocalDate(row[dateField] ? String(row[dateField]) : "");
    if (!d) continue;
    const key = weekStartIso(d, weekStartsOn);
    const bucket = out.get(key);
    if (bucket) bucket.push(row);
    else out.set(key, [row]);
  }
  return out;
}

export function groupByExercise(
  rows: NormalizedRecord[],
): Map<string, NormalizedRecord[]> {
  const out = new Map<string, NormalizedRecord[]>();
  for (const row of rows) {
    const ex = String(row.exerciseTitle ?? "");
    if (!ex) continue;
    const list = out.get(ex);
    if (list) list.push(row);
    else out.set(ex, [row]);
  }
  return out;
}

export interface WorkoutGrouped {
  workoutId: string;
  title: string;
  date: string;
  weightUnit: string;
  /** Sum of *timed sets* (planks, cardio) — NOT the workout's wall-clock
   *  duration, which set rows don't carry. Don't present it as workout time. */
  durationSec: number;
  sets: NormalizedRecord[];
}

/** Group sets by workoutId. Returned ascending by date. */
export function groupByWorkout(rows: NormalizedRecord[]): WorkoutGrouped[] {
  const byId = new Map<string, WorkoutGrouped>();
  for (const row of rows) {
    const id = String(row.workoutId ?? "");
    if (!id) continue;
    let w = byId.get(id);
    if (!w) {
      w = {
        workoutId: id,
        title: String(row.workoutTitle ?? "Workout"),
        date: String(row.date ?? ""),
        weightUnit: String(row.weightUnits ?? "lbs"),
        durationSec: 0,
        sets: [],
      };
      byId.set(id, w);
    }
    w.sets.push(row);
    if (typeof row.durationSeconds === "number") w.durationSec += row.durationSeconds;
  }
  const list = [...byId.values()];
  list.sort((a, b) => a.date.localeCompare(b.date));
  return list;
}

// ─── PR walk ─────────────────────────────────────────────

export interface PRRecord {
  exercise: string;
  type: "1rm" | "volume" | "reps";
  value: number;
  previousBest: number | null;
  date: string;
  weight: number | null;
  reps: number | null;
  unit: string;
}

export interface ExerciseSummary {
  exercise: string;
  sessions: number;
  unit: string;
  current: {
    best1RM: number;
    bestWeight: number | null;
    bestReps: number | null;
    bestDate: string;
    previousBest: number | null;
  } | null;
  prs: PRRecord[];
}

function numOrNull(v: unknown): number | null {
  return typeof v === "number" && !isNaN(v) ? v : null;
}

interface SessionBest {
  value: number;
  weight: number | null;
  reps: number | null;
}

/** Walk each exercise session-by-session (grouped by workoutId) and emit a
 *  PR whenever a session's best working set strictly beats every earlier
 *  session's best 1RM, single-set volume, or weighted reps.
 *
 *  - At most one PR per type per session (set 3 beating set 2 in the same
 *    workout is not a new record).
 *  - The first session of an exercise sets the baseline and is NOT a PR —
 *    otherwise every lift you've ever logged once shows up as a "PR".
 *
 *  Returns:
 *   - byExercise: per-exercise summary (current best + all PR events)
 *   - allPRs: flat chronological list across all exercises (asc) */
export function computeExercisePRs(rows: NormalizedRecord[]): {
  byExercise: Map<string, ExerciseSummary>;
  allPRs: PRRecord[];
} {
  const byExercise = new Map<string, ExerciseSummary>();
  const grouped = groupByExercise(rows);
  const allPRs: PRRecord[] = [];

  for (const [exercise, exRows] of grouped) {
    const sessions = new Map<
      string,
      {
        date: string;
        unit: string;
        e1rm: SessionBest | null;
        volume: SessionBest | null;
        reps: SessionBest | null;
      }
    >();
    for (const r of exRows) {
      if (String(r.setType ?? "normal") === "warmup") continue;
      const key = String(r.workoutId ?? "") || String(r.date ?? "");
      if (!key) continue;
      let s = sessions.get(key);
      if (!s) {
        s = {
          date: String(r.date ?? ""),
          unit: String(r.weightUnits ?? "lbs"),
          e1rm: null,
          volume: null,
          reps: null,
        };
        sessions.set(key, s);
      }
      const e1rm = numOrNull(r.estimated1RM);
      const weight = numOrNull(r.weight);
      const reps = numOrNull(r.reps);
      const volume = numOrNull(r.volume);
      if (e1rm != null && e1rm > 0 && (!s.e1rm || e1rm > s.e1rm.value)) {
        s.e1rm = { value: e1rm, weight, reps };
      }
      if (volume != null && volume > 0 && (!s.volume || volume > s.volume.value)) {
        s.volume = { value: volume, weight, reps };
      }
      if (reps != null && reps > 0 && weight != null && weight > 0 && (!s.reps || reps > s.reps.value)) {
        s.reps = { value: reps, weight, reps };
      }
    }
    if (sessions.size === 0) continue;
    const ordered = [...sessions.values()].sort((a, b) => a.date.localeCompare(b.date));

    let best1RM: number | null = null;
    let bestVolume: number | null = null;
    let bestReps: number | null = null;
    let bestSnapshot: ExerciseSummary["current"] = null;
    const prs: PRRecord[] = [];
    const push = (
      type: PRRecord["type"],
      b: SessionBest,
      prev: number,
      date: string,
      unit: string,
    ) =>
      prs.push({ exercise, type, value: b.value, previousBest: prev, date, weight: b.weight, reps: b.reps, unit });

    for (const s of ordered) {
      if (s.e1rm && (best1RM == null || s.e1rm.value > best1RM)) {
        if (best1RM != null) push("1rm", s.e1rm, best1RM, s.date, s.unit);
        bestSnapshot = {
          best1RM: s.e1rm.value,
          bestWeight: s.e1rm.weight,
          bestReps: s.e1rm.reps,
          bestDate: s.date,
          previousBest: best1RM,
        };
        best1RM = s.e1rm.value;
      }
      if (s.volume && (bestVolume == null || s.volume.value > bestVolume)) {
        if (bestVolume != null) push("volume", s.volume, bestVolume, s.date, s.unit);
        bestVolume = s.volume.value;
      }
      if (s.reps && (bestReps == null || s.reps.value > bestReps)) {
        if (bestReps != null) push("reps", s.reps, bestReps, s.date, s.unit);
        bestReps = s.reps.value;
      }
    }

    byExercise.set(exercise, {
      exercise,
      sessions: sessions.size,
      unit: ordered[ordered.length - 1]!.unit,
      current: bestSnapshot,
      prs,
    });
    allPRs.push(...prs);
  }

  allPRs.sort((a, b) => a.date.localeCompare(b.date));
  return { byExercise, allPRs };
}

// ─── Streak ─────────────────────────────────────────────

/** Count of consecutive days back from today with at least one workout. Today
 *  is allowed to be a rest day (we start counting from yesterday in that case). */
export function computeWorkoutStreak(workoutDays: Set<string>): number {
  let streak = 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const cursor = new Date(today);
  for (let i = 0; i < 365; i++) {
    const key = isoDay(cursor);
    if (workoutDays.has(key)) {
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

/** Weekly streak — consecutive weeks (going back) where workout count >= goal.
 *  Every calendar week between the first logged week and now is walked, so a
 *  week with zero workouts (absent from the map) breaks the run. The current
 *  week is still in progress: if it hasn't hit the goal yet it doesn't break
 *  the streak, it just doesn't add to it. */
export function computeWeeklyStreak(
  workoutsPerWeek: Map<string, number>,
  goal: number,
  weekStartsOn: 0 | 1 = 1,
): { current: number; longest: number } {
  const keys = [...workoutsPerWeek.keys()].sort();
  const first = parseLocalDate(keys[0] ?? "");
  if (!first) return { current: 0, longest: 0 };
  const thisWeek = weekStartIso(new Date(), weekStartsOn);
  const hits: boolean[] = [];
  let longest = 0;
  let run = 0;
  const cursor = new Date(first);
  for (let guard = 0; guard < 2000; guard++) {
    const k = weekStartIso(cursor, weekStartsOn);
    if (k > thisWeek) break;
    const hit = (workoutsPerWeek.get(k) ?? 0) >= goal;
    hits.push(hit);
    run = hit ? run + 1 : 0;
    if (run > longest) longest = run;
    cursor.setDate(cursor.getDate() + 7);
  }
  let i = hits.length - 1;
  if (i >= 0 && !hits[i]) i -= 1; // in-progress week hasn't hit goal yet
  let current = 0;
  for (; i >= 0 && hits[i]; i--) current += 1;
  return { current, longest };
}

// ─── Constants ──────────────────────────────────────────

export const KG_TO_LBS = 2.20462;

/** Canonical muscle taxonomy used by widgets that display muscle data. */
export const HEVY_MUSCLE_GROUPS = [
  "chest",
  "back",
  "lats",
  "traps",
  "shoulders",
  "biceps",
  "triceps",
  "forearms",
  "abs",
  "obliques",
  "quadriceps",
  "hamstrings",
  "glutes",
  "calves",
  "neck",
] as const;

export type MuscleGroup = (typeof HEVY_MUSCLE_GROUPS)[number];

export const MUSCLE_GROUP_LABELS: Record<MuscleGroup, string> = {
  chest: "Chest",
  back: "Upper back",
  lats: "Lats",
  traps: "Traps",
  shoulders: "Shoulders",
  biceps: "Biceps",
  triceps: "Triceps",
  forearms: "Forearms",
  abs: "Abs",
  obliques: "Obliques",
  quadriceps: "Quads",
  hamstrings: "Hamstrings",
  glutes: "Glutes",
  calves: "Calves",
  neck: "Neck",
};

/** Maps Hevy's API muscle strings to our canonical group. Hevy uses lowercase
 *  with underscores like `upper_back`, `front_shoulders`, `quadriceps`, etc. */
export function canonicalMuscle(raw: string): MuscleGroup | null {
  const t = raw.toLowerCase().trim().replace(/\s+/g, "_");
  switch (t) {
    case "chest":
    case "pectorals":
    case "pecs":
    case "upper_chest":
    case "serratus_anterior":
      return "chest";
    case "upper_back":
    case "middle_back":
    case "back":
    case "rhomboids":
      return "back";
    case "lats":
    case "latissimus":
    case "latissimus_dorsi":
    case "lower_back":
      return "lats";
    case "traps":
    case "trapezius":
      return "traps";
    case "shoulders":
    case "front_shoulders":
    case "side_shoulders":
    case "rear_shoulders":
    case "deltoids":
    case "delts":
    case "front_deltoids":
    case "rear_deltoids":
    case "rotator_cuff":
      return "shoulders";
    case "biceps":
    case "brachialis":
      return "biceps";
    case "triceps":
      return "triceps";
    case "forearms":
    case "wrists":
    case "wrist_flexors":
    case "wrist_extensors":
    case "grip_muscles":
      return "forearms";
    case "abs":
    case "abdominals":
    case "core":
    case "lower_abs":
      return "abs";
    case "obliques":
      return "obliques";
    case "quadriceps":
    case "quads":
      return "quadriceps";
    case "hamstrings":
      return "hamstrings";
    case "glutes":
    case "gluteus":
      return "glutes";
    case "calves":
    case "soleus":
      return "calves";
    case "neck":
    case "levator_scapulae":
    case "sternocleidomastoid":
      return "neck";
    default:
      return null;
  }
}

/**
 * Body regions for grouped muscle views. Follows ExerciseDB's body-part
 * taxonomy (chest · back · shoulders · upper/lower arms · waist · upper/lower
 * legs · neck), with upper/lower arms and legs merged so every region gets
 * its own color in the 8-slot chart palette. Order = stable color order.
 */
export const MUSCLE_REGIONS = ["chest", "back", "shoulders", "arms", "core", "legs", "neck"] as const;

export type MuscleRegion = (typeof MUSCLE_REGIONS)[number];

export const MUSCLE_REGION_LABELS: Record<MuscleRegion, string> = {
  chest: "Chest",
  back: "Back",
  shoulders: "Shoulders",
  arms: "Arms",
  core: "Core",
  legs: "Legs",
  neck: "Neck",
};

/** Region for each canonical muscle (ExerciseDB: lats/traps/upper back/spine
 *  → back, abs → waist, quads/hamstrings/glutes/calves → legs, …). */
export const MUSCLE_TO_REGION: Record<MuscleGroup, MuscleRegion> = {
  chest: "chest",
  back: "back",
  lats: "back",
  traps: "back",
  shoulders: "shoulders",
  biceps: "arms",
  triceps: "arms",
  forearms: "arms",
  abs: "core",
  obliques: "core",
  quadriceps: "legs",
  hamstrings: "legs",
  glutes: "legs",
  calves: "legs",
  neck: "neck",
};

/** Hevy muscle names with no canonical group that still belong to a region
 *  (dropped entirely before region grouping existed). */
const EXTRA_REGIONS: Record<string, MuscleRegion> = {
  adductors: "legs",
  abductors: "legs",
  hip_flexors: "legs",
  inner_thighs: "legs",
  groin: "legs",
  spine: "back",
};

/** Map a raw Hevy muscle string to its body region, or null. */
export function muscleRegion(raw: string): MuscleRegion | null {
  const m = canonicalMuscle(raw);
  if (m) return MUSCLE_TO_REGION[m];
  return EXTRA_REGIONS[raw.toLowerCase().trim().replace(/\s+/g, "_")] ?? null;
}

/** Default Hevy empty-state component text (just a string — render in your
 *  own container with the existing surface-500/center pattern). */
export function emptyStateText(mode: "sets" | "workouts" = "sets"): string {
  return `No Hevy workouts — bind Hevy connector (${mode} mode)`;
}
