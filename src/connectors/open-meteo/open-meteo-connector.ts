import { BaseConnector } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";

/** WMO weather interpretation codes → description */
const WMO_CODES: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Foggy",
  48: "Rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  56: "Light freezing drizzle",
  57: "Dense freezing drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  66: "Light freezing rain",
  67: "Heavy freezing rain",
  71: "Slight snow",
  73: "Moderate snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Slight showers",
  81: "Moderate showers",
  82: "Violent showers",
  85: "Slight snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with slight hail",
  99: "Thunderstorm with heavy hail",
};

export class OpenMeteoConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "open-meteo",
    displayName: "Open-Meteo",
    description: "Weather forecast and current conditions (free, no API key)",
    icon: "cloud-sun",
    auth: { kind: "none" },
    configSchema: [
      { key: "latitude", label: "Latitude", type: "text", required: true, default: "40.7128" },
      { key: "longitude", label: "Longitude", type: "text", required: true, default: "-74.0060" },
      { key: "locationName", label: "Location Name (for display)", type: "text", default: "New York" },
      {
        key: "units",
        label: "Temperature Unit",
        type: "select",
        default: "fahrenheit",
        options: [
          { label: "Fahrenheit", value: "fahrenheit" },
          { label: "Celsius", value: "celsius" },
        ],
      },
      {
        key: "forecastDays",
        label: "Forecast Days",
        type: "select",
        default: "7",
        options: [
          { label: "3 days", value: "3" },
          { label: "7 days", value: "7" },
          { label: "14 days", value: "14" },
        ],
      },
    ],
    provides: ["weather"],
    outputSchema: {
      date: { type: "datetime", label: "Date" },
      location: { type: "string", label: "Location" },
      tempMax: { type: "number", label: "High Temp" },
      tempMin: { type: "number", label: "Low Temp" },
      tempCurrent: { type: "number", label: "Current Temp" },
      feelsLike: { type: "number", label: "Feels Like" },
      humidity: { type: "number", label: "Humidity %" },
      precipitation: { type: "number", label: "Precipitation (mm)" },
      precipProbability: { type: "number", label: "Precip Probability %" },
      windSpeed: { type: "number", label: "Wind Speed" },
      windDirection: { type: "number", label: "Wind Direction (°)" },
      currentWindSpeed: { type: "number", label: "Current Wind Speed" },
      currentWindDirection: { type: "number", label: "Current Wind Direction (°)" },
      windUnit: { type: "string", label: "Wind Unit" },
      uvIndex: { type: "number", label: "UV Index" },
      weatherCode: { type: "number", label: "Weather Code" },
      weatherDescription: { type: "string", label: "Conditions" },
      sunrise: { type: "datetime", label: "Sunrise" },
      sunset: { type: "datetime", label: "Sunset" },
      isDay: { type: "boolean", label: "Is Daytime" },
      tempUnit: { type: "string", label: "Temp Unit" },
    },
    defaultRefreshIntervalMs: 1_800_000, // 30 min
    minRefreshIntervalMs: 600_000,
  };

  async fetch(
    options: Record<string, unknown>,
    _credential: StoredCredential,
  ): Promise<FetchResult> {
    const lat = parseFloat(options.latitude as string);
    const lon = parseFloat(options.longitude as string);
    const locationName = (options.locationName as string) || "Unknown";
    const units = (options.units as string) ?? "fahrenheit";
    const forecastDays = parseInt(options.forecastDays as string, 10) || 7;

    if (isNaN(lat) || isNaN(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return this.error(
        "CONFIG_INVALID",
        "Enter a latitude between -90 and 90 and a longitude between -180 and 180 in Connectors.",
      );
    }

    try {
      const tempUnit = units === "fahrenheit" ? "fahrenheit" : "celsius";
      const windUnit = units === "fahrenheit" ? "mph" : "kmh";

      const url = new URL("https://api.open-meteo.com/v1/forecast");
      url.searchParams.set("latitude", lat.toString());
      url.searchParams.set("longitude", lon.toString());
      url.searchParams.set("current", "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m");
      url.searchParams.set("daily", "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_direction_10m_dominant");
      url.searchParams.set("temperature_unit", tempUnit);
      url.searchParams.set("wind_speed_unit", windUnit);
      url.searchParams.set("forecast_days", forecastDays.toString());
      url.searchParams.set("timezone", "auto");

      const res = await fetch(url.toString());
      if (!res.ok) {
        // Open-Meteo explains bad requests in { error: true, reason }
        const body = (await res.json().catch(() => null)) as { reason?: string } | null;
        if (res.status === 429) return this.error("RATE_LIMITED", "Rate limit exceeded");
        if (res.status === 400 && body?.reason) {
          return this.error("CONFIG_INVALID", `Open-Meteo couldn't use these settings: ${body.reason}`);
        }
        return this.error("API_ERROR", `HTTP ${res.status}: ${res.statusText}`);
      }

      const json = await res.json();
      const current = json.current ?? {};
      const daily = json.daily;
      if (!daily || !Array.isArray(daily.time)) {
        return this.error("API_ERROR", "Unexpected response format");
      }
      const at = (key: string, i: number): number | null => {
        const v = daily[key]?.[i];
        return typeof v === "number" ? v : null;
      };

      const records: Record<string, string | number | boolean | null>[] = [];
      const tempUnitMarker = tempUnit === "fahrenheit" ? "F" : "C";

      const num = (v: unknown): number | null => (typeof v === "number" ? v : null);
      for (let i = 0; i < daily.time.length; i++) {
        const isToday = i === 0;
        const code = at("weather_code", i) ?? 0;
        records.push({
          date: daily.time[i],
          location: locationName,
          tempMax: at("temperature_2m_max", i),
          tempMin: at("temperature_2m_min", i),
          tempCurrent: isToday ? num(current.temperature_2m) : null,
          feelsLike: isToday ? num(current.apparent_temperature) : null,
          humidity: isToday ? num(current.relative_humidity_2m) : null,
          precipitation: at("precipitation_sum", i),
          precipProbability: at("precipitation_probability_max", i),
          // Daily maximum / dominant direction
          windSpeed: at("wind_speed_10m_max", i),
          windDirection: at("wind_direction_10m_dominant", i),
          // Right-now wind for the today row (already fetched in `current`)
          currentWindSpeed: isToday ? num(current.wind_speed_10m) : null,
          currentWindDirection: isToday ? num(current.wind_direction_10m) : null,
          windUnit: windUnit === "kmh" ? "km/h" : "mph",
          uvIndex: at("uv_index_max", i),
          weatherCode: code,
          weatherDescription: WMO_CODES[code] ?? "Unknown",
          sunrise: daily.sunrise?.[i] ?? null,
          sunset: daily.sunset?.[i] ?? null,
          isDay: isToday && current.is_day != null ? !!current.is_day : null,
          tempUnit: tempUnitMarker,
        });
      }

      return {
        success: true,
        data: this.dataset(records),
        metadata: { fetchedAt: Date.now(), recordCount: records.length, truncated: false },
      };
    } catch (e) {
      return this.error("NETWORK_ERROR", e instanceof Error ? e.message : "Network error");
    }
  }

  private dataset(records: Record<string, string | number | boolean | null>[]): NormalizedDataSet {
    return {
      schemaVersion: 1,
      connectorTypeId: "open-meteo",
      connectorInstanceId: "",
      fields: this.manifest.outputSchema,
      records,
    };
  }

  private error(code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "API_ERROR" | "CONFIG_INVALID", message: string): FetchResult {
    return {
      success: false,
      data: { schemaVersion: 1, connectorTypeId: "open-meteo", connectorInstanceId: "", fields: this.manifest.outputSchema, records: [] },
      error: { code, message },
      metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
    };
  }
}

export const openMeteoConnector = new OpenMeteoConnector();
