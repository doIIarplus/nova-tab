import { useEffect, useRef, useState } from "react";
import { LayoutGrid, X, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { menuItemClass } from "@/components/ui/button-styles.js";
import { useLayoutStore } from "@/stores/layout-store.js";

const stepperButton =
  "inline-flex items-center justify-center w-7 h-7 rounded-md bg-surface-800 text-surface-300 " +
  "hover:text-surface-100 hover:bg-surface-700 cursor-pointer transition-colors " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40 " +
  "disabled:opacity-50 disabled:cursor-not-allowed";

const MIN_COLS = 2;
const MAX_COLS = 24;
const MIN_ROW = 40;
const MAX_ROW = 200;

export function GridConfigPanel() {
  const [open, setOpen] = useState(false);
  const gridConfig = useLayoutStore((s) => s.gridConfig);
  const setGridConfig = useLayoutStore((s) => s.setGridConfig);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) panelRef.current?.querySelector<HTMLElement>("button, select")?.focus();
  }, [open]);

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={cn(menuItemClass, open && "text-accent-400")}
      >
        {open ? <X size={16} /> : <LayoutGrid size={16} />}
        <span>Grid layout</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0" onClick={() => close(false)} aria-hidden />
          <div
            ref={panelRef}
            role="dialog"
            aria-label="Grid layout"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                close(true);
              }
            }}
            className="absolute bottom-0 right-full mr-2 bg-surface-850/95 backdrop-blur-md ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60 p-4 min-w-[260px]"
          >
            <p className="text-sm font-semibold text-surface-200 mb-3">Grid layout</p>

            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm text-surface-300" id="grid-cols-label">Columns</span>
                <div className="flex items-center gap-2" role="group" aria-labelledby="grid-cols-label">
                  <button
                    onClick={() => setGridConfig({ columns: Math.max(MIN_COLS, gridConfig.columns - 1) })}
                    disabled={gridConfig.columns <= MIN_COLS}
                    aria-label="Fewer columns"
                    className={stepperButton}
                  >
                    <Minus size={14} />
                  </button>
                  <span className="text-sm text-surface-100 w-8 text-center tabular-nums" aria-live="polite">
                    {gridConfig.columns}
                  </span>
                  <button
                    onClick={() => setGridConfig({ columns: Math.min(MAX_COLS, gridConfig.columns + 1) })}
                    disabled={gridConfig.columns >= MAX_COLS}
                    aria-label="More columns"
                    className={stepperButton}
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="text-sm text-surface-300" id="grid-row-label">Row height</span>
                <div className="flex items-center gap-2" role="group" aria-labelledby="grid-row-label">
                  <button
                    onClick={() => setGridConfig({ rowHeight: Math.max(MIN_ROW, gridConfig.rowHeight - 10) })}
                    disabled={gridConfig.rowHeight <= MIN_ROW}
                    aria-label="Decrease row height"
                    className={stepperButton}
                  >
                    <Minus size={14} />
                  </button>
                  <span className="text-sm text-surface-100 w-8 text-center tabular-nums" aria-live="polite">
                    {gridConfig.rowHeight}
                  </span>
                  <button
                    onClick={() => setGridConfig({ rowHeight: Math.min(MAX_ROW, gridConfig.rowHeight + 10) })}
                    disabled={gridConfig.rowHeight >= MAX_ROW}
                    aria-label="Increase row height"
                    className={stepperButton}
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <label htmlFor="grid-compact" className="text-sm text-surface-300">
                  Auto-arrange
                </label>
                <select
                  id="grid-compact"
                  value={gridConfig.compactType ?? "none"}
                  onChange={(e) =>
                    setGridConfig({
                      compactType:
                        e.target.value === "none" ? null : (e.target.value as "vertical" | "horizontal"),
                    })
                  }
                  className="h-8 bg-surface-900 text-surface-100 text-sm rounded-md px-2 border border-surface-700 cursor-pointer focus:outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30"
                >
                  <option value="none">Off (free placement)</option>
                  <option value="vertical">Pack upward</option>
                  <option value="horizontal">Pack left</option>
                </select>
              </div>
              <p className="text-xs text-surface-500">
                Fewer columns squeeze widgets to fit; adding columns back won't restore their old widths.
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
