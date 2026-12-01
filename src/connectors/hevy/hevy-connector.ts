import { BaseConnector } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
} from "@/core/types/connector.js";
import type { DataFieldDescriptor, NormalizedRecord } from "@/core/types/common.js";

/**
 * Hevy (hevyapp.com) workout tracker connector.
 *
 * Hevy exposes a paginated REST API at api.hevyapp.com with a simple
 * `api-key` header for auth. The API requires a Hevy Pro subscription.
 * Pagination caps `pageSize` at 10, so this connector walks pages until
 * it hits the user-chosen day window or runs out of pages.
 *
 * Two record modes:
 * - "workouts" — one row per workout (title, duration, total volume)
 * - "sets"     — flattened one row per set (workout × exercise × set)
 *                with per-set estimated 1RM via the Epley formula
 */

const BASE_URL = "https://api.hevyapp.com";
const PAGE_SIZE = 10; // API maximum
const MAX_PAGES = 200;
const TEMPLATE_PAGE_SIZE = 100;
const TEMPLATE_MAX_PAGES = 50;
const TEMPLATE_TTL_MS = 24 * 60 * 60 * 1000; // 24h
const TEMPLATE_CACHE_KEY = "hevy-templates";
const WORKOUT_CACHE_KEY = "hevy-workouts-cache";
// Incremental sync serves unchanged workouts from cache; a full walk this
// often picks up deletions the stop-on-seen shortcut can't observe.
const WORKOUT_FULL_SYNC_MS = 24 * 60 * 60 * 1000;
const KG_TO_LBS = 2.20462;

interface HevySet {
  index: number;
  type?: string;
  weight_kg?: number | null;
  reps?: number | null;
  distance_meters?: number | null;
  duration_seconds?: number | null;
  rpe?: number | null;
  custom_metric?: number | null;
}

interface HevyExercise {
  index: number;
  title?: string;
  notes?: string;
  exercise_template_id?: string;
  supersets_id?: number | null;
  sets?: HevySet[];
}

interface HevyWorkout {
  id: string;
  title?: string;
  description?: string;
  routine_id?: string | null;
  start_time?: string;
  end_time?: string;
  updated_at?: string;
  created_at?: string;
  exercises?: HevyExercise[];
}

interface HevyWorkoutsResponse {
  page?: number;
  page_count?: number;
  workouts?: HevyWorkout[];
}

interface HevyTemplate {
  id: string;
  title?: string;
  type?: string;
  primary_muscle_group?: string;
  secondary_muscle_groups?: string[];
  equipment?: string;
  is_custom?: boolean;
}

interface HevyTemplatesResponse {
  page?: number;
  page_count?: number;
  exercise_templates?: HevyTemplate[];
}

interface TemplateCache {
  fetchedAt: number;
  keyHash: string;
  templates: Record<string, { primary: string; secondary: string[] }>;
}

interface WorkoutCache {
  keyHash: string;
  /** Last time a complete (non-incremental) walk finished. */
  fullSyncAt: number;
  /** Day window the cached list covers; 0 = all time. */
  daysBack: number;
  workouts: HevyWorkout[];
}

const WORKOUT_SCHEMA: Record<string, DataFieldDescriptor> = {
  id: { type: "string", label: "Workout ID" },
  title: { type: "string", label: "Workout" },
  date: { type: "datetime", label: "Date" },
  start: { type: "datetime", label: "Start" },
  end: { type: "datetime", label: "End" },
  durationMin: { type: "number", label: "Duration (min)" },
  exerciseCount: { type: "number", label: "Exercises" },
  setCount: { type: "number", label: "Sets" },
  totalReps: { type: "number", label: "Total Reps" },
  totalVolume: { type: "number", label: "Volume" },
  volumeUnits: { type: "string", label: "Volume Units" },
  exerciseNames: { type: "string", label: "Exercises" },
  muscleGroups: { type: "string", label: "Muscle Groups" },
};

