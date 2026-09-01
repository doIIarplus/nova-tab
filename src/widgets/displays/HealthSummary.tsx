import { useMemo } from "react";
import {
  Moon,
  Flame,
  Scale,
  Dumbbell,
  HeartPulse,
  Trophy,
  Sparkles,
} from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import type { NormalizedRecord } from "@/core/types/common.js";
import {
  rollingMean,
  DeltaChip,
  formatHoursShort,
  formatDurationShort,
  formatDateLabel,
} from "./health-helpers.js";
import { EmptyState } from "./EmptyState.js";
import { cn } from "@/lib/cn.js";

/**
 * Rolls up recent signals from Apple Health (Drive export), Oura, and
 * Hevy into a single dashboard snapshot with a plain-English narrative
 * on top. Bind one data source per connector instance you want included
 * — rows from all sources are unioned automatically, and the narrative
 * plus cards adapt to whichever signals are present.
 */

interface Row {
  date: string; // YYYY-MM-DD
  raw: NormalizedRecord;
}

interface Classified {
  appleMetricByDay: Map<string, Map<string, number>>;
  appleWorkouts: Row[];
  ouraSleep: Row[];
  ouraReadiness: Row[];
  ouraActivity: Row[];
  hevySets: Row[];
  hevyWorkouts: Row[];
}

function dayKey(d: unknown): string | null {
  if (typeof d !== "string" || !d) return null;
  return d.slice(0, 10);
}

function num(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return isNaN(n) ? null : n;
}

