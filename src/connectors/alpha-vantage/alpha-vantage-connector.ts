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
    // The free tier allows 25 requests/day; a 15-minute default used the
    // whole day's quota in ~6 hours. Daily/weekly/monthly series only change
    // once a day anyway.
    defaultRefreshIntervalMs: 4 * 3_600_000,
    minRefreshIntervalMs: 3_600_000,
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    const symbol = (options.symbol as string)?.trim().toUpperCase();
    const fn = ["TIME_SERIES_DAILY", "TIME_SERIES_WEEKLY", "TIME_SERIES_MONTHLY"].includes(options.function as string)
      ? (options.function as string)
      : "TIME_SERIES_DAILY";
    const outputsize = options.outputsize === "full" ? "full" : "compact";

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
      const url = `https://www.alphavantage.co/query?function=${fn}&symbol=${encodeURIComponent(symbol)}&outputsize=${outputsize}&apikey=${encodeURIComponent(credential.apiKey)}`;
      const res = await fetch(url);
      if (!res.ok) {
        return this.error("API_ERROR", `HTTP ${res.status}: ${res.statusText}`);
      }

      const json = await res.json();

      if (json["Error Message"]) {
        // Almost always an unknown ticker
        return this.error(
          "CONFIG_INVALID",
          `Alpha Vantage doesn't recognize the symbol "${symbol}" — check the ticker.`,
        );
      }
      // Alpha Vantage reports limits and plan restrictions as HTTP 200 with
      // a "Note" (per-minute burst) or "Information" (daily quota, premium-
      // only parameters) key.
      const notice = String(json["Note"] ?? json["Information"] ?? "");
      if (notice) {
        if (/premium/i.test(notice)) {
          return this.error(
            "CONFIG_INVALID",
            outputsize === "full"
              ? "Full history needs an Alpha Vantage premium plan — set History length to Last 100 data points."
              : "That data type needs an Alpha Vantage premium plan — pick another data type.",
          );
        }
        if (/per day|daily|25 requests/i.test(notice) && !/per minute|call frequency/i.test(notice)) {
          return this.error(
            "RATE_LIMITED",
            "Alpha Vantage's free plan allows 25 requests a day — prices will refresh after the limit resets.",
            msUntilNextUtcDay(),
          );
        }
        if (/invalid api key|apikey/i.test(notice) && !/rate|frequency|per minute/i.test(notice)) {
          return this.error("AUTH_EXPIRED", "Alpha Vantage didn't accept the API key — update it in Connectors.");
        }
        return this.error(
          "RATE_LIMITED",
          "Alpha Vantage is limiting requests — Nova Tab will retry in a few minutes.",
          5 * 60_000,
        );
      }

      // Find the time series key (varies by function)
      const tsKey = Object.keys(json).find((k) => k.includes("Time Series"));
      if (!tsKey) {
        return this.error("API_ERROR", "Unexpected response format");
      }

      const timeSeries = json[tsKey] as Record<string, Record<string, string>>;
      // Missing prices become null, not 0 (a $0 close would wreck charts)
      const num = (v: string | undefined) => {
        const n = parseFloat(v ?? "");
        return Number.isFinite(n) ? n : null;
      };
      const records = Object.entries(timeSeries).map(([date, values]) => ({
        date,
        open: num(values["1. open"]),
        high: num(values["2. high"]),
        low: num(values["3. low"]),
        close: num(values["4. close"]),
        volume: num(values["5. volume"]),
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

  private error(
    code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "API_ERROR" | "CONFIG_INVALID",
    message: string,
    retryAfterMs?: number,
  ): FetchResult {
    return {
      success: false,
      data: { schemaVersion: 1, connectorTypeId: "alpha-vantage", connectorInstanceId: "", fields: this.manifest.outputSchema, records: [] },
      error: { code, message, ...(retryAfterMs ? { retryAfterMs } : {}) },
      metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
    };
  }
}

/** Alpha Vantage's daily quota resets at midnight; wait until just after. */
function msUntilNextUtcDay(): number {
  const now = new Date();
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 5);
  return Math.max(60_000, next - now.getTime());
}

export const alphaVantageConnector = new AlphaVantageConnector();
