import { useState, useRef, useEffect, useCallback, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GripVertical, Settings, X, RefreshCw, Copy, CopyPlus, AlertCircle, HelpCircle } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetConfig } from "@/core/types/widget.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { WidgetSettingsPanel } from "@/widgets/settings-panel/WidgetSettingsPanel.js";
import { useWidgetData } from "@/widgets/base/useWidgetData.js";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog.js";
import { useToastStore } from "@/stores/toast-store.js";
import { ErrorBoundary } from "@/components/ErrorBoundary.js";
import { EmptyState } from "@/widgets/displays/EmptyState.js";

import { ClockWidget } from "@/widgets/displays/ClockWidget.js";
import { QuickLinksWidget } from "@/widgets/displays/QuickLinksWidget.js";
import { GreetingWidget } from "@/widgets/displays/GreetingWidget.js";
import { NumberCard } from "@/widgets/displays/NumberCard.js";
import { TableDisplay } from "@/widgets/displays/TableDisplay.js";
import { ListDisplay } from "@/widgets/displays/ListDisplay.js";
import { BarChartDisplay } from "@/widgets/displays/BarChartDisplay.js";
import { LineChartDisplay } from "@/widgets/displays/LineChartDisplay.js";
import { PieChartDisplay } from "@/widgets/displays/PieChartDisplay.js";
import { HeatmapDisplay } from "@/widgets/displays/HeatmapDisplay.js";
import { CalendarView } from "@/widgets/displays/CalendarView.js";
import { Timeline } from "@/widgets/displays/Timeline.js";
import { MarkdownDisplay } from "@/widgets/displays/MarkdownDisplay.js";
import { CreditCardWidget } from "@/widgets/displays/CreditCardWidget.js";
import { AccountsWidget } from "@/widgets/displays/AccountsWidget.js";
import { ChatWidget } from "@/widgets/interactive/ChatWidget.js";
import { NotesWidget } from "@/widgets/interactive/NotesWidget.js";
import { CardBenefitsWidget } from "@/widgets/interactive/CardBenefitsWidget.js";
import { TimerWidget } from "@/widgets/interactive/TimerWidget.js";
import { StopwatchWidget } from "@/widgets/interactive/StopwatchWidget.js";
import { SearchWidget } from "@/widgets/interactive/SearchWidget.js";
import { WeatherWidget } from "@/widgets/displays/WeatherWidget.js";
import { AirQualityWidget } from "@/widgets/displays/AirQualityWidget.js";
import { StockWidget } from "@/widgets/displays/StockWidget.js";
import { OuraWidget } from "@/widgets/displays/OuraWidget.js";
import { AppleHealthRing } from "@/widgets/displays/AppleHealthRing.js";
import { AppleHealthSleep } from "@/widgets/displays/AppleHealthSleep.js";
import { AppleHealthHRZones } from "@/widgets/displays/AppleHealthHRZones.js";
import { AppleHealthWorkoutInspector } from "@/widgets/displays/AppleHealthWorkoutInspector.js";
import { AppleHealthBodyComp } from "@/widgets/displays/AppleHealthBodyComp.js";
import { HealthSummary } from "@/widgets/displays/HealthSummary.js";
import { WorkoutCalendarHeatmap } from "@/widgets/displays/WorkoutCalendarHeatmap.js";
import { HevySetLog } from "@/widgets/displays/HevySetLog.js";
import { HevyPRTracker } from "@/widgets/displays/HevyPRTracker.js";
import { HevyWeeklyRecap } from "@/widgets/displays/HevyWeeklyRecap.js";
import { HevySplitFrequency } from "@/widgets/displays/HevySplitFrequency.js";
import { HevyWeeklyVolume } from "@/widgets/displays/HevyWeeklyVolume.js";
import { HevyExercise1RMTrend } from "@/widgets/displays/HevyExercise1RMTrend.js";
import { HevyLastWorkout } from "@/widgets/displays/HevyLastWorkout.js";
import { HevyStreak } from "@/widgets/displays/HevyStreak.js";
import { HevyMuscleBalance } from "@/widgets/displays/HevyMuscleBalance.js";
import { HevyPRTimeline } from "@/widgets/displays/HevyPRTimeline.js";
import { HevyPlateauFlags } from "@/widgets/displays/HevyPlateauFlags.js";
import { HevyTimeHeatmap } from "@/widgets/displays/HevyTimeHeatmap.js";
import { HevySetQuality } from "@/widgets/displays/HevySetQuality.js";
import { HevyVolumeGoal } from "@/widgets/displays/HevyVolumeGoal.js";
import { HevyMuscleMap } from "@/widgets/displays/HevyMuscleMap.js";

