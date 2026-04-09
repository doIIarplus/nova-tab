import { ArrowUpDown, Plus, Trash2 } from "lucide-react";
import type { DataFieldDescriptor } from "@/core/types/common.js";

interface SortEntry {
  field: string;
  direction: "asc" | "desc";
}

interface SortStepEditorProps {
  sorts: SortEntry[];
  fields: Record<string, DataFieldDescriptor>;
  onChange: (sorts: SortEntry[]) => void;
}

export function SortStepEditor({ sorts, fields, onChange }: SortStepEditorProps) {
  const fieldEntries = Object.entries(fields);

  const addSort = () => {
    const firstField = fieldEntries[0]?.[0] ?? "";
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
      {sorts.map((sort, i) => (
        <div key={i} className="flex items-center gap-1">
          <select
            value={sort.field}
            onChange={(e) => updateSort(i, { field: e.target.value })}
            className="flex-1 bg-surface-850 border border-surface-700/50 rounded-lg px-2 py-1.5 text-xs text-surface-200 outline-none min-w-0"
          >
            {fieldEntries.map(([key, desc]) => (
              <option key={key} value={key}>{desc.label || key}</option>
            ))}
          </select>

          <button
            onClick={() => updateSort(i, { direction: sort.direction === "asc" ? "desc" : "asc" })}
            className="flex items-center gap-0.5 w-[70px] shrink-0 bg-surface-850 border border-surface-700/50 rounded-lg px-1.5 py-1.5 text-xs text-surface-200 hover:border-accent-500/50"
          >
            <ArrowUpDown size={10} />
            {sort.direction === "asc" ? "A → Z" : "Z → A"}
          </button>

          <button onClick={() => removeSort(i)} className="p-1 text-surface-600 hover:text-red-400 shrink-0">
            <Trash2 size={12} />
          </button>
        </div>
      ))}

      <button
        onClick={addSort}
        className="flex items-center gap-1 text-[10px] text-accent-400 hover:text-accent-300"
      >
        <Plus size={10} /> Add sort
      </button>
    </div>
  );
}
