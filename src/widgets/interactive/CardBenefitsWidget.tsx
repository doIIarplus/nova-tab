import { useState, useEffect, useCallback } from "react";
import { ChevronDown, ChevronRight, Check, RotateCcw } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetConfig } from "@/core/types/widget.js";

// ─── Benefits database ─────────────────────────────────

type Frequency = "monthly" | "semi-annual" | "quarterly" | "yearly";
type BenefitKind = "credit" | "subscription" | "free-night";

interface BenefitDef {
  id: string;
  name: string;
  amount: number;        // dollar value per period (0 for non-monetary)
  frequency: Frequency;
  kind: BenefitKind;
  description: string;
}

interface CardDef {
  id: string;
  name: string;
  shortName: string;
  issuer: string;
  annualFee: number;
  gradient: string;
  benefits: BenefitDef[];
}

const CARDS: CardDef[] = [
  {
    id: "csr",
    name: "Chase Sapphire Reserve",
    shortName: "Sapphire Reserve",
    issuer: "Chase",
    annualFee: 550,
    gradient: "from-blue-700 to-slate-900",
    benefits: [
      { id: "csr-travel", name: "Travel Credit", amount: 300, frequency: "yearly", kind: "credit", description: "Auto-applied to travel purchases" },
      { id: "csr-doordash", name: "DoorDash Credit", amount: 5, frequency: "monthly", kind: "credit", description: "$5/mo on DoorDash orders" },
      { id: "csr-peloton", name: "Peloton Credit", amount: 5, frequency: "monthly", kind: "credit", description: "$5/mo on Peloton" },
      { id: "csr-dashpass", name: "DashPass", amount: 0, frequency: "yearly", kind: "subscription", description: "Complimentary DashPass (~$96/yr)" },
      { id: "csr-lyft", name: "Lyft Pink", amount: 0, frequency: "yearly", kind: "subscription", description: "Complimentary Lyft Pink (~$199/yr)" },
      { id: "csr-instacart", name: "Instacart+", amount: 0, frequency: "yearly", kind: "subscription", description: "Complimentary Instacart+ (~$99/yr)" },
    ],
  },
  {
    id: "amex-plat",
    name: "American Express Platinum",
    shortName: "Amex Platinum",
    issuer: "Amex",
    annualFee: 695,
    gradient: "from-zinc-400 to-zinc-700",
    benefits: [
      { id: "plat-entertainment", name: "Digital Entertainment", amount: 20, frequency: "monthly", kind: "credit", description: "$20/mo — Disney+, Hulu, Peacock, Audible, NYT, etc." },
      { id: "plat-uber", name: "Uber Cash", amount: 15, frequency: "monthly", kind: "credit", description: "$15/mo ($35 in December)" },
      { id: "plat-walmart", name: "Walmart+", amount: 12.95, frequency: "monthly", kind: "credit", description: "$12.95/mo Walmart+ membership" },
      { id: "plat-saks", name: "Saks Fifth Avenue", amount: 50, frequency: "semi-annual", kind: "credit", description: "$50 per half — Jan-Jun, Jul-Dec" },
      { id: "plat-airline", name: "Airline Fee Credit", amount: 200, frequency: "yearly", kind: "credit", description: "Incidental airline fees (select one airline)" },
      { id: "plat-hotel", name: "Hotel Credit", amount: 200, frequency: "yearly", kind: "credit", description: "FHR / Hotel Collection via AmexTravel" },
      { id: "plat-clear", name: "CLEAR Plus", amount: 189, frequency: "yearly", kind: "credit", description: "CLEAR Plus membership" },
      { id: "plat-equinox", name: "Equinox", amount: 25, frequency: "monthly", kind: "credit", description: "$25/mo on Equinox memberships" },
    ],
  },
  {
    id: "hyatt",
    name: "World of Hyatt",
    shortName: "Hyatt",
    issuer: "Chase",
    annualFee: 95,
    gradient: "from-orange-600 to-amber-900",
    benefits: [
      { id: "hyatt-freenight", name: "Free Night (Cat 1-4)", amount: 0, frequency: "yearly", kind: "free-night", description: "Anniversary free night certificate" },
      { id: "hyatt-milestone", name: "Bonus Night ($15k spend)", amount: 0, frequency: "yearly", kind: "free-night", description: "Additional free night at $15k annual spend" },
    ],
  },
  {
    id: "marriott-brilliant",
    name: "Marriott Bonvoy Brilliant",
    shortName: "Marriott Brilliant",
    issuer: "Amex",
    annualFee: 650,
    gradient: "from-red-700 to-rose-950",
    benefits: [
      { id: "marriott-hotel", name: "Marriott Credit", amount: 25, frequency: "monthly", kind: "credit", description: "$25/mo at Marriott properties" },
      { id: "marriott-dining", name: "Dining Credit", amount: 25, frequency: "monthly", kind: "credit", description: "$25/mo at restaurants" },
      { id: "marriott-freenight", name: "Free Night (85k pts)", amount: 0, frequency: "yearly", kind: "free-night", description: "Anniversary free night certificate" },
      { id: "marriott-milestone", name: "Bonus Night ($60k spend)", amount: 0, frequency: "yearly", kind: "free-night", description: "Additional free night at $60k annual spend" },
    ],
  },
];