type StaticWidgetComponent = React.ComponentType<{ config: WidgetConfig }>;
type DataWidgetComponent = React.ComponentType<import("@/core/types/widget.js").WidgetRenderProps>;

const staticWidgets: Record<string, StaticWidgetComponent> = {
  clock: ClockWidget,
  "quick-links": QuickLinksWidget,
  greeting: GreetingWidget,
  chat: ChatWidget,
  notes: NotesWidget,
  "card-benefits": CardBenefitsWidget,
  timer: TimerWidget,
  stopwatch: StopwatchWidget,
  search: SearchWidget,
};

const dataWidgets: Record<string, DataWidgetComponent> = {
  "number-card": NumberCard,
  table: TableDisplay,
  list: ListDisplay,
  "bar-chart": BarChartDisplay,
  "line-chart": LineChartDisplay,
  "pie-chart": PieChartDisplay,
  "calendar-view": CalendarView,
  timeline: Timeline,
  markdown: MarkdownDisplay,
  "credit-cards": CreditCardWidget,
  accounts: AccountsWidget,
  heatmap: HeatmapDisplay,
  weather: WeatherWidget,
  "air-quality": AirQualityWidget,
  oura: OuraWidget,
  stock: StockWidget,
  "apple-health-ring": AppleHealthRing,
  "apple-health-sleep": AppleHealthSleep,
  "apple-health-hr-zones": AppleHealthHRZones,
  "apple-health-workout-inspector": AppleHealthWorkoutInspector,
  "apple-health-body-comp": AppleHealthBodyComp,
  "health-summary": HealthSummary,
  "workout-calendar-heatmap": WorkoutCalendarHeatmap,
  "hevy-set-log": HevySetLog,
  "hevy-pr-tracker": HevyPRTracker,
  "hevy-weekly-recap": HevyWeeklyRecap,
  "hevy-split-frequency": HevySplitFrequency,
  "hevy-weekly-volume": HevyWeeklyVolume,
  "hevy-1rm-trend": HevyExercise1RMTrend,
  "hevy-last-workout": HevyLastWorkout,
  "hevy-streak": HevyStreak,
  "hevy-muscle-balance": HevyMuscleBalance,
  "hevy-pr-timeline": HevyPRTimeline,
  "hevy-plateau-flags": HevyPlateauFlags,
  "hevy-time-heatmap": HevyTimeHeatmap,
  "hevy-set-quality": HevySetQuality,
  "hevy-volume-goal": HevyVolumeGoal,
  "hevy-muscle-map": HevyMuscleMap,
};

interface WidgetShellProps {
  config: WidgetConfig;
}

export function WidgetShell({ config }: WidgetShellProps) {
  const removeWidget = useWidgetStore((s) => s.removeWidget);
  const copyWidget = useWidgetStore((s) => s.copyWidget);
  const duplicateWidget = useWidgetStore((s) => s.duplicateWidget);
  const showHeader = config.style?.showHeader ?? true;
  const [dimensions, setDimensions] = useState({ width: 300, height: 200 });
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!contentRef.current) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        setDimensions({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });
    observer.observe(contentRef.current);
    return () => observer.disconnect();
  }, []);

  const contentZoom = config.style?.fontSize ? config.style.fontSize / 16 : undefined;

  const StaticComponent = staticWidgets[config.displayTypeId];
  if (StaticComponent) {
    return (
      <WidgetFrame config={config} showHeader={showHeader} onRemove={() => removeWidget(config.instanceId)} onCopy={() => copyWidget(config.instanceId)} onDuplicate={() => duplicateWidget(config.instanceId)}>
        <div ref={contentRef} className="flex-1 overflow-hidden p-3" style={contentZoom ? { zoom: contentZoom } : undefined}>
          <ErrorBoundary fallbackLabel={config.title} resetKey={config.updatedAt}>
            <StaticComponent config={config} />
          </ErrorBoundary>
        </div>
      </WidgetFrame>
    );
  }

  return (
    <DataWidgetShell
      config={config}
      showHeader={showHeader}
      dimensions={dimensions}
      contentRef={contentRef}
      contentZoom={contentZoom}
      onRemove={() => removeWidget(config.instanceId)}
      onCopy={() => copyWidget(config.instanceId)}
      onDuplicate={() => duplicateWidget(config.instanceId)}
    />
  );
}

