import { useState, useMemo } from "react";
import { ArrowUp, ArrowDown, Table2 } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { EmptyState } from "./EmptyState.js";

type SortState = { field: string; direction: "asc" | "desc" } | null;

export function TableDisplay({ data, options }: WidgetRenderProps) {
  const [sortState, setSortState] = useState<SortState>(null);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [showFilters, setShowFilters] = useState(false);

  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={Table2}
        title="No data"
        hint="Link a data source in widget settings"
      />
    );
  }

  const visibleColumns = (options.columns as string[]) ??
    Object.keys(data.fields);
  const striped = (options.striped as boolean) ?? true;
  const compact = (options.compact as boolean) ?? false;

  // Apply filters
  const filteredRows = useMemo(() => {
    const activeFilters = Object.entries(filters).filter(([, v]) => v.length > 0);
    if (activeFilters.length === 0) return data.rows;
    return data.rows.filter((row) =>
      activeFilters.every(([field, query]) => {
        const val = row[field];
        if (val === null || val === undefined) return false;
        return String(val).toLowerCase().includes(query.toLowerCase());
      }),
    );
  }, [data.rows, filters]);

  // Apply sort
  const sortedRows = useMemo(() => {
    if (!sortState) return filteredRows;
    return [...filteredRows].sort((a, b) => {
      const av = a[sortState.field];
      const bv = b[sortState.field];
      if (av === bv) return 0;
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      const cmp = av < bv ? -1 : 1;
      return sortState.direction === "asc" ? cmp : -cmp;
    });
  }, [filteredRows, sortState]);

  const toggleSort = (field: string) => {
    setSortState((prev) => {
      if (prev?.field !== field) return { field, direction: "asc" };
      if (prev.direction === "asc") return { field, direction: "desc" };
      return null;
    });
  };

  return (
    <div className="h-full flex flex-col">
      <div className="flex-1 overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-surface-900/95 backdrop-blur-sm z-10">
            <tr>
              {visibleColumns.map((col) => (
                <th
                  key={col}
                  onClick={() => toggleSort(col)}
                  className="text-left text-xs font-medium text-surface-400 px-2 py-1.5 border-b border-surface-800 cursor-pointer hover:text-surface-200 select-none"
                >
                  <span className="flex items-center gap-1">
                    {data.fields[col]?.label ?? col}
                    {sortState?.field === col && (
                      sortState.direction === "asc"
                        ? <ArrowUp size={12} className="text-accent-400" />
                        : <ArrowDown size={12} className="text-accent-400" />
                    )}
                  </span>
                </th>
              ))}
            </tr>
            {showFilters && (
              <tr>
                {visibleColumns.map((col) => (
                  <th key={col} className="px-1 py-1 border-b border-surface-800/50">
                    <input
                      type="text"
                      value={filters[col] ?? ""}
                      onChange={(e) => setFilters((f) => ({ ...f, [col]: e.target.value }))}
                      placeholder="Filter..."
                      className="w-full px-1.5 py-0.5 text-xs bg-surface-800/80 border border-surface-700/50 rounded text-surface-300 placeholder:text-surface-600 focus:outline-none focus:ring-1 focus:ring-accent-500/50"
                    />
                  </th>
                ))}
              </tr>
            )}
          </thead>
          <tbody>
            {sortedRows.map((row, i) => (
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
      {/* Footer */}
      <div className="flex items-center justify-between px-2 py-1 border-t border-surface-800/50 text-xs text-surface-500 shrink-0">
        <span>
          {sortedRows.length}{filteredRows.length !== data.rows.length ? ` of ${data.rows.length}` : ""} rows
        </span>
        <button
          onClick={() => {
            setShowFilters(!showFilters);
            if (showFilters) setFilters({});
          }}
          className="text-surface-500 hover:text-surface-300 transition-colors cursor-pointer"
        >
          {showFilters ? "Hide filters" : "Show filters"}
        </button>
      </div>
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
