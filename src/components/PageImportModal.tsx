import { useState, useRef } from "react";
import { Upload, CheckCircle2, AlertTriangle, Database, StickyNote, HelpCircle, X } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import { buttonClass, iconButtonClass } from "@/components/ui/button-styles.js";
import { usePageStore } from "@/stores/page-store.js";
import { useToastStore } from "@/stores/toast-store.js";
import {
  validateExportFile,
  analyzeImport,
  executeImport,
  type ImportAnalysis,
} from "@/core/export-import/import-page.js";
import type { NovaTabExport } from "@/core/export-import/schema.js";

interface PageImportModalProps {
  onClose: () => void;
}

const MAX_BYTES = 10 * 1024 * 1024;

export function PageImportModal({ onClose }: PageImportModalProps) {
  const addToast = useToastStore((s) => s.addToast);
  const setCurrentPage = usePageStore((s) => s.setCurrentPage);
  const pages = usePageStore((s) => s.pages);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [importData, setImportData] = useState<NovaTabExport | null>(null);
  const [analysis, setAnalysis] = useState<ImportAnalysis | null>(null);
  const [pageName, setPageName] = useState("");
  const [importing, setImporting] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const nameTaken = pages.some(
    (p) => p.name.trim().toLowerCase() === pageName.trim().toLowerCase(),
  );

  const loadFile = async (file: File) => {
    setFileError(null);
    if (file.size > MAX_BYTES) {
      setFileError("That file is larger than 10 MB — choose a Nova Tab page export.");
      return;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      setFileError("That file isn't valid JSON. Choose a .json file exported from Nova Tab.");
      return;
    }
    try {
      const result = validateExportFile(raw);
      if ("error" in result) {
        setFileError(result.error);
        return;
      }
      const a = analyzeImport(result);
      setImportData(result);
      setAnalysis(a);
      setPageName(a.page.nameConflict ? `${a.page.name} (imported)` : a.page.name);
    } catch {
      setFileError("Couldn't read that export — it may be from an incompatible version.");
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset so the same file can be re-selected after fixing it
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (file) await loadFile(file);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await loadFile(file);
  };

  const handleImport = async () => {
    if (!importData || !pageName.trim()) return;
    setImporting(true);
    try {
      const newPageId = await executeImport(importData, pageName.trim());
      setCurrentPage(newPageId);
      addToast(`Imported “${pageName.trim()}”`, "success");
      onClose();
    } catch (e) {
      addToast(
        `Couldn't import this page${e instanceof Error && e.message ? ` — ${e.message}` : ""}. Try again.`,
        "error",
      );
    } finally {
      setImporting(false);
    }
  };

  const totalWidgets = analysis
    ? analysis.readyWidgets.length + analysis.needsConfigWidgets.length + analysis.unknownTypeWidgets.length
    : 0;

  return (
    <DialogOverlay onClose={onClose} label="Import page" className="fixed inset-0 z-[100] flex items-center justify-center" style={{ fontSize: "16px" }}>
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface-900 ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60 p-6 max-w-md w-full mx-4 max-h-[85vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-surface-50">Import page</h3>
            <p className="text-sm text-surface-400 mt-2">
              {analysis
                ? "Review what's in the file, then import it as a new page."
                : "Add a page from a .json file exported from Nova Tab."}
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className={iconButtonClass("-mr-2 -mt-1 shrink-0")}>
            <X size={20} />
          </button>
        </div>

        {!analysis ? (
          /* File selection state */
          <div className="mt-6">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileSelect}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              className={cn(
                "w-full py-8 rounded-xl border-2 border-dashed transition-colors cursor-pointer flex flex-col items-center gap-2",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                dragOver
                  ? "border-accent-500 bg-accent-500/10 text-surface-100"
                  : "border-surface-700 hover:border-accent-500/50 text-surface-300 hover:text-surface-100",
              )}
            >
              <Upload size={20} aria-hidden />
              <span className="text-sm font-medium">Choose a file</span>
              <span className="text-xs text-surface-400">or drop it here</span>
            </button>
            {fileError && (
              <p role="alert" className="mt-3 flex items-start gap-1.5 text-sm text-danger-default">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
                <span>{fileError}</span>
              </p>
            )}
            <div className="mt-6 flex justify-end">
              <button onClick={onClose} className={buttonClass("ghost")}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          /* Import preview state */
          <>
            {/* Page name */}
            <div className="mt-6">
              <label htmlFor="import-page-name" className="block text-xs font-medium text-surface-300 mb-1">
                Page name
              </label>
              <input
                id="import-page-name"
                value={pageName}
                onChange={(e) => setPageName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && pageName.trim() && !importing) handleImport();
                }}
                className="w-full h-9 px-3 rounded-md bg-surface-900 border border-surface-700 text-sm text-surface-100 outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30 transition-colors"
                maxLength={24}
              />
              {nameTaken && (
                <p className="text-xs text-warning-default mt-1">
                  You already have a page with this name — it will still import as a separate page.
                </p>
              )}
            </div>

            {/* Widget breakdown */}
            <div className="mt-4 space-y-2">
              <p className="text-sm font-semibold text-surface-200">
                <span className="tabular-nums">{totalWidgets}</span> widget{totalWidgets !== 1 ? "s" : ""}
              </p>

              {analysis.readyWidgets.length > 0 && (
                <div className="flex items-start gap-2 text-sm">
                  <CheckCircle2 size={16} className="text-success-default mt-0.5 shrink-0" aria-hidden />
                  <span className="text-surface-200">
                    <span className="tabular-nums">{analysis.readyWidgets.length}</span> ready to use
                    <span className="text-surface-400 ml-1">
                      ({analysis.readyWidgets.map((w) => w.title).join(", ")})
                    </span>
                  </span>
                </div>
              )}

              {analysis.needsConfigWidgets.length > 0 && (
                <div className="flex items-start gap-2 text-sm">
                  <AlertTriangle size={16} className="text-warning-default mt-0.5 shrink-0" aria-hidden />
                  <div className="text-surface-200">
                    <span>
                      <span className="tabular-nums">{analysis.needsConfigWidgets.length}</span> need a data source
                    </span>
                    <ul className="mt-1 space-y-0.5">
                      {analysis.needsConfigWidgets.map(({ widget, missing }) => (
                        <li key={widget._origId} className="text-surface-400 text-xs">
                          {widget.title}
                          {missing.map((m) => (
                            <span key={m.connectorInstanceId} className="ml-1 text-warning-default">
                              ({m.connectorTypeId ?? "unknown connector"})
                            </span>
                          ))}
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs text-surface-400 mt-1">
                      They'll show an empty state until you connect a matching source in each widget's settings.
                    </p>
                  </div>
                </div>
              )}

              {analysis.unknownTypeWidgets.length > 0 && (
                <div className="flex items-start gap-2 text-sm">
                  <HelpCircle size={16} className="text-surface-400 mt-0.5 shrink-0" aria-hidden />
                  <span className="text-surface-300">
                    <span className="tabular-nums">{analysis.unknownTypeWidgets.length}</span> unknown widget type{analysis.unknownTypeWidgets.length !== 1 ? "s" : ""} (may not display)
                  </span>
                </div>
              )}
            </div>

            {/* Datasets */}
            {(analysis.manualDatasetCount > 0 || analysis.derivedDatasetCount > 0) && (
              <div className="mt-4 space-y-1">
                <p className="text-sm font-semibold text-surface-200">Datasets</p>
                {analysis.manualDatasetCount > 0 && (
                  <div className="flex items-center gap-2 text-sm text-surface-200">
                    <Database size={16} className="text-surface-400" aria-hidden />
                    <span className="tabular-nums">
                      {analysis.manualDatasetCount} manual ({analysis.manualRowCount.toLocaleString()} row{analysis.manualRowCount !== 1 ? "s" : ""})
                    </span>
                  </div>
                )}
                {analysis.derivedDatasetCount > 0 && (
                  <div className="flex items-center gap-2 text-sm text-surface-200">
                    <Database size={16} className="text-surface-400" aria-hidden />
                    <span className="tabular-nums">{analysis.derivedDatasetCount} derived</span>
                    {analysis.unresolvedDerivedSources.length > 0 && (
                      <span className="text-xs text-warning-default tabular-nums">
                        ({analysis.unresolvedDerivedSources.length} unresolved source{analysis.unresolvedDerivedSources.length !== 1 ? "s" : ""})
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Interactive state */}
            {analysis.hasInteractiveState && (
              <div className="mt-4 flex items-center gap-2 text-sm text-surface-200">
                <StickyNote size={16} className="text-surface-400" aria-hidden />
                <span>Includes saved notes content</span>
              </div>
            )}

            {/* Actions */}
            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => { setImportData(null); setAnalysis(null); setFileError(null); }}
                className={buttonClass("ghost")}
              >
                Choose another file
              </button>
              <button
                onClick={handleImport}
                disabled={importing || !pageName.trim()}
                className={buttonClass("primary", "md", "min-w-[96px]")}
              >
                {importing ? "Importing…" : "Import"}
              </button>
            </div>
          </>
        )}
      </div>
    </DialogOverlay>
  );
}