function DataWidgetShell({
  config,
  showHeader,
  dimensions,
  contentRef,
  contentZoom,
  onRemove,
  onCopy,
  onDuplicate,
}: {
  config: WidgetConfig;
  showHeader: boolean;
  dimensions: { width: number; height: number };
  contentRef: React.RefObject<HTMLDivElement | null>;
  contentZoom?: number;
  onRemove: () => void;
  onCopy: () => void;
  onDuplicate: () => void;
}) {
  const { data, dataStatus, lastUpdatedAt, isLoading, errors, refetch } = useWidgetData(config);
  const updateWidget = useWidgetStore((s) => s.updateWidget);
  const DataComponent = dataWidgets[config.displayTypeId];

  const handleUpdateOption = useCallback(
    (key: string, value: unknown) => {
      updateWidget(config.instanceId, {
        displayOptions: { ...config.displayOptions, [key]: value },
      });
    },
    [updateWidget, config.instanceId, config.displayOptions],
  );

  return (
    <WidgetFrame
      config={config}
      showHeader={showHeader}
      onRemove={onRemove}
      onCopy={onCopy}
      onDuplicate={onDuplicate}
      isLoading={isLoading}
      onRefresh={refetch}
      dataStatus={dataStatus}
      lastUpdatedAt={lastUpdatedAt}
    >
      <div ref={contentRef} className="flex-1 overflow-hidden p-3" style={contentZoom ? { zoom: contentZoom } : undefined}>
        <ErrorBoundary fallbackLabel={config.title} resetKey={config.updatedAt}>
          {dataStatus === "error" && !data && errors.length > 0 ? (
            <EmptyState
              icon={AlertCircle}
              tone="danger"
              title="Couldn't load data"
              description={errors[0]?.message}
              action={{ label: "Try again", onClick: refetch }}
            />
          ) : DataComponent ? (
            <DataComponent
              config={config}
              data={data}
              options={config.displayOptions}
              dataStatus={dataStatus}
              dimensions={dimensions}
              isEditing={false}
              onRequestRefresh={refetch}
              onUpdateOption={handleUpdateOption}
            />
          ) : (
            <EmptyState
              icon={HelpCircle}
              title="This widget type isn't available"
              description={`"${config.displayTypeId}" may come from a newer version of Nova Tab. Change its display type in settings or remove it.`}
            />
          )}
        </ErrorBoundary>
      </div>
    </WidgetFrame>
  );
}

const PASTE_HINT =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘V" : "Ctrl+V";

const chromeButton =
  "p-1.5 rounded-md text-surface-500 hover:text-surface-100 hover:bg-surface-800/60 transition-colors cursor-pointer " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";

function StatusDot({
  status,
  lastUpdatedAt,
  className,
}: {
  status: "stale" | "error";
  lastUpdatedAt?: number | null;
  className?: string;
}) {
  const label =
    (status === "error" ? "Last refresh failed" : "Data may be out of date") +
    (lastUpdatedAt ? ` — updated ${formatAgo(lastUpdatedAt)}` : "");
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        "w-2 h-2 rounded-full shrink-0",
        status === "error" ? "bg-danger-default" : "bg-warning-default",
        className,
      )}
    />
  );
}

