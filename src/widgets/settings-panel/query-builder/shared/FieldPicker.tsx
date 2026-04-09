import type { DataFieldDescriptor } from "@/core/types/common.js";

const typeIcons: Record<string, string> = {
  string: "Aa",
  number: "#",
  currency: "$",
  boolean: "⊘",
  datetime: "◷",
  url: "🔗",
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

  return (
    <div>
      <label className="text-[10px] text-surface-500 mb-0.5 block">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-surface-850 border border-surface-700/50 rounded-lg px-2.5 py-1.5 text-xs text-surface-200 outline-none focus:border-accent-500/50"
      >
        {optional && <option value="">None</option>}
        {entries.length === 0 && <option value="">No fields available</option>}
        {entries.map(([key, desc]) => (
          <option key={key} value={key}>
            {typeIcons[desc.type] ?? "·"} {desc.label || key}
          </option>
        ))}
      </select>
    </div>
  );
}