export function HealthSummary({ data, dimensions }: WidgetRenderProps) {
  const classified = useMemo<Classified>(() => {
    const c: Classified = {
      appleMetricByDay: new Map(),
      appleWorkouts: [],
      ouraSleep: [],
      ouraReadiness: [],
      ouraActivity: [],
      hevySets: [],
      hevyWorkouts: [],
    };
    if (!data) return c;

    for (const row of data.rows) {
      const d = dayKey(row.date);

      // Prefer the provenance columns the service worker stamps on every
      // fetched row (dataSource = connector typeId, dataset = data type).
      // Rows cached before stamping fall through to duck-typed routing below.
      const source = typeof row.dataSource === "string" ? row.dataSource : null;
      const dataset = typeof row.dataset === "string" ? row.dataset : null;
      if (source === "oura") {
        if (!d) continue;
        if (dataset === "daily_sleep" || dataset === "sleep") {
          c.ouraSleep.push({ date: d, raw: row });
        } else if (dataset === "daily_readiness") {
          c.ouraReadiness.push({ date: d, raw: row });
        } else if (dataset === "daily_activity") {
          c.ouraActivity.push({ date: d, raw: row });
        }
        continue;
      }

      if (row.kind === "metric") {
        if (!d) continue;
        const name = typeof row.name === "string" ? row.name : null;
        if (name === "sleep_analysis") {
          const bucket = c.appleMetricByDay.get(d) ?? new Map<string, number>();
          const total = num(row.totalSleep);
          if (total != null) bucket.set("sleep_hours", total);
          c.appleMetricByDay.set(d, bucket);
          continue;
        }
        const val = num(row.qty);
        if (name == null || val == null) continue;
        const bucket = c.appleMetricByDay.get(d) ?? new Map<string, number>();
        bucket.set(name, (bucket.get(name) ?? 0) + val);
        c.appleMetricByDay.set(d, bucket);
        continue;
      }
      if (row.kind === "workout") {
        if (d) c.appleWorkouts.push({ date: d, raw: row });
        continue;
      }
      if (row.kind === "workout-sample") continue;

      if (typeof row.exerciseTitle === "string" && row.exerciseTitle) {
        if (d) c.hevySets.push({ date: d, raw: row });
        continue;
      }
      if (row.exerciseCount != null && typeof row.title === "string") {
        if (d) c.hevyWorkouts.push({ date: d, raw: row });
        continue;
      }

      if (row.recoveryIndex != null || row.hrvBalance != null) {
        if (d) c.ouraReadiness.push({ date: d, raw: row });
        continue;
      }
      if (row.totalSleep != null && row.score != null) {
        if (d) c.ouraSleep.push({ date: d, raw: row });
        continue;
      }
      if (row.steps != null && row.activeCalories != null) {
        if (d) c.ouraActivity.push({ date: d, raw: row });
        continue;
      }
    }
    return c;
  }, [data]);

  const signals = useMemo(() => computeSignals(classified), [classified]);
  const narrative = useMemo(() => buildNarrative(signals), [signals]);

  const cards = useMemo(() => {
    const list = [
      buildSleepCard(classified, signals),
      buildRecoveryCard(classified, signals),
      buildActivityCard(classified, signals),
      buildStepsCard(classified),
      buildBodyCard(classified, signals),
      buildWorkoutCard(classified),
      buildVitalsCard(classified),
      buildPRCard(classified),
    ];
    return list.filter((c): c is Card => c != null);
  }, [classified, signals]);

  const hasAnything = cards.length > 0 || narrative.sentences.length > 0;

  if (!data || !hasAnything) {
    return (
      <EmptyState
        icon={HeartPulse}
        title="No health data"
        hint="Bind Apple Health / Oura / Hevy connectors"
      />
    );
  }

  const twoCol = dimensions.width >= 360;

  return (
    <div className="h-full overflow-auto flex flex-col gap-3">
      {/* ── Smart narrative ───────────────────────────────────── */}
      {narrative.sentences.length > 0 && (
        <div className="flex flex-col items-center gap-2 px-2 pt-1 text-center">
          <Sparkles
            size={20}
            className={cn("shrink-0", narrative.tone)}
          />
          <p className="text-lg font-medium text-surface-100 leading-snug text-balance">
            {narrative.sentences.map((s, i) => (
              <span key={i}>
                {i > 0 && " "}
                {s}
              </span>
            ))}
          </p>
        </div>
      )}

      {/* ── Stat cards ────────────────────────────────────────── */}
      {cards.length > 0 && (
        <div
          className={cn("grid gap-2 px-0.5", twoCol ? "grid-cols-2" : "grid-cols-1")}
        >
          {cards.map((c) => (
            <SummaryCard key={c.key} card={c} />
          ))}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Signals — numeric computations shared between narrative and cards
// ─────────────────────────────────────────────────────────────

type Tier = "great" | "good" | "neutral" | "low" | "bad";

interface Signals {
  // Sleep
  sleepHours: number | null;
  sleepScore: number | null;
  sleepHoursBaseline: number | null;
  sleepTier: Tier | null;
  // Readiness
  readinessScore: number | null;
  readinessBaseline: number | null;
  readinessTier: Tier | null;
  restingHR: number | null;
  restingHRBaseline: number | null;
  hrvBalance: number | null;
  // Activity
  moveKcal: number | null;
  moveBaseline: number | null;
  moveTier: Tier | null;
  exerciseMin: number | null;
  standHours: number | null;
  steps: number | null;
  stepsBaseline: number | null;
  // Body
  weight: number | null;
  weightWeekChange: number | null; // positive = gained
  bmi: number | null;
  // Workouts
  latestWorkoutDate: string | null;
  daysSinceWorkout: number | null;
  // Strength
  recentPRs: number; // last 7d
  prs30d: number; // last 30d
  // Metadata
  latestDate: string | null;
}

function computeSignals(c: Classified): Signals {
  const s: Signals = {
    sleepHours: null,
    sleepScore: null,
    sleepHoursBaseline: null,
    sleepTier: null,
    readinessScore: null,
    readinessBaseline: null,
    readinessTier: null,
    restingHR: null,
    restingHRBaseline: null,
    hrvBalance: null,
    moveKcal: null,
    moveBaseline: null,
    moveTier: null,
    exerciseMin: null,
    standHours: null,
    steps: null,
    stepsBaseline: null,
    weight: null,
    weightWeekChange: null,
    bmi: null,
    latestWorkoutDate: null,
    daysSinceWorkout: null,
    recentPRs: 0,
    prs30d: 0,
    latestDate: null,
  };

  // ── Sleep ──
  // Oura's daily_sleep rows carry only the score (durations live on the
  // sleep-sessions dataset), so score and hours are picked independently
  // from whichever rows on the latest date have them.
  if (c.ouraSleep.length > 0) {
    const sorted = [...c.ouraSleep].sort((a, b) => a.date.localeCompare(b.date));
    const latestDate = sorted[sorted.length - 1]!.date;
    const onLatest = sorted.filter((r) => r.date === latestDate);
    s.sleepHours =
      onLatest.map((r) => num(r.raw.totalSleep)).find((v) => v != null) ?? null;
    s.sleepScore =
      onLatest.map((r) => num(r.raw.score)).find((v) => v != null) ?? null;
    const hourRows = sorted.filter((r) => num(r.raw.totalSleep) != null);
    if (hourRows.length > 0) {
      s.sleepHoursBaseline = rollingMean(
        hourRows.map((r) => ({ date: r.date, value: num(r.raw.totalSleep) })),
        latestDate,
        7,
      );
    }
    s.latestDate = pickLatest(s.latestDate, latestDate);
  }
  if (s.sleepHours == null) {
    const days: { date: string; value: number | null }[] = [];
    for (const [day, m] of c.appleMetricByDay) {
      const h = m.get("sleep_hours");
      if (h != null) days.push({ date: day, value: h });
    }
    if (days.length > 0) {
      days.sort((a, b) => a.date.localeCompare(b.date));
      const latest = days[days.length - 1]!;
      s.sleepHours = latest.value;
      if (s.sleepHoursBaseline == null) {
        s.sleepHoursBaseline = rollingMean(days, latest.date, 7);
      }
      s.latestDate = pickLatest(s.latestDate, latest.date);
    }
  }
  s.sleepTier = tierFromSleep(s.sleepHours, s.sleepScore);

  // ── Readiness ──
  if (c.ouraReadiness.length > 0) {
    const sorted = [...c.ouraReadiness].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sorted[sorted.length - 1]!;
    s.readinessScore = num(latest.raw.score);
    s.restingHR = num(latest.raw.restingHeartRate);
    s.hrvBalance = num(latest.raw.hrvBalance);
    s.readinessBaseline = rollingMean(
      sorted.map((r) => ({ date: r.date, value: num(r.raw.score) })),
      latest.date,
      7,
    );
    s.restingHRBaseline = rollingMean(
      sorted.map((r) => ({ date: r.date, value: num(r.raw.restingHeartRate) })),
      latest.date,
      7,
    );
    s.latestDate = pickLatest(s.latestDate, latest.date);
  }
  s.readinessTier = tierFromScore(s.readinessScore);

  // ── Activity (Apple rings preferred, Oura fallback) ──
  const moveDays: { date: string; move: number; exercise: number; stand: number }[] = [];
  for (const [day, m] of c.appleMetricByDay) {
    const move = m.get("active_energy") ?? 0;
    const ex = m.get("apple_exercise_time") ?? 0;
    const stand = m.get("apple_stand_hour") ?? 0;
    if (move > 0 || ex > 0 || stand > 0) {
      moveDays.push({ date: day, move, exercise: ex, stand });
    }
  }
  if (moveDays.length > 0) {
    moveDays.sort((a, b) => a.date.localeCompare(b.date));
    const latest = moveDays[moveDays.length - 1]!;
    s.moveKcal = latest.move;
    s.exerciseMin = latest.exercise;
    s.standHours = latest.stand;
    s.moveBaseline = rollingMean(
      moveDays.map((d) => ({ date: d.date, value: d.move })),
      latest.date,
      7,
    );
    s.latestDate = pickLatest(s.latestDate, latest.date);
  } else if (c.ouraActivity.length > 0) {
    const sorted = [...c.ouraActivity].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sorted[sorted.length - 1]!;
    s.moveKcal = num(latest.raw.activeCalories);
    s.exerciseMin = num(latest.raw.highActivity);
    s.moveBaseline = rollingMean(
      sorted.map((r) => ({ date: r.date, value: num(r.raw.activeCalories) })),
      latest.date,
      7,
    );
    s.latestDate = pickLatest(s.latestDate, latest.date);
  }
  s.moveTier = tierFromDelta(s.moveKcal, s.moveBaseline);

  // ── Steps ──
  const stepDays: { date: string; value: number }[] = [];
  for (const [day, m] of c.appleMetricByDay) {
    const v = m.get("step_count") ?? m.get("steps");
    if (v != null) stepDays.push({ date: day, value: v });
  }
  if (stepDays.length > 0) {
    stepDays.sort((a, b) => a.date.localeCompare(b.date));
    const latest = stepDays[stepDays.length - 1]!;
    s.steps = latest.value;
    s.stepsBaseline = rollingMean(stepDays, latest.date, 7);
  } else if (c.ouraActivity.length > 0) {
    const sorted = [...c.ouraActivity].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sorted[sorted.length - 1]!;
    s.steps = num(latest.raw.steps);
    s.stepsBaseline = rollingMean(
      sorted.map((r) => ({ date: r.date, value: num(r.raw.steps) })),
      latest.date,
      7,
    );
  }

  // ── Body ──
  const bodyDays: {
    date: string;
    weight: number | null;
    bmi: number | null;
  }[] = [];
  for (const [day, m] of c.appleMetricByDay) {
    const w = m.get("weight_body_mass") ?? null;
    const b = m.get("body_mass_index") ?? null;
    if (w != null || b != null) bodyDays.push({ date: day, weight: w, bmi: b });
  }
  if (bodyDays.length > 0) {
    bodyDays.sort((a, b) => a.date.localeCompare(b.date));
    const latest = bodyDays[bodyDays.length - 1]!;
    s.weight = latest.weight;
    s.bmi = latest.bmi;
    // Weight ~7 days ago
    const anchor = new Date(latest.date + "T00:00:00");
    let best: { diff: number; val: number } | null = null;
    for (const d of bodyDays) {
      if (d.weight == null) continue;
      const dt = new Date(d.date + "T00:00:00");
      const back = Math.round((anchor.getTime() - dt.getTime()) / 86400000);
      if (back < 5 || back > 10) continue;
      const diff = Math.abs(back - 7);
      if (!best || diff < best.diff) best = { diff, val: d.weight };
    }
    if (best && latest.weight != null) {
      s.weightWeekChange = latest.weight - best.val;
    }
  }

  // ── Latest workout ──
  let bestWorkoutDate: string | null = null;
  for (const w of c.appleWorkouts)
    bestWorkoutDate = pickLatest(bestWorkoutDate, w.date);
  for (const w of c.hevySets)
    bestWorkoutDate = pickLatest(bestWorkoutDate, w.date);
  for (const w of c.hevyWorkouts)
    bestWorkoutDate = pickLatest(bestWorkoutDate, w.date);
  if (bestWorkoutDate) {
    s.latestWorkoutDate = bestWorkoutDate;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dt = new Date(bestWorkoutDate + "T00:00:00");
    s.daysSinceWorkout = Math.max(
      0,
      Math.round((today.getTime() - dt.getTime()) / 86400000),
    );
  }

  // ── PRs ──
  if (c.hevySets.length > 0) {
    const sorted = [...c.hevySets].sort((a, b) => a.date.localeCompare(b.date));
    const today = new Date();
    const cut7 = new Date(today);
    cut7.setDate(cut7.getDate() - 7);
    const cut30 = new Date(today);
    cut30.setDate(cut30.getDate() - 30);
    const cut7Str = cut7.toISOString().slice(0, 10);
    const cut30Str = cut30.toISOString().slice(0, 10);
    const best = new Map<string, number>();
    for (const r of sorted) {
      const ex = typeof r.raw.exerciseTitle === "string" ? r.raw.exerciseTitle : null;
      const e1 = num(r.raw.estimated1RM);
      if (!ex || e1 == null || e1 <= 0) continue;
      const prev = best.get(ex);
      if (prev == null || e1 > prev) {
        if (prev != null) {
          if (r.date >= cut7Str) s.recentPRs += 1;
          if (r.date >= cut30Str) s.prs30d += 1;
        }
        best.set(ex, e1);
      }
    }
  }

  return s;
}

function pickLatest(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a.localeCompare(b) >= 0 ? a : b;
}

function tierFromSleep(hours: number | null, score: number | null): Tier | null {
  if (score != null) {
    if (score >= 85) return "great";
    if (score >= 75) return "good";
    if (score >= 65) return "neutral";
    if (score >= 55) return "low";
    return "bad";
  }
  if (hours != null) {
    if (hours >= 8) return "great";
    if (hours >= 7) return "good";
    if (hours >= 6) return "neutral";
    if (hours >= 5) return "low";
    return "bad";
  }
  return null;
}

function tierFromScore(score: number | null): Tier | null {
  if (score == null) return null;
  if (score >= 85) return "great";
  if (score >= 75) return "good";
  if (score >= 65) return "neutral";
  if (score >= 55) return "low";
  return "bad";
}

function tierFromDelta(current: number | null, baseline: number | null): Tier | null {
  if (current == null || baseline == null || baseline === 0) return null;
  const ratio = current / baseline;
  if (ratio >= 1.25) return "great";
  if (ratio >= 1.05) return "good";
  if (ratio >= 0.85) return "neutral";
  if (ratio >= 0.7) return "low";
  return "bad";
}

// ─────────────────────────────────────────────────────────────
// Narrative — assembles 1-3 sentences from signal combinations
// ─────────────────────────────────────────────────────────────

function buildNarrative(s: Signals): { sentences: string[]; tone: string } {
  const sentences: string[] = [];

  // Sentence 1 — sleep × readiness combo (most important)
  const combo = sleepReadinessCombo(s);
  if (combo) sentences.push(combo);

  // Sentence 2 — activity / workouts
  const act = activityLine(s);
  if (act) sentences.push(act);

  // Sentence 3 — body trend or PR achievement (pick whichever is louder)
  const extra = bodyOrPRLine(s);
  if (extra) sentences.push(extra);

  // Tone color for the sparkle icon
  const overallTier = overallTier_(s);
  const tone =
    overallTier === "great"
      ? "text-emerald-400"
      : overallTier === "good"
        ? "text-emerald-400/80"
        : overallTier === "neutral"
          ? "text-amber-600"
          : overallTier === "low"
            ? "text-orange-400"
            : overallTier === "bad"
              ? "text-red-400"
              : "text-surface-400";

  return { sentences, tone };
}

function overallTier_(s: Signals): Tier | null {
  const tiers = [s.sleepTier, s.readinessTier, s.moveTier].filter(
    (t): t is Tier => t != null,
  );
  if (tiers.length === 0) return null;
  const rank: Record<Tier, number> = { bad: 0, low: 1, neutral: 2, good: 3, great: 4 };
  const avg = tiers.reduce((a, t) => a + rank[t], 0) / tiers.length;
  if (avg >= 3.5) return "great";
  if (avg >= 2.75) return "good";
  if (avg >= 1.75) return "neutral";
  if (avg >= 0.75) return "low";
  return "bad";
}

function hrsPhrase(h: number | null): string {
  if (h == null) return "—";
  return formatHoursShort(h);
}

function deltaPhrase(
  cur: number | null,
  base: number | null,
  unit: string,
  decimals = 0,
): string {
  if (cur == null || base == null) return "";
  const d = cur - base;
  if (Math.abs(d) < (unit === "h" ? 0.15 : base * 0.03)) return "in line with your week";
  const sign = d > 0 ? "+" : "−";
  const mag = Math.abs(d).toFixed(decimals);
  return `${sign}${mag}${unit} vs week`;
}

function sleepReadinessCombo(s: Signals): string | null {
  const sT = s.sleepTier;
  const rT = s.readinessTier;
  const sleep = hrsPhrase(s.sleepHours);
  const sleepDelta = deltaPhrase(s.sleepHours, s.sleepHoursBaseline, "h", 1);

  // Both present — give combo commentary
  if (sT && rT) {
    if (sT === "great" && rT === "great")
      return `Locked in. ${sleep} of sleep (${sleepDelta}) and readiness ${Math.round(s.readinessScore!)} — go do something hard today.`;
    if (sT === "great" && rT === "good")
      return `Slept ${sleep}, readiness ${Math.round(s.readinessScore!)}. Tank is full — good day to push.`;
    if (sT === "good" && rT === "great")
      return `Readiness ${Math.round(s.readinessScore!)} on ${sleep} of sleep. You're dialed in.`;
    if (sT === "good" && rT === "good")
      return `Solid foundation today: ${sleep} slept, readiness ${Math.round(s.readinessScore!)}. Bank it.`;
    if ((sT === "great" || sT === "good") && rT === "neutral")
      return `${sleep} of sleep but readiness only ${Math.round(s.readinessScore!)} — body's still processing something. Moderate intensity.`;
    if ((sT === "great" || sT === "good") && (rT === "low" || rT === "bad"))
      return `You slept well (${sleep}) but readiness is ${Math.round(s.readinessScore!)}. Something's off — keep today light.`;
    if (sT === "neutral" && (rT === "great" || rT === "good"))
      return `Readiness ${Math.round(s.readinessScore!)} despite only ${sleep}. You can still train — just don't count on the recovery to hold.`;
    if (sT === "neutral" && rT === "neutral")
      return `Middle of the road: ${sleep}, readiness ${Math.round(s.readinessScore!)}. Fine day, nothing heroic.`;
    if ((sT === "low" || sT === "bad") && (rT === "great" || rT === "good"))
      return `Short night (${sleep}) but readiness ${Math.round(s.readinessScore!)} says you're resilient. Train at 70% and don't chase PRs.`;
    if ((sT === "low" || sT === "bad") && rT === "neutral")
      return `Under-slept (${sleep}) with readiness at ${Math.round(s.readinessScore!)}. Volume over intensity today.`;
    if ((sT === "low" || sT === "bad") && (rT === "low" || rT === "bad"))
      return `Both tanks empty: ${sleep} slept, readiness ${Math.round(s.readinessScore!)}. This is a rest day.`;
  }

  // Sleep only
  if (sT) {
    if (sT === "great")
      return `Solid ${sleep} of sleep${sleepDelta ? " (" + sleepDelta + ")" : ""}. Good foundation for the day.`;
    if (sT === "good")
      return `${sleep} of sleep — decent night${sleepDelta ? " (" + sleepDelta + ")" : ""}.`;
    if (sT === "neutral")
      return `${sleep} slept — on the low side of normal.`;
    if (sT === "low")
      return `Only ${sleep} of sleep. Dial back intensity and get to bed early.`;
    if (sT === "bad")
      return `Rough night — ${sleep} of sleep. Whatever you have planned, scale it back.`;
  }

  // Readiness only
  if (rT) {
    if (rT === "great")
      return `Readiness ${Math.round(s.readinessScore!)} — the body's ready. Go make it count.`;
    if (rT === "good")
      return `Readiness ${Math.round(s.readinessScore!)}. Fine to train hard.`;
    if (rT === "neutral")
      return `Readiness ${Math.round(s.readinessScore!)} — neither here nor there. Listen to your body.`;
    if (rT === "low")
      return `Readiness only ${Math.round(s.readinessScore!)}. Back off today.`;
    if (rT === "bad")
      return `Readiness ${Math.round(s.readinessScore!)}. Your body is asking for rest — give it.`;
  }

  return null;
}

function activityLine(s: Signals): string | null {
  const moveTier = s.moveTier;
  const days = s.daysSinceWorkout;
  const moveDelta = deltaPhrase(s.moveKcal, s.moveBaseline, " kcal", 0);

  // Stale workout: call it out regardless of today's move
  if (days != null && days >= 5) {
    return `No logged workout in ${days} days — time to get back after it.`;
  }

  // Fresh PRs trump activity narrative
  if (s.recentPRs > 0) {
    return `New PR${s.recentPRs > 1 ? "s (" + s.recentPRs + ")" : ""} this week. Keep the pressure on.`;
  }

  if (moveTier === "great" && s.moveKcal != null)
    return `Big day of movement: ${Math.round(s.moveKcal)} kcal (${moveDelta}).`;
  if (moveTier === "good" && s.moveKcal != null)
    return `Decent move day (${Math.round(s.moveKcal)} kcal, ${moveDelta}).`;
  if (moveTier === "neutral" && s.moveKcal != null)
    return `Move is average: ${Math.round(s.moveKcal)} kcal.`;
  if (moveTier === "low" && s.moveKcal != null)
    return `Move is low today (${Math.round(s.moveKcal)} kcal, ${moveDelta}) — get a walk in.`;
  if (moveTier === "bad" && s.moveKcal != null)
    return `Very low movement (${Math.round(s.moveKcal)} kcal). Move something.`;

  if (days === 0 && s.latestWorkoutDate)
    return "Logged a workout today — good.";
  if (days != null && days <= 2)
    return `Last workout ${days === 1 ? "yesterday" : days + " days ago"}.`;

  if (s.steps != null && s.stepsBaseline != null) {
    const ratio = s.steps / (s.stepsBaseline || 1);
    if (ratio >= 1.2) return `Step count up: ${s.steps.toLocaleString()}.`;
    if (ratio <= 0.6)
      return `Only ${s.steps.toLocaleString()} steps — below your week.`;
  }

  return null;
}

function bodyOrPRLine(s: Signals): string | null {
  // PR call-out (if not already used)
  if (s.recentPRs === 0 && s.prs30d >= 3) {
    return `${s.prs30d} PRs in the last 30 days — you're on a tear.`;
  }

  // Weight trend
  if (s.weightWeekChange != null && s.weight != null) {
    const ch = s.weightWeekChange;
    const abs = Math.abs(ch).toFixed(1);
    if (ch <= -3)
      return `Down ${abs} lb this week — dropping fast. Keep protein and sleep high.`;
    if (ch <= -1)
      return `Down ${abs} lb on the week. Trend is your friend.`;
    if (ch >= 3)
      return `Up ${abs} lb this week. Check the scale isn't just water, then check the kitchen.`;
    if (ch >= 1)
      return `Up ${abs} lb this week — nothing dramatic yet, but don't coast.`;
  }

  // BMI commentary when nothing else is loud
  if (s.bmi != null) {
    if (s.bmi >= 30)
      return `BMI ${s.bmi.toFixed(1)} — worth an honest conversation with yourself about habits.`;
    if (s.bmi >= 27)
      return `BMI ${s.bmi.toFixed(1)} — a few steady pounds off would do you good.`;
  }

  // HRV / RHR commentary as fallback
  if (
    s.restingHR != null &&
    s.restingHRBaseline != null &&
    s.restingHR - s.restingHRBaseline >= 4
  ) {
    return `Resting HR ${Math.round(s.restingHR)} — ${Math.round(s.restingHR - s.restingHRBaseline)} bpm above your week. Possibly fatigued or fighting something.`;
  }

  return null;
}

// ─────────────────────────────────────────────────────────────
// Cards
// ─────────────────────────────────────────────────────────────

interface Card {
  key: string;
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  delta?: {
    current: number | null;
    baseline: number | null;
    unit?: string;
    higherIsBetter?: boolean;
    decimals?: number;
  };
  accent: string;
}

function SummaryCard({ card }: { card: Card }) {
  return (
    <div className="rounded-xl bg-surface-800/40 border border-surface-700/40 p-2.5 flex flex-col gap-1 min-w-0">
      <div className="flex items-center gap-1.5 text-xs text-surface-400 font-medium">
        <span className={card.accent}>{card.icon}</span>
        <span className="truncate">{card.label}</span>
      </div>
      <div className="flex items-baseline gap-1.5 min-w-0">
        <span className={cn("text-xl font-light tabular-nums truncate", card.accent)}>
          {card.value}
        </span>
      </div>
      {card.sub && (
        <div className="text-xs text-surface-500 truncate">{card.sub}</div>
      )}
      {card.delta && (
        <DeltaChip
          current={card.delta.current}
          baseline={card.delta.baseline}
          unit={card.delta.unit}
          higherIsBetter={card.delta.higherIsBetter ?? true}
          decimals={card.delta.decimals ?? 0}
        />
      )}
    </div>
  );
}

function buildSleepCard(c: Classified, s: Signals): Card | null {
  if (s.sleepHours == null && s.sleepScore == null) return null;
  const main =
    s.sleepScore != null ? String(Math.round(s.sleepScore)) : formatHoursShort(s.sleepHours);
  const sub =
    s.sleepScore != null
      ? formatHoursShort(s.sleepHours)
      : s.latestDate
        ? formatDateLabel(s.latestDate)
        : undefined;
  return {
    key: "sleep",
    icon: <Moon size={14} />,
    label: "Sleep",
    value: main,
    sub,
    delta:
      s.sleepScore != null
        ? { current: s.sleepScore, baseline: null, decimals: 0, higherIsBetter: true }
        : {
            current: s.sleepHours,
            baseline: s.sleepHoursBaseline,
            unit: "h",
            decimals: 1,
            higherIsBetter: true,
          },
    accent: "text-indigo-400",
  };
}

function buildRecoveryCard(_c: Classified, s: Signals): Card | null {
  if (s.readinessScore == null) return null;
  const subParts: string[] = [];
  if (s.restingHR != null) subParts.push(`RHR ${Math.round(s.restingHR)}`);
  if (s.hrvBalance != null) subParts.push(`HRV ${Math.round(s.hrvBalance)}`);
  return {
    key: "recovery",
    icon: <HeartPulse size={14} />,
    label: "Readiness",
    value: `${Math.round(s.readinessScore)}`,
    sub: subParts.length > 0 ? subParts.join(" · ") : undefined,
    delta: {
      current: s.readinessScore,
      baseline: s.readinessBaseline,
      decimals: 0,
      higherIsBetter: true,
    },
    accent: "text-emerald-400",
  };
}

function buildActivityCard(_c: Classified, s: Signals): Card | null {
  if (s.moveKcal == null) return null;
  const subParts: string[] = [];
  if (s.exerciseMin != null) subParts.push(`${Math.round(s.exerciseMin)} min`);
  if (s.standHours != null) subParts.push(`${Math.round(s.standHours)} stand`);
  return {
    key: "activity",
    icon: <Flame size={14} />,
    label: "Move",
    value: `${Math.round(s.moveKcal)} kcal`,
    sub: subParts.length > 0 ? subParts.join(" · ") : undefined,
    delta: {
      current: s.moveKcal,
      baseline: s.moveBaseline,
      unit: "kcal",
      decimals: 0,
      higherIsBetter: true,
    },
    accent: "text-rose-400",
  };
}

function buildStepsCard(_c: Classified): Card | null {
  return null; // handled in narrative; avoid duplicating if sparse
}

function buildBodyCard(_c: Classified, s: Signals): Card | null {
  if (s.weight == null && s.bmi == null) return null;
  const value = s.weight != null ? `${s.weight.toFixed(1)} lb` : s.bmi!.toFixed(1);
  const sub = s.bmi != null && s.weight != null ? `BMI ${s.bmi.toFixed(1)}` : undefined;
  return {
    key: "body",
    icon: <Scale size={14} />,
    label: "Body",
    value,
    sub,
    delta:
      s.weight != null && s.weightWeekChange != null
        ? {
            current: s.weight,
            baseline: s.weight - s.weightWeekChange,
            unit: "lb",
            decimals: 1,
            higherIsBetter: false,
          }
        : undefined,
    accent: "text-blue-400",
  };
}

function buildWorkoutCard(c: Classified): Card | null {
  type W = { date: string; title: string; detail: string };
  const all: W[] = [];

  for (const w of c.appleWorkouts) {
    const title = typeof w.raw.name === "string" ? w.raw.name : "Workout";
    const dur = num(w.raw.durationSec);
    const cal = num(w.raw.calories);
    const bits: string[] = [];
    if (dur != null) bits.push(formatDurationShort(dur));
    if (cal != null) bits.push(`${Math.round(cal)} kcal`);
    all.push({ date: w.date, title, detail: bits.join(" · ") });
  }

  const hevyByWorkout = new Map<string, { date: string; title: string; sets: number; volume: number }>();
  for (const ss of c.hevySets) {
    const id = typeof ss.raw.workoutId === "string" ? ss.raw.workoutId : ss.date;
    const title = typeof ss.raw.workoutTitle === "string" ? ss.raw.workoutTitle : "Workout";
    const vol = num(ss.raw.volume) ?? 0;
    const ex = hevyByWorkout.get(id) ?? { date: ss.date, title, sets: 0, volume: 0 };
    ex.sets += 1;
    ex.volume += vol;
    hevyByWorkout.set(id, ex);
  }
  for (const w of hevyByWorkout.values()) {
    all.push({
      date: w.date,
      title: w.title,
      detail: `${w.sets} sets · ${Math.round(w.volume).toLocaleString()} vol`,
    });
  }

  for (const w of c.hevyWorkouts) {
    const title = typeof w.raw.title === "string" ? w.raw.title : "Workout";
    const dur = num(w.raw.durationMin);
    const sets = num(w.raw.setCount);
    const bits: string[] = [];
    if (dur != null) bits.push(`${Math.round(dur)} min`);
    if (sets != null) bits.push(`${sets} sets`);
    all.push({ date: w.date, title, detail: bits.join(" · ") });
  }

  if (all.length === 0) return null;
  all.sort((a, b) => a.date.localeCompare(b.date));
  const latest = all[all.length - 1]!;
  return {
    key: "workout",
    icon: <Dumbbell size={14} />,
    label: "Last workout",
    value: latest.title,
    sub: `${formatDateLabel(latest.date)}${latest.detail ? " · " + latest.detail : ""}`,
    accent: "text-amber-600",
  };
}

function buildVitalsCard(_c: Classified): Card | null {
  return null;
}

function buildPRCard(c: Classified): Card | null {
  if (c.hevySets.length === 0) return null;
  const best = new Map<string, number>();
  const sorted = [...c.hevySets].sort((a, b) => a.date.localeCompare(b.date));
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 30);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  let recent = 0;
  for (const r of sorted) {
    const ex = typeof r.raw.exerciseTitle === "string" ? r.raw.exerciseTitle : null;
    const e1 = num(r.raw.estimated1RM);
    if (!ex || e1 == null || e1 <= 0) continue;
    const prev = best.get(ex);
    if (prev == null || e1 > prev) {
      if (prev != null && r.date >= cutoffStr) recent += 1;
      best.set(ex, e1);
    }
  }
  if (best.size === 0) return null;
  return {
    key: "prs",
    icon: <Trophy size={14} />,
    label: "PRs (30d)",
    value: String(recent),
    sub: `${best.size} tracked lifts`,
    accent: "text-yellow-600",
  };
}

