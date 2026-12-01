import { useState } from "react";
import { Download, FileText, Database, StickyNote, X } from "lucide-react";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import { buttonClass, iconButtonClass } from "@/components/ui/button-styles.js";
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
  const allWidgets = useWidgetStore((s) => s.widgets);
  const widgets = allWidgets.filter((w) => w.pageId === pageId);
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
      addToast(`Exported “${pageName}”`, "success");
      onClose();
    } catch (e) {
      addToast(
        `Couldn't export this page${e instanceof Error && e.message ? ` — ${e.message}` : ""}. Try again.`,
        "error",
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <DialogOverlay onClose={onClose} label={`Export ${pageName}`} className="fixed inset-0 z-[100] flex items-center justify-center" style={{ fontSize: "16px" }}>
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface-900 ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60 p-6 max-w-sm w-full mx-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-surface-50 truncate">Export “{pageName}”</h3>
            <p className="text-sm text-surface-400 mt-2">
              Saves a file you can import on another device or keep as a backup.
              Connectors aren't included — reconnect data sources after importing.
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className={iconButtonClass("-mr-2 -mt-1 shrink-0")}>
            <X size={20} />
          </button>
        </div>

        <ul className="mt-6 space-y-2">
          <li className="flex items-center gap-2 text-sm text-surface-200">
            <FileText size={16} className="text-surface-400" aria-hidden />
            <span><span className="tabular-nums">{widgets.length}</span> widget{widgets.length !== 1 ? "s" : ""}</span>
          </li>
          {manualCount > 0 && (
            <li className="flex items-center gap-2 text-sm text-surface-200">
              <Database size={16} className="text-surface-400" aria-hidden />
              <span><span className="tabular-nums">{manualCount}</span> manual dataset{manualCount !== 1 ? "s" : ""} (data included)</span>
            </li>
          )}
          {derivedCount > 0 && (
            <li className="flex items-center gap-2 text-sm text-surface-200">
              <Database size={16} className="text-surface-400" aria-hidden />
              <span><span className="tabular-nums">{derivedCount}</span> derived dataset{derivedCount !== 1 ? "s" : ""} (queries only)</span>
            </li>
          )}
        </ul>

        {hasNotes && (
          <label className="mt-4 flex items-center gap-2 text-sm text-surface-200 cursor-pointer">
            <input
              type="checkbox"
              checked={includeNotes}
              onChange={(e) => setIncludeNotes(e.target.checked)}
              className="rounded-md accent-accent-500"
            />
            <StickyNote size={16} className="text-surface-400" aria-hidden />
            <span>Include notes and benefit tracking</span>
          </label>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <button onClick={onClose} className={buttonClass("ghost")}>
            Cancel
          </button>
          <button onClick={handleExport} disabled={exporting} className={buttonClass("primary", "md", "min-w-[96px]")}>
            <Download size={16} aria-hidden />
            {exporting ? "Exporting…" : "Export"}
          </button>
        </div>
      </div>
    </DialogOverlay>
  );
}
