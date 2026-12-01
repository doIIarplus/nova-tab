import { Trash2 } from "lucide-react";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type { AggregationDef } from "@/core/types/transform.js";
import { QB_ICON_BTN, QB_SELECT } from "./FieldPicker.js";

export const AGG_OPERATIONS: { value: AggregationDef["operation"]; label: string }[] = [
  { value: "sum", label: "Sum" },
  { value: "avg", label: "Average" },
  { value: "count", label: "Count" },
  { value: "count_distinct", label: "Count distinct" },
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
  /** Hide the remove button (e.g. the last remaining measure). */
  canRemove?: boolean;
}

export function AggregationRow({ agg, fields, onChange, onRemove, canRemove = true }: AggregationRowProps) {
  const fieldEntries = Object.entries(fields);
  const numericEntries = fieldEntries.filter(([, d]) => d.type === "number" || d.type === "currency");
  // Count works on any field; the other operations need numbers.
  const pickableFields =
    agg.operation === "count" || agg.operation === "count_distinct" || numericEntries.length === 0
      ? fieldEntries
      : numericEntries;

  return (
    <div className="flex items-center gap-1.5">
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
        aria-label="Aggregation"
        className={`w-[132px] shrink-0 ${QB_SELECT}`}
      >
        {AGG_OPERATIONS.map((op) => (
          <option key={op.value} value={op.value}>{op.label}</option>
        ))}
      </select>

      <span className="text-xs text-surface-400 shrink-0">of</span>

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
        aria-label="Field to aggregate"
        className={`flex-1 min-w-0 ${QB_SELECT}`}
      >
        {pickableFields.length === 0 && <option value="">No fields</option>}
        {!pickableFields.some(([k]) => k === agg.sourceField) && agg.sourceField && (
          <option value={agg.sourceField}>{agg.sourceField} (not in data)</option>
        )}
        {pickableFields.map(([key, desc]) => (
          <option key={key} value={key}>{desc.label || key}</option>
        ))}
      </select>

      {canRemove && (
        <button onClick={onRemove} aria-label={`Remove ${agg.outputLabel ?? "measure"}`} className={QB_ICON_BTN}>
          <Trash2 size={14} />
        </button>
      )}
    </div>
  );
}

export { autoLabel, autoOutputField };
