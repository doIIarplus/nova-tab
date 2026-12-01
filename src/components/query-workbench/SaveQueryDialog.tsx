import { useState } from "react";
import { Save, X, LayoutGrid, Layers, Info } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { usePageStore } from "@/stores/page-store.js";
import { useDerivedDatasetStore } from "@/stores/derived-dataset-store.js";
import { useToastStore } from "@/stores/toast-store.js";
import type { DataTable } from "@/core/types/common.js";
import type { TransformPipeline } from "@/core/types/transform.js";
import type { DisplayType } from "@/core/types/widget.js";
import type { SelectedSource } from "./DatasetSelector.js";

type SaveMode = "widget" | "derived";

interface SaveQueryDialogProps {
  onClose: () => void;
  sources: SelectedSource[];
  pipeline: TransformPipeline;
  sql?: string;
  mode: "visual" | "sql";
  result: DataTable | null;
}

const DISPLAY_TYPES: { id: DisplayType; label: string }[] = [
  { id: "table", label: "Table" },
  { id: "bar-chart", label: "Bar chart" },
  { id: "line-chart", label: "Line chart" },
  { id: "pie-chart", label: "Pie chart" },
  { id: "number-card", label: "Number card" },
  { id: "list", label: "List" },
  { id: "heatmap", label: "Heatmap" },
  { id: "timeline", label: "Timeline" },
];

const INPUT_CLS =
  "w-full bg-surface-800 border border-surface-700 rounded-md px-3 h-9 text-sm text-surface-100 placeholder:text-surface-500 " +
  "focus:outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30 transition-colors duration-150";
const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";

/** Pre-fill the new widget's field mapping from the result's columns so it
 *  renders immediately instead of opening as an unconfigured chart. */
function suggestDisplayOptions(displayType: DisplayType, result: DataTable | null): Record<string, unknown> {
  if (!result) return {};
  const fields = Object.keys(result.fields);
  const typeOf = (f: string) => result.fields[f]?.type;
  const numeric = fields.filter((f) => typeOf(f) === "number" || typeOf(f) === "currency");
  const strings = fields.filter((f) => typeOf(f) === "string" || typeOf(f) === "richtext");
  const dates = fields.filter((f) => typeOf(f) === "datetime");
  const firstNum = numeric[0] ?? fields[1] ?? fields[0];
  switch (displayType) {
    case "bar-chart":
      return { xField: strings[0] ?? dates[0] ?? fields[0], yFields: numeric.length ? numeric.slice(0, 4) : [firstNum] };
    case "line-chart":
      return { xField: dates[0] ?? strings[0] ?? fields[0], yFields: numeric.length ? numeric.slice(0, 4) : [firstNum] };
    case "pie-chart":
      return { nameField: strings[0] ?? fields[0], valueField: firstNum };
    case "number-card":
      return { valueField: firstNum };
    case "list":
      return { titleField: strings[0] ?? fields[0], subtitleField: strings[1], rightField: numeric[0] ?? dates[0] };
    case "heatmap":
      return { xField: strings[0] ?? fields[0], yField: strings[1] ?? fields[1] ?? fields[0], valueField: numeric[0] ?? fields[2] ?? fields[0] };
    case "timeline":
      return { startField: dates[0] ?? fields[0], titleField: strings[0] ?? fields[0] };
    default:
      return {};
  }
}

