import { useState } from "react";
import { ChevronDown, ChevronRight, Plus, X } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type { FilterCondition, AggregationDef } from "@/core/types/transform.js";
import { FilterStepEditor } from "@/widgets/settings-panel/query-builder/steps/FilterStepEditor.js";
import { SortStepEditor } from "@/widgets/settings-panel/query-builder/steps/SortStepEditor.js";
import { VisualizePicker } from "./VisualizePicker.js";
import { HavingClauseEditor } from "./HavingClauseEditor.js";

export interface VisualQuery {
  selectFields: string[];
  where: { conditions: FilterCondition[]; logic: "and" | "or" };
  groupBy: string[];
  aggregations: AggregationDef[];
  having: { conditions: FilterCondition[]; logic: "and" | "or" };
  orderBy: { field: string; direction: "asc" | "desc" }[];
  limit: number;
}

export function emptyVisualQuery(): VisualQuery {
  return {
    selectFields: [],
    where: { conditions: [], logic: "and" },
    groupBy: [],
    aggregations: [],
    having: { conditions: [], logic: "and" },
    orderBy: [],
    limit: 1000,
  };
}

interface VisualQueryBuilderProps {
  query: VisualQuery;
  onChange: (query: VisualQuery) => void;
  fields: Record<string, DataFieldDescriptor>;
  aggregatedFields: Record<string, DataFieldDescriptor>;
}

export function VisualQueryBuilder({ query, onChange, fields, aggregatedFields }: VisualQueryBuilderProps) {
  const allFieldKeys = Object.keys(fields);
  const selectCount = query.selectFields.length > 0 && query.selectFields.length < allFieldKeys.length
    ? query.selectFields.length
    : 0;

  return (
    <div className="flex flex-col gap-0.5 overflow-auto p-3">
      {/* SELECT */}
      <Section title="SELECT" count={selectCount}>
        <SelectFieldsEditor
          selectedFields={query.selectFields}
          fields={fields}
          onChange={(selectFields) => onChange({ ...query, selectFields })}
        />
      </Section>

      {/* WHERE */}
      <Section title="WHERE" count={query.where.conditions.length}>
        <FilterStepEditor
          conditions={query.where.conditions}
          logic={query.where.logic}
          fields={fields}
          onChange={(conditions, logic) => onChange({ ...query, where: { conditions, logic } })}
        />
      </Section>

      {/* GROUP BY */}
      <Section title="GROUP BY" count={query.groupBy.length}>
        <GroupByEditor
          groupFields={query.groupBy}
          fields={fields}
          onChange={(groupBy) => onChange({ ...query, groupBy })}
        />
      </Section>

      {/* VISUALIZE (aggregations) */}
      <Section title="VISUALIZE" count={query.aggregations.length}>
        <VisualizePicker
          aggregations={query.aggregations}
          fields={fields}
          onChange={(aggregations) => onChange({ ...query, aggregations })}
        />
      </Section>

      {/* HAVING */}
      {query.aggregations.length > 0 && (
        <Section title="HAVING" count={query.having.conditions.length}>
          <HavingClauseEditor
            conditions={query.having.conditions}
            logic={query.having.logic}
            aggregatedFields={aggregatedFields}
            onChange={(conditions, logic) => onChange({ ...query, having: { conditions, logic } })}
          />
        </Section>
      )}

      {/* ORDER BY */}
      <Section title="ORDER BY" count={query.orderBy.length}>
        <SortStepEditor
          sorts={query.orderBy}
          fields={{ ...fields, ...aggregatedFields }}
          onChange={(orderBy) => onChange({ ...query, orderBy })}
        />
      </Section>

      {/* LIMIT */}
      <Section title="LIMIT" count={query.limit !== 1000 ? 1 : 0}>
        <div className="flex items-center gap-2">
          <input
            type="number"
            value={query.limit}
            onChange={(e) => onChange({ ...query, limit: Math.max(1, parseInt(e.target.value) || 1000) })}
            className="w-24 bg-surface-800 border border-surface-700/50 rounded-md px-2 py-1 text-[11px] text-surface-300 font-mono focus:outline-none focus:ring-1 focus:ring-accent-500/50"
          />
          <span className="text-[10px] text-surface-500">rows</span>
        </div>
      </Section>
    </div>
  );
}

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(true);

  return (
    <div className="border border-surface-800/50 rounded-lg overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-2 px-3 py-2 hover:bg-surface-800/30 transition-colors cursor-pointer"
      >
        {open ? <ChevronDown size={12} className="text-surface-500" /> : <ChevronRight size={12} className="text-surface-500" />}
        <span className="text-[11px] font-medium text-surface-300 uppercase tracking-wider">{title}</span>
        {count > 0 && (
          <span className="text-[9px] bg-accent-500/20 text-accent-300 px-1.5 py-0.5 rounded-full">{count}</span>
        )}
      </button>
      {open && (
        <div className="px-3 pb-3 pt-1">
          {children}
        </div>
      )}
    </div>
  );
}

