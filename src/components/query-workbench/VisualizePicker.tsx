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
            aria-label={`Aggregation ${idx + 1} function`}
            className="bg-surface-800 border border-surface-700 rounded-md px-2 h-8 text-sm text-surface-100 focus:outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30 font-mono"
          >
            {ALL_OPS.map((op) => (
              <option key={op.value} value={op.value}>{op.label}</option>
            ))}
          </select>
          <span className="text-xs text-surface-400">of</span>
          <select
            value={agg.sourceField}
            onChange={(e) => updateAgg(idx, { sourceField: e.target.value })}
            aria-label={`Aggregation ${idx + 1} field`}
            className="flex-1 min-w-0 bg-surface-800 border border-surface-700 rounded-md px-2 h-8 text-sm text-surface-100 focus:outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30"
          >
            {fieldKeys.map((f) => (
              <option key={f} value={f}>{fields[f]?.label ?? f}</option>
            ))}
          </select>
          <span className="text-xs text-surface-500 font-mono truncate max-w-[140px]" title="Output column name">
            → {agg.outputField}
          </span>
          <button
            onClick={() => removeAgg(idx)}
            aria-label={`Remove aggregation ${idx + 1}`}
            className="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg text-surface-500 hover:text-danger-default hover:bg-surface-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
          >
            <X size={14} />
          </button>
        </div>
      ))}
      <button
        onClick={addAgg}
        disabled={fieldKeys.length === 0}
        className="self-start flex items-center gap-1 h-7 px-1.5 -ml-1.5 rounded-lg text-xs font-medium text-accent-400 hover:bg-accent-500/10 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
      >
        <Plus size={12} />
        Add aggregation
      </button>
    </div>
  );
}
