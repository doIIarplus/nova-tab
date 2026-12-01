/**
 * Fuzzy-match a Hevy exercise title ("Bench Press (Barbell)") to an
 * ExerciseDB entry ("barbell bench press") so the detail view can show a
 * form animation.
 *
 * Scoring is IDF-weighted Dice similarity over normalized word tokens —
 * rare, distinctive words ("romanian", "hammer") count far more than
 * ubiquitous ones ("barbell", "press") — then adjusted for equipment
 * compatibility (Hevy puts it in parentheses) and, when the Hevy row has
 * muscle tags, whether the target muscle falls in the same body region.
 */
import type { ExerciseDbEntry } from "./exercisedb-index.js";
import { muscleRegion } from "../hevy-shared.js";

export interface ExerciseMatch {
  mediaId: string;
  /** ExerciseDB's exercise name (lowercase, as published). */
  name: string;
  target: string;
  equipment: string;
  /** 0–1+; ≥ STRONG_MATCH reads as the same exercise. */
  score: number;
}

/** Below this the best candidate is too different to show at all. */
export const MIN_MATCH = 0.5;
/** At or above this the match is shown without a "closest match" caveat. */
export const STRONG_MATCH = 0.75;

export function exerciseGifUrl(mediaId: string): string {
  return `https://static.exercisedb.dev/media/${encodeURIComponent(mediaId)}.gif`;
}

// ─── Normalization ──────────────────────────────────────

/** Whole-phrase rewrites applied before tokenizing (both sides). */
const PHRASES: [RegExp, string][] = [
  [/\bpull[\s-]?ups?\b/g, "pullup"],
  [/\bchin[\s-]?ups?\b/g, "chinup"],
  [/\bpush[\s-]?ups?\b/g, "pushup"],
  [/\bsit[\s-]?ups?\b/g, "situp"],
  [/\bstep[\s-]?ups?\b/g, "stepup"],
  [/\bpull[\s-]?downs?\b/g, "pulldown"],
  [/\bpush[\s-]?downs?\b/g, "pushdown"],
  [/\bskull[\s-]?crushers?\b/g, "skullcrusher"],
  [/\bez[\s-]?(?:curl[\s-]?)?bar(?:bell)?\b/g, "ezbar"],
  [/\bsz[\s-]?bar\b/g, "ezbar"],
  [/\btrap[\s-]?bar\b/g, "trapbar"],
  [/\bt[\s-]?bar\b/g, "tbar"],
  [/\bv[\s-]?bar\b/g, "vbar"],
  [/\bpec[\s-]?deck\b/g, "pecdeck"],
  [/\bsmith[\s-]?machine\b/g, "smith"],
  [/\bleverage[\s-]?machine\b/g, "machine"],
  [/\bbody[\s-]?weight\b/g, "bodyweight"],
  [/\bromanian deadlifts?\b|\brdl\b/g, "romanian deadlift"],
  [/\boverhead press\b|\bohp\b/g, "overhead press"],
  [/\bflyes?\b|\bflies\b/g, "fly"],
];

/** Single-token synonyms (applied after stemming). */
const SYNONYMS: Record<string, string> = {
  db: "dumbbell",
  dumbell: "dumbbell",
  bb: "barbell",
  kb: "kettlebell",
  lever: "machine",
  lat: "lateral",
  bicep: "biceps",
  tricep: "triceps",
  delt: "deltoid",
  glute: "gluteal",
  ab: "abs",
  crossover: "crossover",
  "cross-over": "crossover",
};

/** Words that carry no identity ("with", version suffixes, articles…). */
const STOP = new Set(["a", "an", "the", "with", "on", "of", "and", "to", "for", "in", "v", "version", "female", "male"]);

function stem(t: string): string {
  if (t.length <= 3 || t.endsWith("ss") || t === "biceps" || t === "triceps" || t === "abs") return t;
  if (/(?:sh|ch|x)es$/.test(t)) return t.slice(0, -2);
  if (t.endsWith("s")) return t.slice(0, -1);
  return t;
}

