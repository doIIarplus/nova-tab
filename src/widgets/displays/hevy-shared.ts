import type { NormalizedRecord } from "@/core/types/common.js";

// ─── Date helpers ────────────────────────────────────────

/** YYYY-MM-DD in local time. Stable string key for day buckets. */
export function isoDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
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

export function formatShort(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

export function formatRelative(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 10);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - d.getTime()) / 86400000);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return `${diff}d ago`;
  if (diff < 30) return `${Math.floor(diff / 7)}w ago`;
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function formatDate(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}

export function formatWeekRange(weekStartIsoStr: string): string {
  const start = new Date(weekStartIsoStr + "T00:00:00");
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

// ─── Color helpers ───────────────────────────────────────

export function alphaColor(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  if (h.length !== 6) return hex;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// ─── Set-type tone (visual) ──────────────────────────────

export function setTypeTone(type: string): { row: string; label: string } {
  switch (type) {
    case "warmup":
      return { row: "bg-surface-800/30", label: "text-surface-500" };
    case "failure":
      return { row: "bg-red-900/20", label: "text-red-400" };
    case "dropset":
      return { row: "bg-amber-900/20", label: "text-amber-400" };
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
    const raw = row[dateField] ? String(row[dateField]) : "";
    if (!raw) continue;
    const d = new Date(raw);
    if (isNaN(d.getTime())) continue;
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

/** Walk per-exercise sets chronologically; emit a PR every time a working
 *  set strictly beats the running best 1RM, volume, or reps. Returns:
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
    // Working sets only (skip warmups). Order chronologically.
    const sets = exRows
      .filter((r) => {
        const t = String(r.setType ?? "normal");
        return t !== "warmup";
      })
      .map((r) => ({
        date: String(r.date ?? ""),
        e1rm: typeof r.estimated1RM === "number" ? r.estimated1RM : null,
        weight: typeof r.weight === "number" ? r.weight : null,
        reps: typeof r.reps === "number" ? r.reps : null,
        volume: typeof r.volume === "number" ? r.volume : null,
        unit: String(r.weightUnits ?? "lbs"),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    if (sets.length === 0) continue;

    let best1RM: number | null = null;
    let bestVolume: number | null = null;
    let bestReps: number | null = null;
    let bestSnapshot: ExerciseSummary["current"] = null;
    const prs: PRRecord[] = [];

    for (const s of sets) {
      if (s.e1rm != null && s.e1rm > 0) {
        if (best1RM == null || s.e1rm > best1RM) {
          prs.push({
            exercise,
            type: "1rm",
            value: s.e1rm,
            previousBest: best1RM,
            date: s.date,
            weight: s.weight,
            reps: s.reps,
            unit: s.unit,
          });
          best1RM = s.e1rm;
          bestSnapshot = {
            best1RM: s.e1rm,
            bestWeight: s.weight,
            bestReps: s.reps,
            bestDate: s.date,
            previousBest: prs[prs.length - 1]!.previousBest,
          };
        }
      }
      if (s.volume != null && s.volume > 0) {
        if (bestVolume == null || s.volume > bestVolume) {
          if (bestVolume != null) {
            prs.push({
              exercise,
              type: "volume",
              value: s.volume,
              previousBest: bestVolume,
              date: s.date,
              weight: s.weight,
              reps: s.reps,
              unit: s.unit,
            });
          }
          bestVolume = s.volume;
        }
      }
      if (s.reps != null && s.reps > 0 && s.weight != null && s.weight > 0) {
        if (bestReps == null || s.reps > bestReps) {
          if (bestReps != null) {
            prs.push({
              exercise,
              type: "reps",
              value: s.reps,
              previousBest: bestReps,
              date: s.date,
              weight: s.weight,
              reps: s.reps,
              unit: s.unit,
            });
          }
          bestReps = s.reps;
        }
      }
    }

    byExercise.set(exercise, {
      exercise,
      sessions: new Set(exRows.map((r) => String(r.workoutId ?? r.date))).size,
      unit: sets[0]!.unit,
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

/** Weekly streak — consecutive weeks (going back) where workout count >= goal. */
export function computeWeeklyStreak(
  workoutsPerWeek: Map<string, number>,
  goal: number,
): { current: number; longest: number } {
  const weeks = [...workoutsPerWeek.keys()].sort();
  let longest = 0;
  let run = 0;
  for (const w of weeks) {
    if ((workoutsPerWeek.get(w) ?? 0) >= goal) {
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 0;
    }
  }
  // Current streak: count back from current week (or last completed week)
  const todayWeek = weekStartIso(new Date(), 1);
  const sortedDesc = [...weeks].reverse();
  let current = 0;
  for (const w of sortedDesc) {
    if (w > todayWeek) continue;
    if ((workoutsPerWeek.get(w) ?? 0) >= goal) current += 1;
    else break;
  }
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
  back: "Upper Back",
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
      return "chest";
    case "upper_back":
    case "middle_back":
    case "back":
    case "rhomboids":
      return "back";
    case "lats":
    case "latissimus":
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
      return "shoulders";
    case "biceps":
      return "biceps";
    case "triceps":
      return "triceps";
    case "forearms":
      return "forearms";
    case "abs":
    case "abdominals":
    case "core":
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
      return "calves";
    case "neck":
      return "neck";
    default:
      return null;
  }
}

/** Default Hevy empty-state component text (just a string — render in your
 *  own container with the existing surface-500/center pattern). */
export function emptyStateText(mode: "sets" | "workouts" = "sets"): string {
  return `No Hevy workouts — bind Hevy connector (${mode} mode)`;
}
