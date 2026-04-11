import { useState, useRef, useEffect } from "react";
import { Plus, X, Lock, LockOpen, Shield } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { usePageStore, type Page } from "@/stores/page-store.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { usePageSecurityStore } from "@/stores/page-security-store.js";
import { deletePageLockConfig } from "@/core/auth/page-lock-store.js";
import { PageUnlockModal } from "./PageUnlockModal.js";
import { PageLockSetupModal } from "./PageLockSetupModal.js";

export function PageTabs() {
  const pages = usePageStore((s) => s.pages);
  const currentPageId = usePageStore((s) => s.currentPageId);
  const setCurrentPage = usePageStore((s) => s.setCurrentPage);
  const addPage = usePageStore((s) => s.addPage);
  const removePage = usePageStore((s) => s.removePage);
  const updatePage = usePageStore((s) => s.updatePage);
  const removeWidgetsByPage = useWidgetStore((s) => s.removeWidgetsByPage);
  const widgets = useWidgetStore((s) => s.widgets);

  const isUnlocked = usePageSecurityStore((s) => s.isUnlocked);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [unlockPageId, setUnlockPageId] = useState<string | null>(null);
  const [setupPageId, setSetupPageId] = useState<string | null>(null);
  const editRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingId && editRef.current) {
      editRef.current.focus();
      editRef.current.select();
    }
  }, [editingId]);

  const startEditing = (page: Page) => {
    setEditingId(page.id);
    setEditValue(page.name);
  };

  const finishEditing = () => {
    if (editingId && editValue.trim()) {
      updatePage(editingId, { name: editValue.trim() });
    }
    setEditingId(null);
  };

  const handleAddPage = () => {
    addPage(`Page ${pages.length + 1}`);
  };

  const handleDeletePage = (id: string) => {
    const pageWidgets = widgets.filter((w) => w.pageId === id);
    if (pageWidgets.length > 0) {
      setConfirmDeleteId(id);
    } else {
      removePage(id);
    }
  };

  const confirmDelete = () => {
    if (confirmDeleteId) {
      removeWidgetsByPage(confirmDeleteId);
      deletePageLockConfig(confirmDeleteId).catch(() => {});
      removePage(confirmDeleteId);
      setConfirmDeleteId(null);
    }
  };

  const handlePageClick = (page: Page) => {
    if (page.lockType && !isUnlocked(page.id)) {
      setUnlockPageId(page.id);
    } else {
      setCurrentPage(page.id);
    }
  };

  const widgetCountForPage = (pageId: string) =>
    widgets.filter((w) => w.pageId === pageId).length;

  // Don't render if only one page
  if (pages.length <= 1) {
    return (
      <div
        style={{ fontSize: "16px" }}
        className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40"
      >
        <button
          onClick={handleAddPage}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs text-surface-500 hover:text-surface-300 bg-surface-900/60 backdrop-blur-md border border-surface-800/50 transition-colors cursor-pointer"
          aria-label="Add new page"
        >
          <Plus size={12} />
          <span>Add page</span>
        </button>
      </div>
    );
  }

  return (
    <>
      <div
        style={{ fontSize: "16px" }}
        className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40"
      >
        <div className="flex items-center gap-0.5 bg-surface-900/80 backdrop-blur-md border border-surface-800/50 rounded-full px-1.5 py-1 shadow-xl">
          <div className="flex items-center gap-0.5 overflow-x-auto max-w-[70vw] cal-no-scrollbar pt-2 pb-0.5 -mt-1">
            {pages.map((page) => {
              const isActive = page.id === currentPageId;
              const isEditing = editingId === page.id;

              return (
                <div key={page.id} className="relative group/tab flex items-center shrink-0 mr-1">
                  <div
                    onClick={() => !isEditing && handlePageClick(page)}
                    onDoubleClick={() => startEditing(page)}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm transition-all duration-200 cursor-pointer select-none",
                      isActive
                        ? "bg-surface-700/80 text-surface-100 shadow-sm"
                        : "text-surface-400 hover:text-surface-200 hover:bg-surface-800/50",
                    )}
                    role="tab"
                    aria-selected={isActive}
                  >
                    {page.lockType && (
                      isUnlocked(page.id)
                        ? <LockOpen size={10} className="text-green-400/70 shrink-0" />
                        : <Lock size={10} className="text-surface-500 shrink-0" />
                    )}
                    {isEditing ? (
                      <input
                        ref={editRef}
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={finishEditing}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") finishEditing();
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        className="bg-transparent border-none outline-none text-sm text-surface-100 w-20 min-w-0"
                        maxLength={24}
                      />
                    ) : (
                      <span className="truncate max-w-[120px]">{page.name}</span>
                    )}
                  </div>

                  {/* Lock settings button */}
                  {!isEditing && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setSetupPageId(page.id);
                      }}
                      className={cn(
                        "absolute -top-1 -left-1 w-4 h-4 rounded-full flex items-center justify-center",
                        "bg-surface-800 border border-surface-700/50 text-surface-500 hover:text-accent-400 hover:border-accent-500/50",
                        "opacity-0 group-hover/tab:opacity-100 transition-opacity duration-200 cursor-pointer",
                      )}
                      aria-label={`Lock settings for ${page.name}`}
                    >
                      <Shield size={8} />
                    </button>
                  )}

                  {pages.length > 1 && !isEditing && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeletePage(page.id);
                      }}
                      className={cn(
                        "absolute -top-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center",
                        "bg-surface-800 border border-surface-700/50 text-surface-500 hover:text-red-400 hover:border-red-500/50",
                        "opacity-0 group-hover/tab:opacity-100 transition-opacity duration-200 cursor-pointer",
                      )}
                      aria-label={`Delete ${page.name} page`}
                    >
                      <X size={8} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <button
            onClick={handleAddPage}
            className="flex items-center justify-center w-7 h-7 rounded-full text-surface-500 hover:text-surface-200 hover:bg-surface-800/50 transition-colors cursor-pointer shrink-0"
            aria-label="Add new page"
          >
            <Plus size={14} />
          </button>
        </div>
      </div>

      {/* Unlock modal */}
      {unlockPageId && (() => {
        const page = pages.find((p) => p.id === unlockPageId);
        return page?.lockType ? (
          <PageUnlockModal
            pageId={page.id}
            pageName={page.name}
            lockType={page.lockType}
            onClose={() => setUnlockPageId(null)}
            onUnlocked={() => setUnlockPageId(null)}
          />
        ) : null;
      })()}

      {/* Lock setup modal */}
      {setupPageId && (() => {
        const page = pages.find((p) => p.id === setupPageId);
        return page ? (
          <PageLockSetupModal
            pageId={page.id}
            pageName={page.name}
            onClose={() => setSetupPageId(null)}
          />
        ) : null;
      })()}

      {/* Delete confirmation modal */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center" style={{ fontSize: "16px" }}>
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setConfirmDeleteId(null)} />
          <div className="relative bg-surface-900 border border-surface-700/50 rounded-2xl shadow-2xl p-6 max-w-sm w-full mx-4">
            <h3 className="text-base font-medium text-surface-100 mb-2">Delete page?</h3>
            <p className="text-sm text-surface-400 mb-4">
              This will permanently delete{" "}
              <span className="text-surface-200 font-medium">
                {pages.find((p) => p.id === confirmDeleteId)?.name}
              </span>{" "}
              and its {widgetCountForPage(confirmDeleteId)} widget{widgetCountForPage(confirmDeleteId) !== 1 ? "s" : ""}.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmDeleteId(null)}
                className="px-4 py-2 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                className="px-4 py-2 rounded-lg text-sm bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
