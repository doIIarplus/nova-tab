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

export async function logPlaidCall(
  product: string,
  connectorInstanceId: string,
  count: number = 1,
): Promise<void> {
  const pricing = PLAID_PRICING[product];
  if (!pricing) return;

  const entry: PlaidCostEntry = {
    id: `plaid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    product,
    description: `${pricing.unit}`,
    cost: pricing.cost * count,
    connectorInstanceId,
  };

  const storage = getStorage();
  if (storage) {
    const result = await storage.get(STORAGE_KEY) as Record<string, PlaidCostEntry[]>;
    const log: PlaidCostEntry[] = result[STORAGE_KEY] ?? [];
    log.push(entry);
    await storage.set({ [STORAGE_KEY]: log });
  } else {
    const raw = localStorage.getItem(STORAGE_KEY);
    const log: PlaidCostEntry[] = raw ? JSON.parse(raw) : [];
    log.push(entry);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(log));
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
