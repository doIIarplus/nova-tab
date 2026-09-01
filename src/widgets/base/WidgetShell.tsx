import { useState, useRef, useEffect, useCallback, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GripVertical, Settings, X, RefreshCw, Loader2, Copy, CopyPlus } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetConfig } from "@/core/types/widget.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { WidgetSettingsPanel } from "@/widgets/settings-panel/WidgetSettingsPanel.js";
import { useWidgetData } from "@/widgets/base/useWidgetData.js";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog.js";
import { useToastStore } from "@/stores/toast-store.js";
import { ErrorBoundary } from "@/components/ErrorBoundary.js";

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
          <ErrorBoundary fallbackLabel={config.title}>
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
        <ErrorBoundary fallbackLabel={config.title}>
          {dataStatus === "error" && !data && errors.length > 0 ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-center p-2">
              <p className="text-sm text-red-400 font-medium">Couldn't load data</p>
              <p className="text-xs text-surface-400 max-w-[250px] line-clamp-3">
                {errors[0]?.message}
              </p>
              <button
                onClick={refetch}
                className="mt-1 px-2.5 py-1 rounded-md text-xs font-medium text-surface-200 bg-surface-800 hover:bg-surface-700 transition-colors cursor-pointer"
              >
                Try again
              </button>
            </div>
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
            <div className="h-full flex items-center justify-center text-surface-500 text-sm">
              Unknown display: {config.displayTypeId}
            </div>
          )}
        </ErrorBoundary>
      </div>
    </WidgetFrame>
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

  const handleCopy = () => { onCopy(); addToast("Widget copied to clipboard", "success"); };
  const handleDuplicate = () => { onDuplicate(); addToast("Widget duplicated", "success"); };
  const handleRemove = () => { setConfirmRemove(false); onRemove(); addToast("Widget removed", "info"); };

  return (
    <>
      <div
        className={cn(
          "h-full flex flex-col rounded-xl border border-surface-800/50 relative group/widget",
          "bg-surface-900/80 backdrop-blur-sm overflow-hidden",
          "transition-shadow duration-200 hover:shadow-lg hover:shadow-black/20",
        )}
        style={{
          backgroundColor: config.style?.backgroundColor,
          borderRadius: config.style?.borderRadius,
          opacity: config.style?.opacity,
        }}
      >
        {showHeader && (
          <div className="flex items-center gap-0.5 px-2 py-1 border-b border-surface-800/50">
            <div className="widget-drag-handle cursor-grab active:cursor-grabbing p-1.5 -ml-1 text-surface-500 hover:text-surface-300">
              <GripVertical size={14} />
            </div>
            <span
              className="text-xs font-medium text-surface-300 flex-1 truncate"
              style={{ color: config.style?.headerColor }}
            >
              {config.title}
            </span>
            {(dataStatus === "stale" || dataStatus === "error") && (
              <span
                title={
                  (dataStatus === "error" ? "Last refresh failed" : "Data may be out of date") +
                  (lastUpdatedAt ? ` — updated ${formatAgo(lastUpdatedAt)}` : "")
                }
                className={cn(
                  "w-1.5 h-1.5 rounded-full shrink-0 mx-1",
                  dataStatus === "error" ? "bg-red-400" : "bg-amber-400",
                )}
              />
            )}
            {onRefresh && (
              <button
                onClick={onRefresh}
                disabled={isLoading}
                aria-label="Refresh"
                className={cn(
                  "p-1.5 transition-colors cursor-pointer",
                  isLoading ? "text-accent-400" : "text-surface-600 hover:text-surface-200",
                )}
              >
                <RefreshCw size={12} className={isLoading ? "animate-spin" : ""} />
              </button>
            )}
            <button
              onClick={handleCopy}
              aria-label="Copy widget"
              title="Copy"
              className="p-1.5 text-surface-600 hover:text-surface-200 transition-colors cursor-pointer"
            >
              <Copy size={12} />
            </button>
            <button
              onClick={handleDuplicate}
              aria-label="Duplicate widget"
              title="Duplicate"
              className="p-1.5 text-surface-600 hover:text-surface-200 transition-colors cursor-pointer"
            >
              <CopyPlus size={12} />
            </button>
            <button
              onClick={() => setShowSettings(true)}
              aria-label="Settings"
              className="p-1.5 text-surface-600 hover:text-surface-200 transition-colors cursor-pointer"
            >
              <Settings size={12} />
            </button>
            <button
              onClick={() => setConfirmRemove(true)}
              aria-label="Remove widget"
              className="p-1.5 text-surface-600 hover:text-red-400 transition-colors cursor-pointer"
            >
              <X size={12} />
            </button>
          </div>
        )}
        {!showHeader && (dataStatus === "stale" || dataStatus === "error") && (
          <span
            title={
              (dataStatus === "error" ? "Last refresh failed" : "Data may be out of date") +
              (lastUpdatedAt ? ` — updated ${formatAgo(lastUpdatedAt)}` : "")
            }
            className={cn(
              "absolute top-1.5 left-1.5 z-20 w-1.5 h-1.5 rounded-full",
              dataStatus === "error" ? "bg-red-400" : "bg-amber-400",
            )}
          />
        )}
        {!showHeader && (
          <div className="absolute top-1 right-1 z-20 flex items-center gap-0.5 opacity-0 hover:opacity-100 group-hover/widget:opacity-100 focus-within:opacity-100 transition-opacity duration-200 bg-surface-900/80 backdrop-blur-sm rounded-lg px-0.5 py-0.5">
            <div className="widget-drag-handle cursor-grab active:cursor-grabbing p-1.5 text-surface-500 hover:text-surface-200 transition-colors" aria-label="Drag to move">
              <GripVertical size={12} />
            </div>
            <button
              onClick={handleCopy}
              aria-label="Copy widget"
              title="Copy"
              className="p-1.5 text-surface-500 hover:text-surface-200 transition-colors cursor-pointer"
            >
              <Copy size={12} />
            </button>
            <button
              onClick={handleDuplicate}
              aria-label="Duplicate widget"
              title="Duplicate"
              className="p-1.5 text-surface-500 hover:text-surface-200 transition-colors cursor-pointer"
            >
              <CopyPlus size={12} />
            </button>
            <button
              onClick={() => setShowSettings(true)}
              aria-label="Settings"
              className="p-1.5 text-surface-500 hover:text-surface-200 transition-colors cursor-pointer"
            >
              <Settings size={12} />
            </button>
            <button
              onClick={() => setConfirmRemove(true)}
              aria-label="Remove widget"
              className="p-1.5 text-surface-500 hover:text-red-400 transition-colors cursor-pointer"
            >
              <X size={12} />
            </button>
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
          message={`This will remove "${config.title}" from the dashboard.`}
          confirmLabel="Remove"
          onConfirm={handleRemove}
          onCancel={() => setConfirmRemove(false)}
        />,
        document.body,
      )}
    </>
  );
}
