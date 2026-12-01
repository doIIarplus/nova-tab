import { useMemo, useSyncExternalStore } from "react";
import { useThemeStore } from "@/stores/theme-store.js";

function getCssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// ─── Theme-change signal ───────────────────────────────────
// Theme CSS variables are written onto <html> by App in a passive effect, which
// runs *after* every chart has already rendered. Reading them inside a
// useMemo keyed on the store values therefore always saw the previous theme's
// colors (and never updated at all when the OS light/dark preference flipped
// in "system" mode). Instead, watch <html> for style / data-theme mutations
// and bump a version counter that charts subscribe to.

let themeVersion = 0;
const listeners = new Set<() => void>();
let observer: MutationObserver | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!observer && typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
    observer = new MutationObserver(() => {
      themeVersion++;
      for (const l of listeners) l();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "data-theme", "class"],
    });
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && observer) {
      observer.disconnect();
      observer = null;
    }
  };
}

const getSnapshot = () => themeVersion;

/** Theme-aware colors for Recharts (which requires raw color strings, not CSS vars). */
export function useChartColors() {
  const themeId = useThemeStore((s) => s.themeId);
  const mode = useThemeStore((s) => s.mode);
  const version = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return useMemo(() => {
    // STYLE_GUIDE §8: ticks surface-400, grid surface-800, tooltip surface-850.
    const tickColor = getCssVar("--color-surface-400") || "#9ca3af";
    const tooltipBg = getCssVar("--color-surface-850") || "rgba(15,15,25,0.95)";
    const tooltipText = getCssVar("--color-surface-100") || "#e5e7eb";
    const tooltipBorder = getCssVar("--color-surface-700") || "rgba(255,255,255,0.12)";
    const gridStroke = getCssVar("--color-surface-800") || "rgba(255,255,255,0.06)";
    const axisStroke = getCssVar("--color-surface-700") || "rgba(255,255,255,0.12)";
    const accent = getCssVar("--color-accent-400") || "#818cf8";

    const dataTheme =
      typeof document !== "undefined" ? document.documentElement.getAttribute("data-theme") : null;
    const isLight =
      dataTheme === "light" ||
      (dataTheme == null &&
        (mode === "light" ||
          (mode === "system" &&
            typeof window !== "undefined" &&
            !window.matchMedia("(prefers-color-scheme: dark)").matches)));

    // Categorical series palette. Slightly deeper shades on light grounds so
    // fills/strokes keep contrast against white.
    const palette = isLight
      ? [accent, "#0d9488", "#d97706", "#db2777", "#2563eb", "#7c3aed", "#059669", "#ea580c"]
      : [accent, "#2dd4bf", "#f59e0b", "#f472b6", "#60a5fa", "#a78bfa", "#34d399", "#fb923c"];

    // Semantic series colors come from the same tokens as the rest of the UI
    // (text-success-default etc.) so a red chart line matches a red delta chip.
    const positive = getCssVar("--color-success-default") || (isLight ? "#059669" : "#10b981");
    const negative = getCssVar("--color-danger-default") || (isLight ? "#dc2626" : "#ef4444");
    const warning = getCssVar("--color-warning-default") || (isLight ? "#d97706" : "#f59e0b");

    // Minimum readable size across all chart text. Bumping these here
    // propagates to every widget that uses useChartColors().
    return {
      tick: { fill: tickColor, fontSize: 12 },
      axisLine: { stroke: axisStroke },
      grid: gridStroke,
      /** Dash pattern for CartesianGrid (STYLE_GUIDE §8). */
      gridDash: "2 4",
      tooltip: {
        background: tooltipBg,
        border: `1px solid ${tooltipBorder}`,
        borderRadius: 8,
        color: tooltipText,
        fontSize: 12,
      },
      legend: { fontSize: 12, color: tickColor },
      label: { fill: tickColor, fontSize: 12 },
      accent,
      palette,
      positive,
      negative,
      warning,
      isLight,
    };
    // `version` bumps whenever <html> style/data-theme changes; themeId/mode
    // are kept as belt-and-braces deps.
  }, [themeId, mode, version]);
}
