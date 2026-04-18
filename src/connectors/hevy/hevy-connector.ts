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
};

const SET_SCHEMA: Record<string, DataFieldDescriptor> = {
  workoutId: { type: "string", label: "Workout ID" },
  workoutTitle: { type: "string", label: "Workout" },
  date: { type: "datetime", label: "Date" },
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

    const schema = recordType === "workouts" ? WORKOUT_SCHEMA : SET_SCHEMA;

    try {
      const workouts: HevyWorkout[] = [];
      let page = 1;
      let totalPages = 1;
      let reachedCutoff = false;

      // Walk pages until: hit page_count, exceed MAX_PAGES, or pass the cutoff.
      // Hevy returns newest first, so once a workout's start_time is older than
      // the cutoff we can stop immediately.
      while (page <= totalPages && page <= MAX_PAGES && !reachedCutoff) {
        const url = `${BASE_URL}/v1/workouts?page=${page}&pageSize=${PAGE_SIZE}`;
        const res = await fetch(url, {
          headers: {
            "api-key": credential.apiKey,
            accept: "application/json",
          },
        });

        if (res.status === 401 || res.status === 403) {
          return this.error("AUTH_EXPIRED", "Invalid Hevy API key", schema);
        }
        if (res.status === 429) {
          return this.error("RATE_LIMITED", "Hevy API rate limit hit", schema);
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
          workouts.push(w);
        }

        page += 1;
      }

      const records: NormalizedRecord[] =
        recordType === "workouts"
          ? this.buildWorkoutRecords(workouts, weightUnit)
          : this.buildSetRecords(workouts, weightUnit);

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
          truncated: page > MAX_PAGES,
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
  ): NormalizedRecord[] {
    return workouts.map((w) => {
      const stats = countWorkingSets(w.exercises);
      const startMs = w.start_time ? new Date(w.start_time).getTime() : 0;
      const endMs = w.end_time ? new Date(w.end_time).getTime() : 0;
      const durationMin =
        startMs && endMs && endMs > startMs ? Math.round((endMs - startMs) / 60000) : null;
      const totalVolume = convertWeight(stats.totalVolumeKg, unit);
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
      };
    });
  }

  private buildSetRecords(
    workouts: HevyWorkout[],
    unit: "lbs" | "kg",
  ): NormalizedRecord[] {
    const rows: NormalizedRecord[] = [];
    for (const w of workouts) {
      const date = w.start_time ?? "";
      for (const ex of w.exercises ?? []) {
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
          });
        }
      }
    }
    return rows;
  }

  private error(
    code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "API_ERROR" | "CONFIG_INVALID",
    message: string,
    fields: Record<string, DataFieldDescriptor>,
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
      error: { code, message },
      metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
    };
  }
}

export const hevyConnector = new HevyConnector();
