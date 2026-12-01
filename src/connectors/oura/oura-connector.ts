import { BaseConnector, localIsoDay, parseDateOption, parseRetryAfter } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";
import type { DataFieldDescriptor } from "@/core/types/common.js";

const DATA_TYPE_ENDPOINTS: Record<string, string> = {
  daily_sleep: "v2/usercollection/daily_sleep",
  daily_activity: "v2/usercollection/daily_activity",
  daily_readiness: "v2/usercollection/daily_readiness",
  heart_rate: "v2/usercollection/heartrate",
  sleep: "v2/usercollection/sleep",
};

const SCHEMAS: Record<string, Record<string, DataFieldDescriptor>> = {
  // daily_sleep is the *score* endpoint: the overall sleep score plus its
  // contributor sub-scores, each on a 1–100 scale. It carries no durations —
  // those live on the `sleep` (Sleep Stages) data type below.
  daily_sleep: {
    date: { type: "datetime", label: "Date" },
    score: { type: "number", label: "Sleep Score" },
    totalSleepScore: { type: "number", label: "Total Sleep (score)" },
    efficiencyScore: { type: "number", label: "Efficiency (score)" },
    restfulnessScore: { type: "number", label: "Restfulness (score)" },
    remSleepScore: { type: "number", label: "REM Sleep (score)" },
    deepSleepScore: { type: "number", label: "Deep Sleep (score)" },
    latencyScore: { type: "number", label: "Latency (score)" },
    timingScore: { type: "number", label: "Timing (score)" },
  },
  daily_activity: {
    date: { type: "datetime", label: "Date" },
    score: { type: "number", label: "Activity Score" },
    activeCalories: { type: "number", label: "Active Calories" },
    totalCalories: { type: "number", label: "Total Calories" },
    steps: { type: "number", label: "Steps" },
    equivalentWalkingDistance: { type: "number", label: "Distance (m)" },
    highActivity: { type: "number", label: "High Activity (min)" },
    mediumActivity: { type: "number", label: "Medium Activity (min)" },
    lowActivity: { type: "number", label: "Low Activity (min)" },
    sedentaryTime: { type: "number", label: "Sedentary (min)" },
    restingTime: { type: "number", label: "Resting (min)" },
    targetCalories: { type: "number", label: "Target Calories" },
    meetDailyTargets: { type: "number", label: "Goal Progress" },
  },
  daily_readiness: {
    date: { type: "datetime", label: "Date" },
    score: { type: "number", label: "Readiness Score" },
    temperatureDeviation: { type: "number", label: "Temp Deviation (°C)" },
    temperatureTrend: { type: "number", label: "Temp Trend (°C)" },
    activityBalance: { type: "number", label: "Activity Balance (score)", description: "Oura readiness contributor score, 1–100 (not a raw measurement)" },
    bodyTemperature: { type: "number", label: "Body Temperature (score)", description: "Oura readiness contributor score, 1–100 (not a raw measurement)" },
    hrvBalance: { type: "number", label: "HRV Balance (score)", description: "Oura readiness contributor score, 1–100 (not a raw measurement)" },
    previousDayActivity: { type: "number", label: "Prev Day Activity (score)", description: "Oura readiness contributor score, 1–100 (not a raw measurement)" },
    previousNight: { type: "number", label: "Previous Night (score)", description: "Oura readiness contributor score, 1–100 (not a raw measurement)" },
    recoveryIndex: { type: "number", label: "Recovery Index (score)", description: "Oura readiness contributor score, 1–100 (not a raw measurement)" },
    restingHeartRate: { type: "number", label: "Resting HR (score)", description: "Oura readiness contributor score, 1–100 (not a raw measurement)" },
    sleepBalance: { type: "number", label: "Sleep Balance (score)", description: "Oura readiness contributor score, 1–100 (not a raw measurement)" },
  },
  heart_rate: {
    timestamp: { type: "datetime", label: "Timestamp" },
    bpm: { type: "number", label: "Heart Rate (BPM)" },
    source: { type: "string", label: "Source" },
  },
  sleep: {
    date: { type: "datetime", label: "Date" },
    // "long_sleep" is the main night; "sleep" / "late_nap" / "rest" are
    // shorter periods that share the same day
    sleepType: { type: "string", label: "Sleep Type" },
    bedtimeStart: { type: "datetime", label: "Bedtime" },
    bedtimeEnd: { type: "datetime", label: "Wake Time" },
    sleepPhases: { type: "string", label: "Phases (5-min)" },
    totalSleep: { type: "number", label: "Total Sleep (hrs)" },
    remSleep: { type: "number", label: "REM Sleep (hrs)" },
    deepSleep: { type: "number", label: "Deep Sleep (hrs)" },
    lightSleep: { type: "number", label: "Light Sleep (hrs)" },
    awakeTime: { type: "number", label: "Awake Time (hrs)" },
    efficiency: { type: "number", label: "Efficiency %" },
    latency: { type: "number", label: "Latency (min)" },
    averageHR: { type: "number", label: "Avg Heart Rate" },
    lowestHR: { type: "number", label: "Lowest HR" },
    averageHRV: { type: "number", label: "Avg HRV (ms)" },
    respiratoryRate: { type: "number", label: "Respiratory Rate" },
  },
};

