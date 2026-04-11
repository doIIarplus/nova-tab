import { useMemo } from "react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { cn } from "@/lib/cn.js";
import { Moon, Activity, Zap, Heart } from "lucide-react";

/** SVG ring gauge component */
function ScoreRing({
  score,
  label,
  color,
  icon,
  size = 90,
}: {
  score: number | null;
  label: string;
  color: string;
  icon: React.ReactNode;
  size?: number;
}) {
  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = score != null ? Math.min(score / 100, 1) : 0;
  const dashOffset = circumference * (1 - progress);

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-surface-800"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: "stroke-dashoffset 0.8s ease" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          {icon}
          <span className="text-lg font-light tabular-nums text-surface-200 mt-0.5">
            {score ?? "—"}
          </span>
        </div>
      </div>
      <span className="text-[10px] text-surface-400 uppercase tracking-wider">{label}</span>
    </div>
  );
}

function StatRow({ label, value, unit }: { label: string; value: string | number | null; unit?: string }) {
  if (value == null) return null;
  return (
    <div className="flex items-center justify-between py-1 border-b border-surface-800/50 last:border-0">
      <span className="text-xs text-surface-400">{label}</span>
      <span className="text-xs text-surface-200 tabular-nums font-medium">
        {typeof value === "number" ? value.toFixed(1) : value}
        {unit && <span className="text-surface-500 ml-0.5">{unit}</span>}
      </span>
    </div>
  );
}

export function OuraWidget({ data, options }: WidgetRenderProps) {
  if (!data || data.rows.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        No Oura data — connect an Oura Ring source
      </div>
    );
  }

  // Determine data type from the available fields
  const fields = Object.keys(data.fields);
  const isSleep = fields.includes("totalSleep");
  const isActivity = fields.includes("steps");
  const isReadiness = fields.includes("recoveryIndex");
  const isHeartRate = fields.includes("bpm");

  // Show the most recent entry (last row)
  const latest = data.rows[data.rows.length - 1]!;

  // Trend: scores from last 7 entries
  const trend = useMemo(() => {
    return data.rows.slice(-7).map((r) => ({
      date: (r.date ?? r.timestamp ?? "") as string,
      score: (r.score ?? r.bpm ?? 0) as number,
    }));
  }, [data.rows]);

  if (isHeartRate) {
    return <HeartRateView data={data} />;
  }

  const score = latest.score as number | null;

  return (
    <div className="h-full flex flex-col justify-center gap-3 overflow-hidden">
      {/* Score rings */}
      <div className="flex items-center justify-center gap-4 pt-1">
        {isSleep && (
          <ScoreRing
            score={score}
            label="Sleep"
            color="#818cf8"
            icon={<Moon size={14} className="text-indigo-400" />}
          />
        )}
        {isActivity && (
          <ScoreRing
            score={score}
            label="Activity"
            color="#34d399"
            icon={<Activity size={14} className="text-emerald-400" />}
          />
        )}
        {isReadiness && (
          <ScoreRing
            score={score}
            label="Readiness"
            color="#60a5fa"
            icon={<Zap size={14} className="text-blue-400" />}
          />
        )}
      </div>

      {/* Details */}
      <div className="flex-1 min-h-0 overflow-auto px-1">
        {isSleep && (
          <>
            <StatRow label="Total Sleep" value={latest.totalSleep as number | null} unit="hrs" />
            <StatRow label="Deep Sleep" value={latest.deepSleep as number | null} unit="hrs" />
            <StatRow label="REM Sleep" value={latest.remSleep as number | null} unit="hrs" />
            <StatRow label="Efficiency" value={latest.efficiency as number | null} unit="%" />
            <StatRow label="Avg HR" value={latest.averageHR as number | null} unit="bpm" />
            <StatRow label="Avg HRV" value={latest.averageHRV as number | null} unit="ms" />
            <StatRow label="Lowest HR" value={latest.lowestHR as number | null} unit="bpm" />
          </>
        )}
        {isActivity && (
          <>
            <StatRow label="Steps" value={latest.steps as number | null} />
            <StatRow label="Active Cal" value={latest.activeCalories as number | null} unit="kcal" />
            <StatRow label="Total Cal" value={latest.totalCalories as number | null} unit="kcal" />
            <StatRow label="High Activity" value={latest.highActivity as number | null} unit="min" />
            <StatRow label="Medium Activity" value={latest.mediumActivity as number | null} unit="min" />
            <StatRow label="Low Activity" value={latest.lowActivity as number | null} unit="min" />
          </>
        )}
        {isReadiness && (
          <>
            <StatRow label="HRV Balance" value={latest.hrvBalance as number | null} />
            <StatRow label="Resting HR" value={latest.restingHeartRate as number | null} unit="bpm" />
            <StatRow label="Recovery" value={latest.recoveryIndex as number | null} />
            <StatRow label="Sleep Balance" value={latest.sleepBalance as number | null} />
            <StatRow label="Temp Deviation" value={latest.temperatureDeviation as number | null} unit="°" />
          </>
        )}
      </div>

      {/* Mini trend */}
      {trend.length > 1 && !isHeartRate && (
        <div className="flex items-end gap-0.5 h-6 px-1">
          {trend.map((t, i) => {
            const max = Math.max(...trend.map((x) => x.score), 1);
            const h = Math.max(4, (t.score / max) * 24);
            return (
              <div
                key={i}
                className={cn(
                  "flex-1 rounded-sm transition-all",
                  i === trend.length - 1 ? "bg-accent-500/60" : "bg-surface-700",
                )}
                style={{ height: h }}
                title={`${t.date}: ${t.score}`}
              />
            );
          })}
        </div>
      )}

      {/* Date */}
      <div className="text-[10px] text-surface-500 text-center">
        {(latest.date ?? "") as string}
      </div>
    </div>
  );
}

/** Special view for heart rate data */
function HeartRateView({ data }: { data: NonNullable<WidgetRenderProps["data"]> }) {
  const rows = data.rows;
  const latest = rows[rows.length - 1]!;
  const bpm = latest.bpm as number;

  const avg = useMemo(() => {
    const vals = rows.map((r) => r.bpm as number).filter(Boolean);
    return vals.length > 0 ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
  }, [rows]);

  const min = useMemo(() => {
    const vals = rows.map((r) => r.bpm as number).filter(Boolean);
    return vals.length > 0 ? Math.min(...vals) : null;
  }, [rows]);

  const max = useMemo(() => {
    const vals = rows.map((r) => r.bpm as number).filter(Boolean);
    return vals.length > 0 ? Math.max(...vals) : null;
  }, [rows]);

  return (
    <div className="h-full flex flex-col items-center justify-center gap-3">
      <Heart size={20} className="text-red-400" />
      <div className="text-center">
        <div className="text-3xl font-light tabular-nums text-surface-200">
          {bpm}
          <span className="text-sm text-surface-400 ml-1">bpm</span>
        </div>
        <div className="text-xs text-surface-500 mt-1">Latest reading</div>
      </div>
      <div className="flex items-center gap-4 text-xs text-surface-400 tabular-nums">
        {min != null && <span>Min: {min}</span>}
        {avg != null && <span>Avg: {avg}</span>}
        {max != null && <span>Max: {max}</span>}
      </div>
      <div className="text-[10px] text-surface-500">
        {rows.length} readings
      </div>
    </div>
  );
}
