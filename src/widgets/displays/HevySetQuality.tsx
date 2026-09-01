import { useMemo } from "react";
import { Dumbbell } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { EmptyState } from "./EmptyState.js";

/**
 * Two stacks: (a) % of normal/warmup/dropset/failure across all sets in
 * window, (b) RPE histogram for normal sets only.
 *
 * Display options:
 * - `windowDays` (default 30)
 */

const TYPE_PALETTE: Record<string, string> = {
  normal: "var(--color-accent-500)",
  warmup: "var(--color-surface-600)",
  dropset: "#f59e0b",
  failure: "#ef4444",
};

const RPE_PALETTE = ["#22c55e", "#84cc16", "#eab308", "#f97316", "#ef4444"];

export function HevySetQuality({ data, options }: WidgetRenderProps) {
  const windowDays = Math.max(7, Number(options.windowDays ?? 30) || 30);

  const { types, total, rpe, rpeTotal } = useMemo(() => {
    if (!data || data.rows.length === 0) {
      return { types: new Map<string, number>(), total: 0, rpe: new Map<number, number>(), rpeTotal: 0 };
    }
    const cutoff = Date.now() - windowDays * 86400000;
    const filtered = data.rows.filter((r) => {
      const t = new Date(String(r.date ?? "")).getTime();
      return !isNaN(t) && t >= cutoff;
    });
    const types = new Map<string, number>();
    const rpe = new Map<number, number>();
    let total = 0;
    let rpeTotal = 0;
    for (const r of filtered) {
      const t = String(r.setType ?? "normal");
      types.set(t, (types.get(t) ?? 0) + 1);
      total += 1;
      if (t === "normal" && typeof r.rpe === "number" && r.rpe > 0) {
        const bucket = Math.floor(r.rpe);
        rpe.set(bucket, (rpe.get(bucket) ?? 0) + 1);
        rpeTotal += 1;
      }
    }
    return { types, total, rpe, rpeTotal };
  }, [data, windowDays]);

  if (!data || total === 0) {
    return (
      <EmptyState
        icon={Dumbbell}
        title={`No sets in last ${windowDays}d`}
        hint="Bind the Hevy connector (sets mode) in widget settings"
      />
    );
  }

  const typeOrder = ["warmup", "normal", "dropset", "failure"];
  const rpeBuckets = [6, 7, 8, 9, 10];

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      <div className="flex items-baseline justify-between flex-shrink-0">
        <span className="text-sm font-semibold text-surface-100">Set Quality</span>
        <span className="text-xs text-surface-400 tabular-nums">{total} sets · {windowDays}d</span>
      </div>

      <div className="flex-shrink-0">
        <div className="text-xs text-surface-400 font-medium mb-1">Set type</div>
        <div className="flex w-full h-5 rounded-md overflow-hidden bg-surface-800/40">
          {typeOrder.map((t) => {
            const c = types.get(t) ?? 0;
            const pct = total > 0 ? (c / total) * 100 : 0;
            if (pct === 0) return null;
            return (
              <div
                key={t}
                style={{ width: `${pct}%`, backgroundColor: TYPE_PALETTE[t] ?? "var(--color-surface-500)" }}
                title={`${t}: ${c} (${pct.toFixed(0)}%)`}
              />
            );
          })}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-xs text-surface-300">
          {typeOrder.map((t) => {
            const c = types.get(t) ?? 0;
            if (c === 0) return null;
            return (
              <span key={t} className="inline-flex items-center gap-1 font-medium tabular-nums">
                <span className="inline-block w-2 h-2 rounded-sm" style={{ backgroundColor: TYPE_PALETTE[t] ?? "var(--color-surface-500)" }} />
                {t} {c}
              </span>
            );
          })}
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col">
        <div className="text-xs text-surface-400 font-medium mb-1">RPE (normal sets)</div>
        {rpeTotal === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs text-surface-500">No RPE logged</div>
        ) : (
          <div className="flex items-end gap-2 flex-1 min-h-0">
            {rpeBuckets.map((b, i) => {
              const c = rpe.get(b) ?? 0;
              const pct = (c / Math.max(...rpeBuckets.map((x) => rpe.get(x) ?? 0), 1)) * 100;
              return (
                <div key={b} className="flex-1 flex flex-col items-center gap-1">
                  <span className="text-xs tabular-nums text-surface-100 font-medium">{c}</span>
                  <div className="w-full rounded-sm" style={{ height: `${pct}%`, minHeight: 3, backgroundColor: RPE_PALETTE[i] ?? "var(--color-surface-500)" }} />
                  <span className="text-xs tabular-nums text-surface-400 font-medium">@{b}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