// ─── Period helpers ─────────────────────────────────────

function currentPeriodKey(frequency: Frequency): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth(); // 0-indexed
  switch (frequency) {
    case "monthly": return `${y}-${String(m + 1).padStart(2, "0")}`;
    case "quarterly": return `${y}-Q${Math.floor(m / 3) + 1}`;
    case "semi-annual": return `${y}-H${m < 6 ? 1 : 2}`;
    case "yearly": return `${y}`;
  }
}

function periodLabel(frequency: Frequency): string {
  const now = new Date();
  const m = now.getMonth();
  switch (frequency) {
    case "monthly": return now.toLocaleString("en-US", { month: "short" });
    case "quarterly": return `Q${Math.floor(m / 3) + 1}`;
    case "semi-annual": return m < 6 ? "Jan–Jun" : "Jul–Dec";
    case "yearly": return String(now.getFullYear());
  }
}

/** Number of periods elapsed (including current) in the calendar year */
function periodsElapsed(frequency: Frequency): number {
  const m = new Date().getMonth(); // 0-indexed
  switch (frequency) {
    case "monthly": return m + 1;
    case "quarterly": return Math.floor(m / 3) + 1;
    case "semi-annual": return m < 6 ? 1 : 2;
    case "yearly": return 1;
  }
}

function totalPeriods(frequency: Frequency): number {
  switch (frequency) {
    case "monthly": return 12;
    case "quarterly": return 4;
    case "semi-annual": return 2;
    case "yearly": return 1;
  }
}

// ─── State persistence ──────────────────────────────────

const STORAGE_PREFIX = "widget-benefits:";

interface BenefitUsage {
  [benefitPeriodKey: string]: {
    used: boolean;
    usedAmount?: number;
    date?: string;
  };
}

interface BenefitsState {
  selectedCards: string[];
  usage: BenefitUsage;
}

function stateKey(instanceId: string) {
  return STORAGE_PREFIX + instanceId;
}

function getStorage() {
  if (typeof chrome !== "undefined" && chrome.storage) return chrome.storage.local;
  return null;
}

async function loadState(instanceId: string): Promise<BenefitsState> {
  const key = stateKey(instanceId);
  const storage = getStorage();
  if (storage) {
    const result = await storage.get(key);
    const raw = result[key];
    if (!raw) return { selectedCards: [], usage: {} };

    // Encrypted value — decrypt first
    if (typeof raw === "object" && raw !== null && (raw as any).__encrypted) {
      const { decryptValue } = await import("@/core/crypto/vault.js");
      const plaintext = await decryptValue(raw);
      if (!plaintext) return { selectedCards: [], usage: {} };
      try { return JSON.parse(plaintext) as BenefitsState; } catch { return { selectedCards: [], usage: {} }; }
    }

    return raw as BenefitsState;
  }
  const local = localStorage.getItem(key);
  return local ? JSON.parse(local) : { selectedCards: [], usage: {} };
}

async function saveState(instanceId: string, state: BenefitsState): Promise<void> {
  const key = stateKey(instanceId);
  const storage = getStorage();
  if (storage) {
    const { encryptValue } = await import("@/core/crypto/vault.js");
    const value = await encryptValue(JSON.stringify(state));
    await storage.set({ [key]: value });
  } else {
    localStorage.setItem(key, JSON.stringify(state));
  }
}

function usageKey(benefitId: string, frequency: Frequency): string {
  return `${benefitId}:${currentPeriodKey(frequency)}`;
}

// ─── Component ──────────────────────────────────────────

