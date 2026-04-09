import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type {
  TransformStep,
  FilterCondition,
  AggregationDef,
} from "@/core/types/transform.js";
import type { DisplayType } from "@/core/types/widget.js";
import { FieldPicker } from "../shared/FieldPicker.js";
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
    <div className="space-y-3">
      {/* Mode toggle (pie-chart only supports group) */}
      {!isPie && (
        <div className="flex gap-1">
          {(["group", "time-series"] as Mode[]).map((m) => (
            <button
              key={m}
              onClick={() => { setMode(m); apply(m); }}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-medium transition-colors ${
                mode === m
                  ? "bg-accent-500/20 text-accent-400 border border-accent-500/30"
                  : "bg-surface-850 text-surface-400 border border-surface-700/50 hover:text-surface-300"
              }`}
            >
              {m === "group" ? "Group & Aggregate" : "Time Series"}
            </button>
          ))}
        </div>
      )}

      {/* Group mode controls */}
      {mode === "group" && (
        <div className="space-y-1.5">
          <span className="text-[10px] font-medium text-surface-400 uppercase tracking-wide">Group by</span>
          {groupFields.map((gf, i) => (
            <div key={i} className="flex items-center gap-1">
              <select
                value={gf}
                onChange={(e) => {
                  const next = groupFields.map((f, j) => (j === i ? e.target.value : f));
                  setGroupFields(next);
                  apply(mode, next, aggregations);
                }}
                className="flex-1 bg-surface-850 border border-surface-700/50 rounded-lg px-2 py-1.5 text-xs text-surface-200 outline-none min-w-0"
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
                  className="p-1 text-surface-600 hover:text-red-400 shrink-0"
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          ))}
          <button
            onClick={addGroupField}
            className="flex items-center gap-1 text-[10px] text-accent-400 hover:text-accent-300"
          >
            <Plus size={10} /> Add field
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
              <label className="text-[10px] text-surface-500 mb-0.5 block">Bucket</label>
              <select
                value={bucket}
                onChange={(e) => {
                  const b = e.target.value as Bucket;
                  setBucket(b);
                  apply(mode, groupFields, aggregations, dateField, b);
                }}
                className="w-[90px] bg-surface-850 border border-surface-700/50 rounded-lg px-2 py-1.5 text-xs text-surface-200 outline-none"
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
        <span className="text-[10px] font-medium text-surface-400 uppercase tracking-wide">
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
            className="flex items-center gap-1 text-[10px] text-accent-400 hover:text-accent-300"
          >
            <Plus size={10} /> Add measure
          </button>
        )}
      </div>

      {/* Filter */}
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
            onChange={(c, l) => { setConditions(c); setLogic(l); apply(mode, groupFields, aggregations, dateField, bucket, c, l); }}
          />
        )}
      </div>
    </div>
  );
}
