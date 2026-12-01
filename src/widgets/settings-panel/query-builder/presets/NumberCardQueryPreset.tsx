import { useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type { TransformStep, FilterCondition, AggregationDef } from "@/core/types/transform.js";
import { FieldPicker, QB_ADD_BTN, QB_SECTION_LABEL, QB_SELECT } from "../shared/FieldPicker.js";

const QB_SECTION_TOGGLE =
  "flex items-center gap-1 h-7 text-sm font-semibold text-surface-200 hover:text-surface-50 cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";
import { FilterStepEditor } from "../steps/FilterStepEditor.js";
import { autoLabel, AGG_OPERATIONS } from "../shared/AggregationRow.js";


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

  const applied = initialSteps.some((s) => s.type === "aggregate");

  if (fieldEntries.length === 0) {
    return <p className="text-xs text-surface-500">Connect a data source first.</p>;
  }

  return (
    <div className="space-y-4">
      {!applied && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-info-muted ring-1 ring-info-subtle">
          <p className="text-xs text-surface-200 flex-1">
            Suggested settings — not applied yet. Change anything below, or apply them as they are.
          </p>
          <button
            onClick={() => apply()}
            className="h-7 px-2 text-xs font-medium rounded-lg bg-accent-500 hover:bg-accent-400 text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
          >
            Apply
          </button>
        </div>
      )}
      <div className="space-y-2">
        <span className={QB_SECTION_LABEL}>Value</span>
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
            <label htmlFor="nc-agg" className="text-xs font-medium text-surface-300 mb-1 block">Aggregation</label>
            <select
              id="nc-agg"
              value={operation}
              onChange={(e) => {
                const op = e.target.value as AggregationDef["operation"];
                setOperation(op);
                apply(sourceField, op, conditions, logic);
              }}
              className={`w-[132px] ${QB_SELECT}`}
            >
              {AGG_OPERATIONS.map((op) => (
                <option key={op.value} value={op.value}>{op.label}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <button
          onClick={() => setShowFilter(!showFilter)}
          aria-expanded={showFilter}
          className={showFilter ? QB_SECTION_TOGGLE : QB_ADD_BTN}
        >
          {showFilter ? <ChevronDown size={14} /> : <Plus size={12} />}
          {showFilter ? "Filter" : conditions.length > 0 ? `Filter (${conditions.length})` : "Add filter"}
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
