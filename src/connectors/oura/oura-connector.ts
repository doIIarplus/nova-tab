import { BaseConnector } from "@/connectors/base-connector.js";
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
  daily_sleep: {
    date: { type: "datetime", label: "Date" },
    score: { type: "number", label: "Sleep Score" },
    totalSleep: { type: "number", label: "Total Sleep (hrs)" },
    efficiency: { type: "number", label: "Sleep Efficiency %" },
    remSleep: { type: "number", label: "REM Sleep (hrs)" },
    deepSleep: { type: "number", label: "Deep Sleep (hrs)" },
    lightSleep: { type: "number", label: "Light Sleep (hrs)" },
    awakeTime: { type: "number", label: "Awake Time (hrs)" },
    restfulness: { type: "number", label: "Restfulness" },
    latency: { type: "number", label: "Latency (min)" },
    averageHR: { type: "number", label: "Avg Heart Rate" },
    lowestHR: { type: "number", label: "Lowest Heart Rate" },
    averageHRV: { type: "number", label: "Avg HRV (ms)" },
    respiratoryRate: { type: "number", label: "Respiratory Rate" },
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
    temperatureDeviation: { type: "number", label: "Temp Deviation" },
    temperatureTrend: { type: "number", label: "Temp Trend" },
    activityBalance: { type: "number", label: "Activity Balance" },
    bodyTemperature: { type: "number", label: "Body Temperature" },
    hrvBalance: { type: "number", label: "HRV Balance" },
    previousDayActivity: { type: "number", label: "Prev Day Activity" },
    previousNight: { type: "number", label: "Previous Night" },
    recoveryIndex: { type: "number", label: "Recovery Index" },
    restingHeartRate: { type: "number", label: "Resting HR" },
    sleepBalance: { type: "number", label: "Sleep Balance" },
  },
  heart_rate: {
    timestamp: { type: "datetime", label: "Timestamp" },
    bpm: { type: "number", label: "Heart Rate (BPM)" },
    source: { type: "string", label: "Source" },
  },
  sleep: {
    date: { type: "datetime", label: "Date" },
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
    const parsedStart = rawStart ? new Date(rawStart) : null;
    const parsedEnd = rawEnd ? new Date(rawEnd) : null;
    const useExplicit =
      parsedStart && !isNaN(parsedStart.getTime()) &&
      parsedEnd && !isNaN(parsedEnd.getTime());

    let startDate: Date;
    let endDate: Date;
    if (useExplicit) {
      startDate = parsedStart!;
      endDate = parsedEnd!;
    } else {
      endDate = new Date();
      startDate = new Date();
      startDate.setDate(startDate.getDate() - daysBack);
    }
    const fmtDate = (d: Date) => d.toISOString().slice(0, 10);

    // heartrate requires ISO 8601 datetimes (start_datetime/end_datetime);
    // daily_* endpoints use date-only (start_date/end_date).
    const isHeartRate = dataType === "heart_rate";
    const baseParams = new URLSearchParams();
    if (isHeartRate) {
      baseParams.set("start_datetime", startDate.toISOString());
      baseParams.set("end_datetime", endDate.toISOString());
    } else {
      baseParams.set("start_date", fmtDate(startDate));
      baseParams.set("end_date", fmtDate(endDate));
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
          return this.error("RATE_LIMITED", "Rate limit exceeded", dataType);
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
          totalSleep: secToHrs(entry.contributors?.total_sleep ?? entry.total_sleep_duration),
          efficiency: c.efficiency ?? null,
          remSleep: secToHrs(entry.rem_sleep_duration),
          deepSleep: secToHrs(entry.deep_sleep_duration),
          lightSleep: secToHrs(entry.light_sleep_duration),
          awakeTime: secToHrs(entry.awake_time),
          restfulness: c.restfulness ?? null,
          latency: secToMin(entry.latency),
          averageHR: entry.average_heart_rate ?? null,
          lowestHR: entry.lowest_heart_rate ?? null,
          averageHRV: entry.average_hrv ?? null,
          respiratoryRate: entry.average_breath ?? null,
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
  ): FetchResult {
    const schema = (SCHEMAS[dataType] ?? SCHEMAS.daily_sleep)!;
    return {
      success: false,
      data: { schemaVersion: 1, connectorTypeId: "oura", connectorInstanceId: "", fields: schema, records: [] },
      error: { code, message },
      metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
    };
  }
}

export const ouraConnector = new OuraConnector();
