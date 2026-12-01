import { useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, Database, Plus, X } from "lucide-react";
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
  /** Shown when the SQL tab holds a query the builder can't display. */
  notice?: string | null;
  /** True when no sources are selected — renders an empty state instead. */
  noSources?: boolean;
  onChooseData?: () => void;
}

export function VisualQueryBuilder({ query, onChange, fields, aggregatedFields, notice, noSources, onChooseData }: VisualQueryBuilderProps) {
  const allFieldKeys = Object.keys(fields);
  const selectCount = query.selectFields.length > 0 && query.selectFields.length < allFieldKeys.length
    ? query.selectFields.length
    : 0;

  if (noSources) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-2 p-6 text-center">
        <Database size={20} className="text-surface-500" />
        <p className="text-sm font-medium text-surface-300">Choose data to query</p>
        <p className="text-xs text-surface-500 max-w-xs">
          Pick a connector, table or saved query. Add more than one to combine their rows.
        </p>
        {onChooseData && (
          <button
            onClick={onChooseData}
            className="mt-1 h-7 px-2 text-xs font-medium rounded-lg bg-surface-800 hover:bg-surface-700 text-surface-100 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
          >
            Choose data
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1 overflow-auto p-3">
      {notice && (
        <div role="status" className="flex items-start gap-2 px-3 py-2 mb-1 rounded-lg bg-warning-muted ring-1 ring-warning-subtle text-xs text-warning-default">
          <AlertTriangle size={14} className="mt-px shrink-0" />
          <span>{notice}</span>
        </div>
      )}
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
        <LimitInput value={query.limit} onChange={(limit) => onChange({ ...query, limit })} />
      </Section>
    </div>
  );
}

/** Row limit with a local text draft: committing on every keystroke snapped
 *  an emptied box back to 1000, so retyping produced "10005". */
function LimitInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = parseInt(text, 10);
    if (Number.isFinite(n) && n >= 1) onChange(Math.min(n, 100_000));
    else setText(String(value));
  };
  return (
    <div className="flex items-center gap-2">
      <input
        type="number"
        min={1}
        max={100000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
        aria-label="Row limit"
        className="w-28 bg-surface-800 border border-surface-700 rounded-md px-2 h-8 text-sm text-surface-100 tabular-nums focus:outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30"
      />
      <span className="text-xs text-surface-400">rows max</span>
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
        aria-expanded={open}
        className="w-full flex items-center gap-2 px-3 h-9 hover:bg-surface-800/30 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500/40"
      >
        {open ? <ChevronDown size={14} className="text-surface-400" /> : <ChevronRight size={14} className="text-surface-400" />}
        {/* SQL keywords stay uppercase (they're code), set in mono at text-xs
            without the extra tracking. */}
        <span className="text-xs font-semibold font-mono text-surface-200">{title}</span>
        {count > 0 && (
          <span className="text-xs font-medium tabular-nums bg-accent-500/20 text-accent-400 px-1.5 rounded-full">{count}</span>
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
      case "url": return "↗";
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
        <span className="text-xs text-surface-400 tabular-nums">
          {isAll ? "All columns" : `${selectedFields.length} of ${allKeys.length} columns`}
        </span>
        {!isAll && (
          <button
            onClick={() => onChange([])}
            className="text-xs font-medium text-accent-400 hover:underline transition-colors cursor-pointer"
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
              aria-pressed={active}
              title={field}
              className={cn(
                "flex items-center gap-1 px-2 h-7 rounded-md text-xs font-mono transition-colors cursor-pointer border",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                active
                  ? "bg-accent-500/20 text-accent-400 border-accent-500/40"
                  : "bg-surface-800/40 text-surface-400 border-surface-700/40 hover:text-surface-200",
              )}
            >
              <span className="text-xs opacity-70" aria-hidden="true">{typeIndicator(desc?.type ?? "string")}</span>
              {desc?.label ?? field}
            </button>
          );
        })}
      </div>
      {allKeys.length === 0 && (
        <p className="text-xs text-surface-500">
          No columns yet — the source may not have fetched data. Run it once with Fetch live.
        </p>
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
            aria-label={`Group by field ${idx + 1}`}
            className="flex-1 bg-surface-800 border border-surface-700 rounded-md px-2 h-8 text-sm text-surface-100 focus:outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30"
          >
            <option value={field}>{fields[field]?.label ?? field}</option>
            {available.map((f) => (
              <option key={f} value={f}>{fields[f]?.label ?? f}</option>
            ))}
          </select>
          <button
            onClick={() => onChange(groupFields.filter((_, i) => i !== idx))}
            aria-label={`Remove group by ${fields[field]?.label ?? field}`}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-surface-500 hover:text-danger-default hover:bg-surface-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
          >
            <X size={14} />
          </button>
        </div>
      ))}
      <button
        onClick={() => {
          const next = available[0];
          if (next) onChange([...groupFields, next]);
        }}
        disabled={available.length === 0}
        className="self-start flex items-center gap-1 h-7 px-1.5 -ml-1.5 rounded-lg text-xs font-medium text-accent-400 hover:bg-accent-500/10 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
      >
        <Plus size={12} />
        Add field
      </button>
    </div>
  );
}
