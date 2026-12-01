import { BaseConnector } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";
import { getPlaidCostLog, PLAID_PRICING } from "./plaid-cost-log.js";

/**
 * A read-only connector that exposes the Plaid API cost log as a data source.
 * No auth needed — it reads from the local cost log written by PlaidConnector.
 */
export class PlaidCostConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "plaid-costs",
    displayName: "Plaid API Costs",
    description: "Track Plaid API usage and costs over time",
    icon: "receipt",
    auth: { kind: "none" },
    configSchema: [
      {
        key: "groupBy",
        label: "Group By",
        type: "select",
        default: "none",
        options: [
          { label: "Individual calls", value: "none" },
          { label: "Daily totals", value: "day" },
          { label: "Weekly totals", value: "week" },
          { label: "Monthly totals", value: "month" },
        ],
      },
    ],
    provides: ["plaid-cost"],
    outputSchema: {
      id: { type: "string", label: "Entry ID" },
      timestamp: { type: "datetime", label: "Timestamp" },
      product: { type: "string", label: "Product" },
      description: { type: "string", label: "Description" },
      cost: { type: "currency", label: "Cost", currencyCode: "USD" },
      callCount: { type: "number", label: "Call Count" },
      cumulativeCost: { type: "currency", label: "Cumulative Cost", currencyCode: "USD" },
      connectorInstanceId: { type: "string", label: "Source Connector" },
    },
    defaultRefreshIntervalMs: 300_000, // 5 min
    minRefreshIntervalMs: 60_000,
  };

  async fetch(
    options: Record<string, unknown>,
    _credential: StoredCredential,
  ): Promise<FetchResult> {
    const groupBy = (options.groupBy as string) ?? "none";
    const log = await getPlaidCostLog();

    if (log.length === 0) {
      return {
        success: true,
        data: this.emptyDataset(),
        metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
      };
    }

    let records: Record<string, unknown>[];

    if (groupBy === "none") {
      // Individual entries with running cumulative cost
      let cumulative = 0;
      records = [...log]
        .sort((a, b) => a.timestamp - b.timestamp)
        .map((entry) => {
          cumulative += entry.cost;
          return {
            id: entry.id,
            timestamp: new Date(entry.timestamp).toISOString(),
            product: entry.product,
            description: `${entry.product} — ${PLAID_PRICING[entry.product]?.unit ?? "call"}`,
            cost: entry.cost,
            callCount: 1,
            cumulativeCost: Math.round(cumulative * 100) / 100,
            connectorInstanceId: entry.connectorInstanceId,
          };
        });
    } else {
      // Group by time period
      const buckets = new Map<string, { cost: number; count: number; products: Set<string> }>();

      for (const entry of log) {
        const d = new Date(entry.timestamp);
        let key: string;
        // Local calendar days (toISOString used UTC, splitting evening
        // calls into "tomorrow" and disagreeing with the local month keys).
        if (groupBy === "day") {
          key = localDay(d);
        } else if (groupBy === "week") {
          const weekStart = new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay());
          key = `Week of ${localDay(weekStart)}`;
        } else {
          key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        }

        const bucket = buckets.get(key) ?? { cost: 0, count: 0, products: new Set() };
        bucket.cost += entry.cost;
        bucket.count += 1;
        bucket.products.add(entry.product);
        buckets.set(key, bucket);
      }

      let cumulative = 0;
      records = [...buckets.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([period, bucket]) => {
          cumulative += bucket.cost;
          return {
            id: period,
            timestamp: localDayStart(
              period.startsWith("Week of")
                ? period.replace("Week of ", "")
                : period.length === 7
                  ? `${period}-01`
                  : period,
            ),
            product: [...bucket.products].join(", "),
            description: `${bucket.count} API call${bucket.count !== 1 ? "s" : ""} in ${period}`,
            cost: Math.round(bucket.cost * 100) / 100,
            callCount: bucket.count,
            cumulativeCost: Math.round(cumulative * 100) / 100,
            connectorInstanceId: "",
          };
        });
    }

    return {
      success: true,
      data: {
        schemaVersion: 1,
        connectorTypeId: "plaid-costs",
        connectorInstanceId: "",
        fields: this.manifest.outputSchema,
        records: records as any[],
      },
      metadata: {
        fetchedAt: Date.now(),
        recordCount: records.length,
        truncated: false,
      },
    };
  }

  override async validateConfig(): Promise<{ valid: boolean; error?: string }> {
    return { valid: true };
  }

  private emptyDataset(): NormalizedDataSet {
    return {
      schemaVersion: 1,
      connectorTypeId: "plaid-costs",
      connectorInstanceId: "",
      fields: this.manifest.outputSchema,
      records: [],
    };
  }
}

export const plaidCostConnector = new PlaidCostConnector();

function localDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** ISO timestamp of local midnight for a `YYYY-MM-DD` key. */
function localDayStart(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).toISOString();
}
