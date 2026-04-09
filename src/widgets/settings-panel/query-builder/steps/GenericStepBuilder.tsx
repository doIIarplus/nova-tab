import { useState } from "react";
import { ChevronDown, ChevronRight, Plus, Trash2, ArrowUp, ArrowDown } from "lucide-react";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type { TransformStep } from "@/core/types/transform.js";
import { FilterStepEditor } from "./FilterStepEditor.js";
import { SortStepEditor } from "./SortStepEditor.js";
import { LimitStepEditor } from "./LimitStepEditor.js";

const STEP_TYPES: { value: TransformStep["type"]; label: string }[] = [
  { value: "filter", label: "Filter" },
  { value: "sort", label: "Sort" },
  { value: "limit", label: "Limit" },
  { value: "select_fields", label: "Select Fields" },
  { value: "rename_field", label: "Rename Field" },
  { value: "computed_field", label: "Computed Field" },
];

function stepLabel(step: TransformStep): string {
  switch (step.type) {
    case "filter": return `Filter (${step.conditions.length} condition${step.conditions.length !== 1 ? "s" : ""})`;
    case "sort": return `Sort (${step.sorts.length} field${step.sorts.length !== 1 ? "s" : ""})`;
    case "limit": return `Limit ${step.count}${step.offset ? ` offset ${step.offset}` : ""}`;
    case "group_by": return `Group by ${step.groupFields.join(", ")}`;
    case "aggregate": return `Aggregate (${step.aggregations.length})`;
    case "time_series_bucket": return `Time bucket: ${step.bucket} on ${step.dateField}`;
    case "select_fields": return `Select ${step.fields.length} fields`;
    case "rename_field": return `Rename ${Object.keys(step.renames).length} fields`;
    case "computed_field": return `Computed: ${step.outputLabel}`;
    default: return step.type;
  }
}

function newStep(type: TransformStep["type"]): TransformStep {
  switch (type) {
    case "filter": return { type: "filter", conditions: [], logic: "and" };
    case "sort": return { type: "sort", sorts: [] };
    case "limit": return { type: "limit", count: 100 };
    case "select_fields": return { type: "select_fields", fields: [] };
    case "rename_field": return { type: "rename_field", renames: {} };
    case "computed_field": return { type: "computed_field", outputField: "new_field", outputLabel: "New Field", outputType: "string", expression: "" };
    default: return { type: "filter", conditions: [], logic: "and" };
  }
}

interface GenericStepBuilderProps {
  steps: TransformStep[];
  fields: Record<string, DataFieldDescriptor>;
  onChange: (steps: TransformStep[]) => void;
}

export function GenericStepBuilder({ steps, fields, onChange }: GenericStepBuilderProps) {
  const [expanded, setExpanded] = useState(false);
  const [openStep, setOpenStep] = useState<number | null>(null);

  const updateStep = (idx: number, step: TransformStep) => {
    onChange(steps.map((s, i) => (i === idx ? step : s)));
  };

  const removeStep = (idx: number) => {
    onChange(steps.filter((_, i) => i !== idx));
    setOpenStep(null);
  };

  const moveStep = (idx: number, dir: -1 | 1) => {
    const to = idx + dir;
    if (to < 0 || to >= steps.length) return;
    const next = [...steps];
    [next[idx]!, next[to]!] = [next[to]!, next[idx]!];
    onChange(next);
    setOpenStep(to);
  };

  const addStep = (type: TransformStep["type"]) => {
    const next = [...steps, newStep(type)];
    onChange(next);
    setOpenStep(next.length - 1);
  };

  return (
    <div className="border-t border-surface-700/30 pt-2">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-1 text-[10px] text-surface-500 hover:text-surface-300"
      >
        {expanded ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
        Advanced: Custom pipeline steps
        {steps.length > 0 && (
          <span className="ml-1 text-surface-600">({steps.length})</span>
        )}
      </button>

      {expanded && (
        <div className="mt-2 space-y-1">
          {steps.map((step, i) => (
            <div key={i} className="bg-surface-850 border border-surface-700/50 rounded-lg overflow-hidden">
              <div className="flex items-center gap-1 px-2 py-1.5">
                <button
                  onClick={() => setOpenStep(openStep === i ? null : i)}
                  className="flex-1 text-left text-xs text-surface-300 truncate"
                >
                  <span className="text-surface-600 mr-1">{i + 1}.</span>
                  {stepLabel(step)}
                </button>
                <button onClick={() => moveStep(i, -1)} disabled={i === 0} className="p-0.5 text-surface-600 hover:text-surface-300 disabled:opacity-30">
                  <ArrowUp size={10} />
                </button>
                <button onClick={() => moveStep(i, 1)} disabled={i === steps.length - 1} className="p-0.5 text-surface-600 hover:text-surface-300 disabled:opacity-30">
                  <ArrowDown size={10} />
                </button>
                <button onClick={() => removeStep(i)} className="p-0.5 text-surface-600 hover:text-red-400">
                  <Trash2 size={10} />
                </button>
              </div>

              {openStep === i && (
                <div className="px-2 pb-2 border-t border-surface-700/30 pt-1.5">
                  <StepInlineEditor step={step} fields={fields} onChange={(s) => updateStep(i, s)} />
                </div>
              )}
            </div>
          ))}

          <div className="flex items-center gap-1 pt-1">
            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  addStep(e.target.value as TransformStep["type"]);
                  e.target.value = "";
                }
              }}
              className="bg-surface-850 border border-surface-700/50 rounded-lg px-2 py-1 text-[10px] text-surface-400 outline-none"
            >
              <option value="" disabled>+ Add step...</option>
              {STEP_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>
        </div>
      )}
    </div>
  );
}

