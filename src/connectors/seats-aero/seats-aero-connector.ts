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
    const cabin = ["economy", "premium", "business", "first"].includes(options.cabin as string)
      ? (options.cabin as string)
      : "business";
    const startDate = typeof options.startDate === "string" ? options.startDate.trim() : "";
    const endDate = typeof options.endDate === "string" ? options.endDate.trim() : "";

    if (!origin || !destination) {
      return this.error("CONFIG_INVALID", "Add origin and destination airport codes (e.g. JFK, LHR) in Connectors.");
    }
    for (const d of [startDate, endDate]) {
      if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) {
        return this.error("CONFIG_INVALID", "Enter seats.aero dates as YYYY-MM-DD (e.g. 2026-12-24).");
      }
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
      const rawData: any[] = Array.isArray(json) ? json : json?.data ?? json?.results ?? [];

      // The partner API returns one availability object per route/date/
      // program with per-cabin fields prefixed Y/W/J/F (economy, premium,
      // business, first): JMileageCost, JAvailable, JAirlines, JDirect,
      // JRemainingSeats, JTotalTaxes (minor units of TaxesCurrency). Older
      // / alternate shapes with lowercase fields are still accepted.
      const prefix = ({ economy: "Y", premium: "W", business: "J", first: "F" } as Record<string, string>)[cabin]!;
      const num = (v: unknown): number | null => {
        if (v === null || v === undefined || v === "") return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      };

      const records = rawData
        .filter((entry) => entry && typeof entry === "object")
        .map((entry: any) => {
          const cabinField = (name: string) => entry[`${prefix}${name}`];
          const taxesMinor = num(cabinField("TotalTaxes"));
          return {
            date: String(entry.Date ?? entry.ParsedDate ?? entry.date ?? entry.departure_date ?? "").slice(0, 10),
            origin: entry.Route?.OriginAirport ?? entry.origin_airport ?? entry.origin ?? origin,
            destination: entry.Route?.DestinationAirport ?? entry.destination_airport ?? entry.destination ?? destination,
            cabin: entry.cabin ?? cabin,
            airline: cabinField("Airlines") ?? entry.airline ?? entry.operating_airline ?? "",
            source: entry.Source ?? entry.Route?.Source ?? entry.source ?? entry.program ?? "",
            miles: num(cabinField("MileageCost")) ?? num(entry.mileage_cost ?? entry.miles ?? entry.points),
            taxes: taxesMinor != null ? taxesMinor / 100 : num(entry.tax_cost ?? entry.taxes),
            available: cabinField("Available") ?? entry.available ?? true,
            direct: cabinField("Direct") ?? entry.is_direct ?? entry.direct ?? false,
            remainingSeats: num(cabinField("RemainingSeats") ?? entry.remaining_seats ?? entry.seats),
          };
        })
        // Rows for other cabins that aren't bookable in the chosen one
        .filter((r) => r.available !== false);

      records.sort((a, b) => a.date.localeCompare(b.date));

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
