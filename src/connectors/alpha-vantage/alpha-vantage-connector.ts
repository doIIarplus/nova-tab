import { BaseConnector } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";

export class AlphaVantageConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "alpha-vantage",
    displayName: "Alpha Vantage",
    description: "Stock price history and market data",
    icon: "trending-up",
    auth: { kind: "api_key", label: "Alpha Vantage API Key", helpUrl: "https://www.alphavantage.co/support/#api-key" },
    configSchema: [
      {
        key: "function",
        label: "Data Type",
        type: "select",
        default: "TIME_SERIES_DAILY",
        options: [
          { label: "Daily", value: "TIME_SERIES_DAILY" },
          { label: "Weekly", value: "TIME_SERIES_WEEKLY" },
          { label: "Monthly", value: "TIME_SERIES_MONTHLY" },
        ],
      },
      {
        key: "outputsize",
        label: "History Length",
        type: "select",
        default: "compact",
        options: [
          { label: "Last 100 data points", value: "compact" },
          { label: "Full history (20+ years)", value: "full" },
        ],
      },
    ],
    provides: ["stock-prices"],
    outputSchema: {
      date: { type: "datetime", label: "Date" },
      open: { type: "number", label: "Open" },
      high: { type: "number", label: "High" },
      low: { type: "number", label: "Low" },
      close: { type: "number", label: "Close" },
      volume: { type: "number", label: "Volume" },
      symbol: { type: "string", label: "Symbol" },
    },
    defaultRefreshIntervalMs: 900_000, // 15 min
    minRefreshIntervalMs: 300_000,
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    const symbol = (options.symbol as string)?.trim().toUpperCase();
    const fn = (options.function as string) ?? "TIME_SERIES_DAILY";
    const outputsize = (options.outputsize as string) ?? "compact";

    // Symbol is now optional — configured at widget level.
    // If no symbol, return an empty dataset (no error).
    if (!symbol) {
      return {
        success: true,
        data: this.dataset([]),
        metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
      };
    }
    if (!credential.apiKey) {
      return this.error("AUTH_EXPIRED", "API key is required");
    }

    try {
      const url = `https://www.alphavantage.co/query?function=${fn}&symbol=${encodeURIComponent(symbol)}&outputsize=${outputsize}&apikey=${credential.apiKey}`;
      const res = await fetch(url);
      if (!res.ok) {
        return this.error("API_ERROR", `HTTP ${res.status}: ${res.statusText}`);
      }

      const json = await res.json();

      if (json["Error Message"]) {
        return this.error("API_ERROR", json["Error Message"]);
      }
      if (json["Note"]) {
        return this.error("RATE_LIMITED", json["Note"]);
      }
      // Newer Alpha Vantage responses report daily-quota exhaustion under
      // an "Information" key (HTTP 200) instead of "Note".
      if (json["Information"]) {
        return this.error("RATE_LIMITED", json["Information"]);
      }

      // Find the time series key (varies by function)
      const tsKey = Object.keys(json).find((k) => k.includes("Time Series"));
      if (!tsKey) {
        return this.error("API_ERROR", "Unexpected response format");
      }

      const timeSeries = json[tsKey] as Record<string, Record<string, string>>;
      const records = Object.entries(timeSeries).map(([date, values]) => ({
        date,
        open: parseFloat(values["1. open"] ?? "0") || 0,
        high: parseFloat(values["2. high"] ?? "0") || 0,
        low: parseFloat(values["3. low"] ?? "0") || 0,
        close: parseFloat(values["4. close"] ?? "0") || 0,
        volume: parseInt(values["5. volume"] ?? "0", 10) || 0,
        symbol,
      }));

      // Sort ascending by date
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
      connectorTypeId: "alpha-vantage",
      connectorInstanceId: "",
      fields: this.manifest.outputSchema,
      records,
    };
  }

  private error(code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "API_ERROR" | "CONFIG_INVALID", message: string): FetchResult {
    return {
      success: false,
      data: { schemaVersion: 1, connectorTypeId: "alpha-vantage", connectorInstanceId: "", fields: this.manifest.outputSchema, records: [] },
      error: { code, message },
      metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
    };
  }
}

export const alphaVantageConnector = new AlphaVantageConnector();
