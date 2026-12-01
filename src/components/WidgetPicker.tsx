import { useState, useRef, useEffect } from "react";
import {
  Plus, Clock, Link2, MessageSquare, X,
  Hash, Table, List, BarChart3, LineChart, PieChart, Grid3x3,
  Calendar, AlignLeft, FileText, Sparkles, StickyNote, CreditCard, Gift, Landmark,
  Timer, Watch, CloudSun, Wind, TrendingUp, Activity, Moon, Heart, Plane, Search,
  Flame, CalendarCheck, Trophy, ClipboardList, Scale,
  CalendarDays, BarChart2, Users,
  LineChart as LineChartIcon, History, PieChart as PieChartIcon,
  AlertTriangle, Target, Gauge, PersonStanding,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import { menuItemClass } from "@/components/ui/button-styles.js";
import { useToastStore } from "@/stores/toast-store.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { usePageStore } from "@/stores/page-store.js";
import type { WidgetConfig } from "@/core/types/widget.js";
import { ACTIVITY_RING_COLORS } from "@/widgets/displays/health-helpers.js";

interface WidgetTemplate {
  id: string;
  label: string;
  category: string;
  icon: React.ReactNode;
  create: (pageId: string) => WidgetConfig;
}

/**
 * Every display type with its human label and category, derived from the
 * template list so the settings panel's Display Type picker can't drift out
 * of sync with what the picker offers. Template ids match displayTypeIds.
 */
export function getDisplayTypeOptions(): {
  value: string;
  label: string;
  category: string;
}[] {
  const seen = new Set<string>();
  const out: { value: string; label: string; category: string }[] = [];
  for (const t of templates) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    out.push({ value: t.id, label: t.label, category: t.category });
  }
  return out;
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
    id: "quick-links", label: "Quick links", category: "Basic", icon: <Link2 size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "quick-links",
      title: "Quick links",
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
    id: "number-card", label: "Number card", category: "Data", icon: <Hash size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "number-card",
      title: "Number card",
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
    id: "credit-cards", label: "Credit cards", category: "Finance", icon: <CreditCard size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "credit-cards",
      title: "Credit cards",
      layout: { x: 0, y: 0, w: 4, h: 4, minW: 3, minH: 3 },
      displayOptions: {
        selectedAccounts: [],
      },
    }),
  },
  {
    id: "card-benefits", label: "Card benefits", category: "Finance", icon: <Gift size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "card-benefits",
      title: "Card benefits",
      hasInteractiveState: true,
      layout: { x: 0, y: 0, w: 4, h: 5, minW: 3, minH: 3 },
      displayOptions: {},
    }),
  },

  // ── Charts ────────────────────────────────────────
  {
    id: "bar-chart", label: "Bar chart", category: "Charts", icon: <BarChart3 size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "bar-chart",
      title: "Bar chart",
      layout: { x: 0, y: 0, w: 5, h: 3, minW: 3, minH: 2 },
      displayOptions: {},
    }),
  },
  {
    id: "line-chart", label: "Line chart", category: "Charts", icon: <LineChart size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "line-chart",
      title: "Line chart",
      layout: { x: 0, y: 0, w: 5, h: 3, minW: 3, minH: 2 },
      displayOptions: {},
    }),
  },
  {
    id: "pie-chart", label: "Pie chart", category: "Charts", icon: <PieChart size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "pie-chart",
      title: "Pie chart",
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
    id: "chat", label: "Claude chat", category: "Interactive", icon: <Sparkles size={16} />,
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
    id: "air-quality", label: "Air quality", category: "Specialized", icon: <Wind size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "air-quality",
      title: "Air quality",
      layout: { x: 0, y: 0, w: 3, h: 3, minW: 2, minH: 2 },
      displayOptions: {},
    }),
  },
  {
    id: "stock", label: "Stock ticker", category: "Specialized", icon: <TrendingUp size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "stock",
      title: "Stock",
      layout: { x: 0, y: 0, w: 3, h: 3, minW: 2, minH: 2 },
      displayOptions: {},
    }),
  },
  {
    id: "oura", label: "Oura ring", category: "Specialized", icon: <Activity size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "oura",
      title: "Oura",
      layout: { x: 0, y: 0, w: 3, h: 4, minW: 2, minH: 3 },
      displayOptions: {},
    }),
  },
  // ── Fitness ───────────────────────────────────────
  {
    id: "apple-health-ring", label: "Activity rings", category: "Fitness", icon: <Flame size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "apple-health-ring",
      title: "Activity",
      layout: { x: 0, y: 0, w: 3, h: 5, minW: 2, minH: 4 },
      displayOptions: {
        moveMetric: "active_energy",
        exerciseMetric: "apple_exercise_time",
        standMetric: "apple_stand_hour",
        moveGoal: 500,
        exerciseGoal: 30,
        standGoal: 8,
        moveColor: ACTIVITY_RING_COLORS.move,
        exerciseColor: ACTIVITY_RING_COLORS.exercise,
        standColor: ACTIVITY_RING_COLORS.stand,
      },
    }),
  },
  {
    id: "apple-health-sleep", label: "Sleep composition", category: "Fitness", icon: <Moon size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "apple-health-sleep",
      title: "Sleep",
      layout: { x: 0, y: 0, w: 5, h: 4, minW: 3, minH: 3 },
      displayOptions: {},
    }),
  },
  {
    id: "apple-health-hr-zones", label: "HR zones", category: "Fitness", icon: <Heart size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "apple-health-hr-zones",
      title: "HR zones",
      layout: { x: 0, y: 0, w: 3, h: 5, minW: 2, minH: 4 },
      displayOptions: { age: 30 },
    }),
  },
  {
    id: "apple-health-workout-inspector", label: "Workout inspector", category: "Fitness", icon: <Activity size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "apple-health-workout-inspector",
      title: "Workouts",
      layout: { x: 0, y: 0, w: 4, h: 4, minW: 3, minH: 3 },
      displayOptions: {},
    }),
  },
  {
    id: "health-summary", label: "Health summary", category: "Fitness", icon: <Sparkles size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "health-summary",
      title: "Health summary",
      layout: { x: 0, y: 0, w: 4, h: 6, minW: 3, minH: 4 },
      displayOptions: {},
    }),
  },
  {
    id: "apple-health-body-comp", label: "Body composition", category: "Fitness", icon: <Scale size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "apple-health-body-comp",
      title: "Body composition",
      layout: { x: 0, y: 0, w: 4, h: 4, minW: 3, minH: 3 },
      displayOptions: {
        weightMetric: "weight_body_mass",
        bodyFatMetric: "body_fat_percentage",
        bmiMetric: "body_mass_index",
        weightUnit: "lb",
        chartDays: 90,
      },
    }),
  },
  {
    id: "workout-calendar-heatmap", label: "Workout heatmap", category: "Fitness", icon: <CalendarCheck size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "workout-calendar-heatmap",
      title: "Workout streak",
      layout: { x: 0, y: 0, w: 6, h: 3, minW: 4, minH: 2 },
      displayOptions: { weeks: 26 },
    }),
  },
  {
    id: "hevy-set-log", label: "Hevy set log", category: "Fitness", icon: <ClipboardList size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "hevy-set-log",
      title: "Set log",
      layout: { x: 0, y: 0, w: 4, h: 5, minW: 3, minH: 3 },
      displayOptions: {},
    }),
  },
  {
    id: "hevy-pr-tracker", label: "Hevy PR tracker", category: "Fitness", icon: <Trophy size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "hevy-pr-tracker",
      title: "PR tracker",
      layout: { x: 0, y: 0, w: 4, h: 5, minW: 3, minH: 3 },
      displayOptions: { topN: 10 },
    }),
  },
  {
    id: "hevy-weekly-recap", label: "Hevy weekly recap", category: "Fitness", icon: <CalendarDays size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "hevy-weekly-recap",
      title: "This week",
      layout: { x: 0, y: 0, w: 6, h: 3, minW: 4, minH: 2 },
      displayOptions: { weekStartsOn: 1, compareTo: "prev-week" },
    }),
  },
  {
    id: "hevy-split-frequency", label: "Hevy split frequency", category: "Fitness", icon: <Users size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "hevy-split-frequency",
      title: "Split frequency",
      layout: { x: 0, y: 0, w: 4, h: 4, minW: 3, minH: 3 },
      displayOptions: { weeksToTrend: 4, weekStartsOn: 1 },
    }),
  },
  {
    id: "hevy-weekly-volume", label: "Hevy weekly volume", category: "Fitness", icon: <BarChart2 size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "hevy-weekly-volume",
      title: "Weekly volume",
      layout: { x: 0, y: 0, w: 6, h: 4, minW: 4, minH: 3 },
      displayOptions: { weeks: 12, metric: "volume", weekStartsOn: 1 },
    }),
  },
  {
    id: "hevy-1rm-trend", label: "Hevy 1RM trend", category: "Fitness", icon: <LineChartIcon size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "hevy-1rm-trend",
      title: "1RM trend",
      layout: { x: 0, y: 0, w: 5, h: 4, minW: 4, minH: 3 },
      displayOptions: { exercise: "", windowDays: 180, showRollingAvg: true },
    }),
  },
  {
    id: "hevy-last-workout", label: "Hevy last workout", category: "Fitness", icon: <History size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "hevy-last-workout",
      title: "Last workout",
      layout: { x: 0, y: 0, w: 4, h: 4, minW: 3, minH: 3 },
      displayOptions: { topSetMetric: "e1rm" },
    }),
  },
  {
    id: "hevy-streak", label: "Hevy streak", category: "Fitness", icon: <Flame size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "hevy-streak",
      title: "Streak",
      layout: { x: 0, y: 0, w: 4, h: 3, minW: 3, minH: 2 },
      displayOptions: { weeklyGoal: 3, weekStartsOn: 1 },
    }),
  },
  {
    id: "hevy-muscle-balance", label: "Hevy muscle balance", category: "Fitness", icon: <PieChartIcon size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "hevy-muscle-balance",
      title: "Muscle balance",
      layout: { x: 0, y: 0, w: 6, h: 4, minW: 4, minH: 3 },
      displayOptions: { weeks: 8, secondaryCredit: 0.5, volumeMetric: "tonnage", weekStartsOn: 1 },
    }),
  },
  {
    id: "hevy-pr-timeline", label: "Hevy PR timeline", category: "Fitness", icon: <Sparkles size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "hevy-pr-timeline",
      title: "PR timeline",
      layout: { x: 0, y: 0, w: 4, h: 5, minW: 3, minH: 3 },
      displayOptions: { windowDays: 365, prTypes: ["1rm", "volume", "reps"] },
    }),
  },
  {
    id: "hevy-plateau-flags", label: "Hevy plateaus", category: "Fitness", icon: <AlertTriangle size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "hevy-plateau-flags",
      title: "Plateaus",
      layout: { x: 0, y: 0, w: 4, h: 4, minW: 3, minH: 3 },
      displayOptions: { staleWeeks: 6, minSessions: 3, windowDays: 120 },
    }),
  },
  {
    id: "hevy-time-heatmap", label: "Hevy time heatmap", category: "Fitness", icon: <Watch size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "hevy-time-heatmap",
      title: "When you train",
      layout: { x: 0, y: 0, w: 6, h: 3, minW: 4, minH: 2 },
      displayOptions: { weekStartsOn: 1, windowDays: 90 },
    }),
  },
  {
    id: "hevy-set-quality", label: "Hevy set quality", category: "Fitness", icon: <Gauge size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "hevy-set-quality",
      title: "Set quality",
      layout: { x: 0, y: 0, w: 4, h: 4, minW: 3, minH: 3 },
      displayOptions: { windowDays: 30 },
    }),
  },
  {
    id: "hevy-volume-goal", label: "Hevy volume goal", category: "Fitness", icon: <Target size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "hevy-volume-goal",
      title: "Weekly goal",
      layout: { x: 0, y: 0, w: 3, h: 4, minW: 3, minH: 3 },
      displayOptions: { volumeGoal: 20000, workoutsGoal: 3, weekStartsOn: 1 },
    }),
  },
  {
    id: "hevy-muscle-map", label: "Hevy muscle map", category: "Fitness", icon: <PersonStanding size={16} />,
    create: (pageId) => makeWidget(pageId, {
      displayTypeId: "hevy-muscle-map",
      title: "Muscle map",
      layout: { x: 0, y: 0, w: 6, h: 6, minW: 5, minH: 5 },
      displayOptions: { weekStartsOn: 1, secondaryCredit: 0.5, view: "both", metric: "volume" },
    }),
  },
];

