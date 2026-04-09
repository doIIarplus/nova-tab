import { Trash2 } from "lucide-react";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type { AggregationDef } from "@/core/types/transform.js";

const OPERATIONS: { value: AggregationDef["operation"]; label: string }[] = [
  { value: "sum", label: "Sum" },
  { value: "avg", label: "Average" },
  { value: "count", label: "Count" },
  { value: "count_distinct", label: "Count Distinct" },
  { value: "min", label: "Min" },
  { value: "max", label: "Max" },
  { value: "first", label: "First" },
  { value: "last", label: "Last" },
];

function autoLabel(operation: string, fieldName: string): string {
  const op = operation.charAt(0).toUpperCase() + operation.slice(1).replace("_", " ");
  return `${op} of ${fieldName}`;
}

function autoOutputField(operation: string, fieldName: string): string {
  return `${operation}_${fieldName}`.replace(/[^a-zA-Z0-9_]/g, "_");
}

interface AggregationRowProps {
  agg: AggregationDef;
  fields: Record<string, DataFieldDescriptor>;
  onChange: (agg: AggregationDef) => void;
  onRemove: () => void;
}

export function AggregationRow({ agg, fields, onChange, onRemove }: AggregationRowProps) {
  const fieldEntries = Object.entries(fields);
  const numericEntries = fieldEntries.filter(([, d]) => d.type === "number" || d.type === "currency");
  const pickableFields = numericEntries.length > 0 ? numericEntries : fieldEntries;

  return (
    <div className="flex items-center gap-1.5">
      <select
        value={agg.sourceField}
        onChange={(e) => {
          const f = e.target.value;
          onChange({
            ...agg,
            sourceField: f,
            outputField: autoOutputField(agg.operation, f),
            outputLabel: autoLabel(agg.operation, fields[f]?.label || f),
          });
        }}
        className="flex-1 bg-surface-850 border border-surface-700/50 rounded-lg px-2 py-1.5 text-xs text-surface-200 outline-none focus:border-accent-500/50 min-w-0"
      >
        {pickableFields.length === 0 && <option value="">No fields</option>}
        {pickableFields.map(([key, desc]) => (
          <option key={key} value={key}>{desc.label || key}</option>
        ))}
      </select>

      <select
        value={agg.operation}
        onChange={(e) => {
          const op = e.target.value as AggregationDef["operation"];
          onChange({
            ...agg,
            operation: op,
            outputField: autoOutputField(op, agg.sourceField),
            outputLabel: autoLabel(op, fields[agg.sourceField]?.label || agg.sourceField),
          });
        }}
        className="w-[100px] shrink-0 bg-surface-850 border border-surface-700/50 rounded-lg px-2 py-1.5 text-xs text-surface-200 outline-none focus:border-accent-500/50"
      >
        {OPERATIONS.map((op) => (
          <option key={op.value} value={op.value}>{op.label}</option>
        ))}
      </select>

      <button onClick={onRemove} className="p-1 text-surface-600 hover:text-red-400 shrink-0">
        <Trash2 size={12} />
      </button>
    </div>
  );
}

export { autoLabel, autoOutputField };
