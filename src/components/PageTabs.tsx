import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  Plus, Lock, LockOpen, Upload, MoreHorizontal, Shield, Download, Copy, Trash2, Pencil,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog.js";
import { menuItemClass } from "@/components/ui/button-styles.js";
import { usePageStore, type Page } from "@/stores/page-store.js";
import { useWidgetStore, cloneWidgetData } from "@/stores/widget-store.js";
import { usePageSecurityStore } from "@/stores/page-security-store.js";
import { deletePageLockConfig } from "@/core/auth/page-lock-store.js";
import { useToastStore } from "@/stores/toast-store.js";
import type { WidgetConfig } from "@/core/types/widget.js";
import { PageUnlockModal } from "./PageUnlockModal.js";
import { PageLockSetupModal } from "./PageLockSetupModal.js";
import { PageExportModal } from "./PageExportModal.js";
import { PageImportModal } from "./PageImportModal.js";
import { PageTemplatePicker } from "./PageTemplatePicker.js";

/** Actions on a locked page that must wait until it's unlocked. */
type GatedAction = "clone" | "delete" | "export";

const pillButton =
  "flex items-center gap-1.5 px-3 h-8 rounded-full text-xs text-surface-400 hover:text-surface-100 " +
  "bg-surface-900/70 backdrop-blur-md ring-1 ring-surface-800/50 transition-colors cursor-pointer " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";

