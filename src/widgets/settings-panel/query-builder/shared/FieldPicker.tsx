import type { DataFieldDescriptor } from "@/core/types/common.js";

/** Shared control shells for the query builder (STYLE_GUIDE §7.2, compact). */
export const QB_SELECT =
  "bg-surface-850 border border-surface-700 rounded-md px-2 h-8 text-sm text-surface-100 outline-none " +
  "focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30 transition-colors duration-150";
export const QB_ICON_BTN =
  "w-8 h-8 shrink-0 flex items-center justify-center rounded-lg text-surface-500 hover:text-danger-default hover:bg-surface-800 " +
  "transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";
export const QB_ADD_BTN =
  "flex items-center gap-1 h-7 px-1.5 -mx-1.5 rounded-lg text-xs font-medium text-accent-400 hover:bg-accent-500/10 " +
  "transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";
export const QB_SECTION_LABEL = "text-sm font-semibold text-surface-200";

const typeIcons: Record<string, string> = {
  string: "Aa",
  number: "#",
  currency: "$",
  boolean: "⊘",
  datetime: "◷",
  url: "↗",
  richtext: "¶",
};

interface FieldPickerProps {
  label: string;
  value: string;
  fields: Record<string, DataFieldDescriptor>;
  /** Only show fields of these types */
  filterTypes?: DataFieldDescriptor["type"][];
  optional?: boolean;
  onChange: (field: string) => void;
}

export function FieldPicker({ label, value, fields, filterTypes, optional, onChange }: FieldPickerProps) {
  const entries = Object.entries(fields).filter(
    ([, desc]) => !filterTypes || filterTypes.includes(desc.type),
  );
  const id = `fp-${label.toLowerCase().replace(/\W+/g, "-")}`;

  return (
    <div>
      <label htmlFor={id} className="text-xs font-medium text-surface-300 mb-1 block">{label}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full ${QB_SELECT}`}
      >
        {optional && <option value="">None</option>}
        {entries.length === 0 && (
          <option value="">
            {filterTypes?.includes("datetime") ? "No date fields in this data" : "No fields available"}
          </option>
        )}
        {entries.map(([key, desc]) => (
          <option key={key} value={key}>
            {typeIcons[desc.type] ?? "·"} {desc.label || key}
          </option>
        ))}
      </select>
    </div>
  );
}
