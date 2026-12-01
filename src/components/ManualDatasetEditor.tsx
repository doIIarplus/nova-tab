import { useState, useRef, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { X, Plus, Trash2, Table2, ArrowLeft, Layers, Pencil, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useManualDatasetStore } from "@/stores/manual-dataset-store.js";
import { useDerivedDatasetStore } from "@/stores/derived-dataset-store.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { useToastStore } from "@/stores/toast-store.js";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog.js";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import type { DataFieldDescriptor, NormalizedRecord } from "@/core/types/common.js";

const FIELD_TYPES: { value: DataFieldDescriptor["type"]; label: string }[] = [
  { value: "string", label: "Text" },
  { value: "number", label: "Number" },
  { value: "boolean", label: "Yes / no" },
  { value: "datetime", label: "Date / time" },
  { value: "currency", label: "Currency" },
  { value: "url", label: "URL" },
];

const INPUT_CLS =
  "w-full bg-surface-800 border border-surface-700 rounded-md px-3 h-9 text-sm text-surface-100 " +
  "placeholder:text-surface-500 focus:outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30 transition-colors duration-150";
const CELL_CLS =
  "w-full bg-transparent border border-transparent rounded-md px-2 h-8 text-sm text-surface-100 " +
  "placeholder:text-surface-600 hover:border-surface-700 focus:outline-none focus:border-accent-500 focus:bg-surface-800 focus:ring-2 focus:ring-accent-500/30 transition-colors duration-150";
const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";
const ICON_BTN = cn(
  "w-8 h-8 flex items-center justify-center rounded-lg text-surface-500 transition-colors cursor-pointer shrink-0",
  FOCUS_RING,
);

const isNumericType = (t: DataFieldDescriptor["type"]) => t === "number" || t === "currency";

/** Count widgets + saved queries that read from a dataset id. */
function useDatasetUsage() {
  const widgets = useWidgetStore((s) => s.widgets);
  const derived = useDerivedDatasetStore((s) => s.datasets);
  return (id: string) => ({
    widgets: widgets.filter((w) => w.dataSources.some((d) => d.connectorInstanceId === id)).length,
    queries: derived.filter((d) => d.id !== id && d.sources.some((s) => s.connectorInstanceId === id)).length,
  });
}

function usageSentence(usage: { widgets: number; queries: number }): string {
  const parts: string[] = [];
  if (usage.widgets > 0) parts.push(`${usage.widgets} widget${usage.widgets === 1 ? "" : "s"}`);
  if (usage.queries > 0) parts.push(`${usage.queries} saved quer${usage.queries === 1 ? "y" : "ies"}`);
  return parts.length > 0 ? ` ${parts.join(" and ")} use it and will show no data.` : "";
}

// ─── Single modal that switches between list view and editor view ───

type View = { kind: "list" } | { kind: "editor"; editId?: string };

export function ManualDatasetManager({ onClose, onEditDerived }: { onClose: () => void; onEditDerived?: (derivedId: string) => void }) {
  const [view, setView] = useState<View>({ kind: "list" });
  const datasets = useManualDatasetStore((s) => s.datasets);
  const removeDataset = useManualDatasetStore((s) => s.removeDataset);
  // Set while a nested ConfirmDialog is open. DialogOverlay listeners all sit
  // on window, so Escape reaches this overlay too — without this guard one
  // Escape on "Delete table?" closed the whole manager.
  const nestedDialogOpenRef = useRef(false);
  // The editor registers a guard that intercepts close while it has unsaved
  // edits (returns true when it handled the request by asking to discard).
  const closeGuardRef = useRef<((intent: "close" | "back") => boolean) | null>(null);

  const isEditor = view.kind === "editor";

  const requestClose = () => {
    if (nestedDialogOpenRef.current) return;
    if (closeGuardRef.current?.("close")) return;
    onClose();
  };

  // Portal to document.body so the modal escapes any CSS containing block
  // (e.g. backdrop-filter on the hamburger menu popover).
  return createPortal(
    <DialogOverlay onClose={requestClose} label={isEditor ? "Edit table" : "Tables and saved queries"} className="fixed inset-0 z-[150] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={requestClose} />

      <div
        className={cn(
          "relative bg-surface-900 ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60 flex flex-col overflow-hidden transition-[max-width] duration-200",
          isEditor
            ? "w-full max-w-[1100px] max-h-[90vh]"
            : "w-full max-w-[560px] max-h-[75vh]",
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
            nestedDialogOpenRef={nestedDialogOpenRef}
          />
        ) : (
          <EditorView
            key={view.editId ?? "new"}
            editId={view.editId}
            onBack={() => setView({ kind: "list" })}
            onClose={onClose}
            closeGuardRef={closeGuardRef}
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
  nestedDialogOpenRef,
}: {
  datasets: ReturnType<typeof useManualDatasetStore.getState>["datasets"];
  onClose: () => void;
  onNew: () => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onEditDerived?: (derivedId: string) => void;
  nestedDialogOpenRef: React.MutableRefObject<boolean>;
}) {
  const derivedDatasets = useDerivedDatasetStore((s) => s.datasets);
  const removeDerived = useDerivedDatasetStore((s) => s.removeDataset);
  const addToast = useToastStore((s) => s.addToast);
  const usageOf = useDatasetUsage();
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string; kind: "manual" | "derived" } | null>(null);

  useEffect(() => {
    nestedDialogOpenRef.current = confirmDelete !== null;
    return () => { nestedDialogOpenRef.current = false; };
  }, [confirmDelete, nestedDialogOpenRef]);

  return (
    <>
      <div className="flex items-center gap-3 px-6 py-4 border-b border-surface-800/50">
        <Table2 size={20} className="text-accent-400" />
        <div className="flex-1 min-w-0">
          <h2 className="text-lg font-semibold text-surface-50">Tables and saved queries</h2>
          <p className="text-sm text-surface-400">Data you type in yourself, plus queries saved from the workbench.</p>
        </div>
        <button onClick={onClose} aria-label="Close" className={cn(ICON_BTN, "hover:text-surface-200 hover:bg-surface-800")}>
          <X size={20} />
        </button>
      </div>

      <div className="flex-1 overflow-auto px-6 py-4 space-y-6">
        {/* Manual tables */}
        <section>
          <div className="flex items-center gap-2 mb-2 text-sm font-semibold text-surface-200">
            <Table2 size={14} className="text-accent-400" />
            Tables
            <span className="ml-auto text-xs font-normal text-surface-500 tabular-nums">{datasets.length}</span>
          </div>
          {datasets.length === 0 ? (
            <div className="px-4 py-6 rounded-xl bg-surface-800/40 text-center">
              <p className="text-sm font-medium text-surface-300">No tables yet</p>
              <p className="text-xs text-surface-500 mt-1">Create one to track anything that doesn't come from a connector.</p>
              <button
                onClick={onNew}
                className={cn("mt-3 inline-flex items-center gap-1.5 h-7 px-2 text-xs font-medium rounded-lg bg-surface-800 hover:bg-surface-700 text-surface-100 transition-colors cursor-pointer", FOCUS_RING)}
              >
                <Plus size={12} /> New table
              </button>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {datasets.map((ds) => (
                <li
                  key={ds.id}
                  className="flex items-center gap-3 pl-3 pr-1.5 py-2 rounded-lg bg-surface-800/50 hover:bg-surface-800/70 transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-surface-100 truncate">{ds.displayName}</p>
                    <p className="text-xs text-surface-400 truncate tabular-nums">
                      {Object.keys(ds.fields).length.toLocaleString()} columns &middot; {ds.records.length.toLocaleString()} rows
                      {ds.description && <span> &middot; {ds.description}</span>}
                    </p>
                  </div>
                  <button
                    onClick={() => onEdit(ds.id)}
                    className={cn("flex items-center gap-1 h-7 px-2 text-xs font-medium text-surface-200 rounded-lg bg-surface-700/60 hover:bg-surface-700 transition-colors cursor-pointer", FOCUS_RING)}
                  >
                    <Pencil size={12} />
                    Edit
                  </button>
                  <button
                    onClick={() => setConfirmDelete({ id: ds.id, name: ds.displayName, kind: "manual" })}
                    aria-label={`Delete ${ds.displayName}`}
                    title="Delete"
                    className={cn(ICON_BTN, "hover:text-danger-default hover:bg-surface-700/60")}
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Derived datasets */}
        {derivedDatasets.length > 0 && (
          <section>
            <div className="flex items-center gap-2 mb-2 text-sm font-semibold text-surface-200">
              <Layers size={14} className="text-info-default" />
              Saved queries
              <span className="ml-auto text-xs font-normal text-surface-500 tabular-nums">{derivedDatasets.length}</span>
            </div>
            <ul className="space-y-1.5">
              {derivedDatasets.map((ds) => (
                <li
                  key={ds.id}
                  className="flex items-center gap-3 pl-3 pr-1.5 py-2 rounded-lg bg-surface-800/50 hover:bg-surface-800/70 transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-surface-100 truncate">{ds.displayName}</p>
                    <p className="text-xs text-surface-400 truncate">
                      {ds.mode === "sql" ? "SQL" : "Visual query"} &middot; {ds.sources.length} source{ds.sources.length !== 1 ? "s" : ""}
                      {ds.description && <span> &middot; {ds.description}</span>}
                    </p>
                    {ds.sql && (
                      <p className="text-xs text-surface-500 font-mono truncate mt-0.5" title={ds.sql}>
                        {ds.sql.replace(/\s+/g, " ").slice(0, 100)}
                      </p>
                    )}
                  </div>
                  {onEditDerived && (
                    <button
                      onClick={() => onEditDerived(ds.id)}
                      title="Open in the query workbench"
                      className={cn("flex items-center gap-1 h-7 px-2 text-xs font-medium text-surface-200 rounded-lg bg-surface-700/60 hover:bg-surface-700 transition-colors cursor-pointer", FOCUS_RING)}
                    >
                      <Pencil size={12} />
                      Edit
                    </button>
                  )}
                  <button
                    onClick={() => setConfirmDelete({ id: ds.id, name: ds.displayName, kind: "derived" })}
                    aria-label={`Delete ${ds.displayName}`}
                    title="Delete"
                    className={cn(ICON_BTN, "hover:text-danger-default hover:bg-surface-700/60")}
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {datasets.length > 0 && (
        <div className="px-6 py-4 border-t border-surface-800/50 flex justify-end">
          <button
            onClick={onNew}
            className={cn("flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-medium text-white bg-accent-500 hover:bg-accent-400 active:bg-accent-600 transition-colors cursor-pointer", FOCUS_RING)}
          >
            <Plus size={16} />
            New table
          </button>
        </div>
      )}
      {confirmDelete && (
        <ConfirmDialog
          title={`Delete ${confirmDelete.kind === "derived" ? "saved query" : "table"}?`}
          message={`"${confirmDelete.name}" and all its data will be permanently deleted.${usageSentence(usageOf(confirmDelete.id))}`}
          confirmLabel="Delete"
          onConfirm={() => {
            if (confirmDelete.kind === "derived") removeDerived(confirmDelete.id);
            else onDelete(confirmDelete.id);
            addToast(`Deleted ${confirmDelete.name}`, "info");
            setConfirmDelete(null);
          }}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </>
  );
}

// ─── Editor view ───

interface EditorColumn {
  id: number;
  /** Working key used to index row values while editing. */
  key: string;
  /** Set for columns that already exist in the saved table. Their key is kept
   *  on save so renaming a column's label doesn't break widgets/queries that
   *  reference the field. */
  persisted: boolean;
  descriptor: DataFieldDescriptor;
}

type CellValue = string | number | boolean | null;

function slugify(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

function coerce(raw: CellValue | undefined, type: DataFieldDescriptor["type"]): CellValue {
  if (raw == null || raw === "") return null;
  switch (type) {
    case "number":
    case "currency": {
      const n = Number(raw);
      return Number.isNaN(n) ? null : n;
    }
    case "boolean":
      return raw === true || raw === "true" || raw === "1";
    default:
      return String(raw);
  }
}

function EditorView({
  editId,
  onBack,
  onClose,
  closeGuardRef,
}: {
  editId?: string;
  onBack: () => void;
  onClose: () => void;
  closeGuardRef: React.MutableRefObject<((intent: "close" | "back") => boolean) | null>;
}) {
  const addDataset = useManualDatasetStore((s) => s.addDataset);
  const updateDataset = useManualDatasetStore((s) => s.updateDataset);
  const getDataset = useManualDatasetStore((s) => s.getDataset);
  const addToast = useToastStore((s) => s.addToast);

  const [existing] = useState(() => (editId ? getDataset(editId) : undefined));

  const [name, setName] = useState(existing?.displayName ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const nextColId = useRef(1);
  const [columns, setColumns] = useState<EditorColumn[]>(() => {
    if (existing) {
      return Object.entries(existing.fields).map(([key, desc]) => ({ id: nextColId.current++, key, persisted: true, descriptor: desc }));
    }
    return [{ id: nextColId.current++, key: "column_1", persisted: false, descriptor: { type: "string", label: "Column 1" } }];
  });
  const [rows, setRows] = useState<Record<string, CellValue>[]>(() => {
    if (existing) return [...existing.records];
    return [{}];
  });
  const [pendingExit, setPendingExit] = useState<"close" | "back" | null>(null);

  const snapshot = (n: string, d: string, c: EditorColumn[], r: Record<string, CellValue>[]) =>
    JSON.stringify({ n, d, c: c.map((col) => [col.key, col.descriptor.label, col.descriptor.type]), r });
  const [initialSnapshot] = useState(() => snapshot(name, description, columns, rows));
  const isDirty = snapshot(name, description, columns, rows) !== initialSnapshot;

  const exit = (intent: "close" | "back") => (intent === "close" ? onClose() : onBack());
  const attemptExit = (intent: "close" | "back") => {
    if (isDirty) setPendingExit(intent);
    else exit(intent);
  };

  // Let the manager's Escape/backdrop handler route through the same guard.
  useEffect(() => {
    closeGuardRef.current = (intent) => {
      if (!isDirty) return false;
      setPendingExit(intent);
      return true;
    };
    return () => { closeGuardRef.current = null; };
  });

  // Column management
  const addColumn = () => {
    const num = columns.length + 1;
    let key = `column_${num}`;
    const existingKeys = new Set(columns.map((c) => c.key));
    while (existingKeys.has(key)) key = `column_${num}_${Math.random().toString(36).slice(2, 5)}`;
    setColumns([...columns, { id: nextColId.current++, key, persisted: false, descriptor: { type: "string", label: `Column ${num}` } }]);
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

  // Values that would be dropped on save because they don't parse as the
  // column's type — surfaced before saving instead of silently nulled.
  const invalidCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const col of columns) {
      if (!isNumericType(col.descriptor.type)) continue;
      let n = 0;
      for (const row of rows) {
        const v = row[col.key];
        if (v != null && v !== "" && Number.isNaN(Number(v))) n++;
      }
      if (n > 0) counts[col.key] = n;
    }
    return counts;
  }, [columns, rows]);

  const duplicateLabels = useMemo(() => {
    const seen = new Map<string, number>();
    for (const c of columns) {
      const k = c.descriptor.label.trim().toLowerCase();
      if (k) seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    return new Set([...seen.entries()].filter(([, n]) => n > 1).map(([k]) => k));
  }, [columns]);

  const handleSave = () => {
    const keyMap = new Map<string, string>(); // working key → saved key
    // Reserve keys of existing columns first so new columns can't steal them.
    const usedKeys = new Set(columns.filter((c) => c.persisted).map((c) => c.key));
    for (const col of columns) {
      if (col.persisted) {
        keyMap.set(col.key, col.key);
        continue;
      }
      let newKey = slugify(col.descriptor.label) || col.key;
      if (usedKeys.has(newKey)) {
        let i = 2;
        while (usedKeys.has(`${newKey}_${i}`)) i++;
        newKey = `${newKey}_${i}`;
      }
      usedKeys.add(newKey);
      keyMap.set(col.key, newKey);
    }

    const fields: Record<string, DataFieldDescriptor> = {};
    for (const col of columns) {
      const label = col.descriptor.label.trim() || keyMap.get(col.key)!;
      fields[keyMap.get(col.key)!] = { ...col.descriptor, label };
    }

    const records = rows.map((row) => {
      const out: NormalizedRecord = {};
      for (const col of columns) {
        out[keyMap.get(col.key)!] = coerce(row[col.key], col.descriptor.type);
      }
      return out;
    });

    const displayName = name.trim() || "Untitled table";
    if (editId && existing) {
      updateDataset(editId, { displayName, description, fields, records });
    } else {
      addDataset({ displayName, description, fields, records });
    }
    addToast(`Saved ${displayName}`, "success");
    onBack();
  };

  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => { nameRef.current?.focus(); }, []);

  const invalidTotal = Object.values(invalidCounts).reduce((a, b) => a + b, 0);

  return (
    <>
      {/* Header */}
      <div className="flex items-center gap-2 px-6 py-4 border-b border-surface-800/50">
        <button
          onClick={() => attemptExit("back")}
          aria-label="Back to all tables"
          className={cn(ICON_BTN, "hover:text-surface-200 hover:bg-surface-800")}
        >
          <ArrowLeft size={20} />
        </button>
        <h2 className="text-lg font-semibold text-surface-50 flex-1 truncate">
          {editId ? `Edit ${existing?.displayName ?? "table"}` : "New table"}
        </h2>
        <button onClick={() => attemptExit("close")} aria-label="Close" className={cn(ICON_BTN, "hover:text-surface-200 hover:bg-surface-800")}>
          <X size={20} />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-auto px-6 py-6 space-y-6">
        {/* Name & description */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="mde-name" className="block text-xs font-medium text-surface-300 mb-1">Name</label>
            <input
              id="mde-name"
              ref={nameRef}
              type="text"
              className={INPUT_CLS}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Reading list"
            />
          </div>
          <div>
            <label htmlFor="mde-desc" className="block text-xs font-medium text-surface-300 mb-1">Description <span className="font-normal text-surface-500">(optional)</span></label>
            <input
              id="mde-desc"
              type="text"
              className={INPUT_CLS}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What's in this table"
            />
          </div>
        </div>

        {/* Column definitions */}
        <section>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-surface-200">Columns</h3>
            <button
              onClick={addColumn}
              className={cn("flex items-center gap-1 h-7 px-2 rounded-lg text-xs font-medium text-accent-400 hover:bg-accent-500/10 transition-colors cursor-pointer", FOCUS_RING)}
            >
              <Plus size={12} /> Add column
            </button>
          </div>
          <div className="space-y-1.5">
            {columns.map((col, idx) => {
              const dup = duplicateLabels.has(col.descriptor.label.trim().toLowerCase());
              const invalid = invalidCounts[col.key];
              return (
                <div key={col.id}>
                  <div className="flex items-center gap-2 bg-surface-800/30 rounded-lg px-2 py-1.5">
                    <input
                      type="text"
                      className={cn(INPUT_CLS, "flex-[3] min-w-0", dup && "border-warning-default")}
                      value={col.descriptor.label}
                      onChange={(e) => updateColumnLabel(idx, e.target.value)}
                      placeholder="Column name"
                      aria-label={`Column ${idx + 1} name`}
                    />
                    <select
                      className={cn(INPUT_CLS, "flex-1 min-w-[96px] max-w-[140px]")}
                      value={col.descriptor.type}
                      onChange={(e) => updateColumnType(idx, e.target.value as DataFieldDescriptor["type"])}
                      aria-label={`Column ${idx + 1} type`}
                    >
                      {FIELD_TYPES.map((ft) => (
                        <option key={ft.value} value={ft.value}>{ft.label}</option>
                      ))}
                    </select>
                    {col.persisted && (
                      <code className="hidden md:block text-xs text-surface-500 font-mono truncate max-w-[140px]" title="Field key used by widgets and queries — stays the same when you rename the column">
                        {col.key}
                      </code>
                    )}
                    <button
                      onClick={() => removeColumn(idx)}
                      disabled={columns.length <= 1}
                      aria-label={`Remove column ${col.descriptor.label || idx + 1}`}
                      title={columns.length <= 1 ? "A table needs at least one column" : "Remove column"}
                      className={cn(ICON_BTN, "hover:text-danger-default hover:bg-surface-800 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:text-surface-500")}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  {(dup || invalid) && (
                    <p className="flex items-center gap-1 mt-1 ml-2 text-xs text-warning-default">
                      <AlertTriangle size={12} />
                      {dup
                        ? "Another column has this name — give each column a unique name."
                        : `${invalid} value${invalid === 1 ? " isn't a number" : "s aren't numbers"} and will be cleared on save.`}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Data grid */}
        <section>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-surface-200">
              Rows <span className="font-normal text-surface-500 tabular-nums">({rows.length.toLocaleString()})</span>
            </h3>
            <button
              onClick={addRow}
              className={cn("flex items-center gap-1 h-7 px-2 rounded-lg text-xs font-medium text-accent-400 hover:bg-accent-500/10 transition-colors cursor-pointer", FOCUS_RING)}
            >
              <Plus size={12} /> Add row
            </button>
          </div>
          <div className="border border-surface-800 rounded-lg overflow-auto">
            <table className="w-full text-sm border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-surface-850">
                  <th scope="col" className="px-3 py-2 text-left text-xs font-medium text-surface-400 w-10">#</th>
                  {columns.map((col) => (
                    <th
                      scope="col"
                      key={col.id}
                      className="px-3 py-2 text-left text-xs font-medium text-surface-300 min-w-[140px]"
                    >
                      {col.descriptor.label || "Untitled"}
                      <span className="text-surface-500 font-normal ml-1">
                        ({FIELD_TYPES.find((ft) => ft.value === col.descriptor.type)?.label})
                      </span>
                    </th>
                  ))}
                  <th className="w-10"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, rowIdx) => (
                  <tr
                    key={rowIdx}
                    className="border-t border-surface-800/50 hover:bg-surface-800/30 transition-colors"
                  >
                    <td className="px-3 py-1 text-xs text-surface-500 tabular-nums">
                      {rowIdx + 1}
                    </td>
                    {columns.map((col) => (
                      <td key={col.id} className="px-1.5 py-1">
                        {col.descriptor.type === "boolean" ? (
                          <select
                            className={CELL_CLS}
                            value={String(row[col.key] ?? "")}
                            onChange={(e) => updateCell(rowIdx, col.key, e.target.value)}
                            aria-label={`${col.descriptor.label}, row ${rowIdx + 1}`}
                          >
                            <option value="">—</option>
                            <option value="true">Yes</option>
                            <option value="false">No</option>
                          </select>
                        ) : (
                          <input
                            type={isNumericType(col.descriptor.type) ? "number" : col.descriptor.type === "url" ? "url" : "text"}
                            className={cn(CELL_CLS, isNumericType(col.descriptor.type) && "tabular-nums")}
                            value={String(row[col.key] ?? "")}
                            onChange={(e) => updateCell(rowIdx, col.key, e.target.value)}
                            onKeyDown={(e) => {
                              // Enter on the last row adds a new one — quick data entry.
                              if (e.key === "Enter" && rowIdx === rows.length - 1) {
                                e.preventDefault();
                                addRow();
                              }
                            }}
                            placeholder={col.descriptor.type === "datetime" ? "YYYY-MM-DD" : "—"}
                            step={isNumericType(col.descriptor.type) ? "any" : undefined}
                            aria-label={`${col.descriptor.label}, row ${rowIdx + 1}`}
                          />
                        )}
                      </td>
                    ))}
                    <td className="px-1 py-1 text-center">
                      <button
                        onClick={() => removeRow(rowIdx)}
                        aria-label={`Delete row ${rowIdx + 1}`}
                        className={cn(ICON_BTN, "mx-auto hover:text-danger-default hover:bg-surface-800")}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={columns.length + 2} className="px-4 py-8 text-center text-surface-500 text-sm">
                      No rows yet — select Add row to start.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-surface-800/50" aria-live="polite">
        {pendingExit ? (
          <>
            <p className="text-sm text-surface-300 mr-auto">Discard unsaved changes?</p>
            <button
              onClick={() => setPendingExit(null)}
              className={cn("h-9 px-3 rounded-lg text-sm text-surface-100 bg-surface-800 hover:bg-surface-700 transition-colors cursor-pointer", FOCUS_RING)}
            >
              Keep editing
            </button>
            <button
              onClick={() => exit(pendingExit)}
              className={cn("h-9 px-3 rounded-lg text-sm font-medium text-danger-strong bg-danger-default/15 hover:bg-danger-default/25 transition-colors cursor-pointer", FOCUS_RING)}
            >
              Discard
            </button>
          </>
        ) : (
          <>
            {invalidTotal > 0 && (
              <p className="text-xs text-warning-default mr-auto">
                {invalidTotal} invalid number{invalidTotal === 1 ? "" : "s"} will be cleared.
              </p>
            )}
            <button
              onClick={() => attemptExit("back")}
              className={cn("h-9 px-3 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer", FOCUS_RING)}
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={columns.length === 0 || duplicateLabels.size > 0}
              title={duplicateLabels.size > 0 ? "Give each column a unique name first" : undefined}
              className={cn("h-9 px-4 rounded-lg text-sm font-medium bg-accent-500 text-white hover:bg-accent-400 active:bg-accent-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer", FOCUS_RING)}
            >
              {editId ? "Save changes" : "Create table"}
            </button>
          </>
        )}
      </div>
    </>
  );
}
