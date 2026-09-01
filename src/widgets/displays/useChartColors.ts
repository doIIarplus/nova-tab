import { useMemo } from "react";
import { useThemeStore } from "@/stores/theme-store.js";

function getCssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Theme-aware colors for Recharts (which requires raw color strings, not CSS vars). */
export function useChartColors() {
  const themeId = useThemeStore((s) => s.themeId);
  const mode = useThemeStore((s) => s.mode);

  return useMemo(() => {
    const tickColor = getCssVar("--color-surface-500") || "#9ca3af";
    const tooltipBg = getCssVar("--color-surface-900") || "rgba(15,15,25,0.95)";
    const tooltipText = getCssVar("--color-surface-200") || "#e5e7eb";
    const gridStroke = getCssVar("--color-surface-700") || "rgba(255,255,255,0.06)";
    const accent = getCssVar("--color-accent-400") || "#818cf8";

    const isLight =
      mode === "light" ||
      (mode === "system" &&
        typeof window !== "undefined" &&
        !window.matchMedia("(prefers-color-scheme: dark)").matches);

    // Categorical series palette. Slightly deeper shades on light grounds so
    // fills/strokes keep contrast against white.
    const palette = isLight
      ? [accent, "#0d9488", "#d97706", "#db2777", "#2563eb", "#7c3aed", "#059669", "#ea580c"]
      : [accent, "#2dd4bf", "#f59e0b", "#f472b6", "#60a5fa", "#a78bfa", "#34d399", "#fb923c"];

    // Minimum readable size across all chart text. Bumping these here
    // propagates to every widget that uses useChartColors().
    return {
      tick: { fill: tickColor, fontSize: 12 },
      axisLine: { stroke: gridStroke },
      grid: gridStroke,
      tooltip: {
        background: tooltipBg,
        border: `1px solid ${gridStroke}`,
        borderRadius: 8,
        color: tooltipText,
        fontSize: 13,
      },
      legend: { fontSize: 12, color: tickColor },
      label: { fill: tickColor, fontSize: 12 },
      accent,
      palette,
      positive: isLight ? "#059669" : "#10b981",
      negative: isLight ? "#dc2626" : "#ef4444",
      warning: isLight ? "#d97706" : "#f59e0b",
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [themeId, mode]);
}
