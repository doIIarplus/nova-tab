import { useState, useMemo, useRef } from "react";
import {
  ChevronDown, ChevronRight, GripVertical,
  Landmark, CreditCard, BarChart3, Wallet, HelpCircle, Package,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import type { NormalizedRecord } from "@/core/types/common.js";
import { EmptyState } from "./EmptyState.js";
import { formatCurrency, toFiniteNumber } from "./display-format.js";

// ─── Account classification ────────────────────────────────

type AccountCategory = "depository" | "credit" | "investment" | "asset" | "loan" | "other";

const CATEGORY_ORDER: AccountCategory[] = ["depository", "investment", "asset", "credit", "loan", "other"];

interface AccountInfo {
  id: string;
  name: string;
  institution: string;
  category: AccountCategory;
  subtype: string;
  balance: number;
  available: number | null;
  limit: number | null;
  currency: string;
  mask: string | null;
  lastUpdated: string | null;
}

// Semantic tokens: cash/assets read as positive, debt as danger/warning.
const CATEGORY_META: Record<AccountCategory, {
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  color: string;
  textColor: string;
  bgColor: string;
}> = {
  depository: { label: "Cash", icon: Landmark, color: "text-success-default", textColor: "text-success-default", bgColor: "bg-success-muted" },
  credit:     { label: "Credit", icon: CreditCard, color: "text-danger-default", textColor: "text-danger-default", bgColor: "bg-danger-muted" },
  investment: { label: "Investments", icon: BarChart3, color: "text-info-default", textColor: "text-info-default", bgColor: "bg-info-muted" },
  asset:      { label: "Assets", icon: Package, color: "text-accent-400", textColor: "text-accent-400", bgColor: "bg-accent-500/15" },
  loan:       { label: "Loans", icon: Wallet, color: "text-warning-default", textColor: "text-warning-default", bgColor: "bg-warning-muted" },
  other:      { label: "Other", icon: HelpCircle, color: "text-surface-400", textColor: "text-surface-400", bgColor: "bg-surface-500/10" },
};

function classifyAccount(row: NormalizedRecord): AccountCategory {
  const type = String(row.accountType || row.accountSubtype || "").toLowerCase();
  const name = String(row.accountName || "").toLowerCase();

  if (type.includes("credit")) return "credit";
  if (type.includes("invest") || type.includes("brokerage") || type.includes("401") || type.includes("ira") || type.includes("roth")) return "investment";
  if (type.includes("loan") || type.includes("mortgage") || type.includes("student")) return "loan";
  if (type.includes("checking") || type.includes("saving") || type.includes("depository") || type.includes("money market")) return "depository";
  if (type.includes("asset") || type.includes("property") || type.includes("vehicle")) return "asset";

  if (name.includes("checking") || name.includes("saving")) return "depository";
  if (name.includes("credit")) return "credit";
  if (name.includes("invest") || name.includes("401") || name.includes("ira") || name.includes("brokerage")) return "investment";
  if (name.includes("loan") || name.includes("mortgage")) return "loan";

  // No account type info at all → likely a manually-added asset entry
  if (!row.accountType && !row.accountSubtype) return "asset";

  return "other";
}

function parseAccount(row: NormalizedRecord, overrides: Record<string, AccountCategory>): AccountInfo {
  const balance = toFiniteNumber(row.balanceCurrent ?? row.balance) ?? 0;
  const available = toFiniteNumber(row.balanceAvailable) ?? toFiniteNumber(row.availableBalance);
  // A 0 / missing limit would divide utilization by zero.
  const rawLimit = toFiniteNumber(row.balanceLimit);
  const limit = rawLimit != null && rawLimit > 0 ? rawLimit : null;
  const id = String(row.accountId || row.id || "");

  return {
    id,
    name: String(row.accountName || row.name || "Unknown"),
    institution: String(row.institution || row.institutionName || ""),
    category: overrides[id] ?? classifyAccount(row),
    subtype: String(row.accountSubtype || row.accountType || ""),
    balance,
    available,
    limit,
    currency: String(row.currency || "USD"),
    mask: row.mask ? String(row.mask) : null,
    lastUpdated: row.balanceDate ? String(row.balanceDate) : row.lastUpdated ? String(row.lastUpdated) : null,
  };
}

// ─── Formatting helpers ────────────────────────────────────
// Locale-aware Intl (§11). An unknown currency code used to throw a
// RangeError from toLocaleString and crash the whole widget.

function fmt(value: number, currency = "USD"): string {
  return formatCurrency(value, currency);
}

function fmtCompact(value: number, currency = "USD"): string {
  return formatCurrency(value, currency, { compact: true });
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

/** Utilization tone: <=30% healthy, <=70% caution, above that danger. */
function utilizationTone(u: number): { text: string; bar: string } {
  if (u > 0.7) return { text: "text-danger-default", bar: "bg-danger-default" };
  if (u > 0.3) return { text: "text-warning-default", bar: "bg-warning-default" };
  return { text: "text-success-default", bar: "bg-success-default" };
}

// ─── Main widget ───────────────────────────────────────────

export function AccountsWidget({ data, options, dimensions, onUpdateOption }: WidgetRenderProps) {
  const selectedAccounts = (options.selectedAccounts as string[]) ?? [];
  const showNetWorth = (options.showNetWorth as boolean) ?? true;
  const showUtilization = (options.showUtilization as boolean) ?? true;
  const showCategories = (options.showCategories as boolean) ?? true;
  const categoryOverrides = (options.categoryOverrides as Record<string, AccountCategory>) ?? {};
  const compactMode = dimensions.width < 300;

  const [dragOverCategory, setDragOverCategory] = useState<AccountCategory | null>(null);
  const dragAccountRef = useRef<string | null>(null);

  const handleDragStart = (accountId: string) => {
    dragAccountRef.current = accountId;
  };

  const handleDragEnd = () => {
    dragAccountRef.current = null;
    setDragOverCategory(null);
  };

  const handleDrop = (targetCategory: AccountCategory) => {
    const accountId = dragAccountRef.current;
    if (!accountId) return;

    const newOverrides = { ...categoryOverrides, [accountId]: targetCategory };
    onUpdateOption?.("categoryOverrides", newOverrides);

    dragAccountRef.current = null;
    setDragOverCategory(null);
  };

  // Parse all balance-type rows into AccountInfo
  const accounts = useMemo(() => {
    if (!data?.rows) return [];
    const balanceRows = data.rows.filter(
      (r) => r.recordType === "balance" || r.recordType == null,
    );
    const parsed = balanceRows.map((r) => parseAccount(r, categoryOverrides));
    if (selectedAccounts.length > 0) {
      return parsed.filter((a) => selectedAccounts.includes(a.id));
    }
    return parsed;
  }, [data, selectedAccounts, categoryOverrides]);

  // Group by category — show all categories during drag so empty ones are drop targets
  const grouped = useMemo(() => {
    const map = new Map<AccountCategory, AccountInfo[]>();
    for (const acc of accounts) {
      const list = map.get(acc.category) ?? [];
      list.push(acc);
      map.set(acc.category, list);
    }
    return CATEGORY_ORDER
      .map((cat) => ({ category: cat, accounts: map.get(cat) ?? [] }));
  }, [accounts]);

  // Aggregates
  const totals = useMemo(() => {
    let assets = 0;
    let liabilities = 0;
    let creditUsed = 0;
    let creditLimit = 0;

    for (const acc of accounts) {
      if (acc.category === "credit" || acc.category === "loan") {
        liabilities += Math.abs(acc.balance);
        if (acc.category === "credit") {
          creditUsed += Math.abs(acc.balance);
          if (acc.limit != null) creditLimit += acc.limit;
        }
      } else {
        assets += acc.balance;
      }
    }

    return {
      assets,
      liabilities,
      netWorth: assets - liabilities,
      creditUsed,
      creditLimit,
      creditUtilization: creditLimit > 0 ? creditUsed / creditLimit : null,
    };
  }, [accounts]);

  if (accounts.length === 0) {
    return data?.rows?.length ? (
      <EmptyState
        icon={Wallet}
        title="No accounts selected"
        hint="Pick which accounts to show in widget settings"
      />
    ) : (
      <EmptyState
        icon={Landmark}
        title="No accounts yet"
        hint="Link a Plaid or SimpleFIN data source in widget settings"
      />
    );
  }

  const utilTone = totals.creditUtilization != null ? utilizationTone(totals.creditUtilization) : null;

  return (
    <div className="h-full flex flex-col gap-3 overflow-auto" data-no-drag>
      {/* Net worth summary */}
      {showNetWorth && (
        <div className="grid grid-cols-3 gap-2 pb-3 border-b border-surface-800/40">
          <SummaryCell label="Assets" value={totals.assets} color="text-success-default" compact={compactMode} />
          <SummaryCell label="Liabilities" value={totals.liabilities} color="text-danger-default" compact={compactMode} />
          <SummaryCell
            label="Net worth"
            value={totals.netWorth}
            color={totals.netWorth >= 0 ? "text-surface-50" : "text-danger-default"}
            bold
            compact={compactMode}
          />
        </div>
      )}

      {/* Credit utilization bar */}
      {showUtilization && totals.creditUtilization != null && utilTone && (
        <div className="pb-3 border-b border-surface-800/40">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-surface-300">Credit utilization</span>
            <span className={cn("text-xs font-medium tabular-nums", utilTone.text)}>
              {pct(totals.creditUtilization)}
            </span>
          </div>
          <div
            className="h-2 bg-surface-800 rounded-full overflow-hidden"
            role="meter"
            aria-label="Credit utilization"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(totals.creditUtilization * 100)}
          >
            <div
              className={cn("h-full rounded-full transition-[width] duration-200 ease-out", utilTone.bar)}
              style={{ width: `${Math.min(totals.creditUtilization * 100, 100)}%` }}
            />
          </div>
          <div className="flex justify-between gap-2 mt-1">
            <span className="text-xs text-surface-400 tabular-nums truncate">{fmt(totals.creditUsed)} used</span>
            <span className="text-xs text-surface-400 tabular-nums truncate">{fmt(totals.creditLimit)} limit</span>
          </div>
        </div>
      )}

      {/* Account breakdown by category */}
      {showCategories ? (
        <div className="flex flex-col gap-1">
          {grouped.map(({ category, accounts: catAccounts }) => (
            <CategorySection
              key={category}
              category={category}
              accounts={catAccounts}
              compact={compactMode}
              isDragOver={dragOverCategory === category}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
              onDragOver={() => setDragOverCategory(category)}
              onDragLeave={() => setDragOverCategory((c) => c === category ? null : c)}
              onDrop={() => handleDrop(category)}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-1 px-1">
          {accounts.map((acc, i) => (
            <AccountRow key={`${acc.id}-${i}`} account={acc} compact={compactMode} />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Summary cell ──────────────────────────────────────────

function SummaryCell({
  label, value, color, bold, compact,
}: {
  label: string; value: number; color: string; bold?: boolean; compact: boolean;
}) {
  return (
    <div className="text-center min-w-0">
      <p className="text-xs font-medium text-surface-300 mb-0.5 truncate">{label}</p>
      <p
        className={cn(
          "tabular-nums truncate", color,
          bold ? "font-semibold" : "font-medium",
          compact ? "text-sm" : "text-lg",
        )}
        title={fmt(value)}
      >
        {compact ? fmtCompact(value) : fmt(value)}
      </p>
    </div>
  );
}

// ─── Category section (drop target) ────────────────────────

function CategorySection({
  category, accounts, compact, isDragOver,
  onDragStart, onDragEnd, onDragOver, onDragLeave, onDrop,
}: {
  category: AccountCategory;
  accounts: AccountInfo[];
  compact: boolean;
  isDragOver: boolean;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
  onDragOver: () => void;
  onDragLeave: () => void;
  onDrop: () => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const meta = CATEGORY_META[category];
  const Icon = meta.icon;
  const total = accounts.reduce((sum, a) => sum + a.balance, 0);

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); onDragOver(); }}
      onDragLeave={onDragLeave}
      onDrop={(e) => { e.preventDefault(); onDrop(); }}
      className={cn(
        "rounded-lg transition-colors duration-150",
        isDragOver && "bg-surface-800/50 ring-1 ring-accent-500/40",
      )}
    >
      <button
        type="button"
        onClick={() => accounts.length > 0 && setExpanded(!expanded)}
        aria-expanded={accounts.length > 0 ? expanded : undefined}
        className={cn(
          "flex items-center gap-2 w-full px-2 py-1.5 rounded-lg transition-colors duration-150",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
          accounts.length > 0 ? "hover:bg-surface-800/40 cursor-pointer" : "cursor-default",
        )}
      >
        <div className={cn("w-5 h-5 rounded-md flex items-center justify-center shrink-0", meta.bgColor)}>
          <Icon size={12} className={meta.color} />
        </div>
        <span className={cn(
          "text-xs font-medium flex-1 text-left",
          accounts.length > 0 ? "text-surface-300" : "text-surface-500",
        )}>
          {meta.label}
        </span>
        {accounts.length > 0 ? (
          <>
            <span className={cn("text-xs font-medium tabular-nums", meta.textColor)}>
              {compact ? fmtCompact(total) : fmt(total)}
            </span>
            {expanded
              ? <ChevronDown size={12} className="text-surface-500" aria-hidden />
              : <ChevronRight size={12} className="text-surface-500" aria-hidden />
            }
          </>
        ) : (
          <span className="text-xs text-surface-500 italic">Drop here</span>
        )}
      </button>

      {expanded && accounts.length > 0 && (
        <div className="flex flex-col gap-0.5 ml-2 pl-5 border-l border-surface-800/30">
          {accounts.map((acc, i) => (
            <AccountRow
              key={`${acc.id}-${i}`}
              account={acc}
              compact={compact}
              draggable
              onDragStart={() => onDragStart(acc.id)}
              onDragEnd={onDragEnd}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Account row ───────────────────────────────────────────

function AccountRow({
  account, compact, draggable: isDraggable, onDragStart, onDragEnd,
}: {
  account: AccountInfo;
  compact: boolean;
  draggable?: boolean;
  onDragStart?: () => void;
  onDragEnd?: () => void;
}) {
  const isNegative = account.balance < 0;
  const utilization = account.category === "credit" && account.limit
    ? Math.abs(account.balance) / account.limit
    : null;
  const rowTone = utilization != null ? utilizationTone(utilization) : null;

  return (
    <div
      draggable={isDraggable}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", account.id);
        onDragStart?.();
      }}
      onDragEnd={onDragEnd}
      className={cn(
        "flex items-center gap-2 px-2 py-2 rounded-lg hover:bg-surface-800/30 transition-colors group/row",
        isDraggable && "cursor-grab active:cursor-grabbing",
      )}
      data-no-drag
    >
      {/* Drag handle */}
      {isDraggable && (
        <div
          className="text-surface-600 group-hover/row:text-surface-400 transition-colors duration-150 shrink-0"
          title="Drag to another category"
          aria-hidden
        >
          <GripVertical size={12} />
        </div>
      )}

      {/* Account info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <p className="text-sm text-surface-200 font-medium truncate" title={account.name}>{account.name}</p>
          {account.mask && (
            <span className="text-xs text-surface-400 tabular-nums shrink-0" aria-label={`ending in ${account.mask}`}>••{account.mask}</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 mt-0.5">
          {account.institution && (
            <span className="text-xs text-surface-500 truncate">{account.institution}</span>
          )}
          {account.subtype && (
            <>
              {account.institution && <span className="text-xs text-surface-600" aria-hidden>·</span>}
              <span className="text-xs text-surface-500 capitalize truncate">{account.subtype}</span>
            </>
          )}
        </div>
      </div>

      {/* Balance + details */}
      <div className="text-right shrink-0">
        <p className={cn(
          "text-sm font-semibold tabular-nums",
          isNegative ? "text-danger-default" : "text-surface-100",
        )}>
          {compact ? fmtCompact(account.balance, account.currency) : fmt(account.balance, account.currency)}
        </p>

        {account.category === "depository" && account.available != null && account.available !== account.balance && (
          <p className="text-xs text-surface-400 tabular-nums">{fmt(account.available, account.currency)} avail</p>
        )}

        {utilization != null && (
          <div className="flex items-center gap-1.5 justify-end mt-0.5">
            <div className="w-12 h-1 bg-surface-800 rounded-full overflow-hidden">
              <div
                className={cn("h-full rounded-full", rowTone?.bar)}
                style={{ width: `${Math.min(utilization * 100, 100)}%` }}
              />
            </div>
            <span className={cn("text-xs tabular-nums", rowTone?.text)}>{pct(utilization)}</span>
          </div>
        )}

        {account.category === "loan" && account.limit != null && (
          <p className="text-xs text-surface-400 tabular-nums">of {fmt(account.limit, account.currency)}</p>
        )}
      </div>
    </div>
  );
}
