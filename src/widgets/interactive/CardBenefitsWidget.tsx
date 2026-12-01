import { useState, useEffect, useCallback, useRef } from "react";
import { ChevronDown, ChevronRight, Check, Loader2, Lock, CreditCard, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetConfig } from "@/core/types/widget.js";
import { EmptyState } from "@/widgets/displays/EmptyState.js";
import {
  readWidgetValue,
  decodeWidgetRaw,
  writeWidgetValue,
  parseStoredJson,
  subscribeWidgetKey,
  describeSaveError,
} from "./widget-storage.js";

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

export const CARDS: CardDef[] = [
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

/**
 * Accept every shape that has been written to `widget-benefits:*`:
 *  - `{ selectedCards, usage }` object (or its JSON text)
 *  - an encrypted wrapper the settings panel decorated with a top-level
 *    `selectedCards` (that copy is newer than the one inside the ciphertext)
 *  - a JSON *string* spread into `{ "0": "{", "1": "\"", …, selectedCards }`
 *    by the settings panel when no vault was configured
 */
function normalizeBenefitsState(decoded: unknown, raw: unknown): BenefitsState {
  let v = decoded as Record<string, unknown> | null;
  if (v && typeof v === "object" && typeof v["0"] === "string") {
    let text = "";
    for (let i = 0; typeof v[String(i)] === "string"; i++) text += v[String(i)] as string;
    const inner = parseStoredJson<Record<string, unknown>>(text) ?? {};
    v = { ...inner, ...(Array.isArray(v.selectedCards) ? { selectedCards: v.selectedCards } : {}) };
  }
  const override = (raw as { selectedCards?: unknown } | null)?.selectedCards;
  const selected = Array.isArray(override) ? override : v?.selectedCards;
  return {
    selectedCards: Array.isArray(selected) ? selected.filter((x): x is string => typeof x === "string") : [],
    usage: v?.usage && typeof v.usage === "object" ? (v.usage as BenefitUsage) : {},
  };
}

function usageKey(benefitId: string, frequency: Frequency): string {
  return `${benefitId}:${currentPeriodKey(frequency)}`;
}

/** Local calendar date (toISOString() is UTC, so evenings landed on tomorrow). */
function localIsoDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const FREQ_SUFFIX: Record<Frequency, string> = {
  monthly: "mo",
  quarterly: "qtr",
  "semi-annual": "6 mo",
  yearly: "yr",
};

function formatUsedDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return "";
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** Re-render at local midnight and when the tab regains focus, so monthly /
 *  quarterly periods roll over in a tab that stays open. */
function useDayRollover() {
  const [, setTick] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
      timer = setTimeout(() => {
        setTick((t) => t + 1);
        schedule();
      }, next.getTime() - now.getTime());
    };
    schedule();
    const onVisible = () => {
      if (document.visibilityState === "visible") setTick((t) => t + 1);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
}

// ─── Component ──────────────────────────────────────────

export function CardBenefitsWidget({ config }: { config: WidgetConfig }) {
  const storageKey = STORAGE_PREFIX + config.instanceId;
  const [state, setState] = useState<BenefitsState | null>(null);
  const [loadStatus, setLoadStatus] = useState<"loading" | "ready" | "locked" | "error">("loading");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [expandedCard, setExpandedCard] = useState<string | null>(null);
  // Latest state for handlers, so quick successive toggles never read a stale copy.
  const stateRef = useRef<BenefitsState | null>(null);
  useDayRollover();

  const persist = useCallback(
    (next: BenefitsState) => {
      stateRef.current = next;
      setState(next);
      writeWidgetValue(storageKey, next)
        .then(() => setSaveError(null))
        .catch((e) => setSaveError(describeSaveError(e)));
    },
    [storageKey],
  );

  useEffect(() => {
    let cancelled = false;
    setLoadStatus("loading");
    readWidgetValue(storageKey).then((res) => {
      if (cancelled) return;
      if (res.status !== "ok") {
        setLoadStatus(res.status);
        return;
      }
      if (res.text === null) {
        // First run: start with every card selected. (Only here — a user who
        // deselects every card in settings should see the empty state, not
        // have them all re-selected.)
        setLoadStatus("ready");
        persist({ selectedCards: CARDS.map((c) => c.id), usage: {} });
        return;
      }
      const next = normalizeBenefitsState(parseStoredJson(res.text), res.raw);
      stateRef.current = next;
      setState(next);
      setLoadStatus("ready");
    });
    return () => {
      cancelled = true;
    };
  }, [storageKey, reloadNonce, persist]);

  // Card selection changes from widget settings (or another tab) show up live.
  useEffect(() => {
    if (loadStatus !== "ready") return;
    return subscribeWidgetKey(storageKey, (raw) => {
      void decodeWidgetRaw(raw).then((res) => {
        if (res.status !== "ok" || res.text === null) return;
        const next = normalizeBenefitsState(parseStoredJson(res.text), res.raw);
        stateRef.current = next;
        setState(next);
      });
    });
  }, [loadStatus, storageKey]);

  const toggleBenefit = (benefitId: string, frequency: Frequency) => {
    const current = stateRef.current;
    if (!current) return;
    const key = usageKey(benefitId, frequency);
    const wasUsed = current.usage[key]?.used ?? false;
    persist({
      ...current,
      usage: {
        ...current.usage,
        [key]: wasUsed ? { used: false } : { used: true, date: localIsoDate() },
      },
    });
  };

  if (loadStatus === "loading" || (loadStatus === "ready" && !state)) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500" role="status" aria-label="Loading benefits">
        <Loader2 size={16} className="animate-spin" />
      </div>
    );
  }

  if (loadStatus === "locked") {
    return (
      <EmptyState
        icon={Lock}
        title="Benefits are locked"
        description="Reload the tab and unlock the vault to see your benefits."
      />
    );
  }

  if (loadStatus === "error" || !state) {
    return (
      <EmptyState
        icon={AlertTriangle}
        tone="danger"
        title="Couldn't load your benefits"
        description="Your progress is still saved. Try loading it again."
        action={{ label: "Try again", onClick: () => setReloadNonce((n) => n + 1) }}
      />
    );
  }

  const activeCards = CARDS.filter((c) => state.selectedCards.includes(c.id));

  if (activeCards.length === 0) {
    return (
      <EmptyState
        icon={CreditCard}
        title="No cards selected"
        description="Choose the cards you carry in this widget's settings."
      />
    );
  }

  return (
    <div className="h-full flex flex-col gap-3 overflow-auto">
      {saveError && (
        <p role="alert" className="flex items-center gap-1.5 text-xs text-danger-default">
          <AlertTriangle size={12} className="shrink-0" />
          {saveError}
        </p>
      )}
      {activeCards.map((card) => {
        const isExpanded = expandedCard === card.id;
        const { used, total } = cardProgress(card, state.usage);
        const listId = `benefits-${config.instanceId}-${card.id}`;

        return (
          <div key={card.id}>
            {/* Card header */}
            <button
              onClick={() => setExpandedCard(isExpanded ? null : card.id)}
              aria-expanded={isExpanded}
              aria-controls={listId}
              className="w-full flex items-center gap-2 group cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
            >
              {/* Mini card art (issuer brand colours) */}
              <div
                className={cn("w-10 h-6 rounded-md bg-gradient-to-br shrink-0 relative overflow-hidden", card.gradient)}
                aria-hidden
              >
                <div className="absolute top-1 left-1 w-2 h-1.5 bg-warning-default/70" />
              </div>

              <div className="flex-1 text-left min-w-0">
                <p className="text-sm font-medium text-surface-200 truncate">{card.shortName}</p>
              </div>

              {total > 0 && (
                <span className="text-xs text-surface-400 tabular-nums shrink-0">
                  {usd0.format(used)} / {usd0.format(total)}
                </span>
              )}

              <div className="text-surface-500 group-hover:text-surface-300 shrink-0">
                {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </div>
            </button>

            {/* Progress bar */}
            {total > 0 && (
              <div
                className="mt-1.5 h-1.5 bg-surface-800 rounded-full overflow-hidden"
                role="progressbar"
                aria-label={`${card.shortName} credits used this year`}
                aria-valuemin={0}
                aria-valuemax={Math.round(total)}
                aria-valuenow={Math.round(used)}
              >
                <div
                  className={cn(
                    "h-full rounded-full transition-all",
                    used >= total ? "bg-success-default" : "bg-accent-500",
                  )}
                  style={{ width: `${Math.min(100, (used / total) * 100)}%` }}
                />
              </div>
            )}

            {/* Expanded benefit list */}
            {isExpanded && (
              <div id={listId} className="mt-2 space-y-1">
                {card.benefits.map((b) => {
                  const entry = state.usage[usageKey(b.id, b.frequency)];
                  const isUsed = entry?.used ?? false;
                  const pLabel = periodLabel(b.frequency);

                  return (
                    <button
                      key={b.id}
                      onClick={() => toggleBenefit(b.id, b.frequency)}
                      aria-pressed={isUsed}
                      title={isUsed ? "Mark as unused" : "Mark as used"}
                      className={cn(
                        "w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                        isUsed
                          ? "bg-success-muted hover:bg-success-subtle"
                          : "bg-surface-800/30 hover:bg-surface-800/60",
                      )}
                    >
                      {/* Check circle */}
                      <div
                        className={cn(
                          "w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors",
                          isUsed
                            ? "bg-success-default border-success-default text-surface-950"
                            : "border-surface-600 text-transparent",
                        )}
                        aria-hidden
                      >
                        <Check size={12} strokeWidth={2} />
                      </div>

                      <div className="flex-1 min-w-0">
                        <p
                          className={cn(
                            "text-sm truncate",
                            isUsed ? "text-surface-400 line-through" : "text-surface-200",
                          )}
                        >
                          {b.name}
                        </p>
                        <p className="text-xs text-surface-500 truncate">{b.description}</p>
                      </div>

                      <div className="text-right shrink-0">
                        {b.amount > 0 ? (
                          <span className="text-xs text-surface-300 tabular-nums">
                            {usd2.format(b.amount)}/{FREQ_SUFFIX[b.frequency]}
                          </span>
                        ) : (
                          <span className="text-xs text-surface-400">
                            {b.kind === "free-night" ? "Free night" : "Perk"}
                          </span>
                        )}
                        <p className="text-xs text-surface-500 tabular-nums">
                          {isUsed && entry?.date ? `Used ${formatUsedDate(entry.date)}` : pLabel}
                        </p>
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
