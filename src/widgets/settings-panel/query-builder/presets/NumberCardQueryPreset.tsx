import { useState } from "react";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type { TransformStep, FilterCondition, AggregationDef } from "@/core/types/transform.js";
import { FieldPicker } from "../shared/FieldPicker.js";
import { FilterStepEditor } from "../steps/FilterStepEditor.js";
import { autoLabel, autoOutputField } from "../shared/AggregationRow.js";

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

interface NumberCardQueryPresetProps {
  fields: Record<string, DataFieldDescriptor>;
  onApply: (steps: TransformStep[], displayPatch: Record<string, unknown>) => void;
  initialSteps: TransformStep[];
}

function parseInitial(steps: TransformStep[]) {
  let field = "";
  let operation: AggregationDef["operation"] = "sum";
  let conditions: FilterCondition[] = [];
  let logic: "and" | "or" = "and";

  for (const s of steps) {
    if (s.type === "filter") {
      conditions = s.conditions;
      logic = s.logic;
    }
    if (s.type === "aggregate" && s.aggregations.length > 0) {
      field = s.aggregations[0]!.sourceField;
      operation = s.aggregations[0]!.operation;
    }
  }
  return { field, operation, conditions, logic };
}

export function NumberCardQueryPreset({ fields, onApply, initialSteps }: NumberCardQueryPresetProps) {
  const fieldEntries = Object.entries(fields);
  const numericEntries = fieldEntries.filter(([, d]) => d.type === "number" || d.type === "currency");
  const defaultField = numericEntries[0]?.[0] ?? fieldEntries[0]?.[0] ?? "";

  const init = parseInitial(initialSteps);
  const [sourceField, setSourceField] = useState(init.field || defaultField);
  const [operation, setOperation] = useState<AggregationDef["operation"]>(init.operation);
  const [conditions, setConditions] = useState<FilterCondition[]>(init.conditions);
  const [logic, setLogic] = useState<"and" | "or">(init.logic);
  const [showFilter, setShowFilter] = useState(conditions.length > 0);

  const apply = (
    f = sourceField,
    op = operation,
    conds = conditions,
    lg = logic,
  ) => {
    const steps: TransformStep[] = [];
    if (conds.length > 0) {
      steps.push({ type: "filter", conditions: conds, logic: lg });
    }
    const label = autoLabel(op, fields[f]?.label || f);
    steps.push({
      type: "aggregate",
      aggregations: [{
        sourceField: f,
        operation: op,
        outputField: "value",
        outputLabel: label,
      }],
    });
    onApply(steps, { valueField: "value", subtitle: label });
  };

  if (fieldEntries.length === 0) {
    return <p className="text-xs text-surface-500">Connect a data source first.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <span className="text-[10px] font-medium text-surface-400 uppercase tracking-wide">Value</span>
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <FieldPicker
              label="Field"
              value={sourceField}
              fields={fields}
              onChange={(f) => { setSourceField(f); apply(f, operation, conditions, logic); }}
            />
          </div>
          <div>
            <label className="text-[10px] text-surface-500 mb-0.5 block">Aggregation</label>
            <select
              value={operation}
              onChange={(e) => {
                const op = e.target.value as AggregationDef["operation"];
                setOperation(op);
                apply(sourceField, op, conditions, logic);
              }}
              className="w-[110px] bg-surface-850 border border-surface-700/50 rounded-lg px-2 py-1.5 text-xs text-surface-200 outline-none"
            >
              {OPERATIONS.map((op) => (
                <option key={op.value} value={op.value}>{op.label}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <button
          onClick={() => setShowFilter(!showFilter)}
          className="text-[10px] text-surface-400 hover:text-surface-300"
        >
          {showFilter ? "- Hide filter" : "+ Add filter"}
        </button>
        {showFilter && (
          <FilterStepEditor
            conditions={conditions}
            logic={logic}
            fields={fields}
            onChange={(c, l) => { setConditions(c); setLogic(l); apply(sourceField, operation, c, l); }}
          />
        )}
      </div>
    </div>
  );
}
