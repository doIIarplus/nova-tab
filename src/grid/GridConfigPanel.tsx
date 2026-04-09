import { useState } from "react";
import { Settings, X, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useLayoutStore } from "@/stores/layout-store.js";

export function GridConfigPanel() {
  const [open, setOpen] = useState(false);
  const gridConfig = useLayoutStore((s) => s.gridConfig);
  const setGridConfig = useLayoutStore((s) => s.setGridConfig);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className={cn(
          "flex items-center gap-2 px-3 py-2 rounded-lg text-sm cursor-pointer w-full text-left",
          "text-surface-300 hover:text-surface-100 hover:bg-surface-800/60 transition-colors",
          open && "text-accent-400",
        )}
      >
        {open ? <X size={16} /> : <Settings size={16} />}
        <span>Grid</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0" onClick={() => setOpen(false)} />
          <div className="absolute bottom-0 right-full mr-2 bg-surface-850 border border-surface-700/50 rounded-xl shadow-2xl p-4 min-w-[240px]">
            <p className="text-xs text-surface-500 mb-3">Grid Configuration</p>

            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-surface-300">Columns</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() =>
                      setGridConfig({ columns: Math.max(2, gridConfig.columns - 1) })
                    }
                    aria-label="Decrease columns"
                    className="p-1 rounded bg-surface-800 text-surface-400 hover:text-surface-200 cursor-pointer transition-colors"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="text-sm text-surface-200 w-6 text-center tabular-nums">
                    {gridConfig.columns}
                  </span>
                  <button
                    onClick={() =>
                      setGridConfig({ columns: Math.min(24, gridConfig.columns + 1) })
                    }
                    aria-label="Increase columns"
                    className="p-1 rounded bg-surface-800 text-surface-400 hover:text-surface-200 cursor-pointer transition-colors"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-sm text-surface-300">Row Height</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() =>
                      setGridConfig({
                        rowHeight: Math.max(40, gridConfig.rowHeight - 10),
                      })
                    }
                    aria-label="Decrease row height"
                    className="p-1 rounded bg-surface-800 text-surface-400 hover:text-surface-200 cursor-pointer transition-colors"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="text-sm text-surface-200 w-8 text-center tabular-nums">
                    {gridConfig.rowHeight}
                  </span>
                  <button
                    onClick={() =>
                      setGridConfig({
                        rowHeight: Math.min(200, gridConfig.rowHeight + 10),
                      })
                    }
                    aria-label="Increase row height"
                    className="p-1 rounded bg-surface-800 text-surface-400 hover:text-surface-200 cursor-pointer transition-colors"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-sm text-surface-300">Compact</span>
                <select
                  value={gridConfig.compactType ?? "none"}
                  onChange={(e) =>
                    setGridConfig({
                      compactType:
                        e.target.value === "none" ? null : (e.target.value as "vertical" | "horizontal"),
                    })
                  }
                  className="bg-surface-800 text-surface-200 text-sm rounded-lg px-2 py-1 border border-surface-700"
                >
                  <option value="vertical">Vertical</option>
                  <option value="horizontal">Horizontal</option>
                  <option value="none">None</option>
                </select>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
