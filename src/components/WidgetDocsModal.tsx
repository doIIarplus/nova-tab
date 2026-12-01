import { useState } from "react";
import { X, Database, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import { iconButtonClass } from "@/components/ui/button-styles.js";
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
    <DialogOverlay onClose={onClose} label="Widget docs" className="fixed inset-0 z-[9999] flex items-center justify-center" style={{ fontSize: "16px" }}>
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative bg-surface-900 ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60 w-[900px] max-w-[95vw] h-[80vh] flex overflow-hidden">
        {/* Sidebar */}
        <nav aria-label="Widgets" className="w-[240px] shrink-0 border-r border-surface-800/50 overflow-y-auto p-3 space-y-4">
          <div className="flex items-center gap-2 px-2 pt-1">
            <Database size={16} className="text-accent-400" aria-hidden />
            <h2 className="text-sm font-semibold text-surface-100">
              Widget data schemas
            </h2>
          </div>

          {DOC_CATEGORIES.map((cat) => {
            const items = WIDGET_DOCS.filter((d) => d.category === cat);
            if (items.length === 0) return null;
            return (
              <div key={cat}>
                <h3 className="text-xs font-medium text-surface-400 px-2 mb-1">
                  {cat}
                </h3>
                {items.map((doc) => (
                  <button
                    key={doc.id}
                    onClick={() => setSelectedId(doc.id)}
                    aria-current={selectedId === doc.id ? "true" : undefined}
                    className={cn(
                      "flex items-center gap-2 w-full px-2 py-1.5 rounded-lg text-left text-sm transition-colors cursor-pointer",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                      selectedId === doc.id
                        ? "bg-surface-800 text-surface-100"
                        : "text-surface-300 hover:text-surface-100 hover:bg-surface-800/40",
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
        </nav>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {selected ? (
            <WidgetDocDetail doc={selected} />
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-surface-500 gap-3">
              <Database size={20} className="text-surface-500" aria-hidden />
              <div className="text-center">
                <p className="text-sm font-medium text-surface-300">
                  Pick a widget
                </p>
                <p className="text-xs text-surface-500 mt-1 max-w-[300px]">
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
          aria-label="Close widget docs"
          className={iconButtonClass("absolute top-3 right-3")}
        >
          <X size={20} />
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
        <h2 className="text-lg font-semibold text-surface-50">{doc.label}</h2>
        <p className="text-sm text-surface-400 mt-1">{doc.summary}</p>
      </div>

      {/* Data shape badge */}
      <div className="flex items-start gap-3 bg-surface-850 rounded-lg p-3">
        <div
          className={cn(
            "shrink-0 px-2 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap",
            doc.dataShape === "dynamic" && "bg-accent-500/15 text-accent-400",
            doc.dataShape === "fixed" && "bg-warning-muted text-warning-default",
            doc.dataShape === "none" && "bg-surface-700 text-surface-300",
          )}
        >
          {doc.dataShape === "dynamic"
            ? "Dynamic schema"
            : doc.dataShape === "fixed"
              ? "Fixed schema"
              : "Self-managed"}
        </div>
        <p className="text-sm text-surface-300 leading-relaxed">
          {doc.dataShapeNote}
        </p>
      </div>

      {/* Expected fields */}
      {doc.fields.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-surface-200 mb-2">
            Expected fields
          </h3>
          <div className="border border-surface-800/50 rounded-lg overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-surface-850 text-surface-400">
                  <th className="text-left px-3 py-2 font-medium">Field</th>
                  <th className="text-left px-3 py-2 font-medium">Type</th>
                  <th className="text-left px-3 py-2 font-medium w-10">
                    <span className="sr-only">Required</span>
                  </th>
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
                    <td className="px-3 py-2 text-surface-400">{f.type}</td>
                    <td className="px-3 py-2">
                      <span className="text-xs font-medium bg-danger-muted text-danger-default px-1.5 py-0.5 rounded-md">
                        Required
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
                    <td className="px-3 py-2 text-surface-400">{f.type}</td>
                    <td className="px-3 py-2">
                      <span className="text-xs text-surface-400 px-1.5 py-0.5">
                        Optional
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
          <h3 className="text-sm font-semibold text-surface-200 mb-2">
            Display options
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
                    <td className="px-3 py-2 text-surface-400 font-mono text-xs">
                      {o.type}
                    </td>
                    <td className="px-3 py-2 text-surface-400 font-mono">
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
          <h3 className="text-sm font-semibold text-surface-200 mb-2">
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
