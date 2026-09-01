import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Plus, Lock, LockOpen, Upload, MoreHorizontal, Shield, Download, Copy, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import { usePageStore, type Page } from "@/stores/page-store.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { usePageSecurityStore } from "@/stores/page-security-store.js";
import { deletePageLockConfig } from "@/core/auth/page-lock-store.js";
import { useToastStore } from "@/stores/toast-store.js";
import type { WidgetConfig } from "@/core/types/widget.js";
import { PageUnlockModal } from "./PageUnlockModal.js";
import { PageLockSetupModal } from "./PageLockSetupModal.js";
import { PageExportModal } from "./PageExportModal.js";
import { PageImportModal } from "./PageImportModal.js";
import { PageTemplatePicker } from "./PageTemplatePicker.js";

export function PageTabs() {
  const pages = usePageStore((s) => s.pages);
  const currentPageId = usePageStore((s) => s.currentPageId);
  const setCurrentPage = usePageStore((s) => s.setCurrentPage);
  const addPage = usePageStore((s) => s.addPage);
  const removePage = usePageStore((s) => s.removePage);
  const updatePage = usePageStore((s) => s.updatePage);
  const reorderPages = usePageStore((s) => s.reorderPages);
  const removeWidgetsByPage = useWidgetStore((s) => s.removeWidgetsByPage);
  const addWidget = useWidgetStore((s) => s.addWidget);
  const widgets = useWidgetStore((s) => s.widgets);

  const isUnlocked = usePageSecurityStore((s) => s.isUnlocked);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [unlockPageId, setUnlockPageId] = useState<string | null>(null);
  const [setupPageId, setSetupPageId] = useState<string | null>(null);
  const [exportPageId, setExportPageId] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [menuPageId, setMenuPageId] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const editRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const addToast = useToastStore((s) => s.addToast);

  const openMenu = useCallback((pageId: string, triggerEl: HTMLElement) => {
    const rect = triggerEl.getBoundingClientRect();
    setMenuPos({ x: rect.left + rect.width / 2, y: rect.top });
    setMenuPageId(pageId);
  }, []);

  useEffect(() => {
    if (editingId && editRef.current) {
      editRef.current.focus();
      editRef.current.select();
    }
  }, [editingId]);

  // Close tab menu on outside click
  useEffect(() => {
    if (!menuPageId) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuPageId(null);
        setMenuPos(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [menuPageId]);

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
    setShowTemplatePicker(true);
  };

  const handleDeletePage = (id: string) => {
    setMenuPageId(null);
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

  const handleExportPage = (page: Page) => {
    setMenuPageId(null);
    if (page.lockType && !isUnlocked(page.id)) {
      setUnlockPageId(page.id);
      return;
    }
    setExportPageId(page.id);
  };

  const handleClonePage = (page: Page) => {
    setMenuPageId(null);
    const newPageId = addPage(`${page.name} (copy)`);
    const pageWidgets = widgets.filter((w) => w.pageId === page.id);
    const now = Date.now();
    for (let i = 0; i < pageWidgets.length; i++) {
      const w = pageWidgets[i]!;
      const newId = `${w.displayTypeId}-${now + i}-${Math.random().toString(36).slice(2, 6)}`;
      const newWidget: WidgetConfig = {
        ...structuredClone(w),
        instanceId: newId,
        pageId: newPageId,
        createdAt: now,
        updatedAt: now,
      };
      addWidget(newWidget);
    }
    addToast("Page cloned", "success");
  };

  const widgetCountForPage = (pageId: string) =>
    widgets.filter((w) => w.pageId === pageId).length;

  const handleDragStart = (e: React.DragEvent, pageId: string) => {
    setDraggingId(pageId);
    e.dataTransfer.effectAllowed = "move";
    // Firefox requires data to initiate drag
    try { e.dataTransfer.setData("text/plain", pageId); } catch { /* noop */ }
  };

  const handleDragOver = (e: React.DragEvent, overId: string) => {
    if (!draggingId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (draggingId === overId) return;
    const order = pages.map((p) => p.id);
    const fromIdx = order.indexOf(draggingId);
    const toIdx = order.indexOf(overId);
    if (fromIdx < 0 || toIdx < 0) return;
    order.splice(fromIdx, 1);
    order.splice(toIdx, 0, draggingId);
    reorderPages(order);
  };

  const handleDragEnd = () => {
    setDraggingId(null);
  };

  // Don't render tabs if only one page
  if (pages.length <= 1) {
    return (
      <>
        <div
          style={{ fontSize: "16px" }}
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1"
        >
          <button
            onClick={() => setShowImport(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs text-surface-500 hover:text-surface-300 bg-surface-900/60 backdrop-blur-md border border-surface-800/50 transition-colors cursor-pointer"
            aria-label="Import page"
          >
            <Upload size={12} />
            <span>Import page</span>
          </button>
          <button
            onClick={handleAddPage}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs text-surface-500 hover:text-surface-300 bg-surface-900/60 backdrop-blur-md border border-surface-800/50 transition-colors cursor-pointer"
            aria-label="Add new page"
          >
            <Plus size={12} />
            <span>Add page</span>
          </button>
        </div>
        {showImport && (
          <PageImportModal onClose={() => setShowImport(false)} />
        )}
        {showTemplatePicker && (
          <PageTemplatePicker onClose={() => setShowTemplatePicker(false)} />
        )}
      </>
    );
  }

  return (
    <>
      <div
        style={{ fontSize: "16px" }}
        className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40"
      >
        <div className="flex items-center gap-0.5 bg-surface-900/80 backdrop-blur-md border border-surface-800/50 rounded-full px-1.5 py-1 shadow-xl">
          <div className="flex items-center gap-0.5 overflow-x-auto max-w-[70vw] cal-no-scrollbar pt-1.5 pb-0.5 pl-0.5 pr-0.5 -mt-0.5">
            {pages.map((page) => {
              const isActive = page.id === currentPageId;
              const isEditing = editingId === page.id;
              const isMenuOpen = menuPageId === page.id;

              const isDragging = draggingId === page.id;

              return (
                <div
                  key={page.id}
                  className="relative group/tab flex items-center shrink-0 mr-1"
                  onDragOver={(e) => handleDragOver(e, page.id)}
                >
                  <div
                    draggable={!isEditing}
                    onDragStart={(e) => handleDragStart(e, page.id)}
                    onDragEnd={handleDragEnd}
                    onClick={() => !isEditing && handlePageClick(page)}
                    onDoubleClick={() => startEditing(page)}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm transition-all duration-200 select-none",
                      isEditing ? "cursor-text" : "cursor-grab active:cursor-grabbing",
                      isActive
                        ? "bg-surface-700/80 text-surface-100 shadow-sm"
                        : "text-surface-400 hover:text-surface-200 hover:bg-surface-800/50",
                      isDragging && "opacity-40",
                    )}
                    role="tab"
                    aria-selected={isActive}
                  >
                    {page.lockType && (
                      isUnlocked(page.id)
                        ? <LockOpen size={12} className="text-green-400/70 shrink-0" />
                        : <Lock size={12} className="text-surface-500 shrink-0" />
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

                  {/* Tab context menu trigger */}
                  {!isEditing && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isMenuOpen) { setMenuPageId(null); setMenuPos(null); }
                        else openMenu(page.id, e.currentTarget);
                      }}
                      className={cn(
                        // 24px hit target for pointer/touch; the visible pip
                        // inside stays 16px so the tab row keeps its density.
                        "absolute -top-2 -right-2 w-6 h-6 rounded-full flex items-center justify-center",
                        "text-surface-500 hover:text-surface-200",
                        isMenuOpen
                          ? "opacity-100"
                          : "opacity-0 group-hover/tab:opacity-100 focus-visible:opacity-100",
                        "transition-opacity duration-200 cursor-pointer",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/50",
                      )}
                      aria-label={`Options for ${page.name}`}
                      aria-haspopup="menu"
                      aria-expanded={isMenuOpen}
                    >
                      <span className="w-4 h-4 rounded-full bg-surface-800 border border-surface-700/50 flex items-center justify-center">
                        <MoreHorizontal size={12} />
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <button
            onClick={() => setShowImport(true)}
            className="flex items-center justify-center w-7 h-7 rounded-full text-surface-500 hover:text-surface-200 hover:bg-surface-800/50 transition-colors cursor-pointer shrink-0"
            aria-label="Import page"
          >
            <Upload size={14} />
          </button>
          <button
            onClick={handleAddPage}
            className="flex items-center justify-center w-7 h-7 rounded-full text-surface-500 hover:text-surface-200 hover:bg-surface-800/50 transition-colors cursor-pointer shrink-0"
            aria-label="Add new page"
          >
            <Plus size={14} />
          </button>
        </div>
      </div>

      {/* Tab context menu — portalled to escape overflow clipping */}
      {menuPageId && menuPos && (() => {
        const page = pages.find((p) => p.id === menuPageId);
        if (!page) return null;
        return createPortal(
          <div
            ref={menuRef}
            style={{ left: menuPos.x, top: menuPos.y, fontSize: "16px" }}
            className="fixed -translate-x-1/2 -translate-y-full -mt-2 bg-surface-900/95 backdrop-blur-md border border-surface-700/50 rounded-xl shadow-2xl py-1 min-w-[140px] z-50"
          >
            <button
              onClick={() => { setMenuPageId(null); setMenuPos(null); setSetupPageId(page.id); }}
              className="flex items-center gap-2 w-full px-3 py-2 text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800/60 transition-colors cursor-pointer"
            >
              <Shield size={12} />
              <span>{page.lockType ? "Change Lock" : "Lock"}</span>
            </button>
            <button
              onClick={() => handleExportPage(page)}
              className="flex items-center gap-2 w-full px-3 py-2 text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800/60 transition-colors cursor-pointer"
            >
              <Download size={12} />
              <span>Export</span>
            </button>
            <button
              onClick={() => handleClonePage(page)}
              className="flex items-center gap-2 w-full px-3 py-2 text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800/60 transition-colors cursor-pointer"
            >
              <Copy size={12} />
              <span>Clone</span>
            </button>
            <div className="h-px bg-surface-700/50 my-0.5 mx-2" />
            <button
              onClick={() => handleDeletePage(page.id)}
              className="flex items-center gap-2 w-full px-3 py-2 text-sm text-surface-300 hover:text-red-400 hover:bg-surface-800/60 transition-colors cursor-pointer"
            >
              <Trash2 size={12} />
              <span>Delete</span>
            </button>
          </div>,
          document.body,
        );
      })()}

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

      {/* Export modal */}
      {exportPageId && (() => {
        const page = pages.find((p) => p.id === exportPageId);
        return page ? (
          <PageExportModal
            pageId={page.id}
            pageName={page.name}
            onClose={() => setExportPageId(null)}
          />
        ) : null;
      })()}

      {/* Import modal */}
      {showImport && (
        <PageImportModal onClose={() => setShowImport(false)} />
      )}

      {/* Template picker */}
      {showTemplatePicker && (
        <PageTemplatePicker onClose={() => setShowTemplatePicker(false)} />
      )}

      {/* Delete confirmation modal */}
      {confirmDeleteId && (
        <DialogOverlay onClose={() => setConfirmDeleteId(null)} label="Delete page" className="fixed inset-0 z-[100] flex items-center justify-center" style={{ fontSize: "16px" }}>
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
        </DialogOverlay>
      )}
    </>
  );
}
