import { useState, useMemo, useRef } from "react";
import {
  ChevronDown, ChevronRight, GripVertical,
  Landmark, CreditCard, BarChart3, Wallet, HelpCircle, Package,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import type { NormalizedRecord } from "@/core/types/common.js";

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

const CATEGORY_META: Record<AccountCategory, {
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  color: string;
  textColor: string;
  bgColor: string;
}> = {
  depository: { label: "Cash", icon: Landmark, color: "text-emerald-400", textColor: "text-emerald-400", bgColor: "bg-emerald-500/10" },
  credit:     { label: "Credit", icon: CreditCard, color: "text-rose-400", textColor: "text-rose-400", bgColor: "bg-rose-500/10" },
  investment: { label: "Investments", icon: BarChart3, color: "text-blue-400", textColor: "text-blue-400", bgColor: "bg-blue-500/10" },
  asset:      { label: "Assets", icon: Package, color: "text-violet-400", textColor: "text-violet-400", bgColor: "bg-violet-500/10" },
  loan:       { label: "Loans", icon: Wallet, color: "text-amber-400", textColor: "text-amber-400", bgColor: "bg-amber-500/10" },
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
  const balance = Number(row.balanceCurrent ?? row.balance) || 0;
  const available = row.balanceAvailable != null ? Number(row.balanceAvailable)
    : row.availableBalance != null ? Number(row.availableBalance)
    : null;
  const limit = row.balanceLimit != null ? Number(row.balanceLimit) : null;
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

function fmt(value: number, currency = "USD"): string {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return fmt(value);
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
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
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        {data?.rows?.length ? "No accounts selected" : "Connect a financial data source"}
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col gap-3 overflow-auto" data-no-drag>
      {/* Net worth summary */}
      {showNetWorth && (
        <div className="grid grid-cols-3 gap-2 pb-3 border-b border-surface-800/40">
          <SummaryCell label="Assets" value={totals.assets} color="text-emerald-400" compact={compactMode} />
          <SummaryCell label="Liabilities" value={totals.liabilities} color="text-rose-400" compact={compactMode} />
          <SummaryCell
            label="Net Worth"
            value={totals.netWorth}
            color={totals.netWorth >= 0 ? "text-surface-100" : "text-red-400"}
            bold
            compact={compactMode}
          />
        </div>
      )}

      {/* Credit utilization bar */}
      {showUtilization && totals.creditUtilization != null && (
        <div className="pb-3 border-b border-surface-800/40">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs text-surface-500">Credit Utilization</span>
            <span className={cn(
              "text-xs font-medium tabular-nums",
              totals.creditUtilization > 0.3 ? "text-amber-400" : "text-emerald-400",
              totals.creditUtilization > 0.7 && "text-red-400",
            )}>
              {pct(totals.creditUtilization)}
            </span>
          </div>
          <div className="h-2 bg-surface-800 rounded-full overflow-hidden">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-500",
                totals.creditUtilization <= 0.3 && "bg-emerald-500",
                totals.creditUtilization > 0.3 && totals.creditUtilization <= 0.7 && "bg-amber-500",
                totals.creditUtilization > 0.7 && "bg-red-500",
              )}
              style={{ width: `${Math.min(totals.creditUtilization * 100, 100)}%` }}
            />
          </div>
          <div className="flex justify-between mt-1">
            <span className="text-[10px] text-surface-600 tabular-nums">{fmt(totals.creditUsed)} used</span>
            <span className="text-[10px] text-surface-600 tabular-nums">{fmt(totals.creditLimit)} limit</span>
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
          {accounts.map((acc) => (
            <AccountRow key={acc.id} account={acc} compact={compactMode} />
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
    <div className="text-center">
      <p className="text-[10px] text-surface-500 uppercase tracking-wider mb-0.5">{label}</p>
      <p className={cn(
        "tabular-nums", color,
        bold ? "font-semibold" : "font-medium",
        compact ? "text-sm" : "text-lg",
      )}>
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
        onClick={() => accounts.length > 0 && setExpanded(!expanded)}
        className={cn(
          "flex items-center gap-2 w-full px-2 py-1.5 rounded-lg transition-colors",
          accounts.length > 0 ? "hover:bg-surface-800/40 cursor-pointer" : "cursor-default",
        )}
      >
        <div className={cn("w-5 h-5 rounded flex items-center justify-center", meta.bgColor)}>
          <Icon size={12} className={meta.color} />
        </div>
        <span className={cn(
          "text-xs font-medium flex-1 text-left",
          accounts.length > 0 ? "text-surface-300" : "text-surface-600",
        )}>
          {meta.label}
        </span>
        {accounts.length > 0 ? (
          <>
            <span className={cn("text-xs font-medium tabular-nums", meta.textColor)}>
              {compact ? fmtCompact(total) : fmt(total)}
            </span>
            {expanded
              ? <ChevronDown size={12} className="text-surface-600" />
              : <ChevronRight size={12} className="text-surface-600" />
            }
          </>
        ) : (
          <span className="text-[10px] text-surface-600 italic">Drop here</span>
        )}
      </button>

      {expanded && accounts.length > 0 && (
        <div className="flex flex-col gap-0.5 ml-2 pl-5 border-l border-surface-800/30">
          {accounts.map((acc) => (
            <AccountRow
              key={acc.id}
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
        <div className="text-surface-700 group-hover/row:text-surface-500 transition-colors shrink-0">
          <GripVertical size={12} />
        </div>
      )}

      {/* Account info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <p className="text-sm text-surface-200 font-medium truncate">{account.name}</p>
          {account.mask && (
            <span className="text-[10px] text-surface-600 font-mono shrink-0">••{account.mask}</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 mt-0.5">
          {account.institution && (
            <span className="text-[10px] text-surface-500 truncate">{account.institution}</span>
          )}
          {account.subtype && (
            <>
              <span className="text-[10px] text-surface-700">|</span>
              <span className="text-[10px] text-surface-600 capitalize truncate">{account.subtype}</span>
            </>
          )}
        </div>
      </div>

      {/* Balance + details */}
      <div className="text-right shrink-0">
        <p className={cn(
          "text-sm font-semibold tabular-nums",
          isNegative ? "text-red-400" : "text-surface-100",
        )}>
          {compact ? fmtCompact(account.balance) : fmt(account.balance, account.currency)}
        </p>

        {account.category === "depository" && account.available != null && account.available !== account.balance && (
          <p className="text-[10px] text-surface-500 tabular-nums">{fmt(account.available)} avail</p>
        )}

        {utilization != null && (
          <div className="flex items-center gap-1.5 justify-end mt-0.5">
            <div className="w-12 h-1 bg-surface-800 rounded-full overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full",
                  utilization <= 0.3 && "bg-emerald-500",
                  utilization > 0.3 && utilization <= 0.7 && "bg-amber-500",
                  utilization > 0.7 && "bg-red-500",
                )}
                style={{ width: `${Math.min(utilization * 100, 100)}%` }}
              />
            </div>
            <span className="text-[10px] text-surface-600 tabular-nums">{pct(utilization)}</span>
          </div>
        )}

        {account.category === "loan" && account.limit != null && (
          <p className="text-[10px] text-surface-500 tabular-nums">of {fmt(account.limit)}</p>
        )}
      </div>
    </div>
  );
}