export function SaveQueryDialog({ onClose, sources, pipeline, sql, mode, result }: SaveQueryDialogProps) {
  const [saveMode, setSaveMode] = useState<SaveMode>("widget");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [displayType, setDisplayType] = useState<DisplayType>("table");
  const [touched, setTouched] = useState(false);
  const pages = usePageStore((s) => s.pages);
  const currentPageId = usePageStore((s) => s.currentPageId);
  const [pageId, setPageId] = useState(currentPageId);
  const addWidget = useWidgetStore((s) => s.addWidget);
  const addDataset = useDerivedDatasetStore((s) => s.addDataset);
  const addToast = useToastStore((s) => s.addToast);

  // SQL can't run inside a widget's own pipeline, so a SQL widget reads from
  // a saved query created alongside it.
  const widgetNeedsSavedQuery = mode === "sql";
  const nameError = touched && !name.trim() ? "Give it a name so you can find it later." : null;

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setTouched(true);
      return;
    }

    if (saveMode === "widget") {
      let dataSources = sources.map((s) => ({ connectorInstanceId: s.id, alias: s.alias }));
      let widgetPipeline: TransformPipeline = pipeline;

      if (widgetNeedsSavedQuery) {
        // Previously the widget got only the first source and an empty
        // pipeline — it silently showed raw data instead of the SQL result.
        const derivedId = addDataset({
          displayName: trimmed,
          description: `Created for the "${trimmed}" widget`,
          mode: "sql",
          sources: sources.map((s) => ({ connectorInstanceId: s.id, alias: s.alias })),
          sql,
          outputSchema: result?.fields,
        });
        dataSources = [{ connectorInstanceId: derivedId, alias: "query" }];
        widgetPipeline = { steps: [] };
      }

      addWidget(
        {
          instanceId: `wb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          pageId,
          title: trimmed,
          displayTypeId: displayType,
          layout: { x: 0, y: 0, w: 5, h: 3, minW: 2, minH: 2 },
          dataSources,
          pipeline: widgetPipeline,
          displayOptions: suggestDisplayOptions(displayType, result),
          hasInteractiveState: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        { autoPlace: true },
      );
      const pageName = pages.find((p) => p.id === pageId)?.name;
      addToast(
        pageId === currentPageId || !pageName ? `Added "${trimmed}" to the dashboard` : `Added "${trimmed}" to ${pageName}`,
        "success",
      );
    } else {
      addDataset({
        displayName: trimmed,
        description: description.trim() || undefined,
        mode: mode === "sql" ? "sql" : "pipeline",
        sources: sources.map((s) => ({ connectorInstanceId: s.id, alias: s.alias })),
        pipeline: mode === "visual" ? pipeline : undefined,
        sql: mode === "sql" ? sql : undefined,
        outputSchema: result?.fields,
      });
      addToast(`Saved "${trimmed}" — find it under Saved queries when adding data to a widget`, "success");
    }
    onClose();
  };

  return (
    <DialogOverlay onClose={onClose} label="Save query" className="fixed inset-0 z-[300] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <form
        onSubmit={(e) => { e.preventDefault(); handleSave(); }}
        className="relative bg-surface-900 ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60 w-full max-w-md p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-lg font-semibold text-surface-50">
              <Save size={20} className="text-accent-400" />
              Save query
            </h3>
            <p className="text-sm text-surface-400 mt-2">
              Add the results to your dashboard, or save the query to reuse as a data source.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className={cn("w-8 h-8 shrink-0 flex items-center justify-center rounded-lg text-surface-500 hover:text-surface-200 hover:bg-surface-800 transition-colors cursor-pointer", FOCUS_RING)}
          >
            <X size={20} />
          </button>
        </div>

        {/* Save mode toggle */}
        <div className="flex gap-1 mt-6 p-1 bg-surface-800 rounded-lg" role="radiogroup" aria-label="Save as">
          {([
            { id: "widget", label: "Widget", icon: <LayoutGrid size={14} /> },
            { id: "derived", label: "Saved query", icon: <Layers size={14} /> },
          ] as const).map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={saveMode === opt.id}
              onClick={() => setSaveMode(opt.id)}
              className={cn(
                "flex-1 flex items-center justify-center gap-1.5 px-3 h-8 text-sm rounded-md transition-colors cursor-pointer",
                FOCUS_RING,
                saveMode === opt.id
                  ? "bg-surface-700 text-surface-50 font-medium"
                  : "text-surface-400 hover:text-surface-200",
              )}
            >
              {opt.icon}
              {opt.label}
            </button>
          ))}
        </div>

        <div className="space-y-4 mt-6">
          <div>
            <label htmlFor="sqd-name" className="text-xs font-medium text-surface-300 mb-1 block">Name</label>
            <input
              id="sqd-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => setTouched(true)}
              placeholder={saveMode === "widget" ? "e.g. Spending by category" : "e.g. Monthly spending"}
              autoFocus
              aria-invalid={!!nameError}
              aria-describedby={nameError ? "sqd-name-error" : undefined}
              className={cn(INPUT_CLS, nameError && "border-danger-default focus:border-danger-default focus:ring-danger-default/30")}
            />
            {nameError && <p id="sqd-name-error" className="text-xs text-danger-default mt-1">{nameError}</p>}
          </div>

          {saveMode === "derived" && (
            <div>
              <label htmlFor="sqd-desc" className="text-xs font-medium text-surface-300 mb-1 block">
                Description <span className="font-normal text-surface-500">(optional)</span>
              </label>
              <input
                id="sqd-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What this query returns"
                className={INPUT_CLS}
              />
            </div>
          )}

          {saveMode === "widget" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sqd-type" className="text-xs font-medium text-surface-300 mb-1 block">Display as</label>
                  <select
                    id="sqd-type"
                    value={displayType}
                    onChange={(e) => setDisplayType(e.target.value as DisplayType)}
                    className={INPUT_CLS}
                  >
                    {DISPLAY_TYPES.map((dt) => (
                      <option key={dt.id} value={dt.id}>{dt.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="sqd-page" className="text-xs font-medium text-surface-300 mb-1 block">Page</label>
                  <select
                    id="sqd-page"
                    value={pageId}
                    onChange={(e) => setPageId(e.target.value)}
                    className={INPUT_CLS}
                  >
                    {pages.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              {widgetNeedsSavedQuery && (
                <p className="flex items-start gap-1.5 text-xs text-surface-400">
                  <Info size={12} className="mt-0.5 shrink-0 text-info-default" />
                  SQL is saved as a query the widget reads from. You can edit it later from Tables and saved queries.
                </p>
              )}
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 mt-6">
          <button
            type="button"
            onClick={onClose}
            className={cn("h-9 px-3 text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800 rounded-lg transition-colors cursor-pointer", FOCUS_RING)}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={cn("h-9 px-4 text-sm font-medium bg-accent-500 hover:bg-accent-400 active:bg-accent-600 text-white rounded-lg transition-colors cursor-pointer", FOCUS_RING)}
          >
            {saveMode === "widget" ? "Add to dashboard" : "Save query"}
          </button>
        </div>
      </form>
    </DialogOverlay>
  );
}
