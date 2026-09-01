import { List } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { EmptyState } from "./EmptyState.js";

export function ListDisplay({ data, options }: WidgetRenderProps) {
  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={List}
        title="No data"
        hint="Link a data source in widget settings"
      />
    );
  }

  const titleField = (options.titleField as string) ?? Object.keys(data.fields)[0] ?? "";
  const subtitleField = options.subtitleField as string | undefined;
  const rightField = options.rightField as string | undefined;

  return (
    <div className="h-full overflow-auto -mx-1">
      <ul className="divide-y divide-surface-800/30">
        {data.rows.map((row, i) => (
          <li
            key={i}
            className="flex items-center justify-between px-2 py-2 hover:bg-surface-800/30 transition-colors rounded-lg"
          >
            <div className="flex-1 min-w-0">
              <p className="text-sm text-surface-200 truncate">
                {String(row[titleField] ?? "")}
              </p>
              {subtitleField && row[subtitleField] && (
                <p className="text-xs text-surface-500 truncate">
                  {String(row[subtitleField])}
                </p>
              )}
            </div>
            {rightField && row[rightField] !== null && (
              <span className="text-xs text-surface-400 ml-2 shrink-0">
                {String(row[rightField])}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
