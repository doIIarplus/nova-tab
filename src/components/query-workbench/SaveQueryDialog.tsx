import { useState } from "react";
import { Save, X, LayoutGrid, Layers } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { usePageStore } from "@/stores/page-store.js";
import { useDerivedDatasetStore } from "@/stores/derived-dataset-store.js";
import type { DataTable } from "@/core/types/common.js";
import type { TransformPipeline } from "@/core/types/transform.js";
import type { SelectedSource } from "./DatasetSelector.js";

type SaveMode = "widget" | "derived";

interface SaveQueryDialogProps {
  onClose: () => void;
  sources: SelectedSource[];
  pipeline: TransformPipeline;
  sql?: string;
  mode: "visual" | "sql";
  result: DataTable | null;
}

const DISPLAY_TYPES = [
  { id: "table", label: "Table" },
  { id: "bar-chart", label: "Bar Chart" },
  { id: "line-chart", label: "Line Chart" },
  { id: "pie-chart", label: "Pie Chart" },
  { id: "number-card", label: "Number Card" },
  { id: "list", label: "List" },
  { id: "heatmap", label: "Heatmap" },
  { id: "timeline", label: "Timeline" },
];

export function SaveQueryDialog({ onClose, sources, pipeline, sql, mode, result }: SaveQueryDialogProps) {
  const [saveMode, setSaveMode] = useState<SaveMode>("widget");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [displayType, setDisplayType] = useState("table");
  const pages = usePageStore((s) => s.pages);
  const currentPageId = usePageStore((s) => s.currentPageId);
  const [pageId, setPageId] = useState(currentPageId);
  const addWidget = useWidgetStore((s) => s.addWidget);
  const addDataset = useDerivedDatasetStore((s) => s.addDataset);

  const handleSave = () => {
    if (!name.trim()) return;

    if (saveMode === "widget") {
      const primarySource = sources[0];
      addWidget({
        instanceId: `wb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pageId,
        title: name,
        displayTypeId: displayType,
        layout: { x: 0, y: 0, w: 5, h: 3, minW: 2, minH: 2 },
        dataSources: primarySource
          ? [{ connectorInstanceId: primarySource.id, alias: primarySource.alias }]
          : [],
        pipeline: mode === "visual" ? pipeline : { steps: [] },
        displayOptions: {},
        hasInteractiveState: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    } else {
      addDataset({
        displayName: name,
        description: description || undefined,
        mode: mode === "sql" ? "sql" : "pipeline",
        sources: sources.map((s) => ({ connectorInstanceId: s.id, alias: s.alias })),
        pipeline: mode === "visual" ? pipeline : undefined,
        sql: mode === "sql" ? sql : undefined,
        outputSchema: result?.fields,
      });
    }
    onClose();
  };

  return (
    <DialogOverlay onClose={onClose} label="Save query" className="fixed inset-0 z-[300] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-surface-900 border border-surface-700/50 rounded-2xl shadow-2xl w-[400px] p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Save size={16} className="text-accent-400" />
            <h3 className="text-sm font-medium text-surface-200">Save Query</h3>
          </div>
          <button onClick={onClose} className="text-surface-500 hover:text-surface-300 cursor-pointer">
            <X size={16} />
          </button>
        </div>

        {/* Save mode toggle */}
        <div className="flex gap-1 mb-4 p-0.5 bg-surface-800 rounded-lg">
          <button
            onClick={() => setSaveMode("widget")}
            className={cn(
              "flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition-colors cursor-pointer",
              saveMode === "widget"
                ? "bg-surface-700 text-surface-100"
                : "text-surface-400 hover:text-surface-200",
            )}
          >
            <LayoutGrid size={12} />
            As Widget
          </button>
          <button
            onClick={() => setSaveMode("derived")}
            className={cn(
              "flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition-colors cursor-pointer",
              saveMode === "derived"
                ? "bg-surface-700 text-surface-100"
                : "text-surface-400 hover:text-surface-200",
            )}
          >
            <Layers size={12} />
            As Dataset
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-[10px] text-surface-500 mb-1 block">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={saveMode === "widget" ? "Widget title" : "Dataset name"}
              autoFocus
              className="w-full bg-surface-800 border border-surface-700/50 rounded-lg px-3 py-2 text-sm text-surface-200 placeholder:text-surface-600 focus:outline-none focus:ring-1 focus:ring-accent-500/50"
            />
          </div>

          {saveMode === "derived" && (
            <div>
              <label className="text-[10px] text-surface-500 mb-1 block">Description (optional)</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What this dataset contains"
                className="w-full bg-surface-800 border border-surface-700/50 rounded-lg px-3 py-2 text-sm text-surface-200 placeholder:text-surface-600 focus:outline-none focus:ring-1 focus:ring-accent-500/50"
              />
            </div>
          )}

          {saveMode === "widget" && (
            <>
              <div>
                <label className="text-[10px] text-surface-500 mb-1 block">Display Type</label>
                <select
                  value={displayType}
                  onChange={(e) => setDisplayType(e.target.value)}
                  className="w-full bg-surface-800 border border-surface-700/50 rounded-lg px-3 py-2 text-sm text-surface-200 focus:outline-none focus:ring-1 focus:ring-accent-500/50"
                >
                  {DISPLAY_TYPES.map((dt) => (
                    <option key={dt.id} value={dt.id}>{dt.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] text-surface-500 mb-1 block">Page</label>
                <select
                  value={pageId}
                  onChange={(e) => setPageId(e.target.value)}
                  className="w-full bg-surface-800 border border-surface-700/50 rounded-lg px-3 py-2 text-sm text-surface-200 focus:outline-none focus:ring-1 focus:ring-accent-500/50"
                >
                  {pages.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 mt-5">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs text-surface-400 hover:text-surface-200 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!name.trim()}
            className="px-4 py-2 text-xs bg-accent-500 hover:bg-accent-400 text-white rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default"
          >
            {saveMode === "widget" ? "Add to Dashboard" : "Create Dataset"}
          </button>
        </div>
      </div>
    </DialogOverlay>
  );
}
