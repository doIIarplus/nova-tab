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
    const base = (typeof options.base === "string" && options.base.trim() ? options.base : "USD")
      .trim()
      .toUpperCase();
    // The API rejects the whole request if the base currency is also listed
    // as a target, or if a code is malformed.
    const targetList = (typeof options.targets === "string" && options.targets.trim() ? options.targets : "EUR")
      .split(/[,\s]+/)
      .map((s) => s.trim().toUpperCase())
      .filter((c) => /^[A-Z]{3}$/.test(c) && c !== base);
    const targets = [...new Set(targetList)].join(",");
    const mode = (options.mode as string) ?? "history";

    if (!/^[A-Z]{3}$/.test(base) || !targets) {
      return this.error(
        "CONFIG_INVALID",
        "Enter a 3-letter base currency and at least one different target currency (e.g. USD → EUR, GBP).",
      );
    }

    try {
      let url: string;
      if (mode === "latest") {
        url = `https://api.frankfurter.app/latest?from=${encodeURIComponent(base)}&to=${encodeURIComponent(targets)}`;
      } else {
        const days = mode === "history-365" ? 365 : mode === "history-90" ? 90 : 30;
        const end = new Date();
        const start = new Date();
        start.setDate(start.getDate() - days);
        const fmt = (d: Date) => d.toISOString().slice(0, 10);
        url = `https://api.frankfurter.app/${fmt(start)}..${fmt(end)}?from=${encodeURIComponent(base)}&to=${encodeURIComponent(targets)}`;
      }

      const res = await fetch(url);
      if (!res.ok) {
        if (res.status === 404 || res.status === 422) {
          return this.error(
            "CONFIG_INVALID",
            "Frankfurter doesn't support one of these currencies — check the currency codes.",
          );
        }
        return this.error("API_ERROR", `HTTP ${res.status}: ${res.statusText}`);
      }

      const json = await res.json();
      if (!json || typeof json.rates !== "object" || json.rates === null) {
        return this.error("API_ERROR", "Unexpected response format");
      }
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
