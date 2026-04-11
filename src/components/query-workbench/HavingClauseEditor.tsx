import type { FilterCondition } from "@/core/types/transform.js";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import { FilterStepEditor } from "@/widgets/settings-panel/query-builder/steps/FilterStepEditor.js";

interface HavingClauseEditorProps {
  conditions: FilterCondition[];
  logic: "and" | "or";
  aggregatedFields: Record<string, DataFieldDescriptor>;
  onChange: (conditions: FilterCondition[], logic: "and" | "or") => void;
}

export function HavingClauseEditor({ conditions, logic, aggregatedFields, onChange }: HavingClauseEditorProps) {
  if (Object.keys(aggregatedFields).length === 0) {
    return (
      <p className="text-[10px] text-surface-600 italic">
        Add aggregations in VISUALIZE to filter on them
      </p>
    );
  }

  return (
    <FilterStepEditor
      conditions={conditions}
      logic={logic}
      fields={aggregatedFields}
      onChange={onChange}
    />
  );
}
