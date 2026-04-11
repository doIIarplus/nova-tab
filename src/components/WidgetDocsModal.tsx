import { useState } from "react";
import { X, Database, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import {
  WIDGET_DOCS,
  DOC_CATEGORIES,
  type WidgetDoc,
} from "@/core/docs/widget-docs.js";

interface Props {
  onClose: () => void;
  /** If set, open directly to this widget type */
  initialWidgetId?: string;
}

export function WidgetDocsModal({ onClose, initialWidgetId }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(
    initialWidgetId ?? null,
  );
  const selected = WIDGET_DOCS.find((d) => d.id === selectedId) ?? null;

  return (
    <DialogOverlay onClose={onClose} label="Widget documentation" className="fixed inset-0 z-[9999] flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative bg-surface-900 border border-surface-700/50 rounded-2xl shadow-2xl w-[900px] max-w-[95vw] h-[80vh] flex overflow-hidden">
        {/* Sidebar */}
        <div className="w-[240px] shrink-0 border-r border-surface-800/50 overflow-y-auto p-3 space-y-4">
          <div className="flex items-center gap-2 px-2 pt-1">
            <Database size={14} className="text-accent-400" />
            <span className="text-sm font-semibold text-surface-100">
              Widget Schemas
            </span>
          </div>

          {DOC_CATEGORIES.map((cat) => {
            const items = WIDGET_DOCS.filter((d) => d.category === cat);
            if (items.length === 0) return null;
            return (
              <div key={cat}>
                <div className="text-[10px] font-semibold text-surface-500 uppercase tracking-wider px-2 mb-1">
                  {cat}
                </div>
                {items.map((doc) => (
                  <button
                    key={doc.id}
                    onClick={() => setSelectedId(doc.id)}
                    className={cn(
                      "flex items-center gap-2 w-full px-2 py-1.5 rounded-lg text-left text-sm transition-colors cursor-pointer",
                      selectedId === doc.id
                        ? "bg-surface-800 text-surface-100"
                        : "text-surface-400 hover:text-surface-200 hover:bg-surface-800/40",
                    )}
                  >
                    <ChevronRight
                      size={12}
                      className={cn(
                        "shrink-0 transition-transform",
                        selectedId === doc.id && "rotate-90",
                      )}
                    />
                    {doc.label}
                  </button>
                ))}
              </div>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {selected ? (
            <WidgetDocDetail doc={selected} />
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-surface-500 gap-3">
              <Database size={32} className="text-surface-600" />
              <div className="text-center">
                <p className="text-sm font-medium text-surface-400">
                  Widget Data Schemas
                </p>
                <p className="text-xs mt-1 max-w-[300px]">
                  Select a widget to see the data fields it expects. Use this to
                  build derived datasets or configure connectors that match.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Close button */}
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3 right-3 p-1.5 rounded-lg text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 transition-colors cursor-pointer"
        >
          <X size={16} />
        </button>
      </div>
    </DialogOverlay>
  );
}

function WidgetDocDetail({ doc }: { doc: WidgetDoc }) {
  const required = doc.fields.filter((f) => f.required);
  const optional = doc.fields.filter((f) => !f.required);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h2 className="text-lg font-semibold text-surface-100">{doc.label}</h2>
        <p className="text-sm text-surface-400 mt-1">{doc.summary}</p>
      </div>

      {/* Data shape badge */}
      <div className="flex items-start gap-3 bg-surface-850 rounded-lg p-3">
        <div
          className={cn(
            "shrink-0 px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider",
            doc.dataShape === "dynamic" && "bg-accent-500/15 text-accent-400",
            doc.dataShape === "fixed" && "bg-amber-500/15 text-amber-400",
            doc.dataShape === "none" && "bg-surface-700 text-surface-400",
          )}
        >
          {doc.dataShape === "dynamic"
            ? "Dynamic Schema"
            : doc.dataShape === "fixed"
              ? "Fixed Schema"
              : "Self-Managed"}
        </div>
        <p className="text-xs text-surface-400 leading-relaxed">
          {doc.dataShapeNote}
        </p>
      </div>

      {/* Expected fields */}
      {doc.fields.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-surface-300 uppercase tracking-wider mb-2">
            Expected Fields
          </h3>
          <div className="border border-surface-800/50 rounded-lg overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-surface-850 text-surface-400">
                  <th className="text-left px-3 py-2 font-medium">Field</th>
                  <th className="text-left px-3 py-2 font-medium">Type</th>
                  <th className="text-left px-3 py-2 font-medium w-10" />
                  <th className="text-left px-3 py-2 font-medium">
                    Description
                  </th>
                </tr>
              </thead>
              <tbody>
                {required.map((f) => (
                  <tr
                    key={f.name}
                    className="border-t border-surface-800/30"
                  >
                    <td className="px-3 py-2 font-mono text-surface-200">
                      {f.name}
                    </td>
                    <td className="px-3 py-2 text-surface-500">{f.type}</td>
                    <td className="px-3 py-2">
                      <span className="text-[9px] font-semibold bg-red-500/15 text-red-400 px-1.5 py-0.5 rounded uppercase">
                        req
                      </span>
                    </td>
                    <td className="px-3 py-2 text-surface-400">
                      {f.description}
                    </td>
                  </tr>
                ))}
                {optional.map((f) => (
                  <tr
                    key={f.name}
                    className="border-t border-surface-800/30"
                  >
                    <td className="px-3 py-2 font-mono text-surface-200">
                      {f.name}
                    </td>
                    <td className="px-3 py-2 text-surface-500">{f.type}</td>
                    <td className="px-3 py-2">
                      <span className="text-[9px] font-medium text-surface-600 px-1.5 py-0.5">
                        opt
                      </span>
                    </td>
                    <td className="px-3 py-2 text-surface-400">
                      {f.description}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Display options */}
      {doc.options.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-surface-300 uppercase tracking-wider mb-2">
            Display Options
          </h3>
          <div className="border border-surface-800/50 rounded-lg overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-surface-850 text-surface-400">
                  <th className="text-left px-3 py-2 font-medium">Option</th>
                  <th className="text-left px-3 py-2 font-medium">Type</th>
                  <th className="text-left px-3 py-2 font-medium">Default</th>
                  <th className="text-left px-3 py-2 font-medium">
                    Description
                  </th>
                </tr>
              </thead>
              <tbody>
                {doc.options.map((o) => (
                  <tr
                    key={o.name}
                    className="border-t border-surface-800/30"
                  >
                    <td className="px-3 py-2 font-mono text-surface-200">
                      {o.name}
                    </td>
                    <td className="px-3 py-2 text-surface-500 font-mono text-[10px]">
                      {o.type}
                    </td>
                    <td className="px-3 py-2 text-surface-500">
                      {o.defaultValue ?? "—"}
                    </td>
                    <td className="px-3 py-2 text-surface-400">
                      {o.description}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Notes */}
      {doc.notes && doc.notes.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-surface-300 uppercase tracking-wider mb-2">
            Notes
          </h3>
          <ul className="space-y-1.5">
            {doc.notes.map((note, i) => (
              <li
                key={i}
                className="text-xs text-surface-400 leading-relaxed pl-3 border-l-2 border-surface-700"
              >
                {note}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
