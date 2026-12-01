import { BaseConnector, intOption } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";

/**
 * Parse a SimpleFIN access URL like https://user:pass@bridge.simplefin.org/simplefin
 * into { baseUrl, authHeader }.
 */
function parseAccessUrl(accessUrl: string): { baseUrl: string; authHeader: string } | null {
  try {
    const url = new URL(accessUrl);
    const user = decodeURIComponent(url.username);
    const pass = decodeURIComponent(url.password);
    // Rebuild URL without credentials
    url.username = "";
    url.password = "";
    const baseUrl = url.href.replace(/\/$/, "");
    const authHeader = "Basic " + btoa(`${user}:${pass}`);
    return { baseUrl, authHeader };
  } catch {
    return null;
  }
}

export class SimplefinConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "simplefin",
    displayName: "SimpleFIN",
    description: "Bank accounts, credit cards, and investments via SimpleFIN Bridge",
    icon: "wallet",
    auth: { kind: "api_key", label: "SimpleFIN Access URL" },
    configSchema: [
      { key: "transactionDays", label: "Transaction Days", type: "number", default: 30 },
    ],
    provides: ["balance", "transaction"],
    outputSchema: {
      recordType: { type: "string", label: "Record Type" },
      accountId: { type: "string", label: "Account ID" },
      accountName: { type: "string", label: "Account Name" },
      institution: { type: "string", label: "Institution" },
      currency: { type: "string", label: "Currency" },
      balance: { type: "currency", label: "Balance", currencyCode: "USD" },
      availableBalance: { type: "currency", label: "Available Balance", currencyCode: "USD" },
      balanceDate: { type: "datetime", label: "Balance Date" },
      transactionId: { type: "string", label: "Transaction ID" },
      transactionDate: { type: "datetime", label: "Transaction Date" },
      description: { type: "string", label: "Description" },
      amount: { type: "currency", label: "Amount", currencyCode: "USD" },
      payee: { type: "string", label: "Payee" },
      pending: { type: "boolean", label: "Pending" },
    },
    defaultRefreshIntervalMs: 3_600_000, // 1 hour
    // SimpleFIN Bridge allows ~24 requests per access token per day; faster
    // refreshes exhaust the quota and lock the connection until tomorrow.
    minRefreshIntervalMs: 3_600_000,
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    const accessUrl = credential.apiKey;
    if (!accessUrl) {
      return {
        success: false,
        data: this.emptyDataset(),
        error: { code: "AUTH_EXPIRED", message: "No SimpleFIN access URL configured" },
        metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
      };
    }

    const parsed = parseAccessUrl(accessUrl);
    if (!parsed) {
      return {
        success: false,
        data: this.emptyDataset(),
        error: { code: "CONFIG_INVALID", message: "Invalid SimpleFIN access URL format" },
        metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
      };
    }

    const transactionDays = intOption(options.transactionDays, 30, 1, 365);

    try {
      // Always request transactions so we get both balances + transactions in one call
      const startDate = Math.floor((Date.now() - transactionDays * 86400000) / 1000);
      const url = `${parsed.baseUrl}/accounts?start-date=${startDate}`;

      const res = await fetch(url, {
        headers: { Authorization: parsed.authHeader },
      });

      if (res.status === 401 || res.status === 403) {
        return {
          success: false,
          data: this.emptyDataset(),
          error: { code: "AUTH_EXPIRED", message: "SimpleFIN access denied — token may be expired" },
          metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
        };
      }

      if (!res.ok) {
        return {
          success: false,
          data: this.emptyDataset(),
          error: { code: "API_ERROR", message: `HTTP ${res.status}: ${res.statusText}` },
          metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
        };
      }

      const data = (await res.json()) as {
        errors?: string[];
        accounts?: any[];
      };

      const accounts = data.accounts ?? [];

      // SimpleFIN reports per-institution problems ("reauthenticate with
      // Chase") in `errors` *alongside* the accounts that did sync. Only fail
      // when nothing came back; otherwise keep the good accounts rather than
      // blanking every balance because one bank needs attention.
      if (data.errors?.length && accounts.length === 0) {
        const quota = data.errors.some((e) => /limit|quota|too many/i.test(e));
        return {
          success: false,
          data: this.emptyDataset(),
          error: {
            code: quota ? "RATE_LIMITED" : "API_ERROR",
            message: `SimpleFIN: ${data.errors.join(" ")}`.slice(0, 200),
            ...(quota ? { retryAfterMs: 6 * 3_600_000 } : {}),
          },
          metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
        };
      }
      if (data.errors?.length) {
        console.warn("[Nova Tab] SimpleFIN partial sync:", data.errors.join(" "));
      }
      const records: any[] = [];

      // One balance record per account
      for (const acc of accounts) {
        records.push({
          recordType: "balance",
          accountId: acc.id ?? "",
          accountName: acc.name ?? "",
          institution: acc.org?.name ?? "",
          currency: acc.currency ?? "USD",
          balance: parseFloat(acc.balance) || 0,
          availableBalance: acc["available-balance"] != null ? parseFloat(acc["available-balance"]) : null,
          balanceDate: acc["balance-date"] ? new Date(acc["balance-date"] * 1000).toISOString() : null,
          transactionId: null,
          transactionDate: null,
          description: null,
          amount: null,
          payee: null,
          pending: null,
        });

        // Transaction records for this account
        for (const tx of acc.transactions ?? []) {
          records.push({
            recordType: "transaction",
            accountId: acc.id ?? "",
            accountName: acc.name ?? "",
            institution: acc.org?.name ?? "",
            currency: acc.currency ?? "USD",
            balance: null,
            availableBalance: null,
            balanceDate: null,
            transactionId: tx.id ?? "",
            transactionDate: tx.posted
              ? new Date(tx.posted * 1000).toISOString()
              : tx.transacted_at
                ? new Date(tx.transacted_at * 1000).toISOString()
                : null,
            description: tx.description ?? tx.payee ?? "",
            amount: parseFloat(tx.amount) || 0,
            payee: tx.payee ?? "",
            pending: tx.pending ?? false,
          });
        }
      }

      return {
        success: true,
        data: {
          schemaVersion: 1,
          connectorTypeId: "simplefin",
          connectorInstanceId: "",
          fields: this.manifest.outputSchema,
          records,
        },
        metadata: { fetchedAt: Date.now(), recordCount: records.length, truncated: false },
      };
    } catch (e) {
      return {
        success: false,
        data: this.emptyDataset(),
        error: {
          code: "NETWORK_ERROR",
          message: e instanceof Error ? e.message : "Network error",
        },
        metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
      };
    }
  }

  private emptyDataset(): NormalizedDataSet {
    return {
      schemaVersion: 1,
      connectorTypeId: "simplefin",
      connectorInstanceId: "",
      fields: this.manifest.outputSchema,
      records: [],
    };
  }
}

export const simplefinConnector = new SimplefinConnector();
