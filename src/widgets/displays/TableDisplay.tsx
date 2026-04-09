import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";

export function TableDisplay({ data, options }: WidgetRenderProps) {
  if (!data || data.rows.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        No data
      </div>
    );
  }

  const visibleColumns = (options.columns as string[]) ??
    Object.keys(data.fields);
  const striped = (options.striped as boolean) ?? true;
  const compact = (options.compact as boolean) ?? false;

  return (
    <div className="h-full overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-surface-900/95 backdrop-blur-sm">
          <tr>
            {visibleColumns.map((col) => (
              <th
                key={col}
                className="text-left text-xs font-medium text-surface-400 px-2 py-1.5 border-b border-surface-800"
              >
                {data.fields[col]?.label ?? col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row, i) => (
            <tr
              key={i}
              className={cn(
                "hover:bg-surface-800/50 transition-colors",
                striped && i % 2 === 1 && "bg-surface-900/30",
              )}
            >
              {visibleColumns.map((col) => (
                <td
                  key={col}
                  className={cn(
                    "px-2 text-surface-200 border-b border-surface-800/30",
                    compact ? "py-1" : "py-1.5",
                  )}
                >
                  {formatCellValue(row[col], data.fields[col]?.type)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function formatCellValue(
  value: string | number | boolean | null | undefined,
  type?: string,
): string {
  if (value === null || value === undefined) return "-";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (type === "currency" && typeof value === "number") {
    return value.toLocaleString(undefined, {
      style: "currency",
      currency: "USD",
    });
  }
  if (type === "datetime" && typeof value === "string") {
    try {
      return new Date(value).toLocaleString();
    } catch {
      return value;
    }
  }
  return String(value);
}
