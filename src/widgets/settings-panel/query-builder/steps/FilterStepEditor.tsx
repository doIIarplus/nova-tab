import { Plus, Trash2 } from "lucide-react";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type { FilterCondition } from "@/core/types/transform.js";

const STRING_OPS = [
  { value: "eq", label: "equals" },
  { value: "neq", label: "not equals" },
  { value: "contains", label: "contains" },
  { value: "not_contains", label: "not contains" },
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

const BOOL_OPS = [
  { value: "eq", label: "equals" },
];

function opsForType(type: DataFieldDescriptor["type"]) {
  if (type === "number" || type === "currency" || type === "datetime") return NUMERIC_OPS;
  if (type === "boolean") return BOOL_OPS;
  return STRING_OPS;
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
    const firstField = fieldEntries[0]?.[0] ?? "";
    onChange(
      [...conditions, { field: firstField, operator: "eq", value: "" }],
      logic,
    );
  };

  const updateCondition = (idx: number, patch: Partial<FilterCondition>) => {
    const updated = conditions.map((c, i) => (i === idx ? { ...c, ...patch } : c));
    onChange(updated, logic);
  };

  const removeCondition = (idx: number) => {
    onChange(conditions.filter((_, i) => i !== idx), logic);
  };

  if (fieldEntries.length === 0) {
    return <p className="text-xs text-surface-500">Connect a data source to add filters.</p>;
  }

  return (
    <div className="space-y-1.5">
      {conditions.length > 1 && (
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-surface-500">Match</span>
          <select
            value={logic}
            onChange={(e) => onChange(conditions, e.target.value as "and" | "or")}
            className="bg-surface-850 border border-surface-700/50 rounded px-1.5 py-0.5 text-[10px] text-surface-300 outline-none"
          >
            <option value="and">all conditions (AND)</option>
            <option value="or">any condition (OR)</option>
          </select>
        </div>
      )}

      {conditions.map((cond, i) => {
        const fieldType = fields[cond.field]?.type ?? "string";
        const ops = opsForType(fieldType);
        const needsValue = !NO_VALUE_OPS.has(cond.operator);

        return (
          <div key={i} className="flex items-center gap-1">
            <select
              value={cond.field}
              onChange={(e) => updateCondition(i, { field: e.target.value })}
              className="flex-1 bg-surface-850 border border-surface-700/50 rounded-lg px-2 py-1.5 text-xs text-surface-200 outline-none min-w-0"
            >
              {fieldEntries.map(([key, desc]) => (
                <option key={key} value={key}>{desc.label || key}</option>
              ))}
            </select>

            <select
              value={cond.operator}
              onChange={(e) => updateCondition(i, { operator: e.target.value as FilterCondition["operator"] })}
              className="w-[90px] shrink-0 bg-surface-850 border border-surface-700/50 rounded-lg px-1.5 py-1.5 text-xs text-surface-200 outline-none"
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
                  className="w-[70px] shrink-0 bg-surface-850 border border-surface-700/50 rounded-lg px-1.5 py-1.5 text-xs text-surface-200 outline-none"
                >
                  <option value="true">true</option>
                  <option value="false">false</option>
                </select>
              ) : (
                <input
                  type={fieldType === "number" || fieldType === "currency" ? "number" : fieldType === "datetime" ? "date" : "text"}
                  value={String(cond.value ?? "")}
                  onChange={(e) => {
                    const v = fieldType === "number" || fieldType === "currency"
                      ? (e.target.value === "" ? "" : Number(e.target.value))
                      : e.target.value;
                    updateCondition(i, { value: v as string | number });
                  }}
                  placeholder="value"
                  className="flex-1 bg-surface-850 border border-surface-700/50 rounded-lg px-2 py-1.5 text-xs text-surface-200 outline-none min-w-0"
                />
              )
            )}

            <button onClick={() => removeCondition(i)} className="p-1 text-surface-600 hover:text-red-400 shrink-0">
              <Trash2 size={12} />
            </button>
          </div>
        );
      })}

      <button
        onClick={addCondition}
        className="flex items-center gap-1 text-[10px] text-accent-400 hover:text-accent-300"
      >
        <Plus size={10} /> Add condition
      </button>
    </div>
  );
}
