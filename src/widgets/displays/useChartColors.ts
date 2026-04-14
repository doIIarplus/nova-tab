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
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [themeId, mode]);
}
