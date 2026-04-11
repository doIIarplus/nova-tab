import { BaseConnector } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";

export class FrankfurterConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "frankfurter",
    displayName: "Frankfurter",
    description: "Currency exchange rates (ECB data, 30+ currencies)",
    icon: "coins",
    auth: { kind: "none" },
    configSchema: [
      { key: "base", label: "Base Currency (e.g. USD)", type: "text", required: true, default: "USD" },
      { key: "targets", label: "Target Currencies (comma-separated, e.g. EUR,GBP,JPY)", type: "text", required: true, default: "EUR,GBP,JPY" },
      {
        key: "mode",
        label: "Mode",
        type: "select",
        default: "history",
        options: [
          { label: "Latest rates", value: "latest" },
          { label: "Last 30 days", value: "history" },
          { label: "Last 90 days", value: "history-90" },
          { label: "Last 365 days", value: "history-365" },
        ],
      },
    ],
    provides: ["exchange-rates"],
    outputSchema: {
      date: { type: "datetime", label: "Date" },
      base: { type: "string", label: "Base Currency" },
      target: { type: "string", label: "Target Currency" },
      rate: { type: "number", label: "Exchange Rate" },
    },
    defaultRefreshIntervalMs: 3_600_000, // 1 hour
    minRefreshIntervalMs: 600_000,
  };

  async fetch(
    options: Record<string, unknown>,
    _credential: StoredCredential,
  ): Promise<FetchResult> {
    const base = ((options.base as string) ?? "USD").trim().toUpperCase();
    const targets = ((options.targets as string) ?? "EUR")
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
      .join(",");
    const mode = (options.mode as string) ?? "history";

    if (!base || !targets) {
      return this.error("CONFIG_INVALID", "Base and target currencies are required");
    }

    try {
      let url: string;
      if (mode === "latest") {
        url = `https://api.frankfurter.app/latest?from=${base}&to=${targets}`;
      } else {
        const days = mode === "history-365" ? 365 : mode === "history-90" ? 90 : 30;
        const end = new Date();
        const start = new Date();
        start.setDate(start.getDate() - days);
        const fmt = (d: Date) => d.toISOString().slice(0, 10);
        url = `https://api.frankfurter.app/${fmt(start)}..${fmt(end)}?from=${base}&to=${targets}`;
      }

      const res = await fetch(url);
      if (!res.ok) {
        return this.error("API_ERROR", `HTTP ${res.status}: ${res.statusText}`);
      }

      const json = await res.json();
      const records: Record<string, string | number | boolean | null>[] = [];

      if (mode === "latest") {
        // { base, date, rates: { EUR: 0.92, ... } }
        const rates = json.rates as Record<string, number>;
        for (const [target, rate] of Object.entries(rates)) {
          records.push({ date: json.date, base, target, rate });
        }
      } else {
        // { base, start_date, end_date, rates: { "2024-01-01": { EUR: 0.92, ... }, ... } }
        const ratesByDate = json.rates as Record<string, Record<string, number>>;
        for (const [date, rates] of Object.entries(ratesByDate)) {
          for (const [target, rate] of Object.entries(rates)) {
            records.push({ date, base, target, rate });
          }
        }
      }

      records.sort((a, b) => (a.date as string).localeCompare(b.date as string));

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
      connectorTypeId: "frankfurter",
      connectorInstanceId: "",
      fields: this.manifest.outputSchema,
      records,
    };
  }

  private error(code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "API_ERROR" | "CONFIG_INVALID", message: string): FetchResult {
    return {
      success: false,
      data: { schemaVersion: 1, connectorTypeId: "frankfurter", connectorInstanceId: "", fields: this.manifest.outputSchema, records: [] },
      error: { code, message },
      metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
    };
  }
}

export const frankfurterConnector = new FrankfurterConnector();
