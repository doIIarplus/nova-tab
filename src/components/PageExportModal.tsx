import { useState } from "react";
import { Download, FileText, Database, StickyNote } from "lucide-react";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { useManualDatasetStore } from "@/stores/manual-dataset-store.js";
import { useDerivedDatasetStore } from "@/stores/derived-dataset-store.js";
import { exportPage, downloadExport } from "@/core/export-import/export-page.js";
import { useToastStore } from "@/stores/toast-store.js";

interface PageExportModalProps {
  pageId: string;
  pageName: string;
  onClose: () => void;
}

export function PageExportModal({ pageId, pageName, onClose }: PageExportModalProps) {
  const widgets = useWidgetStore((s) => s.widgets).filter((w) => w.pageId === pageId);
  const manualDatasets = useManualDatasetStore((s) => s.datasets);
  const derivedDatasets = useDerivedDatasetStore((s) => s.datasets);
  const addToast = useToastStore((s) => s.addToast);

  const hasNotes = widgets.some(
    (w) => w.displayTypeId === "notes" || w.displayTypeId === "card-benefits",
  );
  const [includeNotes, setIncludeNotes] = useState(true);
  const [exporting, setExporting] = useState(false);

  // Count referenced datasets
  const referencedManualIds = new Set<string>();
  const referencedDerivedIds = new Set<string>();
  for (const w of widgets) {
    for (const ds of w.dataSources) {
      if (ds.connectorInstanceId.startsWith("manual-")) referencedManualIds.add(ds.connectorInstanceId);
      else if (ds.connectorInstanceId.startsWith("derived-")) referencedDerivedIds.add(ds.connectorInstanceId);
    }
  }
  const manualCount = manualDatasets.filter((d) => referencedManualIds.has(d.id)).length;
  const derivedCount = derivedDatasets.filter((d) => referencedDerivedIds.has(d.id)).length;

  const handleExport = async () => {
    setExporting(true);
    try {
      const data = await exportPage(pageId, { includeNotes: hasNotes && includeNotes });
      downloadExport(data, pageName);
      addToast("Page exported", "success");
      onClose();
    } catch {
      addToast("Failed to export page", "error");
    } finally {
      setExporting(false);
    }
  };

  return (
    <DialogOverlay onClose={onClose} label="Export page" className="fixed inset-0 z-[100] flex items-center justify-center" style={{ fontSize: "16px" }}>
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface-900 border border-surface-700/50 rounded-2xl shadow-2xl p-6 max-w-sm w-full mx-4">
        <h3 className="text-base font-medium text-surface-100 mb-4 flex items-center gap-2">
          <Download size={16} className="text-accent-400" />
          Export "{pageName}"
        </h3>

        <div className="space-y-2 mb-4">
          <div className="flex items-center gap-2 text-sm text-surface-300">
            <FileText size={14} className="text-surface-500" />
            <span>{widgets.length} widget{widgets.length !== 1 ? "s" : ""}</span>
          </div>
          {manualCount > 0 && (
            <div className="flex items-center gap-2 text-sm text-surface-300">
              <Database size={14} className="text-surface-500" />
              <span>{manualCount} manual dataset{manualCount !== 1 ? "s" : ""} (data included)</span>
            </div>
          )}
          {derivedCount > 0 && (
            <div className="flex items-center gap-2 text-sm text-surface-300">
              <Database size={14} className="text-surface-500" />
              <span>{derivedCount} derived dataset{derivedCount !== 1 ? "s" : ""} (queries only)</span>
            </div>
          )}
        </div>

        {hasNotes && (
          <label className="flex items-center gap-2 text-sm text-surface-300 mb-4 cursor-pointer">
            <input
              type="checkbox"
              checked={includeNotes}
              onChange={(e) => setIncludeNotes(e.target.checked)}
              className="rounded border-surface-600 bg-surface-800 text-accent-500"
            />
            <StickyNote size={14} className="text-surface-500" />
            <span>Include notes content</span>
          </label>
        )}

        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handleExport}
            disabled={exporting}
            className="px-4 py-2 rounded-lg text-sm bg-accent-500/20 text-accent-400 hover:bg-accent-500/30 transition-colors cursor-pointer disabled:opacity-50"
          >
            {exporting ? "Exporting..." : "Export"}
          </button>
        </div>
      </div>
    </DialogOverlay>
  );
}
