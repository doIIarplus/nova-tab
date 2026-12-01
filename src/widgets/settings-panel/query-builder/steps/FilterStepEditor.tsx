import { Plus, Trash2 } from "lucide-react";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type { FilterCondition } from "@/core/types/transform.js";
import { QB_ADD_BTN, QB_ICON_BTN, QB_SELECT } from "../shared/FieldPicker.js";

const STRING_OPS = [
  { value: "eq", label: "equals" },
  { value: "neq", label: "doesn't equal" },
  { value: "contains", label: "contains" },
  { value: "not_contains", label: "doesn't contain" },
  { value: "starts_with", label: "starts with" },
  { value: "ends_with", label: "ends with" },
  { value: "is_null", label: "is empty" },
  { value: "is_not_null", label: "is not empty" },
];

const NUMERIC_OPS = [
  { value: "eq", label: "=" },
  { value: "neq", label: "≠" },
  { value: "gt", label: ">" },
  { value: "gte", label: "≥" },
  { value: "lt", label: "<" },
  { value: "lte", label: "≤" },
  { value: "is_null", label: "is empty" },
  { value: "is_not_null", label: "is not empty" },
];

const DATE_OPS = [
  { value: "eq", label: "on" },
  { value: "neq", label: "not on" },
  { value: "gt", label: "after" },
  { value: "gte", label: "on or after" },
  { value: "lt", label: "before" },
  { value: "lte", label: "on or before" },
  { value: "is_null", label: "is empty" },
  { value: "is_not_null", label: "is not empty" },
];

const BOOL_OPS = [
  { value: "eq", label: "is" },
  { value: "is_null", label: "is empty" },
];

function opsForType(type: DataFieldDescriptor["type"]) {
  if (type === "number" || type === "currency") return NUMERIC_OPS;
  if (type === "datetime") return DATE_OPS;
  if (type === "boolean") return BOOL_OPS;
  return STRING_OPS;
}

function defaultValueFor(type: DataFieldDescriptor["type"]): FilterCondition["value"] {
  return type === "boolean" ? true : "";
}

const NO_VALUE_OPS = new Set(["is_null", "is_not_null"]);

interface FilterStepEditorProps {
  conditions: FilterCondition[];
  logic: "and" | "or";
  fields: Record<string, DataFieldDescriptor>;
  onChange: (conditions: FilterCondition[], logic: "and" | "or") => void;
}

export function FilterStepEditor({ conditions, logic, fields, onChange }: FilterStepEditorProps) {
  const fieldEntries = Object.entries(fields);

  const addCondition = () => {
    const [firstField, desc] = fieldEntries[0] ?? ["", undefined];
    onChange(
      [...conditions, { field: firstField, operator: "eq", value: defaultValueFor(desc?.type ?? "string") }],
      logic,
    );
  };

  const updateCondition = (idx: number, patch: Partial<FilterCondition>) => {
    const updated = conditions.map((c, i) => (i === idx ? { ...c, ...patch } : c));
    onChange(updated, logic);
  };

  /** Switching to a field of another type used to keep an operator that type
   *  doesn't offer (e.g. "contains" on a number): the select showed "=" while
   *  the saved filter still said "contains". Reset what no longer fits. */
  const changeField = (idx: number, field: string) => {
    const prev = conditions[idx];
    if (!prev) return;
    const prevType = fields[prev.field]?.type ?? "string";
    const nextType = fields[field]?.type ?? "string";
    const ops = opsForType(nextType);
    const patch: Partial<FilterCondition> = { field };
    if (!ops.some((o) => o.value === prev.operator)) patch.operator = "eq";
    if (opsForType(prevType) !== ops) patch.value = defaultValueFor(nextType);
    updateCondition(idx, patch);
  };

  const removeCondition = (idx: number) => {
    onChange(conditions.filter((_, i) => i !== idx), logic);
  };

  if (fieldEntries.length === 0) {
    return <p className="text-xs text-surface-500">Connect a data source to add filters.</p>;
  }

  return (
    <div className="space-y-1.5">
      {conditions.length === 0 && (
        <p className="text-xs text-surface-500">No filters — every row is included.</p>
      )}
      {conditions.length > 1 && (
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-surface-400">Match</span>
          <select
            value={logic}
            onChange={(e) => onChange(conditions, e.target.value as "and" | "or")}
            aria-label="Match all or any conditions"
            className={QB_SELECT}
          >
            <option value="and">all conditions</option>
            <option value="or">any condition</option>
          </select>
        </div>
      )}

      {conditions.map((cond, i) => {
        const fieldType = fields[cond.field]?.type ?? "string";
        const ops = opsForType(fieldType);
        const needsValue = !NO_VALUE_OPS.has(cond.operator);
        const isNumeric = fieldType === "number" || fieldType === "currency";

        return (
          <div key={i} className="flex items-center gap-1">
            <select
              value={cond.field}
              onChange={(e) => changeField(i, e.target.value)}
              aria-label={`Condition ${i + 1} field`}
              className={`flex-1 min-w-0 ${QB_SELECT}`}
            >
              {!fields[cond.field] && cond.field && <option value={cond.field}>{cond.field} (not in data)</option>}
              {fieldEntries.map(([key, desc]) => (
                <option key={key} value={key}>{desc.label || key}</option>
              ))}
            </select>

            <select
              value={cond.operator}
              onChange={(e) => updateCondition(i, { operator: e.target.value as FilterCondition["operator"] })}
              aria-label={`Condition ${i + 1} operator`}
              className={`w-[120px] shrink-0 ${QB_SELECT}`}
            >
              {ops.map((op) => (
                <option key={op.value} value={op.value}>{op.label}</option>
              ))}
            </select>

            {needsValue && (
              fieldType === "boolean" ? (
                <select
                  value={String(cond.value ?? "true")}
                  onChange={(e) => updateCondition(i, { value: e.target.value === "true" })}
                  aria-label={`Condition ${i + 1} value`}
                  className={`w-[80px] shrink-0 ${QB_SELECT}`}
                >
                  <option value="true">true</option>
                  <option value="false">false</option>
                </select>
              ) : (
                <input
                  type={isNumeric ? "number" : fieldType === "datetime" ? "date" : "text"}
                  value={String(cond.value ?? "")}
                  onChange={(e) => {
                    const v = isNumeric
                      ? (e.target.value === "" ? "" : Number(e.target.value))
                      : e.target.value;
                    updateCondition(i, { value: v as string | number });
                  }}
                  placeholder="value"
                  aria-label={`Condition ${i + 1} value`}
                  className={`flex-1 min-w-0 ${QB_SELECT} ${isNumeric ? "tabular-nums" : ""}`}
                />
              )
            )}

            <button onClick={() => removeCondition(i)} aria-label={`Remove condition ${i + 1}`} className={QB_ICON_BTN}>
              <Trash2 size={14} />
            </button>
          </div>
        );
      })}

      <button onClick={addCondition} className={QB_ADD_BTN}>
        <Plus size={12} /> Add condition
      </button>
    </div>
  );
}
