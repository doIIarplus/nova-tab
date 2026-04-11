import { BaseConnector } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";

export class SeatsAeroConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "seats-aero",
    displayName: "Seats.aero",
    description: "Award flight availability search across airline programs",
    icon: "plane",
    auth: { kind: "api_key", label: "Seats.aero API Key", helpUrl: "https://seats.aero/api" },
    configSchema: [
      { key: "origin", label: "Origin Airport (e.g. JFK)", type: "text", required: true },
      { key: "destination", label: "Destination Airport (e.g. LHR)", type: "text", required: true },
      {
        key: "cabin",
        label: "Cabin Class",
        type: "select",
        default: "business",
        options: [
          { label: "Economy", value: "economy" },
          { label: "Premium Economy", value: "premium" },
          { label: "Business", value: "business" },
          { label: "First", value: "first" },
        ],
      },
      { key: "startDate", label: "Start Date (YYYY-MM-DD)", type: "text" },
      { key: "endDate", label: "End Date (YYYY-MM-DD)", type: "text" },
    ],
    provides: ["award-flights"],
    outputSchema: {
      date: { type: "datetime", label: "Date" },
      origin: { type: "string", label: "Origin" },
      destination: { type: "string", label: "Destination" },
      cabin: { type: "string", label: "Cabin" },
      airline: { type: "string", label: "Airline" },
      source: { type: "string", label: "Program" },
      miles: { type: "number", label: "Miles/Points" },
      taxes: { type: "number", label: "Taxes ($)" },
      available: { type: "boolean", label: "Available" },
      direct: { type: "boolean", label: "Direct" },
      remainingSeats: { type: "number", label: "Seats Left" },
    },
    defaultRefreshIntervalMs: 3_600_000, // 1 hour
    minRefreshIntervalMs: 600_000,
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    const origin = ((options.origin as string) ?? "").trim().toUpperCase();
    const destination = ((options.destination as string) ?? "").trim().toUpperCase();
    const cabin = (options.cabin as string) ?? "business";
    const startDate = (options.startDate as string) ?? "";
    const endDate = (options.endDate as string) ?? "";

    if (!origin || !destination) {
      return this.error("CONFIG_INVALID", "Origin and destination airports are required");
    }
    if (!credential.apiKey) {
      return this.error("AUTH_EXPIRED", "API key is required");
    }

    try {
      const url = new URL("https://seats.aero/partnerapi/search");
      url.searchParams.set("origin_airport", origin);
      url.searchParams.set("destination_airport", destination);
      url.searchParams.set("cabin", cabin);
      if (startDate) url.searchParams.set("start_date", startDate);
      if (endDate) url.searchParams.set("end_date", endDate);

      const res = await fetch(url.toString(), {
        headers: {
          "Partner-Authorization": credential.apiKey,
          "Accept": "application/json",
        },
      });

      if (res.status === 401 || res.status === 403) {
        return this.error("AUTH_EXPIRED", "Invalid or expired API key");
      }
      if (res.status === 429) {
        return this.error("RATE_LIMITED", "Rate limit exceeded");
      }
      if (!res.ok) {
        return this.error("API_ERROR", `HTTP ${res.status}: ${res.statusText}`);
      }

      const json = await res.json();
      const rawData = Array.isArray(json) ? json : json.data ?? json.results ?? [];

      const records = rawData.map((entry: any) => ({
        date: entry.date ?? entry.departure_date ?? "",
        origin: entry.origin_airport ?? entry.origin ?? origin,
        destination: entry.destination_airport ?? entry.destination ?? destination,
        cabin: entry.cabin ?? cabin,
        airline: entry.airline ?? entry.operating_airline ?? "",
        source: entry.source ?? entry.program ?? "",
        miles: entry.mileage_cost ?? entry.miles ?? entry.points ?? 0,
        taxes: entry.tax_cost ?? entry.taxes ?? 0,
        available: entry.available ?? true,
        direct: entry.is_direct ?? entry.direct ?? false,
        remainingSeats: entry.remaining_seats ?? entry.seats ?? null,
      }));

      records.sort((a: any, b: any) => (a.date as string).localeCompare(b.date as string));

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
      connectorTypeId: "seats-aero",
      connectorInstanceId: "",
      fields: this.manifest.outputSchema,
      records,
    };
  }

  private error(code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "API_ERROR" | "CONFIG_INVALID", message: string): FetchResult {
    return {
      success: false,
      data: { schemaVersion: 1, connectorTypeId: "seats-aero", connectorInstanceId: "", fields: this.manifest.outputSchema, records: [] },
      error: { code, message },
      metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
    };
  }
}

export const seatsAeroConnector = new SeatsAeroConnector();