export function CardBenefitsWidget({ config }: { config: WidgetConfig }) {
  const [state, setState] = useState<BenefitsState | null>(null);
  const [expandedCard, setExpandedCard] = useState<string | null>(null);

  useEffect(() => {
    loadState(config.instanceId).then((s) => {
      setState(s);
      // Auto-select all cards if none selected
      if (s.selectedCards.length === 0) {
        const allCards = CARDS.map((c) => c.id);
        const init = { ...s, selectedCards: allCards };
        setState(init);
        saveState(config.instanceId, init);
      }
    });
  }, [config.instanceId]);

  const persist = useCallback(
    (next: BenefitsState) => {
      setState(next);
      saveState(config.instanceId, next);
    },
    [config.instanceId],
  );

  const toggleBenefit = (benefitId: string, frequency: Frequency) => {
    if (!state) return;
    const key = usageKey(benefitId, frequency);
    const current = state.usage[key];
    const next = {
      ...state,
      usage: {
        ...state.usage,
        [key]: {
          used: !current?.used,
          date: !current?.used ? new Date().toISOString().slice(0, 10) : undefined,
        },
      },
    };
    persist(next);
  };

  if (!state) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        Loading...
      </div>
    );
  }

  const activeCards = CARDS.filter((c) => state.selectedCards.includes(c.id));

  if (activeCards.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        Open settings to select your credit cards.
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col gap-3 overflow-auto">
      {activeCards.map((card) => {
        const isExpanded = expandedCard === card.id;
        const { used, total } = cardProgress(card, state.usage);

        return (
          <div key={card.id}>
            {/* Card header */}
            <button
              onClick={() => setExpandedCard(isExpanded ? null : card.id)}
              className="w-full flex items-center gap-2 group cursor-pointer"
            >
              {/* Mini card chip */}
              <div className={cn(
                "w-10 h-6 rounded-sm bg-gradient-to-br shrink-0 relative overflow-hidden",
                card.gradient,
              )}>
                <div className="absolute top-1 left-1 w-2 h-1.5 rounded-[0.5px] bg-amber-300/70" />
              </div>

              <div className="flex-1 text-left min-w-0">
                <p className="text-sm font-medium text-surface-200 truncate">{card.shortName}</p>
              </div>

              {total > 0 && (
                <span className="text-xs text-surface-400 tabular-nums shrink-0">
                  ${used.toFixed(0)} / ${total.toFixed(0)}
                </span>
              )}

              <div className="text-surface-600 group-hover:text-surface-400 shrink-0">
                {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </div>
            </button>

            {/* Progress bar */}
            {total > 0 && (
              <div className="mt-1.5 h-1.5 bg-surface-800 rounded-full overflow-hidden">
                <div
                  className={cn(
                    "h-full rounded-full transition-all",
                    used >= total ? "bg-emerald-500" : "bg-accent-500",
                  )}
                  style={{ width: `${Math.min(100, (used / total) * 100)}%` }}
                />
              </div>
            )}

            {/* Expanded benefit list */}
            {isExpanded && (
              <div className="mt-2 space-y-1">
                {card.benefits.map((b) => {
                  const key = usageKey(b.id, b.frequency);
                  const isUsed = state.usage[key]?.used ?? false;
                  const pLabel = periodLabel(b.frequency);

                  return (
                    <button
                      key={b.id}
                      onClick={() => toggleBenefit(b.id, b.frequency)}
                      className={cn(
                        "w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer",
                        isUsed
                          ? "bg-emerald-500/10 hover:bg-emerald-500/15"
                          : "bg-surface-800/30 hover:bg-surface-800/50",
                      )}
                    >
                      {/* Check circle */}
                      <div className={cn(
                        "w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors",
                        isUsed
                          ? "bg-emerald-500 border-emerald-500 text-white"
                          : "border-surface-600 text-transparent",
                      )}>
                        <Check size={12} strokeWidth={3} />
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className={cn(
                          "text-sm truncate",
                          isUsed ? "text-surface-400 line-through" : "text-surface-200",
                        )}>
                          {b.name}
                        </p>
                        <p className="text-xs text-surface-500 truncate">
                          {b.description}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        {b.amount > 0 ? (
                          <span className="text-xs text-surface-400 tabular-nums">
                            ${b.amount}/{b.frequency === "monthly" ? "mo" : b.frequency === "semi-annual" ? "6mo" : b.frequency === "quarterly" ? "qtr" : "yr"}
                          </span>
                        ) : (
                          <span className="text-xs text-surface-500">
                            {b.kind === "free-night" ? "Free night" : "Perk"}
                          </span>
                        )}
                        <p className="text-[10px] text-surface-600">{pLabel}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Sum dollar-value benefits for progress tracking */
function cardProgress(card: CardDef, usage: BenefitUsage): { used: number; total: number } {
  let used = 0;
  let total = 0;

  for (const b of card.benefits) {
    if (b.amount <= 0) continue;

    // Annual total for this benefit
    const annualAmount = b.amount * totalPeriods(b.frequency);
    total += annualAmount;

    // Sum what's been used across all periods this year
    const year = new Date().getFullYear();
    const periods = periodsElapsed(b.frequency);
    for (let p = 1; p <= periods; p++) {
      const periodKey = buildPeriodKey(b.frequency, year, p);
      const key = `${b.id}:${periodKey}`;
      if (usage[key]?.used) {
        used += b.amount;
      }
    }
  }

  return { used, total };
}

function buildPeriodKey(frequency: Frequency, year: number, period: number): string {
  switch (frequency) {
    case "monthly": return `${year}-${String(period).padStart(2, "0")}`;
    case "quarterly": return `${year}-Q${period}`;
    case "semi-annual": return `${year}-H${period}`;
    case "yearly": return `${year}`;
  }
}
