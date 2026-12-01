import { BaseConnector } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";

export class AirNowConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "airnow",
    displayName: "AirNow",
    description: "Air quality index (AQI) data from the EPA",
    icon: "wind",
    auth: { kind: "api_key", label: "AirNow API Key", helpUrl: "https://docs.airnowapi.org/account/request/" },
    configSchema: [
      { key: "latitude", label: "Latitude", type: "text", required: true, default: "40.7128" },
      { key: "longitude", label: "Longitude", type: "text", required: true, default: "-74.0060" },
      { key: "locationName", label: "Location Name (for display)", type: "text", default: "New York" },
      {
        key: "mode",
        label: "Data",
        type: "select",
        default: "current",
        options: [
          { label: "Current observation", value: "current" },
          { label: "Today's forecast", value: "forecast" },
        ],
      },
    ],
    provides: ["air-quality"],
    outputSchema: {
      dateObserved: { type: "datetime", label: "Date Observed" },
      location: { type: "string", label: "Location" },
      reportingArea: { type: "string", label: "Reporting Area" },
      stateCode: { type: "string", label: "State" },
      parameter: { type: "string", label: "Pollutant" },
      aqi: { type: "number", label: "AQI" },
      categoryNumber: { type: "number", label: "Category #" },
      categoryName: { type: "string", label: "Category" },
    },
    defaultRefreshIntervalMs: 1_800_000, // 30 min
    minRefreshIntervalMs: 600_000,
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    const lat = parseFloat(options.latitude as string);
    const lon = parseFloat(options.longitude as string);
    const locationName = (options.locationName as string) || "";
    const mode = options.mode === "forecast" ? "forecast" : "current";

    if (isNaN(lat) || isNaN(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return this.error(
        "CONFIG_INVALID",
        "Enter a latitude between -90 and 90 and a longitude between -180 and 180 in Connectors.",
      );
    }
    if (!credential.apiKey) {
      return this.error("AUTH_EXPIRED", "API key is required");
    }

    try {
      const baseUrl = mode === "forecast"
        ? "https://www.airnowapi.org/aq/forecast/latLong/"
        : "https://www.airnowapi.org/aq/observation/latLong/current/";

      const url = `${baseUrl}?format=application/json&latitude=${lat}&longitude=${lon}&API_KEY=${encodeURIComponent(credential.apiKey)}`;

      const res = await fetch(url);
      if (res.status === 401 || res.status === 403) {
        return this.error("AUTH_EXPIRED", `HTTP ${res.status}: ${res.statusText}`);
      }
      if (res.status === 429) {
        return this.error("RATE_LIMITED", "Rate limit exceeded");
      }
      if (!res.ok) {
        return this.error("API_ERROR", `HTTP ${res.status}: ${res.statusText}`);
      }

      const json = (await res.json()) as any[];

      if (!Array.isArray(json)) {
        return this.error("API_ERROR", "Unexpected response format");
      }

      const records = json.map((entry) => ({
        // AirNow pads dates with a trailing space ("2026-11-30 ")
        dateObserved: String(entry.DateObserved ?? entry.DateForecast ?? "").trim(),
        location: locationName || entry.ReportingArea || "",
        reportingArea: entry.ReportingArea ?? "",
        stateCode: entry.StateCode ?? "",
        parameter: entry.ParameterName ?? "",
        aqi: entry.AQI ?? -1,
        categoryNumber: entry.Category?.Number ?? 0,
        categoryName: entry.Category?.Name ?? "Unknown",
      }));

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
      connectorTypeId: "airnow",
      connectorInstanceId: "",
      fields: this.manifest.outputSchema,
      records,
    };
  }

  private error(code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "API_ERROR" | "CONFIG_INVALID", message: string): FetchResult {
    return {
      success: false,
      data: { schemaVersion: 1, connectorTypeId: "airnow", connectorInstanceId: "", fields: this.manifest.outputSchema, records: [] },
      error: { code, message },
      metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
    };
  }
}

export const airnowConnector = new AirNowConnector();
