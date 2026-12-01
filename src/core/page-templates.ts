/**
 * Pre-built page templates, authored on a 23-column grid.
 * Each template defines a set of widget configs with precise positioning;
 * `scaleTemplateWidgets` maps them onto the user's actual column count.
 */

import type { WidgetConfig } from "@/core/types/widget.js";

/** Column count the template layouts below were designed for. */
export const TEMPLATE_COLUMNS = 23;

/**
 * Re-map template layouts from TEMPLATE_COLUMNS onto `cols` columns.
 * Edges are scaled (not x and w independently) so widgets that touched in
 * the template still touch — and never overlap — after rounding. Without
 * this, a 23-col template on the default 12-col grid got its right-hand
 * widgets clamped on top of each other.
 */
export function scaleTemplateWidgets(widgets: WidgetConfig[], cols: number): WidgetConfig[] {
  if (cols === TEMPLATE_COLUMNS) return widgets;
  const scale = (v: number) => Math.round((v * cols) / TEMPLATE_COLUMNS);
  return widgets.map((w) => {
    const { x, w: width } = w.layout;
    const left = Math.min(scale(x), cols - 1);
    const right = Math.min(Math.max(scale(x + width), left + 1), cols);
    const newW = right - left;
    return {
      ...w,
      layout: {
        ...w.layout,
        x: left,
        w: newW,
        minW: w.layout.minW !== undefined ? Math.min(w.layout.minW, newW) : undefined,
      },
    };
  });
}

export interface PageTemplate {
  id: string;
  name: string;
  description: string;
  /** Widgets to create (layout uses 23-col / 40-row grid) */
  widgets: (pageId: string) => WidgetConfig[];
}

function makeWidget(
  pageId: string,
  overrides: Partial<WidgetConfig> & { displayTypeId: string; title: string },
): WidgetConfig {
  const now = Date.now();
  return {
    instanceId: `${overrides.displayTypeId}-${now}-${Math.random().toString(36).slice(2, 6)}`,
    pageId,
    title: overrides.title,
    displayTypeId: overrides.displayTypeId,
    layout: overrides.layout ?? { x: 0, y: 0, w: 4, h: 3, minW: 2, minH: 2 },
    dataSources: overrides.dataSources ?? [],
    pipeline: overrides.pipeline ?? { steps: [] },
    displayOptions: overrides.displayOptions ?? {},
    hasInteractiveState: overrides.hasInteractiveState ?? false,
    style: overrides.style,
    createdAt: now,
    updatedAt: now,
  };
}

