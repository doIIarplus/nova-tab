import { CreditCard } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import type { NormalizedRecord } from "@/core/types/common.js";
import { EmptyState } from "./EmptyState.js";
import { formatCurrency, toFiniteNumber } from "./display-format.js";

export function CreditCardWidget({ data, options }: WidgetRenderProps) {
  const selectedAccounts = (options.selectedAccounts as string[]) ?? [];

  // Filter to balance records only
  const balanceRows = (data?.rows ?? []).filter((r) => r.recordType === "balance");

  // If user selected specific accounts, filter to those; otherwise show all
  const cards: NormalizedRecord[] = selectedAccounts.length > 0
    ? balanceRows.filter((r) => selectedAccounts.includes(String(r.accountId)))
    : balanceRows;

  const totalBalance = cards.reduce((sum, r) => sum + (toFiniteNumber(r.balance) ?? 0), 0);
  // Total in the cards' currency when they all agree; USD otherwise.
  const currencies = new Set(cards.map((c) => String(c.currency || "USD").toUpperCase()));
  const totalCurrency = currencies.size === 1 ? [...currencies][0]! : "USD";

  if (cards.length === 0) {
    return balanceRows.length === 0 ? (
      <EmptyState
        icon={CreditCard}
        title="No cards yet"
        hint="Link a SimpleFIN data source in widget settings"
      />
    ) : (
      <EmptyState
        icon={CreditCard}
        title="No accounts selected"
        hint="Pick which cards to show in widget settings"
      />
    );
  }

  return (
    <div className="h-full flex flex-col gap-3 overflow-auto">
      {/* Total */}
      <div className="text-center py-2 border-b border-surface-800/40">
        <p className="text-xs font-medium text-surface-300 mb-0.5">
          Total balance
        </p>
        <p className={cn(
          "text-3xl font-light tracking-tight tabular-nums truncate",
          totalBalance >= 0 ? "text-surface-50" : "text-danger-default",
        )}>
          {formatCurrency(totalBalance, totalCurrency)}
        </p>
      </div>

      {/* Individual cards */}
      <div className="flex flex-col gap-2 px-1">
        {cards.map((card, i) => (
          // accountId may be missing — String(undefined) gave every such card the key "undefined".
          <CardRow key={`${card.accountId ?? "card"}-${i}`} card={card} />
        ))}
      </div>
    </div>
  );
}

// Deterministic card-art gradient based on institution/account name.
// Decorative "brand art" — the one place raw palette colors are intentional.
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
  const balance = toFiniteNumber(card.balance) ?? 0;
  const available = toFiniteNumber(card.availableBalance);
  const currency = String(card.currency || "USD");
  const mask = card.mask ? String(card.mask) : null;
  const gradient = pickGradient(institution + name);

  return (
    <div className="flex items-center gap-3 bg-surface-800/40 rounded-xl px-3 py-3">
      {/* Mini credit card */}
      <div
        className={cn(
          "w-12 h-8 rounded-md bg-gradient-to-br shrink-0 relative overflow-hidden shadow-sm",
          gradient,
        )}
        aria-hidden
      >
        {/* EMV chip */}
        <div className="absolute top-1.5 left-1.5 w-2.5 h-2 rounded-xs bg-amber-300/80" />
        {/* Contactless icon */}
        <svg className="absolute top-1 right-1 w-2.5 h-2.5 text-white/40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
          <path d="M8.5 16.5a5 5 0 0 1 0-9" />
          <path d="M12 19a9 9 0 0 1 0-14" />
        </svg>
      </div>

      {/* Name & institution */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <p className="text-sm text-surface-200 font-medium truncate" title={name}>{name}</p>
          {mask && (
            <span className="text-xs text-surface-400 tabular-nums shrink-0" aria-label={`ending in ${mask}`}>••{mask}</span>
          )}
        </div>
        {institution && (
          <p className="text-xs text-surface-500 truncate">{institution}</p>
        )}
      </div>

      {/* Balance */}
      <div className="text-right shrink-0">
        <p className={cn(
          "text-sm font-semibold tabular-nums",
          balance >= 0 ? "text-surface-100" : "text-danger-default",
        )}>
          {formatCurrency(balance, currency)}
        </p>
        {available != null && (
          <p className="text-xs text-surface-400 tabular-nums">
            {formatCurrency(available, currency)} avail
          </p>
        )}
      </div>
    </div>
  );
}
