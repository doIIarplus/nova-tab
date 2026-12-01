/**
 * Append-only Plaid API cost log stored in chrome.storage.local.
 *
 * Each entry records a single API call with its product, cost, and timestamp.
 * The PlaidConnector writes entries here; the PlaidCostConnector reads them.
 */

const STORAGE_KEY = "plaid-cost-log";

export interface PlaidCostEntry {
  id: string;
  timestamp: number;
  product: string;
  description: string;
  cost: number;
  connectorInstanceId: string;
}

/** Plaid pricing table (USD per call/unit) */
export const PLAID_PRICING: Record<string, { cost: number; unit: string }> = {
  // Balance
  "balance": { cost: 0.10, unit: "per call" },
  // Transactions
  "transactions": { cost: 0.30, unit: "per connected account/month" },
  // Recurring Transactions
  "recurring_transactions": { cost: 0.15, unit: "per connected account/month" },
  // Assets
  "assets_report": { cost: 2.99, unit: "per report" },
  "assets_refresh": { cost: 2.99, unit: "per refresh" },
  "assets_pdf": { cost: 0.99, unit: "per PDF copy" },
  "assets_history": { cost: 0.99, unit: "per additional history request" },
  "assets_audit": { cost: 0.99, unit: "per audit copy" },
  // Enrich
  "enrich": { cost: 0.002, unit: "per transaction" },
  // Income
  "income_bank": { cost: 6.00, unit: "per verification" },
  "income_bank_refresh": { cost: 4.20, unit: "per verification" },
  "income_doc_bank_statements": { cost: 1.00, unit: "per page" },
  "income_doc_fraud": { cost: 1.50, unit: "per document" },
  "income_doc_other": { cost: 3.00, unit: "per document" },
  "income_payroll": { cost: 12.00, unit: "per verification" },
  // Liabilities
  "liabilities": { cost: 0.20, unit: "per connected account/month" },
};

function getStorage() {
  if (typeof chrome !== "undefined" && chrome.storage) return chrome.storage.local;
  return null;
}

/** Serializes read-modify-write cycles: two Plaid instances refreshing at
 *  once (Refresh all) would otherwise both read the old log and the second
 *  write would drop the first one's entry. */
let writeQueue: Promise<unknown> = Promise.resolve();

function monthKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}`;
}

export async function logPlaidCall(
  product: string,
  connectorInstanceId: string,
  count: number = 1,
): Promise<void> {
  const pricing = PLAID_PRICING[product];
  if (!pricing) return;

  const now = Date.now();
  const entry: PlaidCostEntry = {
    id: `plaid-${now}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    product,
    description: `${pricing.unit}`,
    cost: Math.round(pricing.cost * count * 1000) / 1000,
    connectorInstanceId,
  };
  // Subscription-style products ("per connected account/month") are billed
  // once a month, not per refresh. Logging them on every hourly fetch
  // overstated costs ~700x.
  const monthly = /\/month/.test(pricing.unit);

  const append = (log: PlaidCostEntry[]): PlaidCostEntry[] | null => {
    if (
      monthly &&
      log.some(
        (e) =>
          e.product === product &&
          e.connectorInstanceId === connectorInstanceId &&
          monthKey(e.timestamp) === monthKey(now),
      )
    ) {
      return null;
    }
    return [...log, entry];
  };

  const storage = getStorage();
  if (storage) {
    const run = writeQueue.then(async () => {
      const result = (await storage.get(STORAGE_KEY)) as Record<string, PlaidCostEntry[]>;
      const log = Array.isArray(result[STORAGE_KEY]) ? result[STORAGE_KEY]! : [];
      const next = append(log);
      if (next) await storage.set({ [STORAGE_KEY]: next });
    });
    writeQueue = run.catch(() => undefined);
    await run;
  } else {
    const raw = localStorage.getItem(STORAGE_KEY);
    const log: PlaidCostEntry[] = raw ? JSON.parse(raw) : [];
    const next = append(log);
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
}

export async function getPlaidCostLog(): Promise<PlaidCostEntry[]> {
  const storage = getStorage();
  if (storage) {
    const result = await storage.get(STORAGE_KEY) as Record<string, PlaidCostEntry[]>;
    return result[STORAGE_KEY] ?? [];
  }
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw ? JSON.parse(raw) : [];
}

export async function clearPlaidCostLog(): Promise<void> {
  const storage = getStorage();
  if (storage) {
    await storage.remove(STORAGE_KEY);
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}