function SelectFieldsEditor({
  selectedFields,
  fields,
  onChange,
}: {
  selectedFields: string[];
  fields: Record<string, DataFieldDescriptor>;
  onChange: (fields: string[]) => void;
}) {
  const allKeys = Object.keys(fields);
  const isAll = selectedFields.length === 0;

  const typeIndicator = (type: string) => {
    switch (type) {
      case "string": return "Aa";
      case "number": return "#";
      case "currency": return "$";
      case "boolean": return "?";
      case "datetime": return "T";
      case "url": return "🔗";
      default: return "·";
    }
  };

  const toggle = (field: string) => {
    if (isAll) {
      // Switching from "all" to specific — select everything except this one
      onChange(allKeys.filter((f) => f !== field));
    } else if (selectedFields.includes(field)) {
      const next = selectedFields.filter((f) => f !== field);
      // If removing would result in selecting all, go back to empty (= all)
      onChange(next.length === 0 ? [] : next);
    } else {
      const next = [...selectedFields, field];
      // If all fields are now selected, reset to empty (= all)
      onChange(next.length >= allKeys.length ? [] : next);
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] text-surface-500">
          {isAll ? "All columns" : `${selectedFields.length} of ${allKeys.length} columns`}
        </span>
        {!isAll && (
          <button
            onClick={() => onChange([])}
            className="text-[10px] text-surface-500 hover:text-surface-300 transition-colors cursor-pointer"
          >
            Select all
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        {allKeys.map((field) => {
          const active = isAll || selectedFields.includes(field);
          const desc = fields[field];
          return (
            <button
              key={field}
              onClick={() => toggle(field)}
              className={cn(
                "flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-mono transition-colors cursor-pointer border",
                active
                  ? "bg-accent-500/20 text-accent-600 border-accent-500/40"
                  : "bg-surface-800/40 text-surface-300 border-surface-700/40 hover:text-surface-200",
              )}
            >
              <span className="text-[9px] opacity-60">{typeIndicator(desc?.type ?? "string")}</span>
              {desc?.label ?? field}
            </button>
          );
        })}
      </div>
      {allKeys.length === 0 && (
        <p className="text-[10px] text-surface-600 italic">Select a dataset to see available columns</p>
      )}
    </div>
  );
}

function GroupByEditor({
  groupFields,
  fields,
  onChange,
}: {
  groupFields: string[];
  fields: Record<string, DataFieldDescriptor>;
  onChange: (fields: string[]) => void;
}) {
  const fieldKeys = Object.keys(fields);
  const available = fieldKeys.filter((f) => !groupFields.includes(f));

  return (
    <div className="flex flex-col gap-1.5">
      {groupFields.map((field, idx) => (
        <div key={idx} className="flex items-center gap-1.5">
          <select
            value={field}
            onChange={(e) => {
              const next = [...groupFields];
              next[idx] = e.target.value;
              onChange(next);
            }}
            className="flex-1 bg-surface-800 border border-surface-700/50 rounded-md px-2 py-1 text-[11px] text-surface-300 font-mono focus:outline-none focus:ring-1 focus:ring-accent-500/50"
          >
            <option value={field}>{fields[field]?.label ?? field}</option>
            {available.map((f) => (
              <option key={f} value={f}>{fields[f]?.label ?? f}</option>
            ))}
          </select>
          <button
            onClick={() => onChange(groupFields.filter((_, i) => i !== idx))}
            className="text-surface-600 hover:text-red-400 transition-colors cursor-pointer p-0.5"
          >
            <X size={12} />
          </button>
        </div>
      ))}
      <button
        onClick={() => {
          const next = available[0];
          if (next) onChange([...groupFields, next]);
        }}
        disabled={available.length === 0}
        className="flex items-center gap-1 text-[11px] text-accent-400 hover:text-accent-300 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default"
      >
        <Plus size={12} />
        Add field
      </button>
    </div>
  );
}
