import { useState, useEffect, useCallback } from "react";
import { History, Trash2, Code, Rows3 } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { VisualQuery } from "./VisualQueryBuilder.js";
import { useEscapeLayer } from "./escape-layer.js";

export interface QueryHistoryEntry {
  id: string;
  timestamp: number;
  mode: "visual" | "sql";
  label: string;
  sourceNames: string[];
  rowCount: number;
  durationMs: number;
  sql?: string;
  /** Visual-mode entries store the builder state so they can be restored.
   *  Optional — entries saved before this field existed have only `label`. */
  visualQuery?: VisualQuery;
}

const STORAGE_KEY = "nova-tab-query-history";
const MAX_ENTRIES = 50;

async function loadHistory(): Promise<QueryHistoryEntry[]> {
  try {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      const result = await chrome.storage.local.get(STORAGE_KEY);
      return (result[STORAGE_KEY] as QueryHistoryEntry[]) ?? [];
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

async function saveHistory(entries: QueryHistoryEntry[]) {
  const trimmed = entries.slice(0, MAX_ENTRIES);
  try {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      await chrome.storage.local.set({ [STORAGE_KEY]: trimmed });
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    }
  } catch {
    // noop
  }
}

export function useQueryHistory() {
  const [entries, setEntries] = useState<QueryHistoryEntry[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadHistory().then((loaded) => {
      // Don't clobber entries added while the load was in flight.
      if (!cancelled) setEntries((prev) => (prev.length > 0 ? [...prev, ...loaded].slice(0, MAX_ENTRIES) : loaded));
    });
    return () => { cancelled = true; };
  }, []);

  const addEntry = useCallback((entry: Omit<QueryHistoryEntry, "id" | "timestamp">) => {
    setEntries((prev) => {
      // Re-running the identical query moves it to the top instead of
      // stacking duplicates.
      const key = entry.sql ?? JSON.stringify(entry.visualQuery ?? entry.label);
      const deduped = prev.filter((e) => (e.sql ?? JSON.stringify(e.visualQuery ?? e.label)) !== key);
      const next = [
        { ...entry, id: `qh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, timestamp: Date.now() },
        ...deduped,
      ].slice(0, MAX_ENTRIES);
      void saveHistory(next);
      return next;
    });
  }, []);

  const clearHistory = useCallback(() => {
    setEntries([]);
    void saveHistory([]);
  }, []);

  return { entries, addEntry, clearHistory };
}

function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d === 1) return "Yesterday";
  if (d < 7) return `${d}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

interface QueryHistoryPanelProps {
  entries: QueryHistoryEntry[];
  onSelect: (entry: QueryHistoryEntry) => void;
  onClear: () => void;
}

export function QueryHistoryPanel({ entries, onSelect, onClear }: QueryHistoryPanelProps) {
  const [open, setOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const close = () => { setOpen(false); setConfirmClear(false); };
  useEscapeLayer(open, close);

  if (entries.length === 0 && !open) return null;

  return (
    <div className="relative">
      <button
        onClick={() => (open ? close() : setOpen(true))}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="flex items-center gap-1 px-2 h-7 rounded-lg text-xs text-surface-300 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
      >
        <History size={14} />
        History <span className="tabular-nums text-surface-500">({entries.length})</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={close} />
          <div
            role="dialog"
            aria-label="Query history"
            className="absolute bottom-full left-0 mb-1 z-20 bg-surface-850 border border-surface-700/50 rounded-lg shadow-md shadow-black/30 p-2 w-[360px] max-h-[360px] flex flex-col"
          >
            <div className="flex items-center justify-between px-1 pb-1.5 border-b border-surface-800/50 mb-1">
              <span className="text-xs font-medium text-surface-300">Recent queries</span>
              {entries.length > 0 && (
                confirmClear ? (
                  <span className="flex items-center gap-1">
                    <span className="text-xs text-surface-400">Clear all?</span>
                    <button
                      onClick={() => { onClear(); close(); }}
                      className="h-6 px-1.5 rounded-md text-xs font-medium text-danger-default hover:bg-danger-muted transition-colors cursor-pointer"
                    >
                      Clear
                    </button>
                    <button
                      onClick={() => setConfirmClear(false)}
                      className="h-6 px-1.5 rounded-md text-xs text-surface-300 hover:bg-surface-800 transition-colors cursor-pointer"
                    >
                      Keep
                    </button>
                  </span>
                ) : (
                  <button
                    onClick={() => setConfirmClear(true)}
                    className="flex items-center gap-1 h-6 px-1.5 rounded-md text-xs text-surface-400 hover:text-danger-default transition-colors cursor-pointer"
                  >
                    <Trash2 size={12} />
                    Clear
                  </button>
                )
              )}
            </div>
            <div className="flex-1 overflow-auto space-y-0.5">
              {entries.length === 0 && (
                <p className="text-sm text-surface-400 px-2 py-4 text-center">No queries run yet.</p>
              )}
              {entries.map((entry) => {
                const restorable = entry.mode === "sql" ? !!entry.sql : !!entry.visualQuery;
                return (
                  <button
                    key={entry.id}
                    onClick={() => { onSelect(entry); close(); }}
                    disabled={!restorable}
                    title={restorable ? "Load this query" : "Older visual queries can't be restored"}
                    className={cn(
                      "w-full flex items-start gap-2 px-2 py-1.5 rounded-lg text-left transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                      restorable ? "hover:bg-surface-800 cursor-pointer" : "opacity-60 cursor-not-allowed",
                    )}
                  >
                    <span className="mt-0.5 text-surface-500 shrink-0" aria-label={entry.mode === "sql" ? "SQL" : "Visual"}>
                      {entry.mode === "sql" ? <Code size={14} /> : <Rows3 size={14} />}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className={cn("text-xs text-surface-200 truncate", entry.mode === "sql" && "font-mono")}>{entry.label}</p>
                      <p className="text-xs text-surface-500 mt-0.5 truncate tabular-nums">
                        {entry.sourceNames.join(", ")} &middot; {entry.rowCount.toLocaleString()} rows &middot; {entry.durationMs.toLocaleString()} ms
                      </p>
                    </div>
                    <span className="text-xs text-surface-500 shrink-0 mt-0.5 tabular-nums">
                      {relativeTime(entry.timestamp)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
