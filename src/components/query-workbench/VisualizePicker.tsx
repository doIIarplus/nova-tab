import { Plus, X } from "lucide-react";
import type { AggregationDef } from "@/core/types/transform.js";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import { autoLabel, autoOutputField } from "@/widgets/settings-panel/query-builder/shared/AggregationRow.js";

const ALL_OPS: { value: AggregationDef["operation"]; label: string }[] = [
  { value: "count", label: "COUNT" },
  { value: "count_distinct", label: "COUNT DISTINCT" },
  { value: "sum", label: "SUM" },
  { value: "avg", label: "AVG" },
  { value: "min", label: "MIN" },
  { value: "max", label: "MAX" },
  { value: "median", label: "MEDIAN" },
  { value: "p50", label: "P50" },
  { value: "p95", label: "P95" },
  { value: "p99", label: "P99" },
  { value: "first", label: "FIRST" },
  { value: "last", label: "LAST" },
];

interface VisualizePickerProps {
  aggregations: AggregationDef[];
  fields: Record<string, DataFieldDescriptor>;
  onChange: (aggs: AggregationDef[]) => void;
}

export function VisualizePicker({ aggregations, fields, onChange }: VisualizePickerProps) {
  const fieldKeys = Object.keys(fields);
  const numericFields = fieldKeys.filter((f) => {
    const t = fields[f]?.type;
    return t === "number" || t === "currency";
  });

  const addAgg = () => {
    const sourceField = numericFields[0] ?? fieldKeys[0] ?? "";
    const op: AggregationDef["operation"] = "count";
    onChange([
      ...aggregations,
      {
        sourceField,
        operation: op,
        outputField: autoOutputField(op, sourceField),
        outputLabel: autoLabel(op, fields[sourceField]?.label ?? sourceField),
      },
    ]);
  };

  const updateAgg = (idx: number, updates: Partial<AggregationDef>) => {
    const next = [...aggregations];
    const current = { ...next[idx]!, ...updates };
    // Auto-update output field/label when op or source changes
    if (updates.operation || updates.sourceField) {
      current.outputField = autoOutputField(current.operation, current.sourceField);
      current.outputLabel = autoLabel(current.operation, fields[current.sourceField]?.label ?? current.sourceField);
    }
    next[idx] = current;
    onChange(next);
  };

  const removeAgg = (idx: number) => {
    onChange(aggregations.filter((_, i) => i !== idx));
  };

  return (
    <div className="flex flex-col gap-1.5">
      {aggregations.map((agg, idx) => (
        <div key={idx} className="flex items-center gap-1.5">
          <select
            value={agg.operation}
            onChange={(e) => updateAgg(idx, { operation: e.target.value as AggregationDef["operation"] })}
            className="bg-surface-800 border border-surface-700/50 rounded-md px-2 py-1 text-[11px] text-surface-300 focus:outline-none focus:ring-1 focus:ring-accent-500/50"
          >
            {ALL_OPS.map((op) => (
              <option key={op.value} value={op.value}>{op.label}</option>
            ))}
          </select>
          <span className="text-[10px] text-surface-500">of</span>
          <select
            value={agg.sourceField}
            onChange={(e) => updateAgg(idx, { sourceField: e.target.value })}
            className="flex-1 bg-surface-800 border border-surface-700/50 rounded-md px-2 py-1 text-[11px] text-surface-300 font-mono focus:outline-none focus:ring-1 focus:ring-accent-500/50"
          >
            {fieldKeys.map((f) => (
              <option key={f} value={f}>{fields[f]?.label ?? f}</option>
            ))}
          </select>
          <button
            onClick={() => removeAgg(idx)}
            className="text-surface-600 hover:text-red-400 transition-colors cursor-pointer p-0.5"
          >
            <X size={12} />
          </button>
        </div>
      ))}
      <button
        onClick={addAgg}
        disabled={fieldKeys.length === 0}
        className="flex items-center gap-1 text-[11px] text-accent-400 hover:text-accent-300 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default"
      >
        <Plus size={12} />
        Add aggregation
      </button>
    </div>
  );
}