export function tokenize(raw: string): string[] {
  let s = raw.toLowerCase().replace(/&/g, " and ").replace(/['’]/g, "");
  for (const [re, rep] of PHRASES) s = s.replace(re, rep);
  const out = new Set<string>();
  for (const piece of s.split(/[^a-z0-9]+/)) {
    if (!piece || STOP.has(piece) || /^\d+$/.test(piece)) continue;
    const t = stem(piece);
    out.add(SYNONYMS[t] ?? t);
  }
  return [...out];
}

// ─── Aliases ────────────────────────────────────────────

/**
 * Hand-picked matches for very common Hevy titles where token scoring picks
 * a variant over the canonical movement (e.g. plain "Squat (Barbell)" would
 * otherwise land on "barbell bench squat"). Keys: lowercase Hevy title.
 * Values must be exact ExerciseDB names (checked by the index tests).
 */
export const ALIASES: Record<string, string> = {
  "squat (barbell)": "barbell full squat",
  "bicep curl (barbell)": "barbell curl",
  "hack squat (machine)": "sled hack squat",
  "leg press (machine)": "sled 45° leg press (side pov)",
  "butterfly (pec deck)": "lever seated fly",
  "chest fly (machine)": "lever seated fly",
  "triceps pushdown": "cable pushdown",
  "dumbbell row": "dumbbell one arm bent-over row",
  "walking lunge": "walking lunge",
  "walking lunge (dumbbell)": "walking lunge",
  "face pull (cable)": "cable rear delt row (with rope)",
  "face pull": "cable rear delt row (with rope)",
  plank: "weighted front plank",
  crunch: "crunch floor",
};

function aliasKey(title: string): string {
  return title.toLowerCase().replace(/\s+/g, " ").trim();
}

// ─── Equipment ──────────────────────────────────────────

/** Hevy's parenthetical equipment → compatible ExerciseDB equipment values. */
const EQUIPMENT_COMPAT: [RegExp, string[]][] = [
  [/smith/, ["smith machine"]],
  [/ez|curl bar/, ["ez barbell", "barbell"]],
  [/trap bar|hex bar/, ["trap bar", "barbell"]],
  [/barbell/, ["barbell", "olympic barbell", "ez barbell"]],
  [/dumbbell/, ["dumbbell"]],
  [/kettlebell/, ["kettlebell"]],
  [/cable|rope/, ["cable", "rope"]],
  [/band/, ["band", "resistance band"]],
  [/machine|plate loaded|selectorized/, ["leverage machine", "sled machine", "smith machine"]],
  [/assisted/, ["assisted", "leverage machine"]],
  [/weighted|plate/, ["weighted", "body weight"]],
  [/bodyweight|body weight|none/, ["body weight", "assisted", "weighted"]],
];

/** Equipment named in a Hevy title's trailing parentheses, if any. */
export function hevyEquipment(title: string): string[] | null {
  const m = /\(([^)]+)\)\s*$/.exec(title);
  if (!m) return null;
  const inner = m[1]!.toLowerCase();
  for (const [re, compat] of EQUIPMENT_COMPAT) if (re.test(inner)) return compat;
  return null;
}

// ─── Index ──────────────────────────────────────────────

interface Candidate {
  entry: ExerciseDbEntry;
  tokens: string[];
  weight: number; // Σ idf over tokens
}

interface Prepared {
  candidates: Candidate[];
  byToken: Map<string, number[]>;
  byName: Map<string, Candidate>;
  idf: (t: string) => number;
}

export function prepareIndex(entries: readonly ExerciseDbEntry[]): Prepared {
  const tokenLists = entries.map((e) => tokenize(e[1]));
  const df = new Map<string, number>();
  for (const toks of tokenLists) for (const t of toks) df.set(t, (df.get(t) ?? 0) + 1);
  const n = entries.length;
  // Tokens absent from the corpus (Hevy-only words) get the rarest weight.
  const idf = (t: string) => Math.log(1 + n / (df.get(t) ?? 1));
  const byToken = new Map<string, number[]>();
  const candidates = entries.map((entry, i) => {
    const tokens = tokenLists[i]!;
    for (const t of tokens) {
      const list = byToken.get(t);
      if (list) list.push(i);
      else byToken.set(t, [i]);
    }
    return { entry, tokens, weight: tokens.reduce((s, t) => s + idf(t), 0) };
  });
  const byName = new Map<string, Candidate>();
  for (const c of candidates) if (!byName.has(c.entry[1])) byName.set(c.entry[1], c);
  return { candidates, byToken, byName, idf };
}

function toMatch(c: Candidate, score: number): ExerciseMatch {
  const [mediaId, name, target, equipment] = c.entry;
  return { mediaId, name, target, equipment, score };
}

// ─── Matching ───────────────────────────────────────────

export function matchExercise(
  prepared: Prepared,
  title: string,
  primaryMuscle?: string | null,
): ExerciseMatch | null {
  const alias = ALIASES[aliasKey(title)];
  const aliased = alias ? prepared.byName.get(alias) : undefined;
  if (aliased) return toMatch(aliased, 1);

  const tokens = tokenize(title);
  if (tokens.length === 0) return null;
  const { candidates, byToken, idf } = prepared;
  const queryWeight = tokens.reduce((s, t) => s + idf(t), 0);
  const equipment = hevyEquipment(title);
  const region = primaryMuscle ? muscleRegion(primaryMuscle) : null;

  // Only score candidates sharing at least one token.
  const shared = new Map<number, number>();
  for (const t of tokens) {
    const w = idf(t);
    for (const i of byToken.get(t) ?? []) shared.set(i, (shared.get(i) ?? 0) + w);
  }

  let best: { c: Candidate; score: number } | null = null;
  for (const [i, common] of shared) {
    const c = candidates[i]!;
    let score = (2 * common) / (queryWeight + c.weight);
    if (equipment) {
      // First listed type is the usual one ("Machine" → lever before Smith).
      const rank = equipment.indexOf(c.entry[3]);
      score *= rank === 0 ? 1.1 : rank > 0 ? 1.05 : 0.7;
    }
    else if (c.entry[3] === "body weight") score *= 1.03; // no equipment named ≈ bodyweight
    if (region) {
      const r = muscleRegion(c.entry[2]);
      if (r) score *= r === region ? 1.1 : 0.8;
    }
    if (
      !best ||
      score > best.score + 1e-9 ||
      // Ties (e.g. "… v. 2" duplicates): prefer the plainer, shorter name.
      (Math.abs(score - best.score) <= 1e-9 && c.entry[1].length < best.c.entry[1].length)
    ) {
      best = { c, score };
    }
  }
  if (!best || best.score < MIN_MATCH) return null;
  return toMatch(best.c, best.score);
}

// ─── Lazy, cached entry point ───────────────────────────

let preparedPromise: Promise<Prepared> | null = null;
const cache = new Map<string, ExerciseMatch | null>();

/** Load the index on first use (separate chunk) and match `title`. */
export async function findExerciseMedia(
  title: string,
  primaryMuscle?: string | null,
): Promise<ExerciseMatch | null> {
  const key = `${title}\u0000${primaryMuscle ?? ""}`;
  if (cache.has(key)) return cache.get(key)!;
  preparedPromise ??= import("./exercisedb-index.js").then((m) => prepareIndex(m.EXERCISEDB_INDEX));
  const result = matchExercise(await preparedPromise, title, primaryMuscle);
  cache.set(key, result);
  return result;
}
