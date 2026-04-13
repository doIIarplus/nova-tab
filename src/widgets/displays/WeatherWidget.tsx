import type { WidgetRenderProps } from "@/core/types/widget.js";
import {
  Cloud, Sun, CloudRain, CloudSnow, CloudLightning, CloudDrizzle,
  CloudFog, Wind, Droplets, Thermometer, Eye,
} from "lucide-react";
import { cn } from "@/lib/cn.js";

/** Map WMO weather codes to icons and categories */
function weatherIcon(code: number | null, isDay: boolean | null, size = 28) {
  const c = code ?? 0;
  const props = { size, strokeWidth: 1.5 };
  if (c === 0 || c === 1) return isDay === false ? <Sun {...props} className="text-indigo-300" /> : <Sun {...props} className="text-yellow-400" />;
  if (c === 2) return <Cloud {...props} className="text-surface-300" />;
  if (c === 3) return <Cloud {...props} className="text-surface-400" />;
  if (c >= 45 && c <= 48) return <CloudFog {...props} className="text-surface-400" />;
  if (c >= 51 && c <= 57) return <CloudDrizzle {...props} className="text-blue-300" />;
  if (c >= 61 && c <= 67) return <CloudRain {...props} className="text-blue-400" />;
  if (c >= 71 && c <= 77) return <CloudSnow {...props} className="text-blue-200" />;
  if (c >= 80 && c <= 82) return <CloudRain {...props} className="text-blue-400" />;
  if (c >= 85 && c <= 86) return <CloudSnow {...props} className="text-blue-200" />;
  if (c >= 95) return <CloudLightning {...props} className="text-yellow-300" />;
  return <Sun {...props} className="text-yellow-400" />;
}

export function WeatherWidget({ data, options, onUpdateOption }: WidgetRenderProps) {
  if (!data || data.rows.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        No weather data — connect an Open-Meteo source
      </div>
    );
  }

  const today = data.rows[0]!;
  const forecast = data.rows.slice(1, 7);
  const sourceUnit: "C" | "F" = today.tempUnit === "C" ? "C" : "F";
  const displayUnit: "C" | "F" =
    options.temperatureUnit === "celsius" ? "C"
    : options.temperatureUnit === "fahrenheit" ? "F"
    : sourceUnit;
  const unit = displayUnit === "C" ? "°C" : "°F";
  const convertTemp = (v: unknown): number | null => {
    if (v == null || typeof v !== "number") return null;
    if (sourceUnit === displayUnit) return v;
    return sourceUnit === "F" ? ((v - 32) * 5) / 9 : (v * 9) / 5 + 32;
  };
  const toggleUnit = () => {
    onUpdateOption?.("temperatureUnit", displayUnit === "C" ? "fahrenheit" : "celsius");
  };

  const tempCurrent = convertTemp(today.tempCurrent);
  const tempMax = convertTemp(today.tempMax);
  const tempMin = convertTemp(today.tempMin);
  const feelsLike = convertTemp(today.feelsLike);

  return (
    <div className="h-full flex flex-col justify-center gap-3 text-surface-200 overflow-hidden">
      {/* Current conditions */}
      <div className="flex items-center gap-3">
        <div className="flex-shrink-0">
          {weatherIcon(today.weatherCode as number, today.isDay as boolean | null, 40)}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-light tabular-nums">
              {tempCurrent != null ? Math.round(tempCurrent) : tempMax != null && tempMin != null ? Math.round((tempMax + tempMin) / 2) : "—"}
              <button
                type="button"
                onClick={toggleUnit}
                title={`Switch to ${displayUnit === "C" ? "Fahrenheit" : "Celsius"}`}
                className="text-lg text-surface-400 hover:text-surface-100 transition-colors cursor-pointer"
              >
                {unit}
              </button>
            </span>
          </div>
          <div className="text-xs text-surface-400 truncate">
            {today.weatherDescription as string}
            {today.location ? ` · ${today.location}` : ""}
          </div>
        </div>
        <div className="text-right text-xs text-surface-400 flex-shrink-0 space-y-0.5">
          <div>H: {tempMax != null ? Math.round(tempMax) : "—"}{unit}</div>
          <div>L: {tempMin != null ? Math.round(tempMin) : "—"}{unit}</div>
        </div>
      </div>

      {/* Details row */}
      <div className="flex items-center gap-3 text-xs text-surface-400">
        {feelsLike != null && (
          <span className="flex items-center gap-1">
            <Thermometer size={11} /> Feels {Math.round(feelsLike)}{unit}
          </span>
        )}
        {today.humidity != null && (
          <span className="flex items-center gap-1">
            <Droplets size={11} /> {today.humidity}%
          </span>
        )}
        {today.windSpeed != null && (
          <span className="flex items-center gap-1">
            <Wind size={11} /> {Math.round(today.windSpeed as number)}
          </span>
        )}
        {today.uvIndex != null && (
          <span className="flex items-center gap-1">
            <Eye size={11} /> UV {today.uvIndex}
          </span>
        )}
      </div>

      {/* Forecast */}
      {forecast.length > 0 && (
        <div className="flex-1 min-h-0">
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
            {forecast.map((day, i) => {
              const d = new Date(day.date as string);
              const dayName = d.toLocaleDateString("en-US", { weekday: "short" });
              const dayMax = convertTemp(day.tempMax);
              const dayMin = convertTemp(day.tempMin);
              return (
                <div
                  key={i}
                  className="flex flex-col items-center gap-1 py-2 px-1 rounded-lg bg-surface-800/40"
                >
                  <span className="text-[10px] text-surface-400 uppercase">{dayName}</span>
                  {weatherIcon(day.weatherCode as number, true, 18)}
                  <div className="text-xs tabular-nums">
                    <span className="text-surface-200">{dayMax != null ? Math.round(dayMax) : "—"}°</span>
                    <span className="text-surface-500 mx-0.5">/</span>
                    <span className="text-surface-500">{dayMin != null ? Math.round(dayMin) : "—"}°</span>
                  </div>
                  {day.precipProbability != null && (day.precipProbability as number) > 0 && (
                    <span className="text-[9px] text-blue-400">
                      {day.precipProbability}%
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
