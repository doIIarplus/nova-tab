import { useState } from "react";
import {
  Plus, Clock, Link2, MessageSquare, X,
  Hash, Table, List, BarChart3, LineChart, PieChart, Grid3x3,
  Calendar, AlignLeft, FileText, Sparkles, StickyNote, CreditCard, Gift, Landmark,
  Timer, Watch, CloudSun, Wind, TrendingUp, Activity, Moon, Heart, Plane, Search,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { usePageStore } from "@/stores/page-store.js";
import type { WidgetConfig } from "@/core/types/widget.js";

interface WidgetTemplate {
  id: string;
  label: string;
  category: string;
  icon: React.ReactNode;
  create: (pageId: string) => WidgetConfig;
}

function makeWidget(
  pageId: string,
  overrides: Partial<WidgetConfig> & { displayTypeId: string; title: string },
): WidgetConfig {
  return {
    instanceId: `${overrides.displayTypeId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    pageId,
    title: overrides.title,
    displayTypeId: overrides.displayTypeId,
    layout: overrides.layout ?? { x: 0, y: 0, w: 4, h: 3, minW: 2, minH: 2 },
    dataSources: overrides.dataSources ?? [],
    pipeline: overrides.pipeline ?? { steps: [] },
    displayOptions: overrides.displayOptions ?? {},
    hasInteractiveState: overrides.hasInteractiveState ?? false,
    style: overrides.style,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

const templates: WidgetTemplate[] = [
  // ── Basic ─────────────────────────────────────────
  {
    id: "clock", label: "Clock", category: "Basic", icon: <Clock size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "clock",
      title: "Clock",
      layout: { x: 0, y: 0, w: 4, h: 2, minW: 2, minH: 2 },
      displayOptions: { use24h: false, showSeconds: true, showDate: true },
      style: { showHeader: false, backgroundColor: "transparent" },
    }),
  },
  {
    id: "greeting", label: "Greeting", category: "Basic", icon: <MessageSquare size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "greeting",
      title: "Greeting",
      layout: { x: 0, y: 0, w: 6, h: 1, minW: 3, minH: 1 },
      displayOptions: { name: "" },
      style: { showHeader: false, backgroundColor: "transparent" },
    }),
  },
  {
    id: "quick-links", label: "Quick Links", category: "Basic", icon: <Link2 size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "quick-links",
      title: "Quick Links",
      layout: { x: 0, y: 0, w: 4, h: 3, minW: 2, minH: 2 },
      displayOptions: {
        links: [],
        columns: 4,
        showLabels: true,
        iconSize: "large",
      },
    }),
  },
  {
    id: "search", label: "Search", category: "Basic", icon: <Search size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "search",
      title: "Search",
      layout: { x: 0, y: 0, w: 6, h: 1, minW: 3, minH: 1 },
      displayOptions: { defaultEngine: "google" },
      style: { showHeader: false, backgroundColor: "transparent" },
    }),
  },

  // ── Data Displays ─────────────────────────────────
  {
    id: "number-card", label: "Number Card", category: "Data", icon: <Hash size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "number-card",
      title: "Number Card",
      layout: { x: 0, y: 0, w: 2, h: 2, minW: 1, minH: 1 },
      displayOptions: {
        format: "number",
        decimals: 0,
        prefix: "",
        suffix: "",
        subtitle: "",
      },
    }),
  },
  {
    id: "table", label: "Table", category: "Data", icon: <Table size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "table",
      title: "Table",
      layout: { x: 0, y: 0, w: 6, h: 4, minW: 3, minH: 2 },
      displayOptions: {
        striped: true,
        compact: false,
      },
    }),
  },
  {
    id: "list", label: "List", category: "Data", icon: <List size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "list",
      title: "List",
      layout: { x: 0, y: 0, w: 3, h: 3, minW: 2, minH: 2 },
      displayOptions: {},
    }),
  },
  {
    id: "calendar-view", label: "Calendar", category: "Data", icon: <Calendar size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "calendar-view",
      title: "Calendar",
      layout: { x: 0, y: 0, w: 8, h: 5, minW: 4, minH: 3 },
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
  },
  {
    id: "timeline", label: "Timeline", category: "Data", icon: <AlignLeft size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "timeline",
      title: "Timeline",
      layout: { x: 0, y: 0, w: 3, h: 4, minW: 2, minH: 2 },
      displayOptions: {
        startField: "startTime",
        titleField: "title",
        emptyMessage: "No upcoming items",
      },
    }),
  },
  {
    id: "markdown", label: "Markdown", category: "Data", icon: <FileText size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "markdown",
      title: "Markdown",
      layout: { x: 0, y: 0, w: 4, h: 3, minW: 2, minH: 2 },
      displayOptions: {
        contentField: "responseText",
      },
    }),
  },

  // ── Finance ───────────────────────────────────────
  {
    id: "accounts", label: "Accounts", category: "Finance", icon: <Landmark size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "accounts",
      title: "Accounts",
      layout: { x: 0, y: 0, w: 4, h: 5, minW: 3, minH: 3 },
      displayOptions: {
        selectedAccounts: [],
        showNetWorth: true,
        showUtilization: true,
        showCategories: true,
      },
    }),
  },
  {
    id: "credit-cards", label: "Credit Cards", category: "Finance", icon: <CreditCard size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "credit-cards",
      title: "Credit Cards",
      layout: { x: 0, y: 0, w: 4, h: 4, minW: 3, minH: 3 },
      displayOptions: {
        selectedAccounts: [],
      },
    }),
  },
  {
    id: "card-benefits", label: "Card Benefits", category: "Finance", icon: <Gift size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "card-benefits",
      title: "Card Benefits",
      hasInteractiveState: true,
      layout: { x: 0, y: 0, w: 4, h: 5, minW: 3, minH: 3 },
      displayOptions: {},
    }),
  },

  // ── Charts ────────────────────────────────────────
  {
    id: "bar-chart", label: "Bar Chart", category: "Charts", icon: <BarChart3 size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "bar-chart",
      title: "Bar Chart",
      layout: { x: 0, y: 0, w: 5, h: 3, minW: 3, minH: 2 },
      displayOptions: {
        color: "#6366f1",
      },
    }),
  },
  {
    id: "line-chart", label: "Line Chart", category: "Charts", icon: <LineChart size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "line-chart",
      title: "Line Chart",
      layout: { x: 0, y: 0, w: 5, h: 3, minW: 3, minH: 2 },
      displayOptions: {
        colors: ["#6366f1", "#22c55e", "#f59e0b", "#ef4444"],
      },
    }),
  },
  {
    id: "pie-chart", label: "Pie Chart", category: "Charts", icon: <PieChart size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "pie-chart",
      title: "Pie Chart",
      layout: { x: 0, y: 0, w: 4, h: 3, minW: 2, minH: 2 },
      displayOptions: {
        showLegend: true,
      },
    }),
  },
  {
    id: "heatmap", label: "Heatmap", category: "Charts", icon: <Grid3x3 size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "heatmap",
      title: "Heatmap",
      layout: { x: 0, y: 0, w: 5, h: 4, minW: 3, minH: 3 },
      displayOptions: {
        colorScale: "blue",
      },
    }),
  },

  // ── Interactive ───────────────────────────────────
  {
    id: "chat", label: "Claude Chat", category: "Interactive", icon: <Sparkles size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "chat",
      title: "Claude",
      hasInteractiveState: true,
      layout: { x: 0, y: 0, w: 3, h: 4, minW: 2, minH: 3 },
      displayOptions: {
        model: "claude-haiku-4-5-20251001",
        systemPrompt: "You are a helpful assistant on the user's browser new tab page. Be concise.",
        maxTokens: 1024,
      },
    }),
  },
  {
    id: "notes", label: "Notes", category: "Interactive", icon: <StickyNote size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "notes",
      title: "Notes",
      hasInteractiveState: true,
      layout: { x: 0, y: 0, w: 3, h: 3, minW: 2, minH: 2 },
      displayOptions: {
        showWordCount: true,
      },
    }),
  },
  {
    id: "timer", label: "Timer", category: "Interactive", icon: <Timer size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "timer",
      title: "Timer",
      hasInteractiveState: true,
      layout: { x: 0, y: 0, w: 2, h: 3, minW: 2, minH: 3 },
      displayOptions: {},
    }),
  },
  {
    id: "stopwatch", label: "Stopwatch", category: "Interactive", icon: <Watch size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "stopwatch",
      title: "Stopwatch",
      hasInteractiveState: true,
      layout: { x: 0, y: 0, w: 2, h: 3, minW: 2, minH: 2 },
      displayOptions: {},
    }),
  },

  // ── Specialized ─────────────────────────────────
  {
    id: "weather", label: "Weather", category: "Specialized", icon: <CloudSun size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "weather",
      title: "Weather",
      layout: { x: 0, y: 0, w: 4, h: 3, minW: 2, minH: 2 },
      displayOptions: {},
    }),
  },
  {
    id: "air-quality", label: "Air Quality", category: "Specialized", icon: <Wind size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "air-quality",
      title: "Air Quality",
      layout: { x: 0, y: 0, w: 3, h: 3, minW: 2, minH: 2 },
      displayOptions: {},
    }),
  },
  {
    id: "stock", label: "Stock Ticker", category: "Specialized", icon: <TrendingUp size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "stock",
      title: "Stock",
      layout: { x: 0, y: 0, w: 3, h: 3, minW: 2, minH: 2 },
      displayOptions: {},
    }),
  },
  {
    id: "oura", label: "Oura Ring", category: "Specialized", icon: <Activity size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "oura",
      title: "Oura",
      layout: { x: 0, y: 0, w: 3, h: 4, minW: 2, minH: 3 },
      displayOptions: {},
    }),
  },
];

const categories = [...new Set(templates.map((t) => t.category))];

export function WidgetPicker({ onAdd }: { onAdd?: () => void } = {}) {
  const [open, setOpen] = useState(false);
  const addWidget = useWidgetStore((s) => s.addWidget);
  const currentPageId = usePageStore((s) => s.currentPageId);

  const handleAdd = (template: WidgetTemplate) => {
    addWidget(template.create(currentPageId));
    setOpen(false);
    onAdd?.();
  };

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className={cn(
          "flex items-center gap-2 px-3 py-2 rounded-lg text-sm cursor-pointer w-full text-left",
          "text-surface-300 hover:text-surface-100 hover:bg-surface-800/60 transition-colors",
          open && "text-accent-400",
        )}
      >
        {open ? <X size={16} /> : <Plus size={16} />}
        <span>Add Widget</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0" onClick={() => setOpen(false)} />
          <div className="absolute bottom-0 right-full mr-2 bg-surface-850 border border-surface-700/50 rounded-xl shadow-2xl p-3 min-w-[260px] max-h-[400px] overflow-auto">
            {categories.map((cat) => (
              <div key={cat} className="mb-2 last:mb-0">
                <p className="text-[10px] uppercase tracking-wider text-surface-500 mb-1 px-1">
                  {cat}
                </p>
                <div className="flex flex-col gap-0.5">
                  {templates
                    .filter((t) => t.category === cat)
                    .map((t) => (
                      <button
                        key={t.id}
                        onClick={() => handleAdd(t)}
                        className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-sm text-surface-300 hover:bg-surface-800 hover:text-surface-100 transition-colors text-left cursor-pointer"
                      >
                        <span className="text-surface-500">{t.icon}</span>
                        {t.label}
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
