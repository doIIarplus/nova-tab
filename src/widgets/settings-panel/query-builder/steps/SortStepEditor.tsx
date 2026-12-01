import { ArrowUpDown, Plus, Trash2 } from "lucide-react";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import { QB_ADD_BTN, QB_ICON_BTN, QB_SELECT } from "../shared/FieldPicker.js";

interface SortEntry {
  field: string;
  direction: "asc" | "desc";
}

interface SortStepEditorProps {
  sorts: SortEntry[];
  fields: Record<string, DataFieldDescriptor>;
  onChange: (sorts: SortEntry[]) => void;
}

/** Direction labels that make sense for the field's type ("A → Z" on a
 *  number or date column was misleading). */
function directionLabel(type: DataFieldDescriptor["type"] | undefined, dir: "asc" | "desc"): string {
  if (type === "number" || type === "currency") return dir === "asc" ? "Low → high" : "High → low";
  if (type === "datetime") return dir === "asc" ? "Old → new" : "New → old";
  return dir === "asc" ? "A → Z" : "Z → A";
}

export function SortStepEditor({ sorts, fields, onChange }: SortStepEditorProps) {
  const fieldEntries = Object.entries(fields);

  const addSort = () => {
    const unused = fieldEntries.find(([k]) => !sorts.some((s) => s.field === k));
    const firstField = unused?.[0] ?? fieldEntries[0]?.[0] ?? "";
    onChange([...sorts, { field: firstField, direction: "asc" }]);
  };

  const updateSort = (idx: number, patch: Partial<SortEntry>) => {
    onChange(sorts.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const removeSort = (idx: number) => {
    onChange(sorts.filter((_, i) => i !== idx));
  };

  if (fieldEntries.length === 0) {
    return <p className="text-xs text-surface-500">Connect a data source to add sorting.</p>;
  }

  return (
    <div className="space-y-1.5">
      {sorts.length === 0 && <p className="text-xs text-surface-500">Rows keep the source order.</p>}
      {sorts.map((sort, i) => {
        const type = fields[sort.field]?.type;
        const label = directionLabel(type, sort.direction);
        return (
          <div key={i} className="flex items-center gap-1">
            {i > 0 && <span className="text-xs text-surface-500 shrink-0 w-6">then</span>}
            <select
              value={sort.field}
              onChange={(e) => updateSort(i, { field: e.target.value })}
              aria-label={`Sort ${i + 1} field`}
              className={`flex-1 min-w-0 ${QB_SELECT}`}
            >
              {!fields[sort.field] && sort.field && <option value={sort.field}>{sort.field} (not in data)</option>}
              {fieldEntries.map(([key, desc]) => (
                <option key={key} value={key}>{desc.label || key}</option>
              ))}
            </select>

            <button
              onClick={() => updateSort(i, { direction: sort.direction === "asc" ? "desc" : "asc" })}
              aria-label={`Sort ${i + 1} direction: ${label}. Select to flip.`}
              className={`flex items-center gap-1 w-[108px] shrink-0 ${QB_SELECT} hover:border-accent-500/50 cursor-pointer`}
            >
              <ArrowUpDown size={12} className="shrink-0 text-surface-400" />
              <span className="truncate text-xs">{label}</span>
            </button>

            <button onClick={() => removeSort(i)} aria-label={`Remove sort ${i + 1}`} className={QB_ICON_BTN}>
              <Trash2 size={14} />
            </button>
          </div>
        );
      })}

      <button onClick={addSort} className={QB_ADD_BTN}>
        <Plus size={12} /> Add sort
      </button>
    </div>
  );
}
