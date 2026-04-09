import { format, isToday, isTomorrow, parseISO } from "date-fns";
import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";

export function Timeline({ data, options }: WidgetRenderProps) {
  if (!data || data.rows.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        {(options.emptyMessage as string) ?? "No upcoming items"}
      </div>
    );
  }

  const startField = (options.startField as string) ?? "startTime";
  const titleField = (options.titleField as string) ?? "title";
  const categoryField = options.categoryField as string | undefined;
  const categoryColors = (options.categoryColors as Record<string, string>) ?? {};

  const groups = new Map<string, typeof data.rows>();
  for (const row of data.rows) {
    const dateStr = row[startField] ? String(row[startField]) : "";
    const d = dateStr ? new Date(dateStr) : null;
    let groupLabel: string;
    if (!d || isNaN(d.getTime())) {
      groupLabel = "No date";
    } else if (isToday(d)) {
      groupLabel = "Today";
    } else if (isTomorrow(d)) {
      groupLabel = "Tomorrow";
    } else {
      groupLabel = format(d, "EEEE, MMM d");
    }
    const group = groups.get(groupLabel) ?? [];
    group.push(row);
    groups.set(groupLabel, group);
  }

  return (
    <div className="h-full overflow-auto space-y-3">
      {Array.from(groups.entries()).map(([label, rows]) => (
        <div key={label}>
          <h3 className="text-xs font-medium text-surface-400 mb-1.5 sticky top-0 bg-surface-900/80 backdrop-blur-sm py-0.5">
            {label}
          </h3>
          <div className="space-y-1">
            {rows.map((row, i) => {
              const category = categoryField
                ? String(row[categoryField] ?? "")
                : "";
              const color = categoryColors[category] ?? "#6366f1";
              const timeStr = row[startField] ? String(row[startField]) : "";
              const d = timeStr ? new Date(timeStr) : null;
              const time = d && !isNaN(d.getTime()) ? format(d, "h:mm a") : "";

              return (
                <div
                  key={i}
                  className="flex items-start gap-2 px-1 py-1 rounded-lg hover:bg-surface-800/30"
                >
                  <div
                    className="w-1 h-8 rounded-full shrink-0 mt-0.5"
                    style={{ backgroundColor: color }}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-surface-200 truncate">
                      {String(row[titleField] ?? "")}
                    </p>
                    <p className="text-xs text-surface-500">
                      {time}
                      {category && ` \u00B7 ${category}`}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
