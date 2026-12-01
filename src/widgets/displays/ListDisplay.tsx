import { List, ExternalLink } from "lucide-react";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import { EmptyState } from "./EmptyState.js";
import {
  formatCurrency,
  formatNumber,
  formatRelativeDate,
  isDateOnlyString,
  parseDateValue,
} from "./display-format.js";

/** Field names that, when typed "url", make a list row open that link. */
const AUTO_LINK_FIELDS = ["url", "link", "htmlLink", "webLink", "permalink"];

function isSafeHref(v: unknown): v is string {
  return typeof v === "string" && /^https?:\/\//i.test(v.trim());
}

/** Render a cell value per its field type: relative dates, separators, money. */
function formatValue(value: unknown, field?: DataFieldDescriptor): string {
  if (value == null || value === "") return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const type = field?.type;
  if (type === "datetime") {
    const d = parseDateValue(value);
    if (d) return formatRelativeDate(d, { hasTime: !isDateOnlyString(value) });
  }
  if (typeof value === "number") {
    if (type === "currency") return formatCurrency(value, field?.currencyCode ?? "USD");
    return type === "number" ? formatNumber(value) : String(value);
  }
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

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
  const linkField =
    (options.linkField as string | undefined) ??
    AUTO_LINK_FIELDS.find((f) => data.fields[f]?.type === "url");

  return (
    <div className="h-full overflow-auto -mx-1">
      <ul className="divide-y divide-surface-800/40">
        {data.rows.map((row, i) => {
          const title = formatValue(row[titleField], data.fields[titleField]);
          const subtitle = subtitleField ? formatValue(row[subtitleField], data.fields[subtitleField]) : "";
          const right = rightField ? formatValue(row[rightField], data.fields[rightField]) : "";
          const href = linkField ? row[linkField] : undefined;
          const rowKey = row.id != null && row.id !== "" ? `${String(row.id)}-${i}` : i;

          const content = (
            <>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-surface-200 truncate" title={title}>
                  {title || <span className="text-surface-500">Untitled</span>}
                </p>
                {subtitle && (
                  <p className="text-xs text-surface-500 truncate" title={subtitle}>
                    {subtitle}
                  </p>
                )}
              </div>
              {right && (
                <span className="text-xs text-surface-400 tabular-nums ml-2 shrink-0 max-w-[40%] truncate">
                  {right}
                </span>
              )}
              {isSafeHref(href) && (
                <ExternalLink
                  size={12}
                  className="ml-2 shrink-0 text-surface-500 opacity-0 group-hover/row:opacity-100 group-focus-visible/row:opacity-100 transition-opacity duration-150"
                  aria-hidden
                />
              )}
            </>
          );

          return (
            <li key={rowKey}>
              {isSafeHref(href) ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group/row flex items-center justify-between px-2 py-2 rounded-lg hover:bg-surface-800/40 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
                >
                  {content}
                </a>
              ) : (
                <div className="flex items-center justify-between px-2 py-2 rounded-lg hover:bg-surface-800/30 transition-colors duration-150">
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
