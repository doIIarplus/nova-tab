import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Plus, Trash2, GripVertical, Table2, ArrowLeft, Layers, Pencil } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useManualDatasetStore } from "@/stores/manual-dataset-store.js";
import { useDerivedDatasetStore } from "@/stores/derived-dataset-store.js";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog.js";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import type { DataFieldDescriptor, NormalizedRecord } from "@/core/types/common.js";

const FIELD_TYPES: { value: DataFieldDescriptor["type"]; label: string }[] = [
  { value: "string", label: "Text" },
  { value: "number", label: "Number" },
  { value: "boolean", label: "Boolean" },
  { value: "datetime", label: "Date/Time" },
  { value: "currency", label: "Currency" },
  { value: "url", label: "URL" },
];

// ─── Single modal that switches between list view and editor view ───

type View = { kind: "list" } | { kind: "editor"; editId?: string };

export function ManualDatasetManager({ onClose, onEditDerived }: { onClose: () => void; onEditDerived?: (derivedId: string) => void }) {
  const [view, setView] = useState<View>({ kind: "list" });
  const datasets = useManualDatasetStore((s) => s.datasets);
  const removeDataset = useManualDatasetStore((s) => s.removeDataset);

  const isEditor = view.kind === "editor";

  // Portal to document.body so the modal escapes any CSS containing block
  // (e.g. backdrop-filter on the hamburger menu popover).
  return createPortal(
    <DialogOverlay onClose={onClose} label="Data sources" className="fixed inset-0 z-[150] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      <div
        className={cn(
          "relative bg-surface-900 border border-surface-700/50 rounded-2xl shadow-2xl flex flex-col overflow-hidden transition-all duration-200",
          isEditor
            ? "w-[94vw] max-w-[1100px] max-h-[90vh]"
            : "w-[90vw] max-w-[540px] max-h-[70vh]",
        )}
      >
        {view.kind === "list" ? (
          <ListView
            datasets={datasets}
            onClose={onClose}
            onNew={() => setView({ kind: "editor" })}
            onEdit={(id) => setView({ kind: "editor", editId: id })}
            onDelete={removeDataset}
            onEditDerived={onEditDerived}
          />
        ) : (
          <EditorView
            editId={view.editId}
            onBack={() => setView({ kind: "list" })}
            onClose={onClose}
          />
        )}
      </div>
    </DialogOverlay>,
    document.body,
  );
}

// ─── List view ───

