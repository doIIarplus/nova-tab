import { useState } from "react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type {
  TransformStep,
  FilterCondition,
  AggregationDef,
} from "@/core/types/transform.js";
import type { DisplayType } from "@/core/types/widget.js";
import { FieldPicker, QB_ADD_BTN, QB_ICON_BTN, QB_SECTION_LABEL, QB_SELECT } from "../shared/FieldPicker.js";

const QB_SECTION_TOGGLE =
  "flex items-center gap-1 h-7 text-sm font-semibold text-surface-200 hover:text-surface-50 cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";
import { AggregationRow, autoLabel, autoOutputField } from "../shared/AggregationRow.js";
import { FilterStepEditor } from "../steps/FilterStepEditor.js";

type Mode = "group" | "time-series";
type Bucket = "hour" | "day" | "week" | "month" | "quarter" | "year";

const BUCKETS: { value: Bucket; label: string }[] = [
  { value: "hour", label: "Hour" },
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
  { value: "year", label: "Year" },
];

interface ChartQueryPresetProps {
  displayType: DisplayType;
  fields: Record<string, DataFieldDescriptor>;
  onApply: (steps: TransformStep[], displayPatch: Record<string, unknown>) => void;
  initialSteps: TransformStep[];
}

function defaultAgg(fields: Record<string, DataFieldDescriptor>): AggregationDef {
  const entries = Object.entries(fields);
  const numeric = entries.find(([, d]) => d.type === "number" || d.type === "currency");
  const f = numeric?.[0] ?? entries[0]?.[0] ?? "";
  return {
    sourceField: f,
    operation: "sum",
    outputField: autoOutputField("sum", f),
    outputLabel: autoLabel("sum", fields[f]?.label || f),
  };
}

function parseInitial(steps: TransformStep[], fields: Record<string, DataFieldDescriptor>) {
  let mode: Mode = "group";
  let groupFields: string[] = [];
  let aggregations: AggregationDef[] = [];
  let dateField = "";
  let bucket: Bucket = "month";
  let conditions: FilterCondition[] = [];
  let logic: "and" | "or" = "and";

  for (const s of steps) {
    if (s.type === "filter") { conditions = s.conditions; logic = s.logic; }
    if (s.type === "group_by") {
      mode = "group";
      groupFields = s.groupFields;
      aggregations = s.aggregations;
    }
    if (s.type === "time_series_bucket") {
      mode = "time-series";
      dateField = s.dateField;
      bucket = s.bucket;
      aggregations = s.aggregations;
    }
  }

  if (aggregations.length === 0) aggregations = [defaultAgg(fields)];
  if (groupFields.length === 0) {
    const first = Object.entries(fields).find(([, d]) => d.type === "string");
    if (first) groupFields = [first[0]];
  }
  if (!dateField) {
    const dt = Object.entries(fields).find(([, d]) => d.type === "datetime");
    if (dt) dateField = dt[0];
  }

  return { mode, groupFields, aggregations, dateField, bucket, conditions, logic };
}

