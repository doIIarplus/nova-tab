import { BaseConnector } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";
import type { DataFieldDescriptor, NormalizedRecord } from "@/core/types/common.js";

/**
 * Fitbit connector, built on the Google Health API.
 *
 * Fitbit's legacy Web API (api.fitbit.com) sunsets on Sept 30, 2026; Google
 * Health API (health.googleapis.com) is its successor and serves Fitbit data
 * through Google OAuth — which lets this connector reuse the same
 * `{ kind: "oauth2", provider: "google" }` plumbing as the Gmail/Calendar
 * connectors (token refresh handled centrally by the service worker).
 *
 * The resource paths mirror the Fitbit Web API surface the Health API is
 * compatible with. They are centralized below so an endpoint rename is a
 * one-line fix. NOTE: this connector needs live testing against a real
 * Fitbit-linked Google account — enable the Health API for your OAuth client
 * in Google Cloud Console first.
 *
 * Eight dataset types, one per widget concern:
 * - daily_activity  — steps / calories / distance / active minutes per day
 * - sleep           — per-night duration, efficiency, stage breakdown
 * - heart           — resting HR + time in HR zones per day
 * - azm             — Active Zone Minutes per day
 * - recovery        — HRV (nightly RMSSD) + breathing rate per day
 * - body            — weight / body-fat logs
 * - workouts        — logged exercise sessions
 * - cardio_fitness  — VO2Max estimate range per day
 */

const BASE_URL = "https://health.googleapis.com/v4/users/me";
const MAX_DAYS_PER_REQUEST = 365;

type FitbitDataType =
  | "daily_activity"
  | "sleep"
  | "heart"
  | "azm"
  | "recovery"
  | "body"
  | "workouts"
  | "cardio_fitness";

const SCHEMAS: Record<FitbitDataType, Record<string, DataFieldDescriptor>> = {
  daily_activity: {
    date: { type: "datetime", label: "Date" },
    steps: { type: "number", label: "Steps" },
    calories: { type: "number", label: "Calories" },
    distanceKm: { type: "number", label: "Distance (km)" },
    activeMinutes: { type: "number", label: "Active Minutes" },
    sedentaryMinutes: { type: "number", label: "Sedentary Minutes" },
    floors: { type: "number", label: "Floors" },
  },
  sleep: {
    date: { type: "datetime", label: "Date" },
    startTime: { type: "datetime", label: "Bedtime" },
    endTime: { type: "datetime", label: "Wake Time" },
    totalSleep: { type: "number", label: "Total Sleep (h)" },
    timeInBed: { type: "number", label: "Time in Bed (h)" },
    efficiency: { type: "number", label: "Efficiency (%)" },
    deep: { type: "number", label: "Deep (h)" },
    light: { type: "number", label: "Light (h)" },
    rem: { type: "number", label: "REM (h)" },
    awake: { type: "number", label: "Awake (h)" },
    isMainSleep: { type: "boolean", label: "Main Sleep" },
  },
  heart: {
    date: { type: "datetime", label: "Date" },
    restingHeartRate: { type: "number", label: "Resting HR" },
    fatBurnMinutes: { type: "number", label: "Fat Burn (min)" },
    cardioMinutes: { type: "number", label: "Cardio (min)" },
    peakMinutes: { type: "number", label: "Peak (min)" },
    outOfRangeMinutes: { type: "number", label: "Below Zones (min)" },
  },
  azm: {
    date: { type: "datetime", label: "Date" },
    activeZoneMinutes: { type: "number", label: "Active Zone Minutes" },
    fatBurnMinutes: { type: "number", label: "Fat Burn (min)" },
    cardioMinutes: { type: "number", label: "Cardio (min)" },
    peakMinutes: { type: "number", label: "Peak (min)" },
  },
  recovery: {
    date: { type: "datetime", label: "Date" },
    hrvDailyRmssd: { type: "number", label: "HRV (RMSSD, ms)" },
    hrvDeepRmssd: { type: "number", label: "HRV Deep Sleep (ms)" },
    breathingRate: { type: "number", label: "Breathing Rate" },
  },
  body: {
    date: { type: "datetime", label: "Date" },
    weightKg: { type: "number", label: "Weight (kg)" },
    bmi: { type: "number", label: "BMI" },
    fatPercent: { type: "number", label: "Body Fat (%)" },
  },
  workouts: {
    id: { type: "string", label: "Workout ID" },
    name: { type: "string", label: "Workout" },
    date: { type: "datetime", label: "Date" },
    durationMin: { type: "number", label: "Duration (min)" },
    calories: { type: "number", label: "Calories" },
    distanceKm: { type: "number", label: "Distance (km)" },
    avgHeartRate: { type: "number", label: "Avg HR" },
    steps: { type: "number", label: "Steps" },
    activeZoneMinutes: { type: "number", label: "Active Zone Minutes" },
  },
  cardio_fitness: {
    date: { type: "datetime", label: "Date" },
    vo2MaxLow: { type: "number", label: "VO2Max (low)" },
    vo2MaxHigh: { type: "number", label: "VO2Max (high)" },
  },
};

function isoDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Split [startDay, endDay] into consecutive windows of at most `maxDays`.
 *  Several endpoints cap the range per request (sleep 100 days; HRV,
 *  breathing rate and VO2 max 30; weight logs 31), while the connector offers
 *  up to 365 days of history. */
function dayWindows(startDay: string, endDay: string, maxDays: number): [string, string][] {
  const parse = (d: string) => {
    const [y, m, day] = d.split("-").map(Number);
    return new Date(y!, m! - 1, day!);
  };
  const end = parse(endDay);
  const windows: [string, string][] = [];
  let cursor = parse(startDay);
  while (cursor <= end) {
    const winEnd = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + maxDays - 1);
    const clipped = winEnd > end ? end : winEnd;
    windows.push([isoDay(cursor), isoDay(clipped)]);
    cursor = new Date(clipped.getFullYear(), clipped.getMonth(), clipped.getDate() + 1);
  }
  return windows;
}

function minutesToHours(min: unknown): number | null {
  const n = Number(min);
  if (isNaN(n)) return null;
  return Math.round((n / 60) * 100) / 100;
}

export class FitbitConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "fitbit",
    displayName: "Fitbit",
    description:
      "Fitbit health data via Google Health API — activity, sleep, heart, HRV, body, workouts",
    icon: "activity",
    auth: {
      kind: "oauth2",
      provider: "google",
      scopes: [
        "https://www.googleapis.com/auth/fitbit.activity.read",
        "https://www.googleapis.com/auth/fitbit.heartrate.read",
        "https://www.googleapis.com/auth/fitbit.sleep.read",
        "https://www.googleapis.com/auth/fitbit.weight.read",
        "https://www.googleapis.com/auth/fitbit.cardio_fitness.read",
        "https://www.googleapis.com/auth/fitbit.respiratory_rate.read",
      ],
    },
    configSchema: [
      {
        key: "dataType",
        label: "Data Type",
        type: "select",
        default: "daily_activity",
        options: [
          { label: "Daily Activity (steps, calories, distance)", value: "daily_activity" },
          { label: "Sleep (duration, stages, efficiency)", value: "sleep" },
          { label: "Heart (resting HR, zone minutes)", value: "heart" },
          { label: "Active Zone Minutes", value: "azm" },
          { label: "Recovery (HRV, breathing rate)", value: "recovery" },
          { label: "Body (weight, fat %)", value: "body" },
          { label: "Workouts (exercise log)", value: "workouts" },
          { label: "Cardio Fitness (VO2Max)", value: "cardio_fitness" },
        ],
      },
      {
        key: "daysBack",
        label: "Days of History",
        type: "select",
        default: "30",
        options: [
          { label: "7 days", value: "7" },
          { label: "30 days", value: "30" },
          { label: "90 days", value: "90" },
          { label: "180 days", value: "180" },
          { label: "365 days", value: "365" },
        ],
      },
    ],
    provides: ["fitness", "health", "fitbit"],
    outputSchema: SCHEMAS.daily_activity,
    defaultRefreshIntervalMs: 1_800_000, // 30 minutes
    minRefreshIntervalMs: 900_000, // 15 minutes
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    const dataType = ((options.dataType as string) || "daily_activity") as FitbitDataType;
    const schema = SCHEMAS[dataType] ?? SCHEMAS.daily_activity;

    if (!credential.accessToken) {
      return this.errorResult("AUTH_EXPIRED", "Google sign-in required", schema);
    }

    const daysBackRaw = parseInt((options.daysBack as string) ?? "30", 10);
    const daysBack = Math.min(
      isNaN(daysBackRaw) ? 30 : Math.max(1, daysBackRaw),
      MAX_DAYS_PER_REQUEST,
    );
    const end = new Date();
    const start = new Date(end.getTime() - daysBack * 86400000);
    const startDay = isoDay(start);
    const endDay = isoDay(end);
    const headers = { Authorization: `Bearer ${credential.accessToken}` };

    try {
      let records: NormalizedRecord[];
      switch (dataType) {
        case "sleep":
          records = await this.fetchSleep(startDay, endDay, headers);
          break;
        case "heart":
          records = await this.fetchHeart(startDay, endDay, headers);
          break;
        case "azm":
          records = await this.fetchAzm(startDay, endDay, headers);
          break;
        case "recovery":
          records = await this.fetchRecovery(startDay, endDay, headers);
          break;
        case "body":
          records = await this.fetchBody(startDay, endDay, headers);
          break;
        case "workouts":
          records = await this.fetchWorkouts(start, headers);
          break;
        case "cardio_fitness":
          records = await this.fetchCardioFitness(startDay, endDay, headers);
          break;
        default:
          records = await this.fetchDailyActivity(startDay, endDay, headers);
      }

      records.sort((a, b) => String(a.date ?? "").localeCompare(String(b.date ?? "")));

      const dataset: NormalizedDataSet = {
        schemaVersion: 1,
        connectorTypeId: "fitbit",
        connectorInstanceId: "",
        fields: schema,
        records,
      };
      return {
        success: true,
        data: dataset,
        metadata: { fetchedAt: Date.now(), recordCount: records.length, truncated: false },
      };
    } catch (e) {
      if (e instanceof FitbitApiError) {
        return this.errorResult(e.code, e.message, schema, e.retryAfterMs);
      }
      return this.errorResult(
        "NETWORK_ERROR",
        e instanceof Error ? e.message : "Unknown error",
        schema,
      );
    }
  }

  /** GET a Health API resource; throws FitbitApiError on HTTP failure so the
   *  multi-request dataset builders below can bail out with one catch. */
  private async get<T>(path: string, headers: Record<string, string>): Promise<T> {
    const result = await this.fetchJson<T>(`${BASE_URL}${path}`, { headers });
    if (!result.ok) {
      throw new FitbitApiError(result.code, result.message, result.retryAfterMs);
    }
    return result.json;
  }

  /** GET a `/…/date/{start}/{end}.json` resource in windows of `maxDays`
   *  (sequentially, to stay gentle on rate limits) and return each page. */
  private async getRange<T>(
    pathFor: (start: string, end: string) => string,
    startDay: string,
    endDay: string,
    maxDays: number,
    headers: Record<string, string>,
  ): Promise<T[]> {
    const pages: T[] = [];
    for (const [s, e] of dayWindows(startDay, endDay, maxDays)) {
      pages.push(await this.get<T>(pathFor(s, e), headers));
    }
    return pages;
  }

  /** Daily activity: merge per-resource time series (steps/calories/distance/
   *  active+sedentary minutes/floors) into one row per day. */
  private async fetchDailyActivity(
    startDay: string,
    endDay: string,
    headers: Record<string, string>,
  ): Promise<NormalizedRecord[]> {
    const resources = [
      ["steps", "activities-steps"],
      ["calories", "activities-calories"],
      ["distance", "activities-distance"],
      ["minutesFairlyActive", "activities-minutesFairlyActive"],
      ["minutesVeryActive", "activities-minutesVeryActive"],
      ["minutesSedentary", "activities-minutesSedentary"],
      ["floors", "activities-floors"],
    ] as const;

    const results = await Promise.all(
      resources.map(async ([resource, key]) => {
        try {
          const json = await this.get<Record<string, { dateTime: string; value: string }[]>>(
            `/activities/${resource}/date/${startDay}/${endDay}.json`,
            headers,
          );
          return [resource, json[key] ?? []] as const;
        } catch (e) {
          // Floors isn't available on all trackers — tolerate per-resource
          // 4xx there, but let auth/rate errors propagate.
          if (e instanceof FitbitApiError && e.code === "API_ERROR" && resource === "floors") {
            return [resource, []] as const;
          }
          throw e;
        }
      }),
    );

    const byDay = new Map<string, NormalizedRecord>();
    const ensure = (date: string): NormalizedRecord => {
      let row = byDay.get(date);
      if (!row) {
        row = {
          date,
          steps: null,
          calories: null,
          distanceKm: null,
          activeMinutes: null,
          sedentaryMinutes: null,
          floors: null,
        };
        byDay.set(date, row);
      }
      return row;
    };

    for (const [resource, series] of results) {
      for (const point of series) {
        if (!point?.dateTime) continue;
        const row = ensure(point.dateTime);
        const v = Number(point.value);
        const value = isNaN(v) ? null : v;
        if (resource === "steps") row.steps = value;
        else if (resource === "calories") row.calories = value;
        else if (resource === "distance")
          row.distanceKm = value == null ? null : Math.round(value * 100) / 100;
        else if (resource === "minutesSedentary") row.sedentaryMinutes = value;
        else if (resource === "floors") row.floors = value;
        else {
          // fairly + very active minutes sum into activeMinutes
          const prev = typeof row.activeMinutes === "number" ? row.activeMinutes : 0;
          row.activeMinutes = value == null ? (row.activeMinutes ?? null) : prev + value;
        }
      }
    }
    return [...byDay.values()];
  }

  private async fetchSleep(
    startDay: string,
    endDay: string,
    headers: Record<string, string>,
  ): Promise<NormalizedRecord[]> {
    const pages = await this.getRange<{
      sleep?: {
        dateOfSleep?: string;
        startTime?: string;
        endTime?: string;
        duration?: number; // ms
        minutesAsleep?: number;
        timeInBed?: number; // minutes
        efficiency?: number;
        isMainSleep?: boolean;
        levels?: { summary?: Record<string, { minutes?: number }> };
      }[];
    }>((s, e) => `/sleep/date/${s}/${e}.json`, startDay, endDay, 100, headers);

    return pages.flatMap((p) => p.sleep ?? []).map((s) => {
      const summary = s.levels?.summary ?? {};
      return {
        date: s.dateOfSleep ?? "",
        startTime: s.startTime ?? "",
        endTime: s.endTime ?? "",
        totalSleep: minutesToHours(s.minutesAsleep),
        timeInBed: minutesToHours(s.timeInBed),
        efficiency: s.efficiency ?? null,
        deep: minutesToHours(summary.deep?.minutes),
        light: minutesToHours(summary.light?.minutes),
        rem: minutesToHours(summary.rem?.minutes),
        awake: minutesToHours(summary.wake?.minutes),
        isMainSleep: s.isMainSleep ?? true,
      };
    });
  }

  private async fetchHeart(
    startDay: string,
    endDay: string,
    headers: Record<string, string>,
  ): Promise<NormalizedRecord[]> {
    const json = await this.get<{
      "activities-heart"?: {
        dateTime?: string;
        value?: {
          restingHeartRate?: number;
          heartRateZones?: { name?: string; minutes?: number }[];
        };
      }[];
    }>(`/activities/heart/date/${startDay}/${endDay}.json`, headers);

    return (json["activities-heart"] ?? []).map((d) => {
      const zones = d.value?.heartRateZones ?? [];
      const zoneMin = (name: string) =>
        zones.find((z) => z.name?.toLowerCase() === name)?.minutes ?? null;
      return {
        date: d.dateTime ?? "",
        restingHeartRate: d.value?.restingHeartRate ?? null,
        fatBurnMinutes: zoneMin("fat burn"),
        cardioMinutes: zoneMin("cardio"),
        peakMinutes: zoneMin("peak"),
        outOfRangeMinutes: zoneMin("out of range"),
      };
    });
  }

  private async fetchAzm(
    startDay: string,
    endDay: string,
    headers: Record<string, string>,
  ): Promise<NormalizedRecord[]> {
    const json = await this.get<{
      "activities-active-zone-minutes"?: {
        dateTime?: string;
        value?: {
          activeZoneMinutes?: number;
          fatBurnActiveZoneMinutes?: number;
          cardioActiveZoneMinutes?: number;
          peakActiveZoneMinutes?: number;
        };
      }[];
    }>(`/activities/active-zone-minutes/date/${startDay}/${endDay}.json`, headers);

    return (json["activities-active-zone-minutes"] ?? []).map((d) => ({
      date: d.dateTime ?? "",
      activeZoneMinutes: d.value?.activeZoneMinutes ?? null,
      fatBurnMinutes: d.value?.fatBurnActiveZoneMinutes ?? null,
      cardioMinutes: d.value?.cardioActiveZoneMinutes ?? null,
      peakMinutes: d.value?.peakActiveZoneMinutes ?? null,
    }));
  }

  /** Recovery = nightly HRV merged with breathing rate, one row per day. */
  private async fetchRecovery(
    startDay: string,
    endDay: string,
    headers: Record<string, string>,
  ): Promise<NormalizedRecord[]> {
    const [hrvPages, brPages] = await Promise.all([
      this.getRange<{
        hrv?: { dateTime?: string; value?: { dailyRmssd?: number; deepRmssd?: number } }[];
      }>((s, e) => `/hrv/date/${s}/${e}.json`, startDay, endDay, 30, headers),
      this.getRange<{
        br?: { dateTime?: string; value?: { breathingRate?: number } }[];
      }>((s, e) => `/br/date/${s}/${e}.json`, startDay, endDay, 30, headers).catch((e) => {
        // Breathing rate needs its own scope + device support — degrade to
        // HRV-only rather than failing the whole dataset.
        if (e instanceof FitbitApiError && e.code !== "AUTH_EXPIRED") return [{ br: [] }];
        throw e;
      }),
    ]);
    const hrvJson = { hrv: hrvPages.flatMap((p) => p.hrv ?? []) };
    const brJson = { br: brPages.flatMap((p) => p.br ?? []) };

    const byDay = new Map<string, NormalizedRecord>();
    for (const h of hrvJson.hrv ?? []) {
      if (!h.dateTime) continue;
      byDay.set(h.dateTime, {
        date: h.dateTime,
        hrvDailyRmssd: h.value?.dailyRmssd ?? null,
        hrvDeepRmssd: h.value?.deepRmssd ?? null,
        breathingRate: null,
      });
    }
    for (const b of brJson.br ?? []) {
      if (!b.dateTime) continue;
      const row = byDay.get(b.dateTime);
      if (row) row.breathingRate = b.value?.breathingRate ?? null;
      else
        byDay.set(b.dateTime, {
          date: b.dateTime,
          hrvDailyRmssd: null,
          hrvDeepRmssd: null,
          breathingRate: b.value?.breathingRate ?? null,
        });
    }
    return [...byDay.values()];
  }

  private async fetchBody(
    startDay: string,
    endDay: string,
    headers: Record<string, string>,
  ): Promise<NormalizedRecord[]> {
    const pages = await this.getRange<{
      weight?: { date?: string; weight?: number; bmi?: number; fat?: number }[];
    }>((s, e) => `/body/log/weight/date/${s}/${e}.json`, startDay, endDay, 31, headers);

    return pages.flatMap((p) => p.weight ?? []).map((w) => ({
      date: w.date ?? "",
      weightKg: w.weight ?? null,
      bmi: w.bmi ?? null,
      fatPercent: w.fat ?? null,
    }));
  }

  private async fetchWorkouts(
    start: Date,
    headers: Record<string, string>,
  ): Promise<NormalizedRecord[]> {
    const json = await this.get<{
      activities?: {
        logId?: number | string;
        activityName?: string;
        startTime?: string;
        duration?: number; // ms
        calories?: number;
        distance?: number; // km
        averageHeartRate?: number;
        steps?: number;
        activeZoneMinutes?: { totalMinutes?: number };
      }[];
    }>(
      `/activities/list.json?afterDate=${isoDay(start)}&sort=asc&offset=0&limit=100`,
      headers,
    );

    return (json.activities ?? []).map((a) => ({
      id: String(a.logId ?? ""),
      name: a.activityName ?? "",
      date: a.startTime ?? "",
      durationMin: a.duration != null ? Math.round(a.duration / 60000) : null,
      calories: a.calories ?? null,
      distanceKm: a.distance != null ? Math.round(a.distance * 100) / 100 : null,
      avgHeartRate: a.averageHeartRate ?? null,
      steps: a.steps ?? null,
      activeZoneMinutes: a.activeZoneMinutes?.totalMinutes ?? null,
    }));
  }

  private async fetchCardioFitness(
    startDay: string,
    endDay: string,
    headers: Record<string, string>,
  ): Promise<NormalizedRecord[]> {
    const pages = await this.getRange<{
      cardioScore?: { dateTime?: string; value?: { vo2Max?: string } }[];
    }>((s, e) => `/cardioscore/date/${s}/${e}.json`, startDay, endDay, 30, headers);

    return pages.flatMap((p) => p.cardioScore ?? []).map((c) => {
      // vo2Max arrives as "36-40" (range) or "42" (exact)
      const raw = c.value?.vo2Max ?? "";
      const [lowStr, highStr] = raw.split("-");
      const low = parseFloat(lowStr ?? "");
      const high = parseFloat(highStr ?? lowStr ?? "");
      return {
        date: c.dateTime ?? "",
        vo2MaxLow: isNaN(low) ? null : low,
        vo2MaxHigh: isNaN(high) ? null : high,
      };
    });
  }

  private errorResult(
    code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "API_ERROR" | "CONFIG_INVALID",
    message: string,
    fields: Record<string, DataFieldDescriptor>,
    retryAfterMs?: number,
  ): FetchResult {
    return {
      success: false,
      data: {
        schemaVersion: 1,
        connectorTypeId: "fitbit",
        connectorInstanceId: "",
        fields,
        records: [],
      },
      error: { code, message, ...(retryAfterMs != null ? { retryAfterMs } : {}) },
      metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
    };
  }
}

class FitbitApiError extends Error {
  constructor(
    readonly code: "AUTH_EXPIRED" | "RATE_LIMITED" | "API_ERROR",
    message: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "FitbitApiError";
  }
}

export const fitbitConnector = new FitbitConnector();