function ListView({
  datasets,
  onClose,
  onNew,
  onEdit,
  onDelete,
  onEditDerived,
}: {
  datasets: ReturnType<typeof useManualDatasetStore.getState>["datasets"];
  onClose: () => void;
  onNew: () => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onEditDerived?: (derivedId: string) => void;
}) {
  const derivedDatasets = useDerivedDatasetStore((s) => s.datasets);
  const removeDerived = useDerivedDatasetStore((s) => s.removeDataset);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string; kind: "manual" | "derived" } | null>(null);

  return (
    <>
      <div className="flex items-center gap-3 px-5 py-4 border-b border-surface-800/50">
        <Table2 size={18} className="text-teal-400" />
        <h2 className="text-sm font-medium text-surface-200 flex-1">Data Sources</h2>
        <button onClick={onClose} className="p-1 text-surface-500 hover:text-surface-200 transition-colors">
          <X size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-auto p-4 space-y-5">
        {/* Manual tables */}
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Table2 size={13} className="text-teal-400" />
            <span className="text-[10px] text-surface-500 uppercase tracking-wider">Manual Tables</span>
          </div>
          {datasets.length === 0 ? (
            <p className="text-xs text-surface-600 px-1">No tables yet</p>
          ) : (
            <div className="space-y-1.5">
              {datasets.map((ds) => (
                <div
                  key={ds.id}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-surface-800/50 hover:bg-surface-800/70 transition-colors"
                >
                  <Table2 size={16} className="text-teal-400 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-surface-200 truncate">{ds.displayName}</p>
                    <p className="text-[10px] text-surface-500">
                      {Object.keys(ds.fields).length} columns &middot; {ds.records.length} rows
                      {ds.description && <span> &middot; {ds.description}</span>}
                    </p>
                  </div>
                  <button
                    onClick={() => onEdit(ds.id)}
                    className="px-2.5 py-1 text-xs text-surface-300 hover:text-surface-100 transition-colors rounded-lg bg-surface-700/60 hover:bg-surface-700 cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => setConfirmDelete({ id: ds.id, name: ds.displayName, kind: "manual" })}
                    className="p-1.5 text-surface-600 hover:text-red-400 transition-colors cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Derived datasets */}
        {derivedDatasets.length > 0 && (
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Layers size={13} className="text-violet-400" />
              <span className="text-[10px] text-surface-500 uppercase tracking-wider">Derived Datasets</span>
            </div>
            <div className="space-y-1.5">
              {derivedDatasets.map((ds) => (
                <div
                  key={ds.id}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-surface-800/50 hover:bg-surface-800/70 transition-colors"
                >
                  <Layers size={16} className="text-violet-400 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-surface-200 truncate">{ds.displayName}</p>
                    <p className="text-[10px] text-surface-500">
                      {ds.mode === "sql" ? "SQL" : "Pipeline"} &middot; {ds.sources.length} source{ds.sources.length !== 1 ? "s" : ""}
                      {ds.description && <span> &middot; {ds.description}</span>}
                    </p>
                    {ds.sql && (
                      <p className="text-[10px] text-surface-600 font-mono truncate mt-0.5">
                        {ds.sql.slice(0, 80)}{ds.sql.length > 80 ? "…" : ""}
                      </p>
                    )}
                  </div>
                  {onEditDerived && (
                    <button
                      onClick={() => onEditDerived(ds.id)}
                      className="flex items-center gap-1 px-2.5 py-1 text-xs text-surface-300 hover:text-surface-100 transition-colors rounded-lg bg-surface-700/60 hover:bg-surface-700 cursor-pointer"
                    >
                      <Pencil size={11} />
                      Edit
                    </button>
                  )}
                  <button
                    onClick={() => setConfirmDelete({ id: ds.id, name: ds.displayName, kind: "derived" })}
                    className="p-1.5 text-surface-600 hover:text-red-400 transition-colors cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="px-4 py-3 border-t border-surface-800/50">
        <button
          onClick={onNew}
          className="flex items-center gap-2 w-full justify-center px-4 py-2 rounded-lg text-sm text-accent-300 hover:text-accent-200 bg-accent-500/10 hover:bg-accent-500/20 transition-colors cursor-pointer"
        >
          <Plus size={14} />
          <span>New table</span>
        </button>
      </div>
      {confirmDelete && (
        <ConfirmDialog
          title={`Delete ${confirmDelete.kind === "derived" ? "derived dataset" : "table"}?`}
          message={`This will permanently delete "${confirmDelete.name}" and all its data.`}
          confirmLabel="Delete"
          onConfirm={() => {
            if (confirmDelete.kind === "derived") removeDerived(confirmDelete.id);
            else onDelete(confirmDelete.id);
            setConfirmDelete(null);
          }}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </>
  );
}

// ─── Editor view ───

function EditorView({
  editId,
  onBack,
  onClose,
}: {
  editId?: string;
  onBack: () => void;
  onClose: () => void;
}) {
  const addDataset = useManualDatasetStore((s) => s.addDataset);
  const updateDataset = useManualDatasetStore((s) => s.updateDataset);
  const getDataset = useManualDatasetStore((s) => s.getDataset);

  const existing = editId ? getDataset(editId) : undefined;

  const [name, setName] = useState(existing?.displayName ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const nextColId = useRef(1);
  const [columns, setColumns] = useState<{ id: number; key: string; descriptor: DataFieldDescriptor }[]>(() => {
    if (existing) {
      return Object.entries(existing.fields).map(([key, desc]) => ({ id: nextColId.current++, key, descriptor: desc }));
    }
    return [{ id: nextColId.current++, key: "column_1", descriptor: { type: "string", label: "Column 1" } }];
  });
  const [rows, setRows] = useState<Record<string, string | number | boolean | null>[]>(() => {
    if (existing) return [...existing.records];
    return [{}];
  });

  // Column management
  const addColumn = () => {
    const num = columns.length + 1;
    let key = `column_${num}`;
    const existingKeys = new Set(columns.map((c) => c.key));
    while (existingKeys.has(key)) key = `column_${num}_${Math.random().toString(36).slice(2, 5)}`;
    setColumns([...columns, { id: nextColId.current++, key, descriptor: { type: "string", label: `Column ${num}` } }]);
  };

  const removeColumn = (idx: number) => {
    const col = columns[idx]!;
    setColumns(columns.filter((_, i) => i !== idx));
    setRows(rows.map((row) => {
      const next = { ...row };
      delete next[col.key];
      return next;
    }));
  };

  const updateColumnLabel = (idx: number, label: string) => {
    // Just update the label — key is derived on save
    setColumns(columns.map((c, i) => i === idx ? { ...c, descriptor: { ...c.descriptor, label } } : c));
  };

  const updateColumnType = (idx: number, type: DataFieldDescriptor["type"]) => {
    setColumns(columns.map((c, i) => i === idx ? { ...c, descriptor: { ...c.descriptor, type } } : c));
  };

  // Row management
  const addRow = () => setRows([...rows, {}]);
  const removeRow = (idx: number) => setRows(rows.filter((_, i) => i !== idx));

  const updateCell = (rowIdx: number, colKey: string, value: string) => {
    setRows(rows.map((row, i) => i !== rowIdx ? row : { ...row, [colKey]: value }));
  };

  const coerceRow = (row: Record<string, string | number | boolean | null>): NormalizedRecord => {
    const out: NormalizedRecord = {};
    for (const col of columns) {
      const raw = row[col.key];
      if (raw == null || raw === "") { out[col.key] = null; continue; }
      switch (col.descriptor.type) {
        case "number":
        case "currency": {
          const n = Number(raw);
          out[col.key] = Number.isNaN(n) ? null : n;
          break;
        }
        case "boolean":
          out[col.key] = raw === true || raw === "true" || raw === "1";
          break;
        default:
          out[col.key] = String(raw);
      }
    }
    return out;
  };

  const handleSave = () => {
    // Derive clean field keys from labels, migrating row data
    const keyMap = new Map<string, string>(); // old key → new key
    const usedKeys = new Set<string>();
    const finalColumns = columns.map((col) => {
      let newKey = col.descriptor.label
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, "_")
        .replace(/_+/g, "_")
        .replace(/^_|_$/g, "") || col.key;
      // Deduplicate
      if (usedKeys.has(newKey)) {
        let i = 2;
        while (usedKeys.has(`${newKey}_${i}`)) i++;
        newKey = `${newKey}_${i}`;
      }
      usedKeys.add(newKey);
      keyMap.set(col.key, newKey);
      return { ...col, key: newKey };
    });

    const fields: Record<string, DataFieldDescriptor> = {};
    for (const col of finalColumns) fields[col.key] = col.descriptor;

    const records = rows.map((row) => {
      const out: NormalizedRecord = {};
      for (const col of columns) {
        const newKey = keyMap.get(col.key) ?? col.key;
        const raw = row[col.key];
        if (raw == null || raw === "") { out[newKey] = null; continue; }
        switch (col.descriptor.type) {
          case "number":
          case "currency": {
            const n = Number(raw);
            out[newKey] = Number.isNaN(n) ? null : n;
            break;
          }
          case "boolean":
            out[newKey] = raw === true || raw === "true" || raw === "1";
            break;
          default:
            out[newKey] = String(raw);
        }
      }
      return out;
    });

    if (editId) {
      updateDataset(editId, { displayName: name || "Untitled", description, fields, records });
    } else {
      addDataset({ displayName: name || "Untitled", description, fields, records });
    }
    onBack();
  };

  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => { nameRef.current?.focus(); }, []);

  return (
    <>
      {/* Header */}
      <div className="flex items-center gap-2 px-5 py-4 border-b border-surface-800/50">
        <button
          onClick={onBack}
          className="p-1 text-surface-500 hover:text-surface-200 transition-colors"
        >
          <ArrowLeft size={16} />
        </button>
        <Table2 size={18} className="text-accent-400" />
        <h2 className="text-sm font-medium text-surface-200 flex-1">
          {editId ? "Edit Table" : "New Table"}
        </h2>
        <button onClick={onClose} className="p-1 text-surface-500 hover:text-surface-200 transition-colors">
          <X size={16} />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-auto p-6 space-y-6">
        {/* Name & description */}
        <div className="grid grid-cols-[1fr_1fr] gap-4">
          <div>
            <label className="block text-xs text-surface-400 mb-1.5">Name</label>
            <input
              ref={nameRef}
              type="text"
              className="input w-full"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Dataset"
            />
          </div>
          <div>
            <label className="block text-xs text-surface-400 mb-1.5">Description</label>
            <input
              type="text"
              className="input w-full"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional"
            />
          </div>
        </div>

        {/* Column definitions */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs text-surface-400 uppercase tracking-wider">Columns</span>
            <button
              onClick={addColumn}
              className="flex items-center gap-1 text-xs text-accent-400 hover:text-accent-300 transition-colors"
            >
              <Plus size={12} /> Add column
            </button>
          </div>
          <div className="space-y-1.5">
            {columns.map((col, idx) => (
              <div key={col.id} className="flex items-center gap-3 bg-surface-800/30 rounded-lg px-3 py-2">
                <div className="text-surface-600 shrink-0">
                  <GripVertical size={14} />
                </div>
                <input
                  type="text"
                  className="input flex-[3] min-w-0 text-sm"
                  value={col.descriptor.label}
                  onChange={(e) => updateColumnLabel(idx, e.target.value)}
                  placeholder="Column name"
                />
                <select
                  className="input flex-[1] min-w-[80px] max-w-[110px] text-sm shrink-0"
                  value={col.descriptor.type}
                  onChange={(e) => updateColumnType(idx, e.target.value as DataFieldDescriptor["type"])}
                >
                  {FIELD_TYPES.map((ft) => (
                    <option key={ft.value} value={ft.value}>{ft.label}</option>
                  ))}
                </select>
                <button
                  onClick={() => removeColumn(idx)}
                  className="p-1.5 text-surface-600 hover:text-red-400 transition-colors shrink-0"
                  disabled={columns.length <= 1}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Data grid */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs text-surface-400 uppercase tracking-wider">
              Data ({rows.length} {rows.length === 1 ? "row" : "rows"})
            </span>
            <button
              onClick={addRow}
              className="flex items-center gap-1 text-xs text-accent-400 hover:text-accent-300 transition-colors"
            >
              <Plus size={12} /> Add row
            </button>
          </div>
          <div className="border border-surface-800 rounded-lg overflow-auto">
            <table className="w-full text-sm border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-surface-850">
                  <th className="px-3 py-2 text-left text-[10px] text-surface-500 uppercase tracking-wider w-10">#</th>
                  {columns.map((col) => (
                    <th
                      key={col.id}
                      className="px-3 py-2 text-left text-[10px] text-surface-500 uppercase tracking-wider min-w-[140px]"
                    >
                      {col.descriptor.label}
                      <span className="text-surface-600 ml-1 normal-case">
                        ({FIELD_TYPES.find((ft) => ft.value === col.descriptor.type)?.label})
                      </span>
                    </th>
                  ))}
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row, rowIdx) => (
                  <tr
                    key={rowIdx}
                    className="border-t border-surface-800/50 hover:bg-surface-800/30 transition-colors"
                  >
                    <td className="px-3 py-1.5 text-[10px] text-surface-600 tabular-nums">
                      {rowIdx + 1}
                    </td>
                    {columns.map((col) => (
                      <td key={col.id} className="px-2 py-1">
                        {col.descriptor.type === "boolean" ? (
                          <select
                            className="input text-sm"
                            value={String(row[col.key] ?? "")}
                            onChange={(e) => updateCell(rowIdx, col.key, e.target.value)}
                          >
                            <option value="">—</option>
                            <option value="true">true</option>
                            <option value="false">false</option>
                          </select>
                        ) : (
                          <input
                            type={col.descriptor.type === "number" || col.descriptor.type === "currency" ? "number" : "text"}
                            className="input text-sm"
                            value={String(row[col.key] ?? "")}
                            onChange={(e) => updateCell(rowIdx, col.key, e.target.value)}
                            placeholder="—"
                            step={col.descriptor.type === "number" || col.descriptor.type === "currency" ? "any" : undefined}
                          />
                        )}
                      </td>
                    ))}
                    <td className="px-2 py-1.5 text-center">
                      <button
                        onClick={() => removeRow(rowIdx)}
                        className="p-1 text-surface-700 hover:text-red-400 transition-colors"
                      >
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={columns.length + 2} className="px-4 py-8 text-center text-surface-500 text-xs">
                      No rows yet — click "Add row" to start
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between px-6 py-4 border-t border-surface-800/50">
        <button
          onClick={onBack}
          className="px-4 py-2 rounded-lg text-sm text-surface-400 hover:text-surface-200 transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={handleSave}
          disabled={columns.length === 0}
          className="px-5 py-2 rounded-lg text-sm bg-accent-600 text-white hover:bg-accent-500 disabled:opacity-40 transition-colors"
        >
          {editId ? "Save Changes" : "Create Table"}
        </button>
      </div>
    </>
  );
}