const iconPill =
  "flex items-center justify-center w-8 h-8 rounded-full text-surface-400 hover:text-surface-100 " +
  "hover:bg-surface-800/50 transition-colors cursor-pointer shrink-0 " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";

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

  // Subscribe to the unlock map itself (not the `isUnlocked` getter) so lock
  // icons and gating re-render when a page is unlocked or re-locked.
  const unlockedPages = usePageSecurityStore((s) => s.unlockedPages);
  const lockPage = usePageSecurityStore((s) => s.lock);
  const isUnlocked = (pageId: string) => unlockedPages[pageId] === true;
  const needsUnlock = (page: Page) => !!page.lockType && !isUnlocked(page.id);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [unlockPageId, setUnlockPageId] = useState<string | null>(null);
  const [afterUnlock, setAfterUnlock] = useState<GatedAction | null>(null);
  const [setupPageId, setSetupPageId] = useState<string | null>(null);
  const [exportPageId, setExportPageId] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [menuPageId, setMenuPageId] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const editRef = useRef<HTMLInputElement>(null);
  const cancelEditRef = useRef(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const tabRefs = useRef(new Map<string, HTMLDivElement>());
  const addToast = useToastStore((s) => s.addToast);

  const openMenu = useCallback((pageId: string, triggerEl: HTMLButtonElement) => {
    const rect = triggerEl.getBoundingClientRect();
    menuTriggerRef.current = triggerEl;
    setMenuPos({ x: rect.left + rect.width / 2, y: rect.top });
    setMenuPageId(pageId);
  }, []);

  const closeMenu = useCallback((restoreFocus = false) => {
    setMenuPageId(null);
    setMenuPos(null);
    if (restoreFocus) menuTriggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (editingId && editRef.current) {
      editRef.current.focus();
      editRef.current.select();
    }
  }, [editingId]);

  // Close tab menu on outside click / Escape; focus its first item on open.
  useEffect(() => {
    if (!menuPageId) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onPointer = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) closeMenu();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeMenu(true);
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuPageId, closeMenu]);

  const startEditing = (page: Page) => {
    closeMenu();
    cancelEditRef.current = false;
    setEditingId(page.id);
    setEditValue(page.name);
  };

  const finishEditing = () => {
    if (cancelEditRef.current) {
      cancelEditRef.current = false;
      return;
    }
    if (editingId && editValue.trim()) {
      updatePage(editingId, { name: editValue.trim() });
    }
    setEditingId(null);
  };

  const cancelEditing = () => {
    cancelEditRef.current = true;
    setEditingId(null);
  };

  const widgetCountForPage = (pageId: string) =>
    widgets.filter((w) => w.pageId === pageId).length;

  /** Run `action`, or ask for the page's code first if it's locked. */
  const runGated = (page: Page, action: GatedAction, run: () => void) => {
    closeMenu();
    if (needsUnlock(page)) {
      setAfterUnlock(action);
      setUnlockPageId(page.id);
      return;
    }
    run();
  };

  const deleteNow = (id: string) => {
    removeWidgetsByPage(id);
    deletePageLockConfig(id).catch(() => {});
    void lockPage(id);
    removePage(id);
    setConfirmDeleteId(null);
    addToast("Page deleted", "info");
  };

  const handleDeletePage = (page: Page) => {
    const hasWidgets = widgetCountForPage(page.id) > 0;
    // An empty locked page protects nothing (e.g. a lock synced from another
    // device whose widgets live there) — let it be deleted without a code.
    if (page.lockType && hasWidgets && needsUnlock(page)) {
      runGated(page, "delete", () => {});
      return;
    }
    closeMenu();
    if (hasWidgets) setConfirmDeleteId(page.id);
    else deleteNow(page.id);
  };

  const clonePage = (page: Page) => {
    const newPageId = addPage(`${page.name} (copy)`);
    const pageWidgets = widgets.filter((w) => w.pageId === page.id);
    const now = Date.now();
    pageWidgets.forEach((w, i) => {
      const newId = `${w.displayTypeId}-${now + i}-${Math.random().toString(36).slice(2, 6)}`;
      const newWidget: WidgetConfig = {
        ...structuredClone(w),
        instanceId: newId,
        pageId: newPageId,
        createdAt: now,
        updatedAt: now,
      };
      addWidget(newWidget);
      // Notes / chat history / benefits travel with the clone.
      void cloneWidgetData(w.instanceId, newId);
    });
    addToast(`Cloned “${page.name}”`, "success");
  };

  const handlePageClick = (page: Page) => {
    if (needsUnlock(page)) {
      setAfterUnlock(null);
      setUnlockPageId(page.id);
    } else {
      setCurrentPage(page.id);
    }
  };

  const handleUnlocked = () => {
    const page = pages.find((p) => p.id === unlockPageId);
    const action = afterUnlock;
    setUnlockPageId(null);
    setAfterUnlock(null);
    if (!page || !action) return;
    if (action === "clone") clonePage(page);
    else if (action === "export") setExportPageId(page.id);
    else if (action === "delete") {
      if (widgetCountForPage(page.id) > 0) setConfirmDeleteId(page.id);
      else deleteNow(page.id);
    }
  };

  const handleLockNow = (page: Page) => {
    closeMenu();
    void lockPage(page.id);
    addToast(`“${page.name}” locked`, "info");
  };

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
    // dragover fires continuously — only write when the order really changes.
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;
    order.splice(fromIdx, 1);
    order.splice(toIdx, 0, draggingId);
    reorderPages(order);
  };

  const handleDragEnd = () => {
    setDraggingId(null);
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, page: Page, index: number) => {
    if (editingId === page.id) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handlePageClick(page);
    } else if (e.key === "F2") {
      e.preventDefault();
      startEditing(page);
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next = pages[(index + (e.key === "ArrowRight" ? 1 : -1) + pages.length) % pages.length];
      if (next) tabRefs.current.get(next.id)?.focus();
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const target = e.key === "Home" ? pages[0] : pages[pages.length - 1];
      if (target) tabRefs.current.get(target.id)?.focus();
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    const idx = items.indexOf(document.activeElement as HTMLElement);
    const next = items[(idx + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length];
    next?.focus();
  };

  const templatePicker = showTemplatePicker && (
    <PageTemplatePicker
      onClose={() => setShowTemplatePicker(false)}
      onCreated={(page, isBlank) => {
        // Blank pages get a placeholder name — drop straight into rename.
        if (isBlank) startEditing(page);
      }}
    />
  );

  // Only one page: show compact "add / import" pills instead of tabs.
  if (pages.length <= 1) {
    return (
      <>
        <div
          style={{ fontSize: "16px" }}
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1"
        >
          <button onClick={() => setShowImport(true)} className={pillButton}>
            <Upload size={14} aria-hidden />
            <span>Import page</span>
          </button>
          <button onClick={() => setShowTemplatePicker(true)} className={pillButton}>
            <Plus size={14} aria-hidden />
            <span>Add page</span>
          </button>
        </div>
        {showImport && <PageImportModal onClose={() => setShowImport(false)} />}
        {templatePicker}
      </>
    );
  }

  const menuPage = menuPageId ? pages.find((p) => p.id === menuPageId) : undefined;
  const unlockPage = unlockPageId ? pages.find((p) => p.id === unlockPageId) : undefined;
  const setupPage = setupPageId ? pages.find((p) => p.id === setupPageId) : undefined;
  const exportPage = exportPageId ? pages.find((p) => p.id === exportPageId) : undefined;
  const deletePage = confirmDeleteId ? pages.find((p) => p.id === confirmDeleteId) : undefined;

  return (
    <>
      <nav
        aria-label="Pages"
        style={{ fontSize: "16px" }}
        className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40"
      >
        <div className="flex items-center gap-0.5 bg-surface-850/80 backdrop-blur-md ring-1 ring-surface-800/50 rounded-full px-1.5 py-1 shadow-md shadow-black/30">
          <div
            role="tablist"
            aria-label="Pages"
            className="flex items-center gap-0.5 overflow-x-auto max-w-[70vw] cal-no-scrollbar pt-1.5 pb-0.5 pl-0.5 pr-0.5 -mt-0.5"
          >
            {pages.map((page, index) => {
              const isActive = page.id === currentPageId;
              const isEditing = editingId === page.id;
              const isMenuOpen = menuPageId === page.id;
              const isDragging = draggingId === page.id;
              const locked = needsUnlock(page);

              return (
                <div
                  key={page.id}
                  className="relative group/tab flex items-center shrink-0 mr-1"
                  onDragOver={(e) => handleDragOver(e, page.id)}
                >
                  <div
                    ref={(el) => {
                      if (el) tabRefs.current.set(page.id, el);
                      else tabRefs.current.delete(page.id);
                    }}
                    draggable={!isEditing}
                    onDragStart={(e) => handleDragStart(e, page.id)}
                    onDragEnd={handleDragEnd}
                    onClick={() => !isEditing && handlePageClick(page)}
                    onDoubleClick={() => startEditing(page)}
                    onKeyDown={(e) => handleTabKeyDown(e, page, index)}
                    role="tab"
                    tabIndex={isActive ? 0 : -1}
                    aria-selected={isActive}
                    title={isEditing ? undefined : "Double-click or press F2 to rename · drag to reorder"}
                    className={cn(
                      "flex items-center gap-1.5 px-4 h-8 rounded-full text-sm transition-colors duration-150 select-none",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                      isEditing ? "cursor-text" : "cursor-pointer active:cursor-grabbing",
                      isActive
                        ? "bg-surface-700 text-surface-50"
                        : "text-surface-300 hover:text-surface-100 hover:bg-surface-800/50",
                      isDragging && "opacity-40",
                    )}
                  >
                    {page.lockType && (
                      locked
                        ? <Lock size={12} className="text-surface-400 shrink-0" aria-label="Locked" />
                        : <LockOpen size={12} className="text-success-default shrink-0" aria-label="Unlocked" />
                    )}
                    {isEditing ? (
                      <input
                        ref={editRef}
                        value={editValue}
                        aria-label="Page name"
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={finishEditing}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === "Enter") finishEditing();
                          if (e.key === "Escape") cancelEditing();
                        }}
                        className="bg-transparent border-none outline-none text-sm text-surface-50 w-24 min-w-0"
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
                        if (isMenuOpen) closeMenu();
                        else openMenu(page.id, e.currentTarget);
                      }}
                      className={cn(
                        // 24px hit target; the visible pip inside stays compact
                        // so the tab row keeps its density.
                        "absolute -top-2 -right-2 w-6 h-6 rounded-full flex items-center justify-center",
                        "text-surface-400 hover:text-surface-100",
                        isMenuOpen
                          ? "opacity-100"
                          : "opacity-0 group-hover/tab:opacity-100 focus-visible:opacity-100",
                        "transition-opacity duration-150 cursor-pointer",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                      )}
                      aria-label={`Options for ${page.name}`}
                      aria-haspopup="menu"
                      aria-expanded={isMenuOpen}
                    >
                      <span className="w-5 h-5 rounded-full bg-surface-800 ring-1 ring-surface-700/50 flex items-center justify-center">
                        <MoreHorizontal size={14} />
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <button onClick={() => setShowImport(true)} className={iconPill} aria-label="Import page" title="Import page">
            <Upload size={16} />
          </button>
          <button onClick={() => setShowTemplatePicker(true)} className={iconPill} aria-label="Add page" title="Add page">
            <Plus size={16} />
          </button>
        </div>
      </nav>

      {/* Tab context menu — portalled to escape overflow clipping */}
      {menuPage && menuPos && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={`${menuPage.name} options`}
          onKeyDown={handleMenuKeyDown}
          style={{ left: menuPos.x, top: menuPos.y, fontSize: "16px" }}
          className="fixed -translate-x-1/2 -translate-y-full -mt-2 bg-surface-850/95 backdrop-blur-md ring-1 ring-surface-700/50 rounded-lg shadow-md shadow-black/30 p-1 min-w-[180px] z-50"
        >
          <button role="menuitem" onClick={() => startEditing(menuPage)} className={menuItemClass}>
            <Pencil size={16} aria-hidden />
            <span>Rename</span>
          </button>
          <button
            role="menuitem"
            onClick={() => { closeMenu(); setSetupPageId(menuPage.id); }}
            className={menuItemClass}
          >
            <Shield size={16} aria-hidden />
            <span>{menuPage.lockType ? "Change lock" : "Lock page"}</span>
          </button>
          {menuPage.lockType && isUnlocked(menuPage.id) && (
            <button role="menuitem" onClick={() => handleLockNow(menuPage)} className={menuItemClass}>
              <Lock size={16} aria-hidden />
              <span>Lock now</span>
            </button>
          )}
          <button
            role="menuitem"
            onClick={() => runGated(menuPage, "export", () => setExportPageId(menuPage.id))}
            className={menuItemClass}
          >
            <Download size={16} aria-hidden />
            <span>Export</span>
          </button>
          <button
            role="menuitem"
            onClick={() => runGated(menuPage, "clone", () => clonePage(menuPage))}
            className={menuItemClass}
          >
            <Copy size={16} aria-hidden />
            <span>Duplicate page</span>
          </button>
          <div className="h-px bg-surface-700/50 my-1 mx-2" role="separator" />
          <button
            role="menuitem"
            onClick={() => handleDeletePage(menuPage)}
            className={cn(menuItemClass, "hover:text-danger-default focus-visible:text-danger-default")}
          >
            <Trash2 size={16} aria-hidden />
            <span>Delete page</span>
          </button>
        </div>,
        document.body,
      )}

      {/* Unlock modal */}
      {unlockPage?.lockType && (
        <PageUnlockModal
          pageId={unlockPage.id}
          pageName={unlockPage.name}
          lockType={unlockPage.lockType}
          onClose={() => { setUnlockPageId(null); setAfterUnlock(null); }}
          onUnlocked={handleUnlocked}
        />
      )}

      {/* Lock setup modal */}
      {setupPage && (
        <PageLockSetupModal
          pageId={setupPage.id}
          pageName={setupPage.name}
          onClose={() => setSetupPageId(null)}
        />
      )}

      {/* Export modal */}
      {exportPage && (
        <PageExportModal
          pageId={exportPage.id}
          pageName={exportPage.name}
          onClose={() => setExportPageId(null)}
        />
      )}

      {showImport && <PageImportModal onClose={() => setShowImport(false)} />}
      {templatePicker}

      {/* Delete confirmation */}
      {deletePage && (
        <ConfirmDialog
          title="Delete page?"
          message={
            <>
              <span className="text-surface-200 font-medium">{deletePage.name}</span> and its{" "}
              <span className="tabular-nums">{widgetCountForPage(deletePage.id)}</span> widget
              {widgetCountForPage(deletePage.id) !== 1 ? "s" : ""} will be permanently deleted.
              Export the page first if you might want it back.
            </>
          }
          confirmLabel="Delete page"
          onConfirm={() => deleteNow(deletePage.id)}
          onCancel={() => setConfirmDeleteId(null)}
        />
      )}
    </>
  );
}