export function ChartQueryPreset({ displayType, fields, onApply, initialSteps }: ChartQueryPresetProps) {
  const fieldEntries = Object.entries(fields);
  const init = parseInitial(initialSteps, fields);

  const [mode, setMode] = useState<Mode>(init.mode);
  const [groupFields, setGroupFields] = useState<string[]>(init.groupFields);
  const [aggregations, setAggregations] = useState<AggregationDef[]>(init.aggregations);
  const [dateField, setDateField] = useState(init.dateField);
  const [bucket, setBucket] = useState<Bucket>(init.bucket);
  const [conditions, setConditions] = useState<FilterCondition[]>(init.conditions);
  const [logic, setLogic] = useState<"and" | "or">(init.logic);
  const [showFilter, setShowFilter] = useState(conditions.length > 0);

  const isPie = displayType === "pie-chart";
  // Defaults are only shown until something is applied — say so, instead of
  // looking configured while the pipeline is still empty.
  const applied = initialSteps.some((s) => s.type === "group_by" || s.type === "time_series_bucket");

  const buildDisplayPatch = (aggs: AggregationDef[], gFields: string[], m: Mode, df: string, b: Bucket) => {
    const xKey = m === "time-series" ? `${b}_${df}` : gFields[0] ?? "";
    const yKeys = aggs.map((a) => a.outputField);

    if (displayType === "pie-chart") {
      return { nameField: xKey, valueField: yKeys[0] ?? "" };
    }
    if (displayType === "line-chart") {
      return { xField: xKey, yFields: yKeys };
    }
    return { xField: xKey, yField: yKeys[0] ?? "" };
  };

  const apply = (
    m = mode, gf = groupFields, aggs = aggregations,
    df = dateField, b = bucket, conds = conditions, lg = logic,
  ) => {
    const steps: TransformStep[] = [];
    if (conds.length > 0) steps.push({ type: "filter", conditions: conds, logic: lg });

    if (m === "group") {
      steps.push({ type: "group_by", groupFields: gf, aggregations: aggs });
      if (gf.length > 0 && gf[0]) steps.push({ type: "sort", sorts: [{ field: gf[0], direction: "asc" }] });
    } else {
      const bucketField = `${b}_${df}`;
      steps.push({
        type: "time_series_bucket",
        dateField: df,
        bucket: b,
        aggregations: aggs,
        bucketField,
      });
      steps.push({ type: "sort", sorts: [{ field: bucketField, direction: "asc" }] });
    }

    onApply(steps, buildDisplayPatch(aggs, gf, m, df, b));
  };

  if (fieldEntries.length === 0) {
    return <p className="text-xs text-surface-500">Connect a data source first.</p>;
  }

  const addGroupField = () => {
    const unused = fieldEntries.find(([k]) => !groupFields.includes(k));
    if (unused) {
      const next = [...groupFields, unused[0]];
      setGroupFields(next);
      apply(mode, next, aggregations);
    }
  };

  const addMeasure = () => {
    const a = defaultAgg(fields);
    const next = [...aggregations, a];
    setAggregations(next);
    apply(mode, groupFields, next);
  };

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
      {/* Mode toggle (pie-chart only supports group) */}
      {!isPie && (
        <div className="flex gap-1" role="group" aria-label="Chart query type">
          {(["group", "time-series"] as Mode[]).map((m) => (
            <button
              key={m}
              onClick={() => { setMode(m); apply(m); }}
              aria-pressed={mode === m}
              className={`px-2.5 h-8 rounded-lg text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40 ${
                mode === m
                  ? "bg-accent-500/20 text-accent-400 border border-accent-500/30"
                  : "bg-surface-850 text-surface-300 border border-surface-700/50 hover:text-surface-100"
              }`}
            >
              {m === "group" ? "By category" : "Over time"}
            </button>
          ))}
        </div>
      )}

      {/* Group mode controls */}
      {mode === "group" && (
        <div className="space-y-1.5">
          <span className={QB_SECTION_LABEL}>Group by</span>
          {groupFields.map((gf, i) => (
            <div key={i} className="flex items-center gap-1">
              <select
                value={gf}
                onChange={(e) => {
                  const next = groupFields.map((f, j) => (j === i ? e.target.value : f));
                  setGroupFields(next);
                  apply(mode, next, aggregations);
                }}
                aria-label={`Group by field ${i + 1}`}
                className={`flex-1 min-w-0 ${QB_SELECT}`}
              >
                {fieldEntries.map(([key, desc]) => (
                  <option key={key} value={key}>{desc.label || key}</option>
                ))}
              </select>
              {groupFields.length > 1 && (
                <button
                  onClick={() => {
                    const next = groupFields.filter((_, j) => j !== i);
                    setGroupFields(next);
                    apply(mode, next, aggregations);
                  }}
                  aria-label={`Remove group by ${gf}`}
                  className={QB_ICON_BTN}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
          <button
            onClick={addGroupField}
            disabled={fieldEntries.every(([k]) => groupFields.includes(k))}
            className={QB_ADD_BTN}
          >
            <Plus size={12} /> Add field
          </button>
        </div>
      )}

      {/* Time series mode controls */}
      {mode === "time-series" && (
        <div className="space-y-2">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <FieldPicker
                label="Date field"
                value={dateField}
                fields={fields}
                filterTypes={["datetime"]}
                onChange={(f) => { setDateField(f); apply(mode, groupFields, aggregations, f, bucket); }}
              />
            </div>
            <div>
              <label htmlFor="chart-bucket" className="text-xs font-medium text-surface-300 mb-1 block">Group by</label>
              <select
                id="chart-bucket"
                value={bucket}
                onChange={(e) => {
                  const b = e.target.value as Bucket;
                  setBucket(b);
                  apply(mode, groupFields, aggregations, dateField, b);
                }}
                className={`w-[110px] ${QB_SELECT}`}
              >
                {BUCKETS.map((b) => (
                  <option key={b.value} value={b.value}>{b.label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Measures */}
      <div className="space-y-1.5">
        <span className={QB_SECTION_LABEL}>
          {isPie ? "Value" : "Measures"}
        </span>
        {aggregations.map((agg, i) => (
          <AggregationRow
            key={i}
            agg={agg}
            fields={fields}
            onChange={(updated) => {
              const next = aggregations.map((a, j) => (j === i ? updated : a));
              setAggregations(next);
              apply(mode, groupFields, next);
            }}
            canRemove={aggregations.length > 1}
            onRemove={() => {
              if (aggregations.length <= 1) return;
              const next = aggregations.filter((_, j) => j !== i);
              setAggregations(next);
              apply(mode, groupFields, next);
            }}
          />
        ))}
        {!isPie && (
          <button
            onClick={addMeasure}
            className={QB_ADD_BTN}
          >
            <Plus size={12} /> Add measure
          </button>
        )}
      </div>

      {/* Filter */}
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
            onChange={(c, l) => { setConditions(c); setLogic(l); apply(mode, groupFields, aggregations, dateField, bucket, c, l); }}
          />
        )}
      </div>
    </div>
  );
}
