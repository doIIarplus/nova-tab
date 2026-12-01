import { Wind } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import type { NormalizedRecord } from "@/core/types/common.js";
import { EmptyState } from "./EmptyState.js";
import { toFiniteNumber } from "./display-format.js";

interface AqiCategory {
  label: string;
  /** CSS color — theme-aware (built from semantic tokens), usable in SVG + text. */
  color: string;
  min: number;
  max: number;
  advice: string;
}

/**
 * US EPA AQI bands — a genuinely categorical scale, centralized here. Colors
 * derive from the semantic tokens so each band keeps contrast in light mode
 * (raw yellow-400 text was unreadable on pale themes):
 * green → success, yellow → warning, orange → warning/danger mix,
 * red → danger, purple → danger/info mix, maroon → danger toward text color.
 */
const AQI_CATEGORIES: AqiCategory[] = [
  { label: "Good", color: "var(--color-success-default)", min: 0, max: 50, advice: "Air quality is satisfactory" },
  { label: "Moderate", color: "var(--color-warning-default)", min: 51, max: 100, advice: "Acceptable for most people" },
  { label: "Unhealthy for sensitive groups", color: "color-mix(in oklch, var(--color-warning-default), var(--color-danger-default))", min: 101, max: 150, advice: "Sensitive groups may be affected" },
  { label: "Unhealthy", color: "var(--color-danger-default)", min: 151, max: 200, advice: "Everyone may feel effects" },
  { label: "Very unhealthy", color: "color-mix(in oklch, var(--color-danger-default), var(--color-info-default))", min: 201, max: 300, advice: "Health alert: significant risk" },
  { label: "Hazardous", color: "color-mix(in oklch, var(--color-danger-default) 65%, var(--color-surface-50))", min: 301, max: Infinity, advice: "Emergency conditions" },
];

function getCategory(aqi: number): AqiCategory {
  // Bands are contiguous integers; round so 50.5 isn't "between" bands.
  const v = Math.round(aqi);
  return AQI_CATEGORIES.find((c) => v >= c.min && v <= c.max) ?? AQI_CATEGORIES[AQI_CATEGORIES.length - 1]!;
}

/** AirNow reports -1 for "no reading"; treat that and null/NaN as missing. */
function readAqi(row: NormalizedRecord): number | null {
  const n = toFiniteNumber(row.aqi);
  return n != null && n >= 0 ? n : null;
}

export function AirQualityWidget({ data, dimensions }: WidgetRenderProps) {
  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={Wind}
        title="No air quality data"
        hint="Add an AirNow source in widget settings"
      />
    );
  }

  const readings = data.rows
    .map((row) => ({ row, aqi: readAqi(row) }))
    .filter((r): r is { row: NormalizedRecord; aqi: number } => r.aqi != null);

  if (readings.length === 0) {
    return (
      <EmptyState
        icon={Wind}
        title="No current reading"
        hint="The station hasn't reported an AQI yet — check back soon"
      />
    );
  }

  // Primary AQI is the highest among pollutants (EPA convention).
  const primary = readings.reduce((best, r) => (r.aqi > best.aqi ? r : best), readings[0]!);
  const aqi = Math.round(primary.aqi);
  const cat = getCategory(aqi);
  const location = String(primary.row.location ?? primary.row.reportingArea ?? "");

  // Arc gauge parameters
  const radius = 50;
  const stroke = 8;
  const circumference = Math.PI * radius; // semicircle
  const progress = Math.min(aqi / 500, 1);
  const dashOffset = circumference * (1 - progress);

  const showAdvice = dimensions.height >= 170;
  const showBreakdown = readings.length > 1 && dimensions.height >= 210;

  return (
    <div className="h-full flex flex-col items-center justify-center gap-2 text-surface-200 overflow-hidden">
      {/* AQI arc gauge */}
      <div className="relative w-full max-w-[130px] shrink min-h-0">
        <svg
          viewBox="0 0 130 75"
          className="w-full h-auto block"
          role="img"
          aria-label={`Air quality index ${aqi}, ${cat.label}`}
        >
          <path
            d="M 15 70 A 50 50 0 0 1 115 70"
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            strokeLinecap="round"
            className="text-surface-800"
          />
          <path
            d="M 15 70 A 50 50 0 0 1 115 70"
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ stroke: cat.color, transition: "stroke-dashoffset 300ms ease-out" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-end">
          <span
            className="text-3xl font-light tracking-tight tabular-nums leading-none"
            style={{ color: cat.color }}
          >
            {aqi}
          </span>
        </div>
      </div>

      {/* Label */}
      <div className="text-center space-y-0.5 px-2 max-w-full">
        <div className="text-sm font-medium truncate" style={{ color: cat.color }}>
          {cat.label}
        </div>
        {showAdvice && <div className="text-xs text-surface-400">{cat.advice}</div>}
      </div>

      {/* Pollutant breakdown */}
      {showBreakdown && (
        <div className="flex flex-wrap justify-center gap-1.5">
          {readings.map(({ row, aqi: rowAqi }, i) => {
            const rowCat = getCategory(rowAqi);
            return (
              <div
                key={`${String(row.parameter ?? "")}-${i}`}
                className="flex items-center gap-1.5 px-2 py-1 rounded-md text-xs"
                style={{ backgroundColor: `color-mix(in oklch, ${rowCat.color} 14%, transparent)` }}
                title={`${String(row.parameter ?? "")}: ${rowCat.label}`}
              >
                <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: rowCat.color }} aria-hidden />
                <span className="text-surface-300">{String(row.parameter ?? "—")}</span>
                <span className="font-medium tabular-nums text-surface-100">{Math.round(rowAqi)}</span>
              </div>
            );
          })}
        </div>
      )}

      {location && dimensions.height >= 140 && (
        <div className="text-xs text-surface-400 truncate max-w-full px-2">{location}</div>
      )}
    </div>
  );
}