const SET_SCHEMA: Record<string, DataFieldDescriptor> = {
  workoutId: { type: "string", label: "Workout ID" },
  workoutTitle: { type: "string", label: "Workout" },
  date: { type: "datetime", label: "Date" },
  workoutStartTime: { type: "datetime", label: "Workout Start" },
  workoutEndTime: { type: "datetime", label: "Workout End" },
  workoutDurationSec: { type: "number", label: "Workout Duration (s)" },
  exerciseTemplateId: { type: "string", label: "Exercise ID" },
  exerciseTitle: { type: "string", label: "Exercise" },
  exerciseIndex: { type: "number", label: "Exercise #" },
  setIndex: { type: "number", label: "Set #" },
  setType: { type: "string", label: "Type" },
  weight: { type: "number", label: "Weight" },
  weightUnits: { type: "string", label: "Weight Units" },
  reps: { type: "number", label: "Reps" },
  volume: { type: "number", label: "Volume" },
  estimated1RM: { type: "number", label: "Est. 1RM" },
  rpe: { type: "number", label: "RPE" },
  distanceMeters: { type: "number", label: "Distance (m)" },
  durationSeconds: { type: "number", label: "Duration (s)" },
  primaryMuscle: { type: "string", label: "Primary Muscle" },
  secondaryMuscles: { type: "string", label: "Secondary Muscles" },
};

function convertWeight(kg: number | null | undefined, unit: "lbs" | "kg"): number | null {
  if (kg == null || isNaN(kg)) return null;
  return unit === "lbs" ? Math.round(kg * KG_TO_LBS * 10) / 10 : Math.round(kg * 10) / 10;
}

