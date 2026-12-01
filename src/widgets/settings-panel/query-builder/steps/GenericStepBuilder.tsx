import { useState } from "react";
import { ChevronDown, ChevronRight, Plus, Trash2, ArrowUp, ArrowDown } from "lucide-react";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type { TransformStep } from "@/core/types/transform.js";
import { FilterStepEditor } from "./FilterStepEditor.js";
import { SortStepEditor } from "./SortStepEditor.js";
import { LimitStepEditor } from "./LimitStepEditor.js";
import { QB_ICON_BTN, QB_SELECT } from "../shared/FieldPicker.js";

const STEP_FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";
const MOVE_BTN =
  "w-7 h-7 shrink-0 flex items-center justify-center rounded-md text-surface-500 hover:text-surface-200 hover:bg-surface-800 " +
  "transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed " + STEP_FOCUS;

const STEP_TYPES: { value: TransformStep["type"]; label: string }[] = [
  { value: "filter", label: "Filter" },
  { value: "sort", label: "Sort" },
  { value: "limit", label: "Limit" },
  { value: "select_fields", label: "Choose columns" },
  { value: "rename_field", label: "Rename columns" },
  { value: "computed_field", label: "Computed column" },
];

function stepLabel(step: TransformStep): string {
  switch (step.type) {
    case "filter": return `Filter (${step.conditions.length} condition${step.conditions.length !== 1 ? "s" : ""})`;
    case "sort": return `Sort (${step.sorts.length} field${step.sorts.length !== 1 ? "s" : ""})`;
    case "limit": return `Limit ${step.count}${step.offset ? ` offset ${step.offset}` : ""}`;
    case "group_by": return `Group by ${step.groupFields.join(", ")}`;
    case "aggregate": return `Aggregate (${step.aggregations.length})`;
    case "time_series_bucket": return `Time bucket: ${step.bucket} on ${step.dateField}`;
    case "select_fields": return `Keep ${step.fields.length} column${step.fields.length === 1 ? "" : "s"}`;
    case "rename_field": return `Rename ${Object.keys(step.renames).length} column${Object.keys(step.renames).length === 1 ? "" : "s"}`;
    case "computed_field": return `Computed: ${step.outputLabel || step.outputField}`;
    case "having": return `Having (${step.conditions.length} condition${step.conditions.length !== 1 ? "s" : ""})`;
    default: return step.type;
  }
}

function newStep(type: TransformStep["type"], fieldKeys: string[]): TransformStep {
  switch (type) {
    case "filter": return { type: "filter", conditions: [], logic: "and" };
    case "sort": return { type: "sort", sorts: [] };
    case "limit": return { type: "limit", count: 100 };
    // Start with every column kept — an empty list emptied the widget the
    // moment the step was added.
    case "select_fields": return { type: "select_fields", fields: [...fieldKeys] };
    case "rename_field": return { type: "rename_field", renames: {} };
    case "computed_field": return { type: "computed_field", outputField: "new_field", outputLabel: "New field", outputType: "string", expression: "" };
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
    const next = [...steps, newStep(type, Object.keys(fields))];
    onChange(next);
    setOpenStep(next.length - 1);
  };

  return (
    <div className="border-t border-surface-700/30 pt-2">
      <button
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        className={`flex items-center gap-1 text-sm font-medium text-surface-300 hover:text-surface-100 cursor-pointer rounded-md ${STEP_FOCUS}`}
      >
        {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        Advanced: all pipeline steps
        {steps.length > 0 && (
          <span className="ml-1 text-xs font-normal text-surface-500 tabular-nums">({steps.length})</span>
        )}
      </button>
      {expanded && (
        <p className="text-xs text-surface-500 mt-1">
          Steps run top to bottom. The presets above edit their own steps; anything you add here is kept.
        </p>
      )}

      {expanded && (
        <div className="mt-2 space-y-1">
          {steps.map((step, i) => (
            <div key={i} className="bg-surface-850 border border-surface-700/50 rounded-lg overflow-hidden">
              <div className="flex items-center gap-1 px-2 py-1.5">
                <button
                  onClick={() => setOpenStep(openStep === i ? null : i)}
                  aria-expanded={openStep === i}
                  className={`flex-1 text-left text-sm text-surface-200 truncate h-7 rounded-md cursor-pointer ${STEP_FOCUS}`}
                >
                  <span className="text-surface-500 mr-1 tabular-nums">{i + 1}.</span>
                  {stepLabel(step)}
                </button>
                <button onClick={() => moveStep(i, -1)} disabled={i === 0} aria-label={`Move step ${i + 1} up`} className={MOVE_BTN}>
                  <ArrowUp size={14} />
                </button>
                <button onClick={() => moveStep(i, 1)} disabled={i === steps.length - 1} aria-label={`Move step ${i + 1} down`} className={MOVE_BTN}>
                  <ArrowDown size={14} />
                </button>
                <button onClick={() => removeStep(i)} aria-label={`Remove step ${i + 1}`} className={QB_ICON_BTN}>
                  <Trash2 size={14} />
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
              aria-label="Add a pipeline step"
              className={QB_SELECT}
            >
              <option value="" disabled>Add a step…</option>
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
            <label key={key} className="flex items-center gap-2 text-sm text-surface-200 py-0.5 cursor-pointer">
              <input
                type="checkbox"
                checked={step.fields.includes(key)}
                onChange={(e) => {
                  const next = e.target.checked
                    ? [...step.fields, key]
                    : step.fields.filter((f) => f !== key);
                  onChange({ ...step, fields: next });
                }}
                className="w-4 h-4 rounded-md accent-[var(--color-accent-500)] cursor-pointer"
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
              <span className="text-xs text-surface-300 w-28 truncate" title={key}>{desc.label || key}</span>
              <span className="text-xs text-surface-500" aria-hidden="true">→</span>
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
                aria-label={`New name for ${desc.label || key}`}
                className={`flex-1 min-w-0 ${QB_SELECT}`}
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
              aria-label="Column key"
              className={`flex-1 min-w-0 font-mono ${QB_SELECT}`}
            />
            <select
              value={step.outputType}
              onChange={(e) => onChange({ ...step, outputType: e.target.value as DataFieldDescriptor["type"] })}
              aria-label="Column type"
              className={`w-[104px] ${QB_SELECT}`}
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
            aria-label="Column label"
            className={`w-full ${QB_SELECT}`}
          />
          <textarea
            value={step.expression}
            onChange={(e) => onChange({ ...step, expression: e.target.value })}
            placeholder="Expression, e.g. row.price * row.quantity"
            rows={2}
            aria-label="Expression"
            className="w-full bg-surface-850 border border-surface-700 rounded-md px-2 py-1.5 text-sm text-surface-100 outline-none resize-none font-mono focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30"
          />
        </div>
      );
    default:
      return <p className="text-xs text-surface-500">This step was set up by a preset above — edit it there, or remove it here.</p>;
  }
}