export class OuraConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "oura",
    displayName: "Oura Ring",
    description: "Sleep, activity, readiness, and heart rate data from Oura",
    icon: "activity",
    auth: { kind: "api_key", label: "Oura Personal Access Token", helpUrl: "https://cloud.ouraring.com/personal-access-tokens" },
    configSchema: [
      {
        key: "dataType",
        label: "Data Type",
        type: "select",
        default: "daily_sleep",
        options: [
          { label: "Daily Sleep", value: "daily_sleep" },
          { label: "Sleep Stages", value: "sleep" },
          { label: "Daily Activity", value: "daily_activity" },
          { label: "Daily Readiness", value: "daily_readiness" },
          { label: "Heart Rate", value: "heart_rate" },
        ],
      },
      {
        key: "daysBack",
        label: "Days of History (fallback if dates not set)",
        type: "select",
        default: "30",
        options: [
          { label: "7 days", value: "7" },
          { label: "14 days", value: "14" },
          { label: "30 days", value: "30" },
          { label: "90 days", value: "90" },
        ],
      },
      {
        key: "startDate",
        label: "Start Date (overrides days of history)",
        type: "date",
        default: "",
      },
      {
        key: "endDate",
        label: "End Date (overrides days of history)",
        type: "date",
        default: "",
      },
    ],
    provides: ["oura-sleep", "oura-sleep-stages", "oura-activity", "oura-readiness", "oura-heartrate"],
    outputSchema: SCHEMAS.daily_sleep!,
    defaultRefreshIntervalMs: 1_800_000, // 30 min
    minRefreshIntervalMs: 600_000,
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    const dataType = (options.dataType as string) ?? "daily_sleep";
    const daysBack = parseInt(options.daysBack as string, 10) || 30;
    const rawStart = (options.startDate as string | undefined) ?? "";
    const rawEnd = (options.endDate as string | undefined) ?? "";

    if (!credential.apiKey) {
      return this.error("AUTH_EXPIRED", "Oura Personal Access Token is required", dataType);
    }

    const endpoint = DATA_TYPE_ENDPOINTS[dataType];
    if (!endpoint) {
      return this.error("CONFIG_INVALID", `Unknown data type: ${dataType}`, dataType);
    }

    // If explicit start/end are set (and resolve to valid dates — macros are
    // pre-resolved by resolveConfigMacros before fetch is called), use them.
    // Otherwise fall back to a trailing daysBack window ending today.
    // Bare YYYY-MM-DD values are local dates (parseDateOption), and days are
    // formatted in local time: Oura's `day` is the user's local day, and the
    // old UTC formatting dropped today's score for anyone east of UTC until
    // UTC midnight passed.
    const parsedStart = parseDateOption(rawStart);
    const parsedEnd = parseDateOption(rawEnd);
    const useExplicit = parsedStart != null && parsedEnd != null;

    const isHeartRate = dataType === "heart_rate";
    let startDate: Date;
    let endDate: Date;
    if (useExplicit) {
      startDate = parsedStart!;
      endDate = parsedEnd!;
      if (startDate > endDate) [startDate, endDate] = [endDate, startDate];
    } else {
      const now = new Date();
      // Heart rate is a live timestamp series; daily endpoints end *tomorrow*
      // so today is always inside the (end-exclusive) window.
      endDate = isHeartRate ? now : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack);
    }

    // The heart-rate endpoint rejects windows longer than 30 days (and 90
    // days of 5-minute samples is ~26k rows) — keep the most recent 30.
    const HR_MAX_MS = 30 * 86_400_000;
    if (isHeartRate && endDate.getTime() - startDate.getTime() > HR_MAX_MS) {
      startDate = new Date(endDate.getTime() - HR_MAX_MS);
    }

    // heartrate requires ISO 8601 datetimes (start_datetime/end_datetime);
    // daily_* endpoints use date-only (start_date/end_date).
    const baseParams = new URLSearchParams();
    if (isHeartRate) {
      baseParams.set("start_datetime", startDate.toISOString());
      baseParams.set("end_datetime", endDate.toISOString());
    } else {
      baseParams.set("start_date", localIsoDay(startDate));
      baseParams.set("end_date", localIsoDay(endDate));
    }

    try {
      // Paginate via next_token. Cap total pages to avoid runaway loops on
      // very wide windows (e.g. 90 days of 5-min heart-rate samples).
      const MAX_PAGES = 100;
      const rawData: any[] = [];
      let nextToken: string | null = null;
      let page = 0;

      do {
        const params = new URLSearchParams(baseParams);
        if (nextToken) params.set("next_token", nextToken);
        const url = `https://api.ouraring.com/${endpoint}?${params.toString()}`;
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${credential.apiKey}` },
        });

        if (res.status === 401 || res.status === 403) {
          return this.error("AUTH_EXPIRED", "Invalid or expired access token", dataType);
        }
        if (res.status === 429) {
          return this.error(
            "RATE_LIMITED",
            "Oura is limiting requests — Nova Tab will retry automatically.",
            dataType,
            parseRetryAfter(res),
          );
        }
        if (res.status === 400 || res.status === 422) {
          return this.error(
            "CONFIG_INVALID",
            "Oura rejected the date range — check the start and end dates in Connectors.",
            dataType,
          );
        }
        if (!res.ok) {
          return this.error("API_ERROR", `HTTP ${res.status}: ${res.statusText}`, dataType);
        }

        const json = await res.json();
        const pageData = json.data;
        if (!Array.isArray(pageData)) {
          return this.error("API_ERROR", "Unexpected response format", dataType);
        }
        rawData.push(...pageData);
        nextToken = typeof json.next_token === "string" && json.next_token.length > 0 ? json.next_token : null;
        page += 1;
      } while (nextToken && page < MAX_PAGES);

      const truncated = nextToken !== null;
      const schema = (SCHEMAS[dataType] ?? SCHEMAS.daily_sleep)!;
      const records = rawData.map((entry) => this.mapRecord(dataType, entry));

      // Sort by date ascending
      records.sort((a, b) => {
        const da = (a.date ?? a.timestamp ?? "") as string;
        const db = (b.date ?? b.timestamp ?? "") as string;
        return da.localeCompare(db);
      });

      return {
        success: true,
        data: {
          schemaVersion: 1,
          connectorTypeId: "oura",
          connectorInstanceId: "",
          fields: schema,
          records,
        },
        metadata: { fetchedAt: Date.now(), recordCount: records.length, truncated },
      };
    } catch (e) {
      return this.error("NETWORK_ERROR", e instanceof Error ? e.message : "Network error", dataType);
    }
  }

  private mapRecord(dataType: string, entry: any): Record<string, string | number | boolean | null> {
    const secToHrs = (s: number | null | undefined) => (s != null ? Math.round((s / 3600) * 100) / 100 : null);
    const secToMin = (s: number | null | undefined) => (s != null ? Math.round(s / 60) : null);

    switch (dataType) {
      case "daily_sleep": {
        const c = entry.contributors ?? {};
        return {
          date: entry.day ?? "",
          score: entry.score ?? null,
          totalSleepScore: c.total_sleep ?? null,
          efficiencyScore: c.efficiency ?? null,
          restfulnessScore: c.restfulness ?? null,
          remSleepScore: c.rem_sleep ?? null,
          deepSleepScore: c.deep_sleep ?? null,
          latencyScore: c.latency ?? null,
          timingScore: c.timing ?? null,
        };
      }
      case "daily_activity":
        return {
          date: entry.day ?? "",
          score: entry.score ?? null,
          activeCalories: entry.active_calories ?? null,
          totalCalories: entry.total_calories ?? null,
          steps: entry.steps ?? null,
          equivalentWalkingDistance: entry.equivalent_walking_distance ?? null,
          highActivity: secToMin(entry.high_activity_time),
          mediumActivity: secToMin(entry.medium_activity_time),
          lowActivity: secToMin(entry.low_activity_time),
          sedentaryTime: secToMin(entry.sedentary_time),
          restingTime: secToMin(entry.resting_time),
          targetCalories: entry.target_calories ?? null,
          meetDailyTargets: entry.meet_daily_targets ?? null,
        };
      case "daily_readiness": {
        const c = entry.contributors ?? {};
        return {
          date: entry.day ?? "",
          score: entry.score ?? null,
          temperatureDeviation: entry.temperature_deviation ?? null,
          temperatureTrend: entry.temperature_trend_deviation ?? null,
          activityBalance: c.activity_balance ?? null,
          bodyTemperature: c.body_temperature ?? null,
          hrvBalance: c.hrv_balance ?? null,
          previousDayActivity: c.previous_day_activity ?? null,
          previousNight: c.previous_night ?? null,
          recoveryIndex: c.recovery_index ?? null,
          restingHeartRate: c.resting_heart_rate ?? null,
          sleepBalance: c.sleep_balance ?? null,
        };
      }
      case "heart_rate":
        return {
          timestamp: entry.timestamp ?? "",
          bpm: entry.bpm ?? null,
          source: entry.source ?? "",
        };
      case "sleep":
        return {
          date: entry.day ?? "",
          sleepType: entry.type ?? "",
          bedtimeStart: entry.bedtime_start ?? "",
          bedtimeEnd: entry.bedtime_end ?? "",
          sleepPhases: entry.sleep_phase_5_min ?? "",
          totalSleep: secToHrs(entry.total_sleep_duration),
          remSleep: secToHrs(entry.rem_sleep_duration),
          deepSleep: secToHrs(entry.deep_sleep_duration),
          lightSleep: secToHrs(entry.light_sleep_duration),
          awakeTime: secToHrs(entry.awake_time),
          efficiency: entry.efficiency ?? null,
          latency: secToMin(entry.latency),
          averageHR: entry.average_heart_rate ?? null,
          lowestHR: entry.lowest_heart_rate ?? null,
          averageHRV: entry.average_hrv ?? null,
          respiratoryRate: entry.average_breath ?? null,
        };
      default:
        return { date: entry.day ?? "" };
    }
  }

  private error(
    code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "API_ERROR" | "CONFIG_INVALID",
    message: string,
    dataType: string,
    retryAfterMs?: number,
  ): FetchResult {
    const schema = (SCHEMAS[dataType] ?? SCHEMAS.daily_sleep)!;
    return {
      success: false,
      data: { schemaVersion: 1, connectorTypeId: "oura", connectorInstanceId: "", fields: schema, records: [] },
      error: { code, message, ...(retryAfterMs != null ? { retryAfterMs } : {}) },
      metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
    };
  }
}

export const ouraConnector = new OuraConnector();
