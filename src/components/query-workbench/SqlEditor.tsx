import { useRef, useCallback } from "react";
import { Play, CheckCircle2, AlertCircle } from "lucide-react";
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
}

export function SqlEditor({ sql, onChange, onRun, sources, sourceSchemas, validation }: SqlEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      // Ctrl+Enter or Cmd+Enter to run
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        onRun();
      }
      // Tab inserts 2 spaces
      if (e.key === "Tab") {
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

  return (
    <div className="flex h-full">
      {/* Editor */}
      <div className="flex-1 flex flex-col">
        <div className="flex items-center justify-between px-3 py-1.5 border-b border-surface-800/50">
          <span className="text-[10px] uppercase tracking-wider text-surface-500">SQL</span>
          <div className="flex items-center gap-2">
            <span className="text-[9px] text-surface-600">Ctrl+Enter to run</span>
            <button
              onClick={onRun}
              className="flex items-center gap-1 px-2 py-0.5 text-[10px] bg-green-500/20 text-green-400 hover:bg-green-500/30 rounded-md transition-colors cursor-pointer"
            >
              <Play size={10} />
              Run
            </button>
          </div>
        </div>
        {validation && sql.trim() && (
          <div className={`flex items-center gap-1.5 px-3 py-1 border-b text-[10px] ${
            validation.valid
              ? "border-green-500/20 bg-green-500/5 text-green-400"
              : "border-red-500/20 bg-red-500/5 text-red-400"
          }`}>
            {validation.valid
              ? <><CheckCircle2 size={10} /> Valid SQL</>
              : <><AlertCircle size={10} /> {validation.error}</>
            }
          </div>
        )}
        <textarea
          ref={textareaRef}
          value={sql}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          spellCheck={false}
          placeholder="SELECT * FROM source LIMIT 100"
          className={`flex-1 w-full bg-transparent text-surface-200 font-mono text-xs p-3 resize-none focus:outline-none placeholder:text-surface-700 leading-relaxed ${
            validation && !validation.valid && sql.trim() ? "ring-1 ring-inset ring-red-500/30" : ""
          }`}
        />
      </div>

      {/* Schema sidebar */}
      <div className="w-[180px] border-l border-surface-800/50 overflow-auto p-2">
        <p className="text-[9px] uppercase tracking-wider text-surface-500 px-1 mb-1.5">Tables</p>
        {sources.length === 0 && (
          <p className="text-[10px] text-surface-600 px-1">Select a dataset first</p>
        )}
        {sources.map((src) => {
          const schema = sourceSchemas.get(src.id);
          return (
            <div key={src.id} className="mb-2">
              <p className="text-[11px] font-mono text-accent-400 px-1 mb-0.5">{src.alias}</p>
              {schema ? (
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
                      className="flex items-center gap-1 px-1.5 py-0.5 text-left text-[10px] rounded hover:bg-surface-800 transition-colors cursor-pointer"
                    >
                      <span className="text-surface-500 font-mono w-3 text-center shrink-0">
                        {typeIcon(desc.type)}
                      </span>
                      <span className="text-surface-300 font-mono truncate">{key}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-[9px] text-surface-600 px-1">Loading schema...</p>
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
