import { useMemo } from "react";
import { Dumbbell } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { parseLocalDate } from "./hevy-shared.js";
import { SectionHeading } from "./health-helpers.js";
import { EmptyState } from "./EmptyState.js";

/**
 * Two stacks: (a) % of normal/warmup/dropset/failure across all sets in
 * window, (b) RPE histogram for normal sets only.
 *
 * Display options:
 * - `windowDays` (default 30)
 */

const TYPE_ORDER = ["warmup", "normal", "dropset", "failure"] as const;

const TYPE_META: Record<string, { label: string; color: string }> = {
  warmup: { label: "Warm-up", color: "var(--color-surface-600)" },
  normal: { label: "Working", color: "var(--color-accent-500)" },
  dropset: { label: "Drop set", color: "var(--color-warning-default)" },
  failure: { label: "Failure", color: "var(--color-danger-default)" },
};

/** RPE ramp: easy → hard on the semantic scale. Bucket 6 collects ≤6. */
const RPE_BUCKETS = [6, 7, 8, 9, 10] as const;
const RPE_COLORS = [
  "var(--color-info-default)",
  "var(--color-success-default)",
  "var(--color-warning-default)",
  "color-mix(in oklch, var(--color-warning-default), var(--color-danger-default))",
  "var(--color-danger-default)",
];

export function HevySetQuality({ data, options }: WidgetRenderProps) {
  const windowDays = Math.max(7, Number(options.windowDays ?? 30) || 30);

  const { types, total, rpe, rpeTotal } = useMemo(() => {
    if (!data || data.rows.length === 0) {
      return { types: new Map<string, number>(), total: 0, rpe: new Map<number, number>(), rpeTotal: 0 };
    }
    const cutoff = Date.now() - windowDays * 86400000;
    const types = new Map<string, number>();
    const rpe = new Map<number, number>();
    let total = 0;
    let rpeTotal = 0;
    for (const r of data.rows) {
      const d = parseLocalDate(r.date);
      if (!d || d.getTime() < cutoff) continue;
      const t = String(r.setType ?? "normal");
      types.set(t, (types.get(t) ?? 0) + 1);
      total += 1;
      if (t === "normal" && typeof r.rpe === "number" && r.rpe > 0) {
        // Everything at or below 6 shares the first bar — RPE 5 sets used to
        // count toward the total but appear in no bar at all.
        const bucket = Math.min(10, Math.max(6, Math.floor(r.rpe)));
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
        title={`No sets in the last ${windowDays}d`}
        hint="Bind the Hevy connector (sets mode) in widget settings"
      />
    );
  }

  const rpeMax = Math.max(...RPE_BUCKETS.map((b) => rpe.get(b) ?? 0), 1);
  // Unknown set types (anything Hevy adds later) still get counted & shown.
  const typeKeys = [
    ...TYPE_ORDER,
    ...[...types.keys()].filter((t) => !(TYPE_ORDER as readonly string[]).includes(t)),
  ];

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      <SectionHeading meta={`${total.toLocaleString()} sets · ${windowDays}d`}>Set quality</SectionHeading>

      <div className="flex-shrink-0">
        <div className="text-xs text-surface-400 font-medium mb-1.5">Set type</div>
        <div className="flex w-full h-3 rounded-full overflow-hidden bg-surface-800/40">
          {typeKeys.map((t) => {
            const c = types.get(t) ?? 0;
            const pct = (c / total) * 100;
            if (pct === 0) return null;
            const meta = TYPE_META[t] ?? { label: t, color: "var(--color-surface-500)" };
            return (
              <div
                key={t}
                style={{ width: `${pct}%`, backgroundColor: meta.color }}
                title={`${meta.label}: ${c} (${Math.round(pct)}%)`}
              />
            );
          })}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-xs text-surface-300">
          {typeKeys.map((t) => {
            const c = types.get(t) ?? 0;
            if (c === 0) return null;
            const meta = TYPE_META[t] ?? { label: t, color: "var(--color-surface-500)" };
            return (
              <span key={t} className="inline-flex items-center gap-1.5 font-medium tabular-nums">
                <span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: meta.color }} aria-hidden />
                {meta.label}
                <span className="text-surface-400">{Math.round((c / total) * 100)}%</span>
              </span>
            );
          })}
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col">
        <div className="text-xs text-surface-400 font-medium mb-1.5">RPE (working sets)</div>
        {rpeTotal === 0 ? (
          <div className="flex-1 min-h-0">
            <EmptyState icon={Dumbbell} title="No RPE logged" hint="Log RPE on working sets in Hevy to see effort" />
          </div>
        ) : (
          <div className="flex gap-2 flex-1 min-h-[56px]">
            {RPE_BUCKETS.map((b, i) => {
              const c = rpe.get(b) ?? 0;
              const label = b === 6 ? "≤6" : `${b}`;
              return (
                <div
                  key={b}
                  className="flex-1 min-w-0 flex flex-col items-center gap-1"
                  title={`RPE ${label}: ${c} set${c === 1 ? "" : "s"}`}
                >
                  <span className="text-xs tabular-nums text-surface-100 font-medium">{c}</span>
                  {/* Definite-height track so the % height resolves (the old
                      items-end layout collapsed every bar to its 3px min). */}
                  <div className="relative w-full flex-1 min-h-0">
                    <div
                      className="absolute inset-x-0 bottom-0 rounded-t-md"
                      style={{
                        height: `max(3px, ${(c / rpeMax) * 100}%)`,
                        backgroundColor: RPE_COLORS[i] ?? "var(--color-surface-500)",
                      }}
                    />
                  </div>
                  <span className="text-xs tabular-nums text-surface-400 font-medium">@{label}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