function epley1RM(weight: number | null, reps: number | null | undefined): number | null {
  if (weight == null || reps == null || reps <= 0) return null;
  if (reps === 1) return Math.round(weight * 10) / 10;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

function countWorkingSets(exercises: HevyExercise[] | undefined): {
  exerciseCount: number;
  setCount: number;
  totalReps: number;
  totalVolumeKg: number;
  exerciseNames: string;
} {
  if (!exercises || exercises.length === 0) {
    return { exerciseCount: 0, setCount: 0, totalReps: 0, totalVolumeKg: 0, exerciseNames: "" };
  }
  let setCount = 0;
  let totalReps = 0;
  let totalVolumeKg = 0;
  const names = new Set<string>();
  for (const ex of exercises) {
    if (ex.title) names.add(ex.title);
    for (const s of ex.sets ?? []) {
      setCount += 1;
      const reps = s.reps ?? 0;
      totalReps += reps;
      const weight = s.weight_kg ?? 0;
      totalVolumeKg += weight * reps;
    }
  }
  return {
    exerciseCount: exercises.length,
    setCount,
    totalReps,
    totalVolumeKg,
    exerciseNames: [...names].join(", "),
  };
}

export class HevyConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "hevy",
    displayName: "Hevy",
    description: "Workout tracker — sets, reps, PRs from hevyapp.com (Pro subscription required)",
    icon: "dumbbell",
    auth: {
      kind: "api_key",
      label: "Hevy API Key",
      helpUrl: "https://api.hevyapp.com/docs",
    },
    configSchema: [
      {
        key: "recordType",
        label: "Record Type",
        type: "select",
        default: "sets",
        options: [
          { label: "Sets (one row per set — best for PRs)", value: "sets" },
          { label: "Workouts (one row per workout)", value: "workouts" },
        ],
      },
      {
        key: "weightUnit",
        label: "Weight Unit",
        type: "select",
        default: "lbs",
        options: [
          { label: "Pounds (lbs)", value: "lbs" },
          { label: "Kilograms (kg)", value: "kg" },
        ],
      },
      {
        key: "daysBack",
        label: "Days of History",
        type: "select",
        default: "90",
        options: [
          { label: "30 days", value: "30" },
          { label: "90 days", value: "90" },
          { label: "180 days", value: "180" },
          { label: "365 days", value: "365" },
          { label: "All time", value: "0" },
        ],
      },
      {
        key: "enrichWithMuscles",
        label: "Tag muscle groups (Muscle Map widget)",
        type: "toggle",
        default: true,
      },
    ],
    provides: ["fitness", "strength", "hevy"],
    outputSchema: SET_SCHEMA,
    defaultRefreshIntervalMs: 3_600_000, // 1 hour
    minRefreshIntervalMs: 900_000, // 15 minutes
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    if (!credential.apiKey) {
      return this.error("AUTH_EXPIRED", "Hevy API key is required", SET_SCHEMA);
    }

    const recordType = ((options.recordType as string) || "sets") as "sets" | "workouts";
    const weightUnit = ((options.weightUnit as string) || "lbs") as "lbs" | "kg";
    const daysBackRaw = parseInt((options.daysBack as string) ?? "90", 10);
    const daysBack = isNaN(daysBackRaw) ? 90 : daysBackRaw;
    const cutoffMs = daysBack > 0 ? Date.now() - daysBack * 86400000 : -Infinity;
    const enrichMuscles = options.enrichWithMuscles !== false;

    const schema = recordType === "workouts" ? WORKOUT_SCHEMA : SET_SCHEMA;

    const templates = enrichMuscles
      ? await this.loadTemplatesIfStale(credential.apiKey).catch(() => ({}))
      : {};

    // Incremental sync: Hevy pages newest-first, so once we hit a workout we
    // already hold with an unchanged updated_at, everything older is unchanged
    // too and can come from cache. A periodic full walk picks up deletions.
    const keyHash = await sha256Short(credential.apiKey).catch(() => "");
    const cached = keyHash ? await this.readWorkoutCache() : null;
    const cacheUsable =
      cached != null &&
      cached.keyHash === keyHash &&
      Date.now() - cached.fullSyncAt < WORKOUT_FULL_SYNC_MS &&
      (cached.daysBack === 0 || (daysBack !== 0 && daysBack <= cached.daysBack));
    const knownUpdatedAt = new Map<string, string>();
    if (cacheUsable) {
      for (const w of cached!.workouts) knownUpdatedAt.set(w.id, w.updated_at ?? "");
    }

    try {
      const workouts: HevyWorkout[] = [];
      let page = 1;
      let totalPages = 1;
      let reachedCutoff = false;
      let reachedKnown = false;

      // Walk pages until: hit page_count, exceed MAX_PAGES, pass the cutoff,
      // or (incremental) reach an already-cached, unchanged workout.
      // Hevy returns newest first, so once a workout's start_time is older than
      // the cutoff we can stop immediately.
      while (page <= totalPages && page <= MAX_PAGES && !reachedCutoff && !reachedKnown) {
        const url = `${BASE_URL}/v1/workouts?page=${page}&pageSize=${PAGE_SIZE}`;
        const res = await fetch(url, {
          headers: {
            "api-key": credential.apiKey,
            accept: "application/json",
          },
        });

        if (res.status === 401 || res.status === 403) {
          return this.error(
            "AUTH_EXPIRED",
            "Hevy didn't accept the API key (it needs an active Hevy Pro plan) — update it in Connectors.",
            schema,
          );
        }
        if (res.status === 429) {
          const retryAfterSec = parseInt(res.headers.get("Retry-After") ?? "", 10);
          return this.error(
            "RATE_LIMITED",
            "Hevy API rate limit hit",
            schema,
            retryAfterSec > 0 ? retryAfterSec * 1000 : undefined,
          );
        }
        if (!res.ok) {
          return this.error("API_ERROR", `Hevy API HTTP ${res.status}`, schema);
        }

        const json = (await res.json()) as HevyWorkoutsResponse;
        const pageWorkouts = json.workouts ?? [];
        totalPages = json.page_count ?? 1;

        for (const w of pageWorkouts) {
          const startMs = w.start_time ? new Date(w.start_time).getTime() : 0;
          if (startMs && startMs < cutoffMs) {
            reachedCutoff = true;
            break;
          }
          if (cacheUsable && knownUpdatedAt.get(w.id) === (w.updated_at ?? "")) {
            reachedKnown = true;
            break;
          }
          workouts.push(w);
        }

        page += 1;
      }

      // Truncated only when we stopped at MAX_PAGES with pages still unread —
      // not when every page happened to fit exactly within the limit.
      const truncated = !reachedCutoff && !reachedKnown && page <= totalPages;

      let mergedWorkouts = workouts;
      if (cacheUsable && reachedKnown) {
        const newIds = new Set(workouts.map((w) => w.id));
        mergedWorkouts = [...workouts, ...cached!.workouts.filter((w) => !newIds.has(w.id))];
      }

      // Don't cache a truncated walk — its coverage claim would be wrong and
      // later incremental merges would silently drop the unread middle.
      // Cache the *unfiltered* merge: the cache is shared by every Hevy
      // instance on this key, and writing this instance's day-filtered list
      // under the cache's wider `daysBack` made a 365-day instance lose
      // everything older than a 30-day instance's window until the next
      // full sync.
      if (keyHash && !truncated) {
        await this.writeWorkoutCache({
          keyHash,
          fullSyncAt: cacheUsable && reachedKnown ? cached!.fullSyncAt : Date.now(),
          daysBack: cacheUsable && reachedKnown ? cached!.daysBack : daysBack,
          workouts: mergedWorkouts,
        }).catch(() => {});
      }

      let allWorkouts = mergedWorkouts;
      if (cutoffMs !== -Infinity) {
        allWorkouts = allWorkouts.filter((w) => {
          const startMs = w.start_time ? new Date(w.start_time).getTime() : 0;
          return !startMs || startMs >= cutoffMs;
        });
      }

      const records: NormalizedRecord[] =
        recordType === "workouts"
          ? this.buildWorkoutRecords(allWorkouts, weightUnit, templates)
          : this.buildSetRecords(allWorkouts, weightUnit, templates);

      // Ascending chronological — more useful for charting
      records.sort((a, b) => {
        const da = (a.date ?? "") as string;
        const db = (b.date ?? "") as string;
        return da.localeCompare(db);
      });

      return {
        success: true,
        data: {
          schemaVersion: 1,
          connectorTypeId: "hevy",
          connectorInstanceId: "",
          fields: schema,
          records,
        },
        metadata: {
          fetchedAt: Date.now(),
          recordCount: records.length,
          truncated,
        },
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Unknown error";
      return this.error("NETWORK_ERROR", msg, schema);
    }
  }

  private buildWorkoutRecords(
    workouts: HevyWorkout[],
    unit: "lbs" | "kg",
    templates: Record<string, { primary: string; secondary: string[] }>,
  ): NormalizedRecord[] {
    return workouts.map((w) => {
      const stats = countWorkingSets(w.exercises);
      const startMs = w.start_time ? new Date(w.start_time).getTime() : 0;
      const endMs = w.end_time ? new Date(w.end_time).getTime() : 0;
      const durationMin =
        startMs && endMs && endMs > startMs ? Math.round((endMs - startMs) / 60000) : null;
      const totalVolume = convertWeight(stats.totalVolumeKg, unit);
      const muscles = new Set<string>();
      for (const ex of w.exercises ?? []) {
        const tpl = ex.exercise_template_id ? templates[ex.exercise_template_id] : undefined;
        if (tpl?.primary) muscles.add(tpl.primary);
      }
      return {
        id: w.id,
        title: w.title ?? "",
        date: w.start_time ?? "",
        start: w.start_time ?? "",
        end: w.end_time ?? "",
        durationMin,
        exerciseCount: stats.exerciseCount,
        setCount: stats.setCount,
        totalReps: stats.totalReps,
        totalVolume,
        volumeUnits: unit,
        exerciseNames: stats.exerciseNames,
        muscleGroups: [...muscles].join(", "),
      };
    });
  }

  private buildSetRecords(
    workouts: HevyWorkout[],
    unit: "lbs" | "kg",
    templates: Record<string, { primary: string; secondary: string[] }>,
  ): NormalizedRecord[] {
    const rows: NormalizedRecord[] = [];
    for (const w of workouts) {
      const date = w.start_time ?? "";
      const startMs = w.start_time ? new Date(w.start_time).getTime() : NaN;
      const endMs = w.end_time ? new Date(w.end_time).getTime() : NaN;
      const durationSec =
        Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
          ? Math.round((endMs - startMs) / 1000)
          : null;
      for (const ex of w.exercises ?? []) {
        const tpl = ex.exercise_template_id ? templates[ex.exercise_template_id] : undefined;
        for (const s of ex.sets ?? []) {
          const weight = convertWeight(s.weight_kg ?? null, unit);
          const reps = s.reps ?? null;
          const volume =
            weight != null && reps != null ? Math.round(weight * reps * 10) / 10 : null;
          // Only compute 1RM for normal working sets — warmup/dropset PRs
          // would be misleading.
          const setType = (s.type ?? "normal").toLowerCase();
          const isWorkingSet = setType === "normal" || setType === "failure";
          const est1RM = isWorkingSet ? epley1RM(weight, reps) : null;
          rows.push({
            workoutId: w.id,
            workoutTitle: w.title ?? "",
            date,
            workoutStartTime: w.start_time ?? "",
            workoutEndTime: w.end_time ?? "",
            workoutDurationSec: durationSec,
            exerciseTemplateId: ex.exercise_template_id ?? "",
            exerciseTitle: ex.title ?? "",
            exerciseIndex: ex.index,
            setIndex: s.index,
            setType,
            weight,
            weightUnits: unit,
            reps,
            volume,
            estimated1RM: est1RM,
            rpe: s.rpe ?? null,
            distanceMeters: s.distance_meters ?? null,
            durationSeconds: s.duration_seconds ?? null,
            primaryMuscle: tpl?.primary ?? "",
            secondaryMuscles: tpl?.secondary?.join(", ") ?? "",
          });
        }
      }
    }
    return rows;
  }

  /** Fetches all exercise templates from Hevy and caches them in
   *  chrome.storage.local for 24h. Returns the cached map on hit; refetches
   *  in the background on miss/expiry. Failure is non-fatal — caller falls
   *  back to an empty map and renders unenriched data. */
  private async loadTemplatesIfStale(
    apiKey: string,
  ): Promise<Record<string, { primary: string; secondary: string[] }>> {
    const keyHash = await sha256Short(apiKey);
    const cached = await this.readTemplateCache();
    const fresh =
      cached &&
      cached.keyHash === keyHash &&
      Date.now() - cached.fetchedAt < TEMPLATE_TTL_MS;
    if (fresh) return cached!.templates;

    try {
      const templates: Record<string, { primary: string; secondary: string[] }> = {};
      let page = 1;
      let totalPages = 1;
      let hadError = false;
      while (page <= totalPages && page <= TEMPLATE_MAX_PAGES) {
        const url = `${BASE_URL}/v1/exercise_templates?page=${page}&pageSize=${TEMPLATE_PAGE_SIZE}`;
        const res = await fetch(url, {
          headers: { "api-key": apiKey, accept: "application/json" },
        });
        if (!res.ok) {
          hadError = true;
          break;
        }
        const json = (await res.json()) as HevyTemplatesResponse;
        totalPages = json.page_count ?? 1;
        for (const t of json.exercise_templates ?? []) {
          if (!t.id) continue;
          templates[t.id] = {
            primary: (t.primary_muscle_group ?? "").toLowerCase(),
            secondary: (t.secondary_muscle_groups ?? []).map((m) => m.toLowerCase()),
          };
        }
        page += 1;
      }
      // Only cache a complete, non-empty result. A partial/empty map from a
      // transient error must not poison the 24h TTL — the next fetch should
      // retry instead of serving `{}` for a day.
      if (!hadError && Object.keys(templates).length > 0) {
        await this.writeTemplateCache({
          fetchedAt: Date.now(),
          keyHash,
          templates,
        });
        return templates;
      }
      return cached?.templates ?? templates;
    } catch {
      // Network failure — return whatever we had cached even if stale, else empty.
      return cached?.templates ?? {};
    }
  }

  private async readTemplateCache(): Promise<TemplateCache | null> {
    if (typeof chrome === "undefined" || !chrome.storage?.local) return null;
    return new Promise((resolve) => {
      chrome.storage.local.get(TEMPLATE_CACHE_KEY, (items) => {
        const v = items[TEMPLATE_CACHE_KEY] as TemplateCache | undefined;
        resolve(v ?? null);
      });
    });
  }

  private async writeTemplateCache(cache: TemplateCache): Promise<void> {
    if (typeof chrome === "undefined" || !chrome.storage?.local) return;
    return new Promise((resolve) => {
      chrome.storage.local.set({ [TEMPLATE_CACHE_KEY]: cache }, () => resolve());
    });
  }

  private async readWorkoutCache(): Promise<WorkoutCache | null> {
    if (typeof chrome === "undefined" || !chrome.storage?.local) return null;
    return new Promise((resolve) => {
      chrome.storage.local.get(WORKOUT_CACHE_KEY, (items) => {
        const v = items[WORKOUT_CACHE_KEY] as WorkoutCache | undefined;
        resolve(v && Array.isArray(v.workouts) ? v : null);
      });
    });
  }

  private async writeWorkoutCache(cache: WorkoutCache): Promise<void> {
    if (typeof chrome === "undefined" || !chrome.storage?.local) return;
    return new Promise((resolve) => {
      chrome.storage.local.set({ [WORKOUT_CACHE_KEY]: cache }, () => resolve());
    });
  }

  private error(
    code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "API_ERROR" | "CONFIG_INVALID",
    message: string,
    fields: Record<string, DataFieldDescriptor>,
    retryAfterMs?: number,
  ): FetchResult {
    return {
      success: false,
      data: {
        schemaVersion: 1,
        connectorTypeId: "hevy",
        connectorInstanceId: "",
        fields,
        records: [],
      },
      error: { code, message, ...(retryAfterMs != null ? { retryAfterMs } : {}) },
      metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
    };
  }
}

/** Short hash of a string used to detect API-key changes for the templates
 *  cache. Avoids storing the raw key alongside the cached payload. */
async function sha256Short(input: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
    const arr = Array.from(new Uint8Array(buf));
    return arr
      .slice(0, 8)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  let hash = 0;
  for (let i = 0; i < input.length; i++) hash = ((hash << 5) - hash + input.charCodeAt(i)) | 0;
  return String(hash);
}

export const hevyConnector = new HevyConnector();
