import { useState } from "react";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type { TransformStep, FilterCondition } from "@/core/types/transform.js";
import { FilterStepEditor } from "../steps/FilterStepEditor.js";
import { SortStepEditor } from "../steps/SortStepEditor.js";
import { LimitStepEditor } from "../steps/LimitStepEditor.js";

interface SortEntry {
  field: string;
  direction: "asc" | "desc";
}

interface TableQueryPresetProps {
  fields: Record<string, DataFieldDescriptor>;
  onApply: (steps: TransformStep[], displayPatch: Record<string, unknown>) => void;
  initialSteps: TransformStep[];
  showSort?: boolean;
  showLimit?: boolean;
}

function parseInitial(steps: TransformStep[]) {
  let conditions: FilterCondition[] = [];
  let logic: "and" | "or" = "and";
  let sorts: SortEntry[] = [];
  let limitCount = 100;
  let limitOffset = 0;
  let hasLimit = false;

  for (const s of steps) {
    if (s.type === "filter") { conditions = s.conditions; logic = s.logic; }
    if (s.type === "sort") { sorts = s.sorts; }
    if (s.type === "limit") { limitCount = s.count; limitOffset = s.offset ?? 0; hasLimit = true; }
  }
  return { conditions, logic, sorts, limitCount, limitOffset, hasLimit };
}

export function TableQueryPreset({
  fields, onApply, initialSteps,
  showSort = true, showLimit = true,
}: TableQueryPresetProps) {
  const init = parseInitial(initialSteps);
  const [conditions, setConditions] = useState<FilterCondition[]>(init.conditions);
  const [logic, setLogic] = useState<"and" | "or">(init.logic);
  const [sorts, setSorts] = useState<SortEntry[]>(init.sorts);
  const [limitCount, setLimitCount] = useState(init.limitCount);
  const [limitOffset, setLimitOffset] = useState(init.limitOffset);
  const [hasLimit, setHasLimit] = useState(init.hasLimit);

  const fieldEntries = Object.entries(fields);

  const apply = (
    conds = conditions, lg = logic,
    s = sorts,
    lc = limitCount, lo = limitOffset, hl = hasLimit,
  ) => {
    const steps: TransformStep[] = [];
    if (conds.length > 0) steps.push({ type: "filter", conditions: conds, logic: lg });
    if (s.length > 0) steps.push({ type: "sort", sorts: s });
    if (hl) steps.push({ type: "limit", count: lc, offset: lo || undefined });
    onApply(steps, {});
  };

  if (fieldEntries.length === 0) {
    return <p className="text-xs text-surface-500">Connect a data source first.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <span className="text-[10px] font-medium text-surface-400 uppercase tracking-wide">Filter</span>
        <FilterStepEditor
          conditions={conditions}
          logic={logic}
          fields={fields}
          onChange={(c, l) => { setConditions(c); setLogic(l); apply(c, l); }}
        />
      </div>

      {showSort && (
        <div className="space-y-1.5">
          <span className="text-[10px] font-medium text-surface-400 uppercase tracking-wide">Sort</span>
          <SortStepEditor
            sorts={sorts}
            fields={fields}
            onChange={(s) => { setSorts(s); apply(conditions, logic, s); }}
          />
        </div>
      )}

      {showLimit && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium text-surface-400 uppercase tracking-wide">Limit</span>
            <label className="flex items-center gap-1 text-[10px] text-surface-500">
              <input
                type="checkbox"
                checked={hasLimit}
                onChange={(e) => { setHasLimit(e.target.checked); apply(conditions, logic, sorts, limitCount, limitOffset, e.target.checked); }}
                className="rounded"
              />
              Enable
            </label>
          </div>
          {hasLimit && (
            <LimitStepEditor
              count={limitCount}
              offset={limitOffset}
              onChange={(c, o) => { setLimitCount(c); setLimitOffset(o); apply(conditions, logic, sorts, c, o, true); }}
            />
          )}
        </div>
      )}
    </div>
  );
}