function StepInlineEditor({ step, fields, onChange }: { step: TransformStep; fields: Record<string, DataFieldDescriptor>; onChange: (s: TransformStep) => void }) {
  const fieldEntries = Object.entries(fields);

  switch (step.type) {
    case "filter":
      return (
        <FilterStepEditor
          conditions={step.conditions}
          logic={step.logic}
          fields={fields}
          onChange={(conditions, logic) => onChange({ ...step, conditions, logic })}
        />
      );
    case "sort":
      return (
        <SortStepEditor
          sorts={step.sorts}
          fields={fields}
          onChange={(sorts) => onChange({ ...step, sorts })}
        />
      );
    case "limit":
      return (
        <LimitStepEditor
          count={step.count}
          offset={step.offset ?? 0}
          onChange={(count, offset) => onChange({ ...step, count, offset: offset || undefined })}
        />
      );
    case "select_fields":
      return (
        <div className="space-y-1">
          {fieldEntries.map(([key, desc]) => (
            <label key={key} className="flex items-center gap-1.5 text-xs text-surface-300">
              <input
                type="checkbox"
                checked={step.fields.includes(key)}
                onChange={(e) => {
                  const next = e.target.checked
                    ? [...step.fields, key]
                    : step.fields.filter((f) => f !== key);
                  onChange({ ...step, fields: next });
                }}
                className="rounded"
              />
              {desc.label || key}
            </label>
          ))}
        </div>
      );
    case "rename_field":
      return (
        <div className="space-y-1">
          {fieldEntries.map(([key, desc]) => (
            <div key={key} className="flex items-center gap-1.5">
              <span className="text-xs text-surface-500 w-24 truncate">{desc.label || key}</span>
              <span className="text-xs text-surface-600">→</span>
              <input
                type="text"
                value={step.renames[key] ?? ""}
                placeholder={key}
                onChange={(e) => {
                  const renames = { ...step.renames };
                  if (e.target.value && e.target.value !== key) renames[key] = e.target.value;
                  else delete renames[key];
                  onChange({ ...step, renames });
                }}
                className="flex-1 bg-surface-850 border border-surface-700/50 rounded px-1.5 py-0.5 text-xs text-surface-200 outline-none min-w-0"
              />
            </div>
          ))}
        </div>
      );
    case "computed_field":
      return (
        <div className="space-y-1.5">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={step.outputField}
              onChange={(e) => onChange({ ...step, outputField: e.target.value.replace(/[^a-zA-Z0-9_]/g, "_") })}
              placeholder="field_name"
              className="flex-1 bg-surface-850 border border-surface-700/50 rounded px-1.5 py-1 text-xs text-surface-200 outline-none"
            />
            <select
              value={step.outputType}
              onChange={(e) => onChange({ ...step, outputType: e.target.value as DataFieldDescriptor["type"] })}
              className="w-[80px] bg-surface-850 border border-surface-700/50 rounded px-1.5 py-1 text-xs text-surface-200 outline-none"
            >
              <option value="string">String</option>
              <option value="number">Number</option>
              <option value="boolean">Boolean</option>
              <option value="datetime">Date</option>
            </select>
          </div>
          <input
            type="text"
            value={step.outputLabel}
            onChange={(e) => onChange({ ...step, outputLabel: e.target.value })}
            placeholder="Display label"
            className="w-full bg-surface-850 border border-surface-700/50 rounded px-1.5 py-1 text-xs text-surface-200 outline-none"
          />
          <textarea
            value={step.expression}
            onChange={(e) => onChange({ ...step, expression: e.target.value })}
            placeholder="Expression, e.g. row.price * row.quantity"
            rows={2}
            className="w-full bg-surface-850 border border-surface-700/50 rounded px-1.5 py-1 text-xs text-surface-200 outline-none resize-none font-mono"
          />
        </div>
      );
    default:
      return <p className="text-xs text-surface-500">No editor for this step type.</p>;
  }
}
