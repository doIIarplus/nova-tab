import { Wind } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { cn } from "@/lib/cn.js";
import { EmptyState } from "./EmptyState.js";

interface AqiCategory {
  label: string;
  color: string;
  bgColor: string;
  ringColor: string;
  min: number;
  max: number;
  advice: string;
}

const AQI_CATEGORIES: AqiCategory[] = [
  { label: "Good", color: "text-green-400", bgColor: "bg-green-500/10", ringColor: "#22c55e", min: 0, max: 50, advice: "Air quality is satisfactory" },
  { label: "Moderate", color: "text-yellow-400", bgColor: "bg-yellow-500/10", ringColor: "#eab308", min: 51, max: 100, advice: "Acceptable for most people" },
  { label: "Unhealthy for Sensitive", color: "text-orange-400", bgColor: "bg-orange-500/10", ringColor: "#f97316", min: 101, max: 150, advice: "Sensitive groups may be affected" },
  { label: "Unhealthy", color: "text-red-400", bgColor: "bg-red-500/10", ringColor: "#ef4444", min: 151, max: 200, advice: "Everyone may feel effects" },
  { label: "Very Unhealthy", color: "text-purple-400", bgColor: "bg-purple-500/10", ringColor: "#a855f7", min: 201, max: 300, advice: "Health alert: significant risk" },
  { label: "Hazardous", color: "text-rose-300", bgColor: "bg-rose-500/10", ringColor: "#fb7185", min: 301, max: 500, advice: "Emergency conditions" },
];

function getCategory(aqi: number): AqiCategory {
  return AQI_CATEGORIES.find((c) => aqi >= c.min && aqi <= c.max) ?? AQI_CATEGORIES[AQI_CATEGORIES.length - 1]!;
}

export function AirQualityWidget({ data }: WidgetRenderProps) {
  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={Wind}
        title="No air quality data"
        hint="Connect an AirNow source"
      />
    );
  }

  // Find the primary AQI (highest among pollutants)
  const maxAqiRow = data.rows.reduce((best, row) =>
    (row.aqi as number) > ((best?.aqi as number) ?? -1) ? row : best,
    data.rows[0]!,
  );
  const aqi = (maxAqiRow.aqi as number) ?? 0;
  const cat = getCategory(aqi);
  const location = (maxAqiRow.location ?? maxAqiRow.reportingArea ?? "") as string;

  // Arc gauge parameters
  const radius = 50;
  const stroke = 8;
  const circumference = Math.PI * radius; // semicircle
  const progress = Math.min(aqi / 500, 1);
  const dashOffset = circumference * (1 - progress);

  return (
    <div className="h-full flex flex-col items-center justify-center gap-3 text-surface-200">
      {/* AQI arc gauge */}
      <div className="relative">
        <svg width={130} height={75} viewBox="0 0 130 75">
          {/* Background arc */}
          <path
            d="M 15 70 A 50 50 0 0 1 115 70"
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            className="text-surface-800"
          />
          {/* Colored progress arc */}
          <path
            d="M 15 70 A 50 50 0 0 1 115 70"
            fill="none"
            stroke={cat.ringColor}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: "stroke-dashoffset 0.8s ease" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-end pb-1">
          <span className={cn("text-3xl font-light tabular-nums", cat.color)}>
            {aqi}
          </span>
        </div>
      </div>

      {/* Label */}
      <div className="text-center space-y-1">
        <div className={cn("text-sm font-medium", cat.color)}>{cat.label}</div>
        <div className="text-xs text-surface-400">{cat.advice}</div>
      </div>

      {/* Pollutant breakdown */}
      {data.rows.length > 1 && (
        <div className="flex flex-wrap justify-center gap-2">
          {data.rows.map((row, i) => {
            const rowAqi = (row.aqi as number) ?? 0;
            const rowCat = getCategory(rowAqi);
            return (
              <div
                key={i}
                className={cn("px-2 py-1 rounded-md text-xs", rowCat.bgColor)}
              >
                <span className="text-surface-400">{row.parameter}: </span>
                <span className={cn("font-medium", rowCat.color)}>{rowAqi}</span>
              </div>
            );
          })}
        </div>
      )}

      {location && (
        <div className="text-xs text-surface-500">{location}</div>
      )}
    </div>
  );
}
