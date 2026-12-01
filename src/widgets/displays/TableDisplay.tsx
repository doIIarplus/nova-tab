import { useState, useMemo } from "react";
import { ArrowUp, ArrowDown, Table2, Filter, SearchX } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import { EmptyState } from "./EmptyState.js";
import {
  formatCurrency,
  formatDateTime,
  formatNumber,
  isDateOnlyString,
  parseDateValue,
} from "./display-format.js";

type SortState = { field: string; direction: "asc" | "desc" } | null;

/** Rendering thousands of <tr>s freezes the new-tab page; cap and say so. */
const MAX_RENDERED_ROWS = 500;

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function compareValues(a: unknown, b: unknown, type?: string): number {
  if (type === "datetime") {
    const da = parseDateValue(a)?.getTime();
    const db = parseDateValue(b)?.getTime();
    if (da != null && db != null) return da - db;
  }
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return collator.compare(String(a), String(b));
}

export function TableDisplay({ data, options }: WidgetRenderProps) {
  const [sortState, setSortState] = useState<SortState>(null);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [showFilters, setShowFilters] = useState(false);

  // Hooks must run unconditionally — these used to sit below the empty-state
  // early return, which crashed the widget ("Rendered more hooks than during
  // the previous render") as soon as data arrived after an empty first render.
  const rows = data?.rows;
  const fields = data?.fields;

  const filteredRows = useMemo(() => {
    if (!rows) return [];
    const activeFilters = Object.entries(filters).filter(([, v]) => v.trim().length > 0);
    if (activeFilters.length === 0) return rows;
    return rows.filter((row) =>
      activeFilters.every(([field, query]) => {
        const val = row[field];
        if (val === null || val === undefined) return false;
        return String(val).toLowerCase().includes(query.trim().toLowerCase());
      }),
    );
  }, [rows, filters]);

  const sortedRows = useMemo(() => {
    if (!sortState) return filteredRows;
    const type = fields?.[sortState.field]?.type;
    return [...filteredRows].sort((a, b) => {
      const av = a[sortState.field];
      const bv = b[sortState.field];
      // Nulls always sink to the bottom regardless of direction.
      const aNull = av === null || av === undefined || av === "";
      const bNull = bv === null || bv === undefined || bv === "";
      if (aNull && bNull) return 0;
      if (aNull) return 1;
      if (bNull) return -1;
      const cmp = compareValues(av, bv, type);
      return sortState.direction === "asc" ? cmp : -cmp;
    });
  }, [filteredRows, sortState, fields]);

  if (!data || data.rows.length === 0) {
    return (
      <EmptyState
        icon={Table2}
        title="No data"
        hint="Link a data source in widget settings"
      />
    );
  }

  // An empty `columns` array means "show all" (matches the settings panel copy).
  const configuredColumns = options.columns as string[] | undefined;
  const visibleColumns =
    configuredColumns && configuredColumns.length > 0 ? configuredColumns : Object.keys(data.fields);
  const striped = (options.striped as boolean) ?? true;
  const compact = (options.compact as boolean) ?? false;
  const activeFilterCount = Object.values(filters).filter((v) => v.trim()).length;

  const toggleSort = (field: string) => {
    setSortState((prev) => {
      if (prev?.field !== field) return { field, direction: "asc" };
      if (prev.direction === "asc") return { field, direction: "desc" };
      return null;
    });
  };

  const isNumericCol = (col: string) => {
    const t = data.fields[col]?.type;
    return t === "number" || t === "currency";
  };

  const shownRows = sortedRows.slice(0, MAX_RENDERED_ROWS);
  const truncated = sortedRows.length > shownRows.length;

  return (
    <div className="h-full flex flex-col">
      <div className="flex-1 overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-surface-900/95 backdrop-blur-sm z-10">
            <tr>
              {visibleColumns.map((col) => {
                const sorted = sortState?.field === col ? sortState.direction : null;
                return (
                  <th
                    key={col}
                    scope="col"
                    aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none"}
                    className={cn(
                      "text-xs font-medium text-surface-400 px-0 py-0 border-b border-surface-800 whitespace-nowrap",
                      isNumericCol(col) ? "text-right" : "text-left",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(col)}
                      className={cn(
                        "w-full flex items-center gap-1 px-2 py-1.5 rounded-md cursor-pointer select-none hover:text-surface-200 transition-colors duration-150",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500/40",
                        isNumericCol(col) && "justify-end",
                        sorted && "text-surface-200",
                      )}
                    >
                      {data.fields[col]?.label ?? col}
                      {sorted === "asc" && <ArrowUp size={12} className="text-accent-400 shrink-0" aria-hidden />}
                      {sorted === "desc" && <ArrowDown size={12} className="text-accent-400 shrink-0" aria-hidden />}
                    </button>
                  </th>
                );
              })}
            </tr>
            {showFilters && (
              <tr>
                {visibleColumns.map((col) => (
                  <th key={col} className="px-1 py-1 border-b border-surface-800/50 font-normal">
                    <input
                      type="text"
                      value={filters[col] ?? ""}
                      onChange={(e) => setFilters((f) => ({ ...f, [col]: e.target.value }))}
                      placeholder="Filter…"
                      aria-label={`Filter ${data.fields[col]?.label ?? col}`}
                      className="w-full min-w-[64px] px-1.5 py-0.5 text-xs bg-surface-800/80 border border-surface-700/50 rounded-md text-surface-200 placeholder:text-surface-500 focus:outline-none focus:ring-2 focus:ring-accent-500/30 focus:border-accent-500"
                    />
                  </th>
                ))}
              </tr>
            )}
          </thead>
          <tbody>
            {shownRows.map((row, i) => (
              <tr
                key={row.id != null && row.id !== "" ? `${String(row.id)}-${i}` : i}
                className={cn(
                  "hover:bg-surface-800/50 transition-colors duration-150",
                  striped && i % 2 === 1 && "bg-surface-800/20",
                )}
              >
                {visibleColumns.map((col) => {
                  const text = formatCellValue(row[col], data.fields[col]);
                  return (
                    <td
                      key={col}
                      title={text.length > 40 ? text : undefined}
                      className={cn(
                        "px-2 text-surface-200 border-b border-surface-800/30 max-w-[320px] truncate",
                        compact ? "py-1" : "py-1.5",
                        isNumericCol(col) && "text-right tabular-nums",
                        data.fields[col]?.type === "datetime" && "tabular-nums whitespace-nowrap",
                        text === "—" && "text-surface-500",
                      )}
                    >
                      {text}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {sortedRows.length === 0 && (
          <div className="py-6">
            <EmptyState
              icon={SearchX}
              title="No matching rows"
              action={{ label: "Clear filters", onClick: () => setFilters({}) }}
            />
          </div>
        )}
      </div>
      {/* Footer */}
      <div className="flex items-center justify-between gap-2 px-2 py-1 border-t border-surface-800/50 text-xs text-surface-400 shrink-0 tabular-nums">
        <span className="truncate">
          {truncated
            ? `Showing ${formatNumber(shownRows.length)} of ${formatNumber(sortedRows.length)} rows`
            : `${formatNumber(sortedRows.length)}${filteredRows.length !== data.rows.length ? ` of ${formatNumber(data.rows.length)}` : ""} ${sortedRows.length === 1 ? "row" : "rows"}`}
        </span>
        <button
          type="button"
          onClick={() => {
            setShowFilters(!showFilters);
            if (showFilters) setFilters({});
          }}
          aria-pressed={showFilters}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-surface-400 hover:text-surface-200 hover:bg-surface-800/60 transition-colors duration-150 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
        >
          <Filter size={12} aria-hidden />
          {showFilters ? (activeFilterCount > 0 ? `Clear filters (${activeFilterCount})` : "Hide filters") : "Filter"}
        </button>
      </div>
    </div>
  );
}

function formatCellValue(value: unknown, field?: DataFieldDescriptor): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const type = field?.type;
  if (type === "currency" && typeof value === "number") {
    return formatCurrency(value, field?.currencyCode ?? "USD");
  }
  if (type === "datetime") {
    const d = parseDateValue(value);
    // Invalid dates used to render as the literal string "Invalid Date".
    return d ? formatDateTime(d, !isDateOnlyString(value)) : String(value);
  }
  // Separators only for declared numeric fields — IDs/years typed "string"
  // must not become "2,026".
  if (typeof value === "number") return type === "number" ? formatNumber(value) : String(value);
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}
