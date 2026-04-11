import { useState, useRef } from "react";
import { Upload, CheckCircle2, AlertTriangle, Database, StickyNote, HelpCircle } from "lucide-react";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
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

export function PageImportModal({ onClose }: PageImportModalProps) {
  const addToast = useToastStore((s) => s.addToast);
  const setCurrentPage = usePageStore((s) => s.setCurrentPage);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [importData, setImportData] = useState<NovaTabExport | null>(null);
  const [analysis, setAnalysis] = useState<ImportAnalysis | null>(null);
  const [pageName, setPageName] = useState("");
  const [importing, setImporting] = useState(false);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      addToast("File too large (max 10 MB)", "error");
      return;
    }

    try {
      const text = await file.text();
      const raw = JSON.parse(text);
      const result = validateExportFile(raw);

      if ("error" in result) {
        addToast(result.error, "error");
        return;
      }

      const a = analyzeImport(result);
      setImportData(result);
      setAnalysis(a);
      setPageName(a.page.nameConflict ? `${a.page.name} (imported)` : a.page.name);
    } catch {
      addToast("Failed to read file", "error");
    }

    // Reset input so the same file can be re-selected
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleImport = async () => {
    if (!importData || !pageName.trim()) return;
    setImporting(true);
    try {
      const newPageId = await executeImport(importData, pageName.trim());
      setCurrentPage(newPageId);
      addToast("Page imported successfully", "success");
      onClose();
    } catch {
      addToast("Failed to import page", "error");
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
      <div className="relative bg-surface-900 border border-surface-700/50 rounded-2xl shadow-2xl p-6 max-w-md w-full mx-4">
        <h3 className="text-base font-medium text-surface-100 mb-4 flex items-center gap-2">
          <Upload size={16} className="text-accent-400" />
          Import Page
        </h3>

        {!analysis ? (
          /* File selection state */
          <div className="mb-4">
            <p className="text-sm text-surface-400 mb-3">
              Select a <span className="text-surface-300">.nova-tab.json</span> file to import a page and its widgets.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              onChange={handleFileSelect}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-8 rounded-xl border-2 border-dashed border-surface-700 hover:border-accent-500/50 text-surface-400 hover:text-surface-300 transition-colors cursor-pointer flex flex-col items-center gap-2"
            >
              <Upload size={24} />
              <span className="text-sm">Choose file</span>
            </button>
          </div>
        ) : (
          /* Import preview state */
          <>
            {/* Page name */}
            <div className="mb-4">
              <label className="block text-xs text-surface-500 mb-1">Page name</label>
              <input
                value={pageName}
                onChange={(e) => setPageName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-surface-800 border border-surface-700 text-sm text-surface-200 outline-none focus:border-accent-500 transition-colors"
                maxLength={24}
              />
              {analysis.page.nameConflict && (
                <p className="text-xs text-amber-400 mt-1">A page with this name already exists</p>
              )}
            </div>

            {/* Widget breakdown */}
            <div className="mb-4 space-y-2">
              <p className="text-xs text-surface-500 uppercase tracking-wide">
                {totalWidgets} Widget{totalWidgets !== 1 ? "s" : ""}
              </p>

              {analysis.readyWidgets.length > 0 && (
                <div className="flex items-start gap-2 text-sm">
                  <CheckCircle2 size={14} className="text-green-400 mt-0.5 shrink-0" />
                  <span className="text-surface-300">
                    {analysis.readyWidgets.length} ready to use
                    <span className="text-surface-500 ml-1">
                      ({analysis.readyWidgets.map((w) => w.title).join(", ")})
                    </span>
                  </span>
                </div>
              )}

              {analysis.needsConfigWidgets.length > 0 && (
                <div className="flex items-start gap-2 text-sm">
                  <AlertTriangle size={14} className="text-amber-400 mt-0.5 shrink-0" />
                  <div className="text-surface-300">
                    <span>{analysis.needsConfigWidgets.length} need data source configuration</span>
                    <ul className="mt-1 space-y-0.5">
                      {analysis.needsConfigWidgets.map(({ widget, missing }) => (
                        <li key={widget._origId} className="text-surface-500 text-xs">
                          {widget.title}
                          {missing.map((m) => (
                            <span key={m.connectorInstanceId} className="ml-1 text-amber-400/60">
                              ({m.connectorTypeId ?? "unknown connector"})
                            </span>
                          ))}
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs text-surface-500 mt-1">
                      These widgets will show "No data" until you configure their data sources.
                    </p>
                  </div>
                </div>
              )}

              {analysis.unknownTypeWidgets.length > 0 && (
                <div className="flex items-start gap-2 text-sm">
                  <HelpCircle size={14} className="text-surface-500 mt-0.5 shrink-0" />
                  <span className="text-surface-400">
                    {analysis.unknownTypeWidgets.length} unknown widget type{analysis.unknownTypeWidgets.length !== 1 ? "s" : ""} (may not render)
                  </span>
                </div>
              )}
            </div>

            {/* Datasets */}
            {(analysis.manualDatasetCount > 0 || analysis.derivedDatasetCount > 0) && (
              <div className="mb-4 space-y-1">
                <p className="text-xs text-surface-500 uppercase tracking-wide">Datasets</p>
                {analysis.manualDatasetCount > 0 && (
                  <div className="flex items-center gap-2 text-sm text-surface-300">
                    <Database size={14} className="text-surface-500" />
                    <span>
                      {analysis.manualDatasetCount} manual ({analysis.manualRowCount.toLocaleString()} row{analysis.manualRowCount !== 1 ? "s" : ""})
                    </span>
                  </div>
                )}
                {analysis.derivedDatasetCount > 0 && (
                  <div className="flex items-center gap-2 text-sm text-surface-300">
                    <Database size={14} className="text-surface-500" />
                    <span>{analysis.derivedDatasetCount} derived</span>
                    {analysis.unresolvedDerivedSources.length > 0 && (
                      <span className="text-xs text-amber-400">
                        ({analysis.unresolvedDerivedSources.length} unresolved source{analysis.unresolvedDerivedSources.length !== 1 ? "s" : ""})
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Interactive state */}
            {analysis.hasInteractiveState && (
              <div className="flex items-center gap-2 text-sm text-surface-300 mb-4">
                <StickyNote size={14} className="text-surface-500" />
                <span>Includes saved notes content</span>
              </div>
            )}

            {/* Actions */}
            <div className="flex justify-end gap-2">
              <button
                onClick={() => { setImportData(null); setAnalysis(null); }}
                className="px-4 py-2 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer"
              >
                Back
              </button>
              <button
                onClick={handleImport}
                disabled={importing || !pageName.trim()}
                className="px-4 py-2 rounded-lg text-sm bg-accent-500/20 text-accent-400 hover:bg-accent-500/30 transition-colors cursor-pointer disabled:opacity-50"
              >
                {importing ? "Importing..." : "Import"}
              </button>
            </div>
          </>
        )}

        {!analysis && (
          <div className="flex justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </DialogOverlay>
  );
}
