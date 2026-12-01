import type { WidgetRenderProps } from "@/core/types/widget.js";
import {
  Cloud, Sun, Moon, CloudRain, CloudSnow, CloudLightning, CloudDrizzle,
  CloudFog, Wind, Droplets, Thermometer, SunDim, Umbrella,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import { EmptyState } from "./EmptyState.js";
import { parseDateValue, toFiniteNumber } from "./display-format.js";

/**
 * Map WMO weather codes to icons. Colors are semantic tokens (warning = sun /
 * storm, info = precipitation) so they hold contrast in light themes too.
 * `size` is 20 in the forecast strip; the hero condition icon is a deliberate
 * illustrative exception to the 12–20 icon tiers.
 */
function weatherIcon(code: number | null, isDay: boolean | null, size: number) {
  const c = code ?? 0;
  const props = { size, strokeWidth: 1.5, "aria-hidden": true as const };
  if (c === 0 || c === 1) {
    return isDay === false
      ? <Moon {...props} className="text-surface-300" />
      : <Sun {...props} className="text-warning-default" />;
  }
  if (c === 2) return <Cloud {...props} className="text-surface-300" />;
  if (c === 3) return <Cloud {...props} className="text-surface-400" />;
  if (c >= 45 && c <= 48) return <CloudFog {...props} className="text-surface-400" />;
  if (c >= 51 && c <= 57) return <CloudDrizzle {...props} className="text-info-default" />;
  if (c >= 61 && c <= 67) return <CloudRain {...props} className="text-info-default" />;
  if (c >= 71 && c <= 77) return <CloudSnow {...props} className="text-info-strong" />;
  if (c >= 80 && c <= 82) return <CloudRain {...props} className="text-info-default" />;
  if (c >= 85 && c <= 86) return <CloudSnow {...props} className="text-info-strong" />;
  if (c >= 95) return <CloudLightning {...props} className="text-warning-default" />;
  return <Sun {...props} className="text-warning-default" />;
}

export function WeatherWidget({ data, options, onUpdateOption, dimensions }: WidgetRenderProps) {
  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={Cloud}
        title="No weather data"
        hint="Add an Open-Meteo source in widget settings"
      />
    );
  }

  const today = data.rows[0]!;
  const sourceUnit: "C" | "F" = today.tempUnit === "C" ? "C" : "F";
  const displayUnit: "C" | "F" =
    options.temperatureUnit === "celsius" ? "C"
    : options.temperatureUnit === "fahrenheit" ? "F"
    : sourceUnit;
  const unit = displayUnit === "C" ? "°C" : "°F";
  // Open-Meteo pairs wind units with the temperature unit it was asked for.
  const windUnit = sourceUnit === "F" ? "mph" : "km/h";
  const convertTemp = (v: unknown): number | null => {
    const n = toFiniteNumber(v);
    if (n == null) return null;
    if (sourceUnit === displayUnit) return n;
    return sourceUnit === "F" ? ((n - 32) * 5) / 9 : (n * 9) / 5 + 32;
  };
  const round = (v: number | null) => (v != null ? Math.round(v) : "—");
  const toggleUnit = () => {
    onUpdateOption?.("temperatureUnit", displayUnit === "C" ? "fahrenheit" : "celsius");
  };

  const tempCurrent = convertTemp(today.tempCurrent);
  const tempMax = convertTemp(today.tempMax);
  const tempMin = convertTemp(today.tempMin);
  const feelsLike = convertTemp(today.feelsLike);
  const humidity = toFiniteNumber(today.humidity);
  const windSpeed = toFiniteNumber(today.windSpeed);
  const uvIndex = toFiniteNumber(today.uvIndex);
  const heroTemp =
    tempCurrent != null ? tempCurrent : tempMax != null && tempMin != null ? (tempMax + tempMin) / 2 : null;

  // Responsive: fit as many forecast days as the cell allows in one row
  // (≥ 52px each) and drop secondary rows when the cell is short.
  const showDetails = dimensions.height >= 110;
  const showForecast = dimensions.height >= 170;
  const forecastSlots = Math.max(0, Math.min(6, Math.floor((dimensions.width + 6) / 58)));
  const forecast = showForecast ? data.rows.slice(1, 1 + forecastSlots) : [];

  return (
    <div className="h-full flex flex-col justify-center gap-3 text-surface-200 overflow-hidden">
      {/* Current conditions */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex-shrink-0">
          {weatherIcon(toFiniteNumber(today.weatherCode), today.isDay as boolean | null, dimensions.width < 220 ? 28 : 40)}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-0.5">
            <span className="text-3xl font-light tracking-tight tabular-nums text-surface-50">
              {round(heroTemp)}
            </span>
            <button
              type="button"
              onClick={toggleUnit}
              aria-label={`Temperature in ${displayUnit === "C" ? "Celsius" : "Fahrenheit"} — switch to ${displayUnit === "C" ? "Fahrenheit" : "Celsius"}`}
              title={`Switch to ${displayUnit === "C" ? "Fahrenheit" : "Celsius"}`}
              className="text-lg text-surface-400 hover:text-surface-100 transition-colors duration-150 cursor-pointer rounded-md px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
            >
              {unit}
            </button>
          </div>
          <div className="text-xs text-surface-400 truncate">
            {String(today.weatherDescription ?? "")}
            {today.location ? ` · ${String(today.location)}` : ""}
          </div>
        </div>
        <div className="text-right text-xs text-surface-400 flex-shrink-0 space-y-0.5 tabular-nums">
          <div><span className="text-surface-500">H</span> {round(tempMax)}°</div>
          <div><span className="text-surface-500">L</span> {round(tempMin)}°</div>
        </div>
      </div>

      {/* Details row */}
      {showDetails && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-surface-400 tabular-nums">
          {feelsLike != null && (
            <span className="flex items-center gap-1" title="Feels like">
              <Thermometer size={12} aria-hidden /> Feels {Math.round(feelsLike)}°
            </span>
          )}
          {humidity != null && (
            <span className="flex items-center gap-1" title="Humidity">
              <Droplets size={12} aria-hidden /> {Math.round(humidity)}%
            </span>
          )}
          {windSpeed != null && (
            <span className="flex items-center gap-1" title="Max wind today">
              <Wind size={12} aria-hidden /> {Math.round(windSpeed)} {windUnit}
            </span>
          )}
          {uvIndex != null && (
            <span className="flex items-center gap-1" title="Max UV index today">
              <SunDim size={12} aria-hidden /> UV {Math.round(uvIndex)}
            </span>
          )}
        </div>
      )}

      {/* Forecast */}
      {forecast.length > 0 && (
        <div
          className="grid gap-1.5"
          style={{ gridTemplateColumns: `repeat(${forecast.length}, minmax(0, 1fr))` }}
        >
          {forecast.map((day, i) => {
            // "2026-11-30" is a calendar date — parse locally, or the weekday
            // label shifts back a day for anyone west of UTC.
            const d = parseDateValue(day.date);
            const dayName = d ? d.toLocaleDateString(undefined, { weekday: "short" }) : "—";
            const dayMax = convertTemp(day.tempMax);
            const dayMin = convertTemp(day.tempMin);
            const precip = toFiniteNumber(day.precipProbability);
            return (
              <div
                key={String(day.date ?? i)}
                className="flex flex-col items-center gap-1 py-2 px-1 rounded-lg bg-surface-800/40 min-w-0"
              >
                <span className="text-xs text-surface-300">{dayName}</span>
                {weatherIcon(toFiniteNumber(day.weatherCode), true, 20)}
                <div className="text-xs tabular-nums whitespace-nowrap">
                  <span className="text-surface-100">{round(dayMax)}°</span>
                  <span className="text-surface-500 mx-0.5">/</span>
                  <span className="text-surface-400">{round(dayMin)}°</span>
                </div>
                <span
                  className={cn(
                    "text-xs tabular-nums flex items-center gap-0.5",
                    precip != null && precip > 0 ? "text-info-default" : "invisible",
                  )}
                  title="Chance of precipitation"
                >
                  <Umbrella size={12} aria-hidden />
                  {precip != null ? Math.round(precip) : 0}%
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