export const PAGE_TEMPLATES: PageTemplate[] = [
  // ─── Blank ───────────────────────────────────────────
  {
    id: "blank",
    name: "Blank",
    description: "Empty page — start from scratch",
    widgets: () => [],
  },

  // ─── Home ────────────────────────────────────────────
  {
    id: "home",
    name: "Home",
    description: "Clock, greeting, search bar, and quick links",
    widgets: (pageId) => [
      makeWidget(pageId, {
        displayTypeId: "clock",
        title: "Clock",
        layout: { x: 7, y: 1, w: 9, h: 5, minW: 2, minH: 2 },
        displayOptions: { use24h: false, showSeconds: false, showDate: true },
        style: { showHeader: false, backgroundColor: "transparent" },
      }),
      makeWidget(pageId, {
        displayTypeId: "greeting",
        title: "Greeting",
        layout: { x: 7, y: 6, w: 9, h: 2, minW: 3, minH: 1 },
        displayOptions: { name: "" },
        style: { showHeader: false, backgroundColor: "transparent" },
      }),
      makeWidget(pageId, {
        displayTypeId: "search",
        title: "Search",
        layout: { x: 5, y: 8, w: 13, h: 2, minW: 3, minH: 1 },
        displayOptions: { defaultEngine: "google" },
        style: { showHeader: false, backgroundColor: "transparent" },
      }),
      makeWidget(pageId, {
        displayTypeId: "quick-links",
        title: "Quick links",
        layout: { x: 5, y: 10, w: 13, h: 5, minW: 2, minH: 2 },
        displayOptions: { links: [], columns: 6, showLabels: true, iconSize: "large" },
        style: { showHeader: false, backgroundColor: "transparent" },
      }),
    ],
  },

  // ─── Productivity ────────────────────────────────────
  {
    id: "productivity",
    name: "Productivity",
    description: "Calendar, task timeline, notes, and quick links",
    widgets: (pageId) => [
      makeWidget(pageId, {
        displayTypeId: "clock",
        title: "Clock",
        layout: { x: 0, y: 0, w: 5, h: 3, minW: 2, minH: 2 },
        displayOptions: { use24h: false, showSeconds: false, showDate: true },
        style: { showHeader: false, backgroundColor: "transparent" },
      }),
      makeWidget(pageId, {
        displayTypeId: "search",
        title: "Search",
        layout: { x: 5, y: 0, w: 12, h: 2, minW: 3, minH: 1 },
        displayOptions: { defaultEngine: "google" },
        style: { showHeader: false, backgroundColor: "transparent" },
      }),
      makeWidget(pageId, {
        displayTypeId: "quick-links",
        title: "Quick links",
        layout: { x: 17, y: 0, w: 6, h: 4, minW: 2, minH: 2 },
        displayOptions: { links: [], columns: 3, showLabels: true, iconSize: "medium" },
      }),
      makeWidget(pageId, {
        displayTypeId: "calendar-view",
        title: "Calendar",
        layout: { x: 0, y: 3, w: 13, h: 12, minW: 4, minH: 3 },
        displayOptions: {
          daysToShow: 7,
          weekStartsOn: 0,
          textSize: "base",
          dateField: "startTime",
          endDateField: "endTime",
          titleField: "title",
          allDayField: "isAllDay",
        },
      }),
      makeWidget(pageId, {
        displayTypeId: "timeline",
        title: "Tasks",
        layout: { x: 13, y: 4, w: 5, h: 11, minW: 2, minH: 2 },
        displayOptions: {
          startField: "startTime",
          titleField: "title",
          emptyMessage: "No upcoming tasks",
        },
      }),
      makeWidget(pageId, {
        displayTypeId: "notes",
        title: "Notes",
        hasInteractiveState: true,
        layout: { x: 18, y: 4, w: 5, h: 11, minW: 2, minH: 2 },
        displayOptions: { showWordCount: false },
      }),
    ],
  },

  // ─── Finance ─────────────────────────────────────────
  {
    id: "finance",
    name: "Finance",
    description: "Account balances, credit cards, and benefits tracker",
    widgets: (pageId) => [
      makeWidget(pageId, {
        displayTypeId: "accounts",
        title: "Accounts",
        layout: { x: 0, y: 0, w: 8, h: 12, minW: 3, minH: 3 },
        displayOptions: {
          selectedAccounts: [],
          showNetWorth: true,
          showUtilization: true,
          showCategories: true,
        },
      }),
      makeWidget(pageId, {
        displayTypeId: "credit-cards",
        title: "Credit cards",
        layout: { x: 8, y: 0, w: 8, h: 7, minW: 3, minH: 3 },
        displayOptions: { selectedAccounts: [] },
      }),
      makeWidget(pageId, {
        displayTypeId: "card-benefits",
        title: "Card benefits",
        hasInteractiveState: true,
        layout: { x: 16, y: 0, w: 7, h: 12, minW: 3, minH: 3 },
        displayOptions: {},
      }),
      makeWidget(pageId, {
        displayTypeId: "pie-chart",
        title: "Spending",
        layout: { x: 8, y: 7, w: 8, h: 5, minW: 2, minH: 2 },
        displayOptions: { showLegend: true },
      }),
    ],
  },

  // ─── Data Dashboard ──────────────────────────────────
  {
    id: "data-dashboard",
    name: "Data dashboard",
    description: "Number cards, charts, and data table",
    widgets: (pageId) => [
      makeWidget(pageId, {
        displayTypeId: "number-card",
        title: "Metric 1",
        layout: { x: 0, y: 0, w: 5, h: 3, minW: 1, minH: 1 },
        displayOptions: { format: "number", decimals: 0, prefix: "", suffix: "", subtitle: "" },
      }),
      makeWidget(pageId, {
        displayTypeId: "number-card",
        title: "Metric 2",
        layout: { x: 6, y: 0, w: 5, h: 3, minW: 1, minH: 1 },
        displayOptions: { format: "number", decimals: 0, prefix: "", suffix: "", subtitle: "" },
      }),
      makeWidget(pageId, {
        displayTypeId: "number-card",
        title: "Metric 3",
        layout: { x: 12, y: 0, w: 5, h: 3, minW: 1, minH: 1 },
        displayOptions: { format: "number", decimals: 0, prefix: "", suffix: "", subtitle: "" },
      }),
      makeWidget(pageId, {
        displayTypeId: "number-card",
        title: "Metric 4",
        layout: { x: 18, y: 0, w: 5, h: 3, minW: 1, minH: 1 },
        displayOptions: { format: "number", decimals: 0, prefix: "", suffix: "", subtitle: "" },
      }),
      makeWidget(pageId, {
        displayTypeId: "line-chart",
        title: "Trend",
        layout: { x: 0, y: 3, w: 12, h: 6, minW: 3, minH: 2 },
        displayOptions: {},
      }),
      makeWidget(pageId, {
        displayTypeId: "bar-chart",
        title: "Comparison",
        layout: { x: 12, y: 3, w: 11, h: 6, minW: 3, minH: 2 },
        displayOptions: {},
      }),
      makeWidget(pageId, {
        displayTypeId: "table",
        title: "Data",
        layout: { x: 0, y: 9, w: 23, h: 7, minW: 3, minH: 2 },
        displayOptions: { striped: true, compact: false },
      }),
    ],
  },

  // ─── Minimal ─────────────────────────────────────────
  {
    id: "minimal",
    name: "Minimal",
    description: "Just a clock and search bar",
    widgets: (pageId) => [
      makeWidget(pageId, {
        displayTypeId: "clock",
        title: "Clock",
        layout: { x: 7, y: 3, w: 9, h: 6, minW: 2, minH: 2 },
        displayOptions: { use24h: false, showSeconds: false, showDate: true },
        style: { showHeader: false, backgroundColor: "transparent" },
      }),
      makeWidget(pageId, {
        displayTypeId: "search",
        title: "Search",
        layout: { x: 6, y: 10, w: 11, h: 2, minW: 3, minH: 1 },
        displayOptions: { defaultEngine: "google" },
        style: { showHeader: false, backgroundColor: "transparent" },
      }),
    ],
  },

  // ─── Creative Studio ─────────────────────────────────
  {
    id: "creative",
    name: "Creative studio",
    description: "Large notes editor, AI chat, timer, and stopwatch",
    widgets: (pageId) => [
      makeWidget(pageId, {
        displayTypeId: "notes",
        title: "Notes",
        hasInteractiveState: true,
        layout: { x: 0, y: 0, w: 12, h: 13, minW: 2, minH: 2 },
        displayOptions: { showWordCount: true },
      }),
      makeWidget(pageId, {
        displayTypeId: "chat",
        title: "Claude",
        hasInteractiveState: true,
        layout: { x: 12, y: 0, w: 11, h: 13, minW: 2, minH: 3 },
        displayOptions: {
          model: "claude-haiku-4-5-20251001",
          systemPrompt: "You are a helpful assistant on the user's browser new tab page. Be concise.",
          maxTokens: 1024,
        },
      }),
      makeWidget(pageId, {
        displayTypeId: "timer",
        title: "Timer",
        hasInteractiveState: true,
        layout: { x: 0, y: 13, w: 5, h: 4, minW: 2, minH: 3 },
        displayOptions: {},
      }),
      makeWidget(pageId, {
        displayTypeId: "stopwatch",
        title: "Stopwatch",
        hasInteractiveState: true,
        layout: { x: 5, y: 13, w: 5, h: 4, minW: 2, minH: 2 },
        displayOptions: {},
      }),
    ],
  },

  // ─── Weather & Health ────────────────────────────────
  {
    id: "wellness",
    name: "Wellness",
    description: "Weather, air quality, health tracking, and notes",
    widgets: (pageId) => [
      makeWidget(pageId, {
        displayTypeId: "clock",
        title: "Clock",
        layout: { x: 0, y: 0, w: 6, h: 3, minW: 2, minH: 2 },
        displayOptions: { use24h: false, showSeconds: false, showDate: true },
        style: { showHeader: false, backgroundColor: "transparent" },
      }),
      makeWidget(pageId, {
        displayTypeId: "weather",
        title: "Weather",
        layout: { x: 0, y: 3, w: 8, h: 5, minW: 2, minH: 2 },
        displayOptions: {},
      }),
      makeWidget(pageId, {
        displayTypeId: "air-quality",
        title: "Air quality",
        layout: { x: 8, y: 0, w: 7, h: 5, minW: 2, minH: 2 },
        displayOptions: {},
      }),
      makeWidget(pageId, {
        displayTypeId: "oura",
        title: "Oura",
        layout: { x: 15, y: 0, w: 8, h: 8, minW: 2, minH: 3 },
        displayOptions: {},
      }),
      makeWidget(pageId, {
        displayTypeId: "notes",
        title: "Journal",
        hasInteractiveState: true,
        layout: { x: 0, y: 8, w: 12, h: 8, minW: 2, minH: 2 },
        displayOptions: { showWordCount: true },
      }),
      makeWidget(pageId, {
        displayTypeId: "quick-links",
        title: "Quick links",
        layout: { x: 8, y: 5, w: 7, h: 3, minW: 2, minH: 2 },
        displayOptions: { links: [], columns: 4, showLabels: true, iconSize: "medium" },
      }),
    ],
  },
];
