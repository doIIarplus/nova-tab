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
import {
  groupByExercise,
  formatShort,
  formatMonthDay,
  localDayKey,
  parseLocalDate,
} from "./hevy-shared.js";
import { DeltaChip } from "./health-helpers.js";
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
interface Point {
  date: string;
  e1rm: number;
  volume: number;
  rolling: number | null;
}

export function HevyExercise1RMTrend({ data, options }: WidgetRenderProps) {
  const chart = useChartColors();
  const requested = (options.exercise as string) || "";
  const windowDays = Math.max(7, Number(options.windowDays ?? 180) || 180);
  const showRolling = options.showRollingAvg !== false;

  const { exercise, points, unit, prDates } = useMemo(() => {
    const empty = { exercise: "", points: [] as Point[], unit: "lbs", prDates: new Set<string>() };
    if (!data || data.rows.length === 0) return empty;
    const cutoffMs = Date.now() - windowDays * 86400000;
    const inWindow = (r: { date?: unknown }) => {
      const d = parseLocalDate(r.date);
      return d != null && d.getTime() >= cutoffMs;
    };
    const grouped = groupByExercise(data.rows.filter(inWindow));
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
    if (!chosen) return empty;

    const isWorking = (r: { setType?: unknown }) => String(r.setType ?? "normal") !== "warmup";
    // All-time best BEFORE the window, so the first session shown isn't
    // automatically flagged as a "PR".
    let priorBest = 0;
    for (const r of data.rows) {
      if (String(r.exerciseTitle ?? "") !== chosen || !isWorking(r) || inWindow(r)) continue;
      if (typeof r.estimated1RM === "number" && r.estimated1RM > priorBest) priorBest = r.estimated1RM;
    }

    // Per session (local calendar day): best e1rm + summed working volume
    const bySession = new Map<string, { e1rm: number; volume: number }>();
    let unit = "lbs";
    for (const s of (grouped.get(chosen) ?? []).filter(isWorking)) {
      unit = String(s.weightUnits ?? unit);
      const day = localDayKey(s.date);
      if (!day) continue;
      const e1rm = typeof s.estimated1RM === "number" ? s.estimated1RM : 0;
      const volume = typeof s.volume === "number" ? s.volume : 0;
      const cur = bySession.get(day) ?? { e1rm: 0, volume: 0 };
      cur.e1rm = Math.max(cur.e1rm, e1rm);
      cur.volume += volume;
      bySession.set(day, cur);
    }
    // Sessions with no est-1RM (bodyweight / timed sets) would plot at 0 and
    // wreck the y-axis — drop them.
    const sorted = [...bySession.entries()]
      .filter(([, v]) => v.e1rm > 0)
      .sort((a, b) => a[0].localeCompare(b[0]));
    const points: Point[] = sorted.map(([date, v], i, arr) => {
      const rollWindow = arr.slice(Math.max(0, i - 3), i + 1);
      const rollAvg = rollWindow.reduce((s, [, x]) => s + x.e1rm, 0) / rollWindow.length;
      return {
        date,
        e1rm: Math.round(v.e1rm),
        volume: v.volume,
        rolling: showRolling ? Math.round(rollAvg) : null,
      };
    });
    const prDates = new Set<string>();
    let best = priorBest;
    points.forEach((p, i) => {
      // With no history before the window, the first session is a baseline.
      if (p.e1rm > best && (i > 0 || priorBest > 0)) prDates.add(p.date);
      if (p.e1rm > best) best = p.e1rm;
    });
    return { exercise: chosen, points, unit, prDates };
  }, [data, requested, windowDays, showRolling]);

  if (!data || points.length === 0) {
    return (
      <EmptyState
        icon={TrendingUp}
        title={requested ? `No 1RM data for ${requested}` : "No 1RM data"}
        hint={
          data && data.rows.length > 0
            ? `No weighted sets in the last ${windowDays} days`
            : "Bind the Hevy connector (sets mode) in widget settings"
        }
      />
    );
  }

  const current = points[points.length - 1]!;
  const first = points[0]!;

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      <div className="flex items-start justify-between flex-shrink-0 gap-2">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-surface-100 truncate">{exercise}</div>
          <div className="text-xs text-surface-400 tabular-nums">
            {points.length} session{points.length === 1 ? "" : "s"} · last {windowDays}d
          </div>
        </div>
        <div className="text-right flex-shrink-0 flex flex-col items-end gap-1">
          <div className="text-2xl font-light tracking-tight tabular-nums text-surface-50 leading-none">
            {current.e1rm}
            <span className="text-xs text-surface-400 ml-1 tracking-normal">{unit}</span>
          </div>
          {points.length > 1 ? (
            <DeltaChip
              current={current.e1rm}
              baseline={first.e1rm}
              percent
              suffix={`since ${formatMonthDay(first.date)}`}
            />
          ) : (
            <div className="text-xs text-surface-400">est 1RM</div>
          )}
        </div>
      </div>
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid stroke={chart.grid} strokeDasharray={chart.gridDash} vertical={false} />
            <XAxis
              dataKey="date"
              tick={chart.tick}
              stroke={chart.axisLine.stroke}
              tickFormatter={(d: string) => formatMonthDay(d)}
              minTickGap={24}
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
            <Line type="monotone" dataKey="e1rm" name="Est. 1RM" stroke={chart.accent} strokeWidth={2} dot={{ r: 3, fill: chart.accent }} />
            {showRolling && (
              <Line type="monotone" dataKey="rolling" name="4-session avg" stroke={chart.tick.fill} strokeDasharray="4 3" strokeWidth={1.5} dot={false} />
            )}
            {points.map((p) =>
              prDates.has(p.date) ? (
                <ReferenceDot key={p.date} x={p.date} y={p.e1rm} r={5} fill={chart.warning} stroke="none" />
              ) : null,
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="flex items-center gap-1 text-xs text-surface-300 font-medium tabular-nums flex-shrink-0">
        <Trophy size={12} className="text-amber-400 fill-amber-400" aria-hidden />
        {prDates.size} PR{prDates.size === 1 ? "" : "s"} in window
      </div>
    </div>
  );
}
