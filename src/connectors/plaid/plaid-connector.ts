import { BaseConnector, intOption } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";
import { logPlaidCall } from "./plaid-cost-log.js";

export class PlaidConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "plaid",
    displayName: "Plaid (Banking)",
    description: "Account balances and transactions from connected banks",
    icon: "landmark",
    auth: { kind: "api_key", label: "Plaid Access Token" },
    configSchema: [
      {
        key: "dataType",
        label: "Data Type",
        type: "select",
        default: "balances",
        options: [
          { label: "Balances", value: "balances" },
          { label: "Transactions", value: "transactions" },
        ],
      },
      { key: "proxyUrl", label: "Proxy Server URL", type: "url", required: true },
      { key: "transactionDays", label: "Transaction Days", type: "number", default: 30 },
    ],
    provides: ["balance", "transaction"],
    outputSchema: {
      accountId: { type: "string", label: "Account ID" },
      accountName: { type: "string", label: "Account Name" },
      accountType: { type: "string", label: "Type" },
      accountSubtype: { type: "string", label: "Subtype" },
      balanceCurrent: { type: "currency", label: "Current Balance", currencyCode: "USD" },
      balanceAvailable: { type: "currency", label: "Available Balance", currencyCode: "USD" },
      balanceLimit: { type: "currency", label: "Credit Limit", currencyCode: "USD" },
      mask: { type: "string", label: "Account Mask" },
      transactionId: { type: "string", label: "Transaction ID" },
      transactionName: { type: "string", label: "Description" },
      amount: { type: "currency", label: "Amount", currencyCode: "USD" },
      date: { type: "datetime", label: "Date" },
      category: { type: "string", label: "Category" },
      pending: { type: "boolean", label: "Pending" },
    },
    defaultRefreshIntervalMs: 3_600_000,
    minRefreshIntervalMs: 1_800_000,
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    const dataType = options.dataType === "transactions" ? "transactions" : "balances";
    const proxyUrlRaw = typeof options.proxyUrl === "string" ? options.proxyUrl.trim() : "";
    const transactionDays = intOption(options.transactionDays, 30, 1, 730);

    const configError = (message: string): FetchResult => ({
      success: false,
      data: this.emptyDataset(),
      error: { code: "CONFIG_INVALID", message },
      metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
    });

    if (!proxyUrlRaw) {
      return configError("Add your Plaid proxy server URL in Connectors.");
    }
    // The Plaid access token is posted to this URL — never over plain HTTP
    // to anything but this machine.
    let proxyUrl: string;
    try {
      const u = new URL(proxyUrlRaw);
      if (u.protocol !== "https:" && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname)) {
        return configError("The Plaid proxy URL must use https:// (plain http is only allowed for localhost).");
      }
      proxyUrl = u.href.replace(/\/+$/, "");
    } catch {
      return configError("The Plaid proxy URL isn't a valid web address — check it in Connectors.");
    }
    if (!credential.apiKey) {
      return {
        success: false,
        data: this.emptyDataset(),
        error: { code: "AUTH_EXPIRED", message: "Plaid access token is required" },
        metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
      };
    }

    try {
      const endpoint = dataType === "balances"
        ? `${proxyUrl}/api/plaid/balances`
        : `${proxyUrl}/api/plaid/transactions`;

      const body: Record<string, unknown> = {
        accessToken: credential.apiKey,
      };

      if (dataType === "transactions") {
        const fmt = (d: Date) =>
          `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const now = new Date();
        const endDate = fmt(now);
        const startDate = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - transactionDays));
        body.startDate = startDate;
        body.endDate = endDate;
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        // Plaid's ITEM_LOGIN_REQUIRED (bank password changed / MFA) usually
        // comes back through the proxy as 400 with that error code.
        const body = await res.text().catch(() => "");
        const loginRequired = /ITEM_LOGIN_REQUIRED|INVALID_ACCESS_TOKEN/i.test(body);
        return {
          success: false,
          data: this.emptyDataset(),
          error: {
            code: loginRequired || res.status === 401 ? "AUTH_EXPIRED" : res.status === 429 ? "RATE_LIMITED" : "API_ERROR",
            message: loginRequired
              ? "Your bank needs you to sign in again — reconnect it through Plaid Link in Connectors."
              : `Proxy error: HTTP ${res.status} ${res.statusText}`,
          },
          metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
        };
      }

      const data = await res.json() as any;

      if (dataType === "balances") {
        const records = (data.accounts ?? []).map((acc: any) => ({
          accountId: acc.account_id ?? "",
          accountName: acc.name ?? "",
          accountType: acc.type ?? "",
          accountSubtype: acc.subtype ?? "",
          balanceCurrent: acc.balances?.current ?? 0,
          balanceAvailable: acc.balances?.available ?? null,
          balanceLimit: acc.balances?.limit ?? null,
          mask: acc.mask ?? "",
          transactionId: null,
          transactionName: null,
          amount: null,
          date: null,
          category: null,
          pending: null,
        }));

        // Log balance API call cost
        logPlaidCall("balance", credential.connectorInstanceId ?? "").catch(() => {});

        return {
          success: true,
          data: {
            schemaVersion: 1,
            connectorTypeId: "plaid",
            connectorInstanceId: "",
            fields: this.manifest.outputSchema,
            records,
          },
          metadata: { fetchedAt: Date.now(), recordCount: records.length, truncated: false },
        };
      } else {
        const records = (data.transactions ?? []).map((tx: any) => ({
          accountId: tx.account_id ?? "",
          accountName: "",
          accountType: "",
          accountSubtype: "",
          balanceCurrent: null,
          balanceAvailable: null,
          balanceLimit: null,
          mask: "",
          transactionId: tx.transaction_id ?? "",
          transactionName: tx.name ?? "",
          amount: tx.amount ?? 0,
          date: tx.date ?? "",
          category: (tx.category ?? []).join(", "),
          pending: tx.pending ?? false,
        }));

        // Transactions are billed per connected account per month, not per
        // call — log once per account per month (logPlaidCall dedupes).
        const accountCount = new Set((data.transactions ?? []).map((tx: any) => tx.account_id)).size;
        logPlaidCall("transactions", credential.connectorInstanceId ?? "", Math.max(1, accountCount)).catch(() => {});

        return {
          success: true,
          data: {
            schemaVersion: 1,
            connectorTypeId: "plaid",
            connectorInstanceId: "",
            fields: this.manifest.outputSchema,
            records,
          },
          metadata: { fetchedAt: Date.now(), recordCount: records.length, truncated: false },
        };
      }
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
      connectorTypeId: "plaid",
      connectorInstanceId: "",
      fields: this.manifest.outputSchema,
      records: [],
    };
  }
}

export const plaidConnector = new PlaidConnector();
