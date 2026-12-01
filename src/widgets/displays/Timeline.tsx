import { useMemo } from "react";
import { format, isToday, isTomorrow, isYesterday } from "date-fns";
import { CalendarClock } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import type { NormalizedRecord } from "@/core/types/common.js";
import { useChartColors } from "./useChartColors.js";
import { EmptyState } from "./EmptyState.js";
import { isDateOnlyString, parseDateValue } from "./display-format.js";

interface TimelineItem {
  row: NormalizedRecord;
  start: Date | null;
  end: Date | null;
  allDay: boolean;
}

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function Timeline({ data, options }: WidgetRenderProps) {
  const chart = useChartColors();
  const startField = (options.startField as string) ?? "startTime";
  const endField = (options.endField as string) ?? "endTime";
  const allDayField = (options.allDayField as string) ?? "isAllDay";
  const titleField = (options.titleField as string) ?? "title";
  const categoryField = options.categoryField as string | undefined;
  const categoryColors = (options.categoryColors as Record<string, string>) ?? {};

  // Parse + group once per data change. Date-only values (all-day calendar
  // events) are local calendar dates — `new Date("2026-11-30")` is UTC
  // midnight and put them under the previous day west of Greenwich.
  const groups = useMemo(() => {
    const items: TimelineItem[] = (data?.rows ?? []).map((row) => {
      const rawStart = row[startField];
      const start = parseDateValue(rawStart);
      return {
        row,
        start,
        end: parseDateValue(row[endField]),
        allDay: Boolean(row[allDayField]) || isDateOnlyString(rawStart),
      };
    });
    // Row order is left to the pipeline (a sort step) so "recent first"
    // timelines keep working; grouping preserves first-appearance order.

    const map = new Map<string, TimelineItem[]>();
    for (const item of items) {
      const d = item.start;
      const label = !d
        ? "No date"
        : isToday(d)
          ? "Today"
          : isTomorrow(d)
            ? "Tomorrow"
            : isYesterday(d)
              ? "Yesterday"
              : format(d, "EEEE, MMM d");
      const group = map.get(label) ?? [];
      group.push(item);
      map.set(label, group);
    }
    return Array.from(map.entries());
  }, [data, startField, endField, allDayField]);

  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={CalendarClock}
        title={(options.emptyMessage as string) ?? "No upcoming items"}
        hint="Link a calendar or tasks data source in widget settings"
      />
    );
  }

  const now = Date.now();

  return (
    <div className="h-full overflow-auto space-y-3">
      {groups.map(([label, items]) => (
        <section key={label} aria-label={label}>
          <h3 className="text-xs font-medium text-surface-300 mb-1.5 sticky top-0 z-10 bg-surface-900/90 backdrop-blur-sm py-0.5">
            {label}
          </h3>
          <div className="space-y-1">
            {items.map(({ row, start, end, allDay }, i) => {
              const category = categoryField ? String(row[categoryField] ?? "") : "";
              // Unmapped categories get a stable palette slot instead of all
              // collapsing to the accent color.
              const color =
                categoryColors[category] ??
                (category ? chart.palette[hashString(category) % chart.palette.length] : chart.accent);
              const time = !start
                ? ""
                : allDay
                  ? "All day"
                  : end && end.getTime() > start.getTime()
                    ? `${format(start, "h:mm a")} – ${format(end, "h:mm a")}`
                    : format(start, "h:mm a");
              // Finished items fade so what's next stands out.
              const finishedAt = end ?? (allDay ? null : start);
              const isPast = finishedAt != null && finishedAt.getTime() < now;
              const title = String(row[titleField] ?? "");
              const key = row.id != null && row.id !== "" ? `${String(row.id)}-${i}` : i;

              return (
                <div
                  key={key}
                  className={cn(
                    "flex items-stretch gap-2 px-1 py-1 rounded-lg hover:bg-surface-800/30 transition-colors duration-150",
                    isPast && "opacity-60",
                  )}
                >
                  <div
                    className="w-1 min-h-8 rounded-full shrink-0"
                    style={{ backgroundColor: color }}
                    aria-hidden
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-surface-200 truncate" title={title}>
                      {title || <span className="text-surface-500">Untitled</span>}
                    </p>
                    {(time || category) && (
                      <p className="text-xs text-surface-400 tabular-nums truncate">
                        {time}
                        {time && category && " · "}
                        {category}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
