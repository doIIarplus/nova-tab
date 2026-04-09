import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import type { NormalizedRecord } from "@/core/types/common.js";

export function CreditCardWidget({ data, options }: WidgetRenderProps) {
  const selectedAccounts = (options.selectedAccounts as string[]) ?? [];

  // Filter to balance records only
  const balanceRows = (data?.rows ?? []).filter((r) => r.recordType === "balance");

  // If user selected specific accounts, filter to those; otherwise show all
  const cards: NormalizedRecord[] = selectedAccounts.length > 0
    ? balanceRows.filter((r) => selectedAccounts.includes(String(r.accountId)))
    : balanceRows;

  const totalBalance = cards.reduce((sum, r) => sum + (Number(r.balance) || 0), 0);

  if (cards.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        {balanceRows.length === 0
          ? "Connect a SimpleFIN data source"
          : "No accounts selected"}
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col gap-3 overflow-auto">
      {/* Total */}
      <div className="text-center py-2 border-b border-surface-800/40">
        <p className="text-xs text-surface-500 uppercase tracking-wider mb-0.5">
          Total Balance
        </p>
        <p className={cn(
          "text-2xl font-semibold tabular-nums",
          totalBalance >= 0 ? "text-surface-100" : "text-red-400",
        )}>
          {formatCurrency(totalBalance)}
        </p>
      </div>

      {/* Individual cards */}
      <div className="flex flex-col gap-2 px-1">
        {cards.map((card, i) => (
          <CardRow key={String(card.accountId) || i} card={card} />
        ))}
      </div>
    </div>
  );
}

// Deterministic gradient based on institution/account name
const CARD_GRADIENTS = [
  "from-blue-600 to-blue-900",
  "from-violet-600 to-indigo-900",
  "from-emerald-600 to-teal-900",
  "from-rose-600 to-pink-900",
  "from-amber-600 to-orange-900",
  "from-cyan-600 to-sky-900",
  "from-fuchsia-600 to-purple-900",
  "from-slate-500 to-slate-800",
];

function pickGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
  return CARD_GRADIENTS[Math.abs(hash) % CARD_GRADIENTS.length]!;
}

function CardRow({ card }: { card: NormalizedRecord }) {
  const name = String(card.accountName || "Unknown");
  const institution = String(card.institution || "");
  const balance = Number(card.balance) || 0;
  const available = card.availableBalance != null ? Number(card.availableBalance) : null;
  const mask = card.mask ? String(card.mask) : null;
  const gradient = pickGradient(institution + name);

  return (
    <div className="flex items-center gap-3 bg-surface-800/40 rounded-xl px-3 py-3.5">
      {/* Mini credit card */}
      <div className={cn(
        "w-12 h-8 rounded-md bg-gradient-to-br shrink-0 relative overflow-hidden shadow-sm",
        gradient,
      )}>
        {/* EMV chip */}
        <div className="absolute top-1.5 left-1.5 w-2.5 h-2 rounded-[1px] bg-amber-300/80" />
        {/* Contactless icon */}
        <svg className="absolute top-1 right-1 w-2.5 h-2.5 text-white/40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
          <path d="M8.5 16.5a5 5 0 0 1 0-9" />
          <path d="M12 19a9 9 0 0 1 0-14" />
        </svg>
        {/* Card number hint */}
        <span className="absolute bottom-0.5 left-1.5 text-[5px] text-white/50 font-mono tracking-[0.15em]">
          {mask ? `••${mask}` : "••••"}
        </span>
      </div>

      {/* Name & institution */}
      <div className="flex-1 min-w-0">
        <p className="text-sm text-surface-200 font-medium truncate">{name}</p>
        {institution && (
          <p className="text-[10px] text-surface-500 truncate">{institution}</p>
        )}
      </div>

      {/* Balance */}
      <div className="text-right shrink-0">
        <p className={cn(
          "text-sm font-semibold tabular-nums",
          balance >= 0 ? "text-surface-100" : "text-red-400",
        )}>
          {formatCurrency(balance)}
        </p>
        {available != null && (
          <p className="text-[10px] text-surface-500 tabular-nums">
            {formatCurrency(available)} avail
          </p>
        )}
      </div>
    </div>
  );
}

function formatCurrency(value: number): string {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
