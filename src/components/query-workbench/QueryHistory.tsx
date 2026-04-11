import { useState, useEffect, useCallback } from "react";
import { History, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn.js";

export interface QueryHistoryEntry {
  id: string;
  timestamp: number;
  mode: "visual" | "sql";
  label: string;
  sourceNames: string[];
  rowCount: number;
  durationMs: number;
  sql?: string;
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
    loadHistory().then(setEntries);
  }, []);

  const addEntry = useCallback((entry: Omit<QueryHistoryEntry, "id" | "timestamp">) => {
    setEntries((prev) => {
      const next = [
        { ...entry, id: `qh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, timestamp: Date.now() },
        ...prev,
      ].slice(0, MAX_ENTRIES);
      saveHistory(next);
      return next;
    });
  }, []);

  const clearHistory = useCallback(() => {
    setEntries([]);
    saveHistory([]);
  }, []);

  return { entries, addEntry, clearHistory };
}

interface QueryHistoryPanelProps {
  entries: QueryHistoryEntry[];
  onSelect: (entry: QueryHistoryEntry) => void;
  onClear: () => void;
}

export function QueryHistoryPanel({ entries, onSelect, onClear }: QueryHistoryPanelProps) {
  const [open, setOpen] = useState(false);

  if (entries.length === 0 && !open) return null;

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1 px-2 py-1 text-[10px] text-surface-400 hover:text-surface-200 transition-colors cursor-pointer"
      >
        <History size={10} />
        History ({entries.length})
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute bottom-full right-0 mb-1 z-20 bg-surface-850 border border-surface-700/50 rounded-xl shadow-2xl p-2 w-[320px] max-h-[300px] flex flex-col">
            <div className="flex items-center justify-between px-1 pb-1.5 border-b border-surface-800/50 mb-1">
              <span className="text-[10px] uppercase tracking-wider text-surface-500">Query History</span>
              <button
                onClick={() => { onClear(); setOpen(false); }}
                className="flex items-center gap-1 text-[10px] text-surface-600 hover:text-red-400 transition-colors cursor-pointer"
              >
                <Trash2 size={10} />
                Clear
              </button>
            </div>
            <div className="flex-1 overflow-auto space-y-0.5">
              {entries.map((entry) => (
                <button
                  key={entry.id}
                  onClick={() => { onSelect(entry); setOpen(false); }}
                  className="w-full flex items-start gap-2 px-2 py-1.5 rounded-lg text-left hover:bg-surface-800 transition-colors cursor-pointer"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] text-surface-300 truncate">{entry.label}</p>
                    <p className="text-[9px] text-surface-600 mt-0.5">
                      {entry.sourceNames.join(", ")} &middot; {entry.rowCount} rows &middot; {entry.durationMs}ms
                    </p>
                  </div>
                  <span className="text-[9px] text-surface-600 shrink-0 mt-0.5">
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
