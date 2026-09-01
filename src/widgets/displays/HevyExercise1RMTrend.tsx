import { useMemo } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceDot,
} from "recharts";
import { Trophy, TrendingUp } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { groupByExercise, formatShort } from "./hevy-shared.js";
import { useChartColors } from "./useChartColors.js";
import { ChartTooltip } from "./ChartTooltip.js";
import { EmptyState } from "./EmptyState.js";

/**
 * Best-set est-1RM trend for a single exercise. Defaults to the most-frequent
 * exercise in the visible window. PR markers are drawn on session points where
 * a new all-time est-1RM was hit.
 *
 * Display options:
 * - `exercise` (string) — exact exerciseTitle; "" = auto-pick most frequent
 * - `windowDays` (default 180)
 * - `showRollingAvg` (default true)
 */
export function HevyExercise1RMTrend({ data, options }: WidgetRenderProps) {
  const chart = useChartColors();
  const requested = (options.exercise as string) || "";
  const windowDays = Math.max(7, Number(options.windowDays ?? 180) || 180);
  const showRolling = options.showRollingAvg !== false;

  const { exercise, points, unit, prDates } = useMemo(() => {
    if (!data || data.rows.length === 0) {
      return { exercise: "", points: [] as { date: string; e1rm: number; volume: number; rolling: number | null }[], unit: "lbs", prDates: new Set<string>() };
    }
    const cutoffMs = Date.now() - windowDays * 86400000;
    const filtered = data.rows.filter((r) => {
      const d = String(r.date ?? "");
      return d && new Date(d).getTime() >= cutoffMs;
    });
    const grouped = groupByExercise(filtered);
    let chosen = requested && grouped.has(requested) ? requested : "";
    if (!chosen) {
      let bestCount = 0;
      for (const [name, rows] of grouped) {
        if (rows.length > bestCount) {
          bestCount = rows.length;
          chosen = name;
        }
      }
    }
    if (!chosen) return { exercise: "", points: [], unit: "lbs", prDates: new Set<string>() };

    const sets = (grouped.get(chosen) ?? []).filter((r) => {
      const t = String(r.setType ?? "normal");
      return t !== "warmup";
    });
    // Per session: best e1rm + summed working volume
    const bySession = new Map<string, { e1rm: number; volume: number }>();
    let unit = "lbs";
    for (const s of sets) {
      unit = String(s.weightUnits ?? unit);
      const day = String(s.date ?? "").slice(0, 10);
      if (!day) continue;
      const e1rm = typeof s.estimated1RM === "number" ? s.estimated1RM : 0;
      const volume = typeof s.volume === "number" ? s.volume : 0;
      const cur = bySession.get(day) ?? { e1rm: 0, volume: 0 };
      cur.e1rm = Math.max(cur.e1rm, e1rm);
      cur.volume += volume;
      bySession.set(day, cur);
    }
    const sorted = [...bySession.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const points = sorted.map(([date, v], i, arr) => {
      const rollWindow = arr.slice(Math.max(0, i - 3), i + 1);
      const rollAvg = rollWindow.reduce((s, [, x]) => s + x.e1rm, 0) / rollWindow.length;
      return { date, e1rm: Math.round(v.e1rm), volume: v.volume, rolling: showRolling ? Math.round(rollAvg) : null };
    });
    // PR detection
    const prDates = new Set<string>();
    let best = 0;
    for (const p of points) {
      if (p.e1rm > best) {
        prDates.add(p.date);
        best = p.e1rm;
      }
    }
    return { exercise: chosen, points, unit, prDates };
  }, [data, requested, windowDays, showRolling]);

  if (!data || points.length === 0) {
    return (
      <EmptyState
        icon={TrendingUp}
        title="No 1RM data"
        hint="Bind the Hevy connector in widget settings"
      />
    );
  }

  const current = points[points.length - 1]!;

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      <div className="flex items-baseline justify-between flex-shrink-0 gap-2">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-surface-100 truncate">{exercise}</div>
          <div className="text-xs text-surface-400 tabular-nums">
            {points.length} sessions · last {windowDays}d
          </div>
        </div>
        <div className="text-right flex-shrink-0">
          <div className="text-xl font-light tabular-nums text-accent-400 leading-none">
            {current.e1rm}<span className="text-xs text-surface-400 ml-1">{unit}</span>
          </div>
          <div className="text-xs text-surface-500 tabular-nums mt-1">est 1RM</div>
        </div>
      </div>
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid stroke={chart.grid} vertical={false} />
            <XAxis
              dataKey="date"
              tick={chart.tick}
              stroke={chart.axisLine.stroke}
              tickFormatter={(d: string) => formatShort(d).split(",")[0] ?? d}
            />
            <YAxis tick={chart.tick} stroke={chart.axisLine.stroke} domain={["auto", "auto"]} />
            <Tooltip
              content={
                <ChartTooltip
                  labelFormatter={(d) => formatShort(String(d ?? ""))}
                  valueFormatter={(v) => `${v} ${unit}`}
                />
              }
            />
            <Line type="monotone" dataKey="e1rm" name="est 1RM" stroke={chart.accent} strokeWidth={2} dot={{ r: 3, fill: chart.accent }} />
            {showRolling && (
              <Line type="monotone" dataKey="rolling" name="rolling avg" stroke={chart.tick.fill} strokeDasharray="4 3" strokeWidth={1.5} dot={false} />
            )}
            {points.map((p) =>
              prDates.has(p.date) ? (
                <ReferenceDot key={p.date} x={p.date} y={p.e1rm} r={5} fill={chart.warning} stroke="none" />
              ) : null,
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="flex items-center gap-1 text-xs text-amber-400 font-medium flex-shrink-0">
        <Trophy size={14} className="fill-amber-400" /> {prDates.size} PR{prDates.size === 1 ? "" : "s"} in window
      </div>
    </div>
  );
}