const categories = [...new Set(templates.map((t) => t.category))];

interface WidgetPickerProps {
  onAdd?: () => void;
  /** Controlled open state (optional) — lets the empty-page CTA open it. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function WidgetPicker({ onAdd, open: openProp, onOpenChange }: WidgetPickerProps = {}) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (next: boolean) => {
    if (openProp === undefined) setOpenState(next);
    onOpenChange?.(next);
  };
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const addWidget = useWidgetStore((s) => s.addWidget);
  const currentPageId = usePageStore((s) => s.currentPageId);
  const addToast = useToastStore((s) => s.addToast);

  useEffect(() => {
    if (open) {
      setQuery("");
      searchRef.current?.focus();
    }
  }, [open]);

  const q = query.trim().toLowerCase();
  const matches = q
    ? templates.filter(
        (t) => t.label.toLowerCase().includes(q) || t.category.toLowerCase().includes(q),
      )
    : templates;

  const handleAdd = (template: WidgetTemplate) => {
    addWidget(template.create(currentPageId), { autoPlace: true });
    addToast(`${template.label} added`, "success");
    setOpen(false);
    onAdd?.();
  };

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={cn(menuItemClass, open && "text-accent-400")}
      >
        {open ? <X size={16} /> : <Plus size={16} />}
        <span>Add widget</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0" onClick={() => close(false)} aria-hidden />
          <div
            role="dialog"
            aria-label="Add widget"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                close(true);
              }
            }}
            className="absolute bottom-0 right-full mr-2 w-[280px] max-h-[min(480px,calc(100vh-6rem))] flex flex-col bg-surface-850/95 backdrop-blur-md ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60"
          >
            <div className="p-2 border-b border-surface-700/50">
              <div className="relative">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-surface-400 pointer-events-none" aria-hidden />
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && matches.length > 0) {
                      e.preventDefault();
                      handleAdd(matches[0]!);
                    }
                  }}
                  placeholder="Search widgets"
                  aria-label="Search widgets"
                  className="w-full h-9 pl-8 pr-3 rounded-md bg-surface-900 border border-surface-700 text-sm text-surface-100 placeholder:text-surface-500 outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30 transition-colors"
                />
              </div>
            </div>
            <div className="overflow-y-auto p-2">
              {matches.length === 0 ? (
                <p className="px-2 py-6 text-center text-sm text-surface-500">
                  No widgets match “{query.trim()}”
                </p>
              ) : (
                categories.map((cat) => {
                  const items = matches.filter((t) => t.category === cat);
                  if (items.length === 0) return null;
                  return (
                    <div key={cat} className="mb-2 last:mb-0" role="group" aria-label={cat}>
                      <p className="text-xs font-medium text-surface-400 mb-1 px-2">{cat}</p>
                      <div className="flex flex-col gap-0.5">
                        {items.map((t) => (
                          <button
                            key={t.id}
                            onClick={() => handleAdd(t)}
                            className={cn(menuItemClass, "py-1.5 gap-2.5")}
                          >
                            <span className="text-surface-400 shrink-0">{t.icon}</span>
                            {t.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