/** "5m ago" style label for staleness tooltips. */
function formatAgo(ts: number): string {
  const diffMin = Math.round((Date.now() - ts) / 60000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return `${diffH}h ago`;
  return `${Math.round(diffH / 24)}d ago`;
}

function WidgetFrame({
  config,
  showHeader,
  onRemove,
  onCopy,
  onDuplicate,
  isLoading,
  onRefresh,
  dataStatus,
  lastUpdatedAt,
  children,
}: {
  config: WidgetConfig;
  showHeader: boolean;
  onRemove: () => void;
  onCopy: () => void;
  onDuplicate: () => void;
  isLoading?: boolean;
  onRefresh?: () => void;
  dataStatus?: "loading" | "error" | "stale" | "fresh";
  lastUpdatedAt?: number | null;
  children: ReactNode;
}) {
  const [showSettings, setShowSettings] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const addToast = useToastStore((s) => s.addToast);

  const handleCopy = () => { onCopy(); addToast(`Widget copied — press ${PASTE_HINT} on any page to paste`, "success"); };
  const handleDuplicate = () => { onDuplicate(); addToast("Widget duplicated", "success"); };
  const handleRemove = () => { setConfirmRemove(false); onRemove(); addToast("Widget removed", "info"); };

  return (
    <>
      <div
        className={cn(
          // `widget-surface`: hook for the grid's drag/resize motion styles (index.css).
          "widget-surface h-full flex flex-col rounded-xl border border-surface-800/50 relative group/widget",
          "bg-surface-900/80 backdrop-blur-sm overflow-hidden",
          "transition-shadow duration-200 hover:shadow-sm",
        )}
        style={{
          backgroundColor: config.style?.backgroundColor,
          borderRadius: config.style?.borderRadius,
          opacity: config.style?.opacity,
        }}
      >
        {showHeader && (
          <div className="flex items-center gap-0.5 px-2 py-1 border-b border-surface-800/50">
            <div
              className="widget-drag-handle cursor-grab active:cursor-grabbing p-1.5 -ml-1 text-surface-500 hover:text-surface-300"
              title="Drag to move"
            >
              <GripVertical size={14} aria-hidden />
            </div>
            <span
              className="text-xs font-medium text-surface-300 flex-1 truncate"
              style={{ color: config.style?.headerColor }}
            >
              {config.title}
            </span>
            {(dataStatus === "stale" || dataStatus === "error") && (
              <StatusDot status={dataStatus} lastUpdatedAt={lastUpdatedAt} className="mx-1" />
            )}
            {onRefresh && (
              <button
                onClick={onRefresh}
                disabled={isLoading}
                aria-label={isLoading ? "Refreshing" : "Refresh"}
                title="Refresh"
                className={cn(chromeButton, isLoading && "text-accent-400 hover:text-accent-400")}
              >
                <RefreshCw size={14} className={isLoading ? "animate-spin" : ""} />
              </button>
            )}
            <WidgetActions
              onCopy={handleCopy}
              onDuplicate={handleDuplicate}
              onSettings={() => setShowSettings(true)}
              onRemove={() => setConfirmRemove(true)}
            />
          </div>
        )}
        {!showHeader && (dataStatus === "stale" || dataStatus === "error") && (
          <StatusDot
            status={dataStatus}
            lastUpdatedAt={lastUpdatedAt}
            className="absolute top-1.5 left-1.5 z-20"
          />
        )}
        {!showHeader && (
          <div className="absolute top-1 right-1 z-20 flex items-center gap-0.5 opacity-0 hover:opacity-100 group-hover/widget:opacity-100 focus-within:opacity-100 transition-opacity duration-200 bg-surface-900/80 backdrop-blur-sm rounded-lg p-0.5 ring-1 ring-surface-800/50">
            <div
              className="widget-drag-handle cursor-grab active:cursor-grabbing p-1.5 text-surface-500 hover:text-surface-200 transition-colors"
              title="Drag to move"
            >
              <GripVertical size={14} aria-hidden />
            </div>
            <WidgetActions
              onCopy={handleCopy}
              onDuplicate={handleDuplicate}
              onSettings={() => setShowSettings(true)}
              onRemove={() => setConfirmRemove(true)}
            />
          </div>
        )}
        {children}
      </div>
      {showSettings && createPortal(
        <WidgetSettingsPanel
          config={config}
          onClose={() => setShowSettings(false)}
        />,
        document.body,
      )}
      {confirmRemove && createPortal(
        <ConfirmDialog
          title="Remove widget?"
          message={`“${config.title}” will be removed from this page.`}
          confirmLabel="Remove widget"
          onConfirm={handleRemove}
          onCancel={() => setConfirmRemove(false)}
        />,
        document.body,
      )}
    </>
  );
}

function WidgetActions({
  onCopy,
  onDuplicate,
  onSettings,
  onRemove,
}: {
  onCopy: () => void;
  onDuplicate: () => void;
  onSettings: () => void;
  onRemove: () => void;
}) {
  return (
    <>
      <button onClick={onCopy} aria-label="Copy widget" title="Copy" className={chromeButton}>
        <Copy size={14} />
      </button>
      <button onClick={onDuplicate} aria-label="Duplicate widget" title="Duplicate" className={chromeButton}>
        <CopyPlus size={14} />
      </button>
      <button onClick={onSettings} aria-label="Widget settings" title="Settings" className={chromeButton}>
        <Settings size={14} />
      </button>
      <button
        onClick={onRemove}
        aria-label="Remove widget"
        title="Remove"
        className={cn(chromeButton, "hover:text-danger-default")}
      >
        <X size={14} />
      </button>
    </>
  );
}
