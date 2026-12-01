import { useRef, useCallback } from "react";
import { Play, CheckCircle2, AlertCircle } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type { SelectedSource } from "./DatasetSelector.js";
import type { SqlValidation } from "./query-sync.js";

interface SqlEditorProps {
  sql: string;
  onChange: (sql: string) => void;
  onRun: () => void;
  sources: SelectedSource[];
  sourceSchemas: Map<string, Record<string, DataFieldDescriptor>>;
  validation?: SqlValidation | null;
  isRunning?: boolean;
}

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export function SqlEditor({ sql, onChange, onRun, sources, sourceSchemas, validation, isRunning }: SqlEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      // Ctrl+Enter or Cmd+Enter to run
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        onRun();
        return;
      }
      // Tab inserts 2 spaces. Shift+Tab is left alone so keyboard users can
      // still move focus out of the editor.
      if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        const ta = textareaRef.current;
        if (!ta) return;
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        const newVal = sql.substring(0, start) + "  " + sql.substring(end);
        onChange(newVal);
        requestAnimationFrame(() => {
          ta.selectionStart = ta.selectionEnd = start + 2;
        });
      }
    },
    [sql, onChange, onRun],
  );

  const showValidation = validation && sql.trim();

  return (
    <div className="flex h-full">
      {/* Editor */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex items-center justify-between px-3 h-9 border-b border-surface-800/50 shrink-0">
          <span className="text-xs font-semibold font-mono text-surface-300">SQL</span>
          <div className="flex items-center gap-2">
            <kbd className="text-xs text-surface-500 font-sans">{isMac ? "⌘" : "Ctrl"}+Enter to run · Shift+Tab leaves editor</kbd>
            <button
              onClick={() => onRun()}
              disabled={isRunning || sources.length === 0}
              className="flex items-center gap-1 px-2 h-7 text-xs font-medium bg-success-muted text-success-default hover:bg-success-default/25 rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
            >
              <Play size={12} />
              Run
            </button>
          </div>
        </div>
        {showValidation && (
          <div
            role="status"
            className={cn(
              "flex items-center gap-1.5 px-3 py-1 border-b text-xs shrink-0",
              validation.valid
                ? "border-success-subtle bg-success-muted text-success-default"
                : "border-danger-subtle bg-danger-muted text-danger-default",
            )}
          >
            {validation.valid
              ? <><CheckCircle2 size={12} /> Valid SQL</>
              : <><AlertCircle size={12} className="shrink-0" /> <span className="truncate" title={validation.error}>{validation.error}</span></>
            }
          </div>
        )}
        <textarea
          ref={textareaRef}
          value={sql}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          spellCheck={false}
          aria-label="SQL query"
          aria-invalid={!!(validation && !validation.valid && sql.trim())}
          placeholder={sources[0] ? `SELECT * FROM ${sources[0].alias} LIMIT 100` : "Choose data first, then write a SELECT query"}
          className={cn(
            "flex-1 w-full bg-transparent text-surface-100 font-mono text-sm p-3 resize-none focus:outline-none placeholder:text-surface-600 leading-relaxed",
            validation && !validation.valid && sql.trim() && "ring-1 ring-inset ring-danger-subtle",
          )}
        />
      </div>

      {/* Schema sidebar */}
      <div className="w-[200px] border-l border-surface-800/50 overflow-auto p-2 shrink-0">
        <p className="text-xs font-medium text-surface-300 px-1 mb-1">Tables</p>
        <p className="text-xs text-surface-500 px-1 mb-2">Select a column to insert it.</p>
        {sources.length === 0 && (
          <p className="text-xs text-surface-500 px-1">Choose data first.</p>
        )}
        {sources.map((src) => {
          const schema = sourceSchemas.get(src.id);
          return (
            <div key={src.id} className="mb-2">
              <p className="text-xs font-mono font-medium text-accent-400 px-1 mb-0.5" title={src.displayName}>{src.alias}</p>
              {schema ? (
                Object.keys(schema).length === 0 ? (
                  <p className="text-xs text-surface-500 px-1">No columns yet — try Fetch live.</p>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    {Object.entries(schema).map(([key, desc]) => (
                      <button
                        key={key}
                        onClick={() => {
                          // Insert field reference at cursor
                          const ta = textareaRef.current;
                          if (!ta) return;
                          const ref = `${src.alias}.${key}`;
                          const start = ta.selectionStart;
                          onChange(sql.substring(0, start) + ref + sql.substring(ta.selectionEnd));
                          requestAnimationFrame(() => {
                            ta.focus();
                            ta.selectionStart = ta.selectionEnd = start + ref.length;
                          });
                        }}
                        title={`${desc.label ?? key} (${desc.type})`}
                        className="flex items-center gap-1.5 px-1.5 h-7 text-left text-xs rounded-md hover:bg-surface-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
                      >
                        <span className="text-surface-500 font-mono w-4 text-center shrink-0" aria-hidden="true">
                          {typeIcon(desc.type)}
                        </span>
                        <span className="text-surface-200 font-mono truncate">{key}</span>
                      </button>
                    ))}
                  </div>
                )
              ) : (
                <p className="text-xs text-surface-500 px-1">Loading columns…</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function typeIcon(type: string): string {
  switch (type) {
    case "string": return "Aa";
    case "number": return "#";
    case "currency": return "$";
    case "boolean": return "?";
    case "datetime": return "T";
    default: return ".";
  }
}
