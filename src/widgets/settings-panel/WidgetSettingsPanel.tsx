import { useState, useEffect } from "react";
import { X, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import type { WidgetConfig, WidgetStyle } from "@/core/types/widget.js";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type { TransformStep } from "@/core/types/transform.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { useConnectorStore, getStoredData } from "@/stores/connector-store.js";
import { useDerivedDatasetStore } from "@/stores/derived-dataset-store.js";
import { useManualDatasetStore } from "@/stores/manual-dataset-store.js";
import { inferOutputSchema } from "@/core/pipeline/schema-inference.js";
import { QueryTab } from "./query-builder/QueryTab.js";
import { NOTES_THEMES, getThemeById, resolveTheme, type NotesTheme } from "@/widgets/interactive/notes-editor/themes.js";
import { getWidgetDoc } from "@/core/docs/widget-docs.js";
import { getDisplayTypeOptions } from "@/components/WidgetPicker.js";
import { ACTIVITY_RING_COLORS } from "@/widgets/displays/health-helpers.js";

interface Props {
  config: WidgetConfig;
  onClose: () => void;
}

type Tab = "general" | "data" | "query" | "display" | "style" | "help";

export function WidgetSettingsPanel({ config, onClose }: Props) {
  const updateWidget = useWidgetStore((s) => s.updateWidget);
  const connectorInstances = useConnectorStore((s) => s.instances);
  const derivedDatasets = useDerivedDatasetStore((s) => s.datasets);
  const manualDatasets = useManualDatasetStore((s) => s.datasets);
  const [tab, setTab] = useState<Tab>("general");
  const [draft, setDraft] = useState<WidgetConfig>({ ...config });
  const [rawFields, setRawFields] = useState<Record<string, DataFieldDescriptor>>({});

  // Load available fields from connected data sources (connectors + derived + manual)
  useEffect(() => {
    (async () => {
      const allFields: Record<string, DataFieldDescriptor> = {};
      for (const ds of draft.dataSources) {
        if (ds.connectorInstanceId.startsWith("manual-")) {
          const manual = manualDatasets.find((d) => d.id === ds.connectorInstanceId);
          if (manual?.fields) {
            Object.assign(allFields, manual.fields);
          }
        } else if (ds.connectorInstanceId.startsWith("derived-")) {
          // Load schema from derived dataset config
          const derived = derivedDatasets.find((d) => d.id === ds.connectorInstanceId);
          if (derived?.outputSchema) {
            Object.assign(allFields, derived.outputSchema);
          }
        } else {
          const entry = await getStoredData(ds.connectorInstanceId);
          if (entry?.dataset.fields) {
            Object.assign(allFields, entry.dataset.fields);
          }
        }
      }
      setRawFields(allFields);
    })();
  }, [draft.dataSources, derivedDatasets, manualDatasets]);

  // Display tab sees output schema (after pipeline), Query tab sees raw fields
  const availableFields = draft.pipeline.steps.length > 0
    ? inferOutputSchema(rawFields, draft.pipeline.steps)
    : rawFields;

  const save = () => {
    updateWidget(config.instanceId, draft);
    onClose();
  };

  const updateDraft = (updates: Partial<WidgetConfig>) => {
    setDraft((d) => ({ ...d, ...updates }));
  };

  const updateStyle = (updates: Partial<WidgetStyle>) => {
    setDraft((d) => ({ ...d, style: { ...d.style, ...updates } }));
  };

  const updateDisplayOption = (key: string, value: unknown) => {
    setDraft((d) => ({
      ...d,
      displayOptions: { ...d.displayOptions, [key]: value },
    }));
  };

  const updatePipeline = (steps: TransformStep[]) => {
    setDraft((d) => ({
      ...d,
      pipeline: { ...d.pipeline, steps },
    }));
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: "general", label: "General" },
    { id: "data", label: "Data" },
    { id: "query", label: "Query" },
    { id: "display", label: "Display" },
    { id: "style", label: "Style" },
    { id: "help", label: "Help" },
  ];

  return (
    <DialogOverlay onClose={onClose} label="Widget Settings" className="fixed inset-0 z-[200] flex items-center justify-center">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface-900 border border-surface-700/50 rounded-2xl shadow-2xl w-[540px] max-w-[95vw] max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-surface-800">
          <h2 className="text-sm font-medium text-surface-200">Widget Settings</h2>
          <button onClick={onClose} aria-label="Close settings" className="text-surface-500 hover:text-surface-200 cursor-pointer transition-colors">
            <X size={16} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-surface-800">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "flex-1 px-3 py-2 text-xs font-medium transition-colors",
                tab === t.id
                  ? "text-accent-400 border-b-2 border-accent-400"
                  : "text-surface-500 hover:text-surface-300",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto p-5 space-y-3">
          {tab === "general" && (
            <>
              <Field label="Title">
                <input
                  value={draft.title}
                  onChange={(e) => updateDraft({ title: e.target.value })}
                  className="input"
                />
              </Field>
              <Field label="Display Type">
                <select
                  value={draft.displayTypeId}
                  onChange={(e) => updateDraft({ displayTypeId: e.target.value as any })}
                  className="input"
                >
                  {(() => {
                    const options = getDisplayTypeOptions();
                    const categories = [...new Set(options.map((o) => o.category))];
                    return categories.map((cat) => (
                      <optgroup key={cat} label={cat}>
                        {options
                          .filter((o) => o.category === cat)
                          .map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                      </optgroup>
                    ));
                  })()}
                </select>
              </Field>
            </>
          )}

          {tab === "data" && (
            <>
              <p className="text-xs text-surface-500">
                Connect data sources to this widget — connectors or saved queries.
              </p>
              {draft.dataSources.map((ds, i) => {
                const connectorName = connectorInstances.find((c) => c.instanceId === ds.connectorInstanceId)?.displayName;
                const derivedName = derivedDatasets.find((d) => d.id === ds.connectorInstanceId)?.displayName;
                const manualName = manualDatasets.find((d) => d.id === ds.connectorInstanceId)?.displayName;
                const isDerived = ds.connectorInstanceId.startsWith("derived-");
                const isManual = ds.connectorInstanceId.startsWith("manual-");
                return (
                  <div key={i} className="flex items-center gap-2 bg-surface-800/50 rounded-lg px-3 py-2">
                    {isDerived && <span className="text-xs bg-purple-500/20 text-purple-300 px-1.5 py-0.5 rounded-full shrink-0">query</span>}
                    {isManual && <span className="text-xs bg-teal-500/20 text-teal-300 px-1.5 py-0.5 rounded-full shrink-0">table</span>}
                    <span className="text-sm text-surface-300 flex-1 truncate">
                      {connectorName ?? derivedName ?? manualName ?? ds.connectorInstanceId}
                    </span>
                    <button
                      onClick={() => {
                        const newSources = [...draft.dataSources];
                        newSources.splice(i, 1);
                        updateDraft({ dataSources: newSources });
                      }}
                      className="text-surface-600 hover:text-red-400"
                    >
                      <X size={12} />
                    </button>
                  </div>
                );
              })}
              <select
                value=""
                onChange={(e) => {
                  if (!e.target.value) return;
                  updateDraft({
                    dataSources: [
                      ...draft.dataSources,
                      { connectorInstanceId: e.target.value },
                    ],
                  });
                }}
                className="input"
              >
                <option value="">Add data source...</option>
                {connectorInstances.length > 0 && (
                  <optgroup label="Connectors">
                    {connectorInstances.map((c) => (
                      <option key={c.instanceId} value={c.instanceId}>
                        {c.displayName}
                      </option>
                    ))}
                  </optgroup>
                )}
                {manualDatasets.length > 0 && (
                  <optgroup label="Tables">
                    {manualDatasets.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.displayName}
                      </option>
                    ))}
                  </optgroup>
                )}
                {derivedDatasets.length > 0 && (
                  <optgroup label="Saved Queries">
                    {derivedDatasets.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.displayName}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </>
          )}

          {tab === "query" && (
            <QueryTab
              displayType={draft.displayTypeId}
              pipeline={draft.pipeline}
              fields={rawFields}
              onUpdatePipeline={updatePipeline}
              onUpdateDisplayOption={updateDisplayOption}
            />
          )}

          {tab === "display" && (
            <DisplaySettings
              displayType={draft.displayTypeId}
              options={draft.displayOptions}
              availableFields={availableFields}
              onChange={updateDisplayOption}
            />
          )}

          {tab === "help" && (
            <HelpTabContent displayTypeId={draft.displayTypeId} />
          )}

          {tab === "style" && (
            <>
              <Field label="Background Color">
                <input
                  value={draft.style?.backgroundColor ?? ""}
                  onChange={(e) => updateStyle({ backgroundColor: e.target.value || undefined })}
                  placeholder="transparent"
                  className="input"
                />
              </Field>
              <Field label="Header Color">
                <input
                  value={draft.style?.headerColor ?? ""}
                  onChange={(e) => updateStyle({ headerColor: e.target.value || undefined })}
                  className="input"
                />
              </Field>
              <Field label="Border Radius">
                <input
                  type="number"
                  value={draft.style?.borderRadius ?? 12}
                  onChange={(e) => updateStyle({ borderRadius: Number(e.target.value) })}
                  className="input"
                />
              </Field>
              <Field label="Show Header">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={draft.style?.showHeader ?? true}
                    onChange={(e) => updateStyle({ showHeader: e.target.checked })}
                  />
                  <span className="text-sm text-surface-300">Visible</span>
                </label>
              </Field>
              <Field label="Opacity">
                <input
                  type="range"
                  min="0.1"
                  max="1"
                  step="0.05"
                  value={draft.style?.opacity ?? 1}
                  onChange={(e) => updateStyle({ opacity: Number(e.target.value) })}
                  className="w-full"
                />
              </Field>
              <Field label={`Content Scale (${draft.style?.fontSize ? Math.round((draft.style.fontSize / 16) * 100) + "%" : "100%"})`}>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min="10"
                    max="32"
                    step="1"
                    value={draft.style?.fontSize ?? 16}
                    onChange={(e) => updateStyle({ fontSize: Number(e.target.value) })}
                    className="flex-1"
                  />
                  <button
                    onClick={() => updateStyle({ fontSize: undefined })}
                    className="text-xs text-surface-500 hover:text-surface-300 transition-colors cursor-pointer px-1.5 py-0.5 rounded border border-surface-700/50 hover:border-surface-600/50"
                  >
                    Reset
                  </button>
                </div>
              </Field>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-surface-800">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-sm text-surface-400 hover:text-surface-200 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={save}
            className="px-4 py-1.5 text-sm text-white bg-accent-500 hover:bg-accent-600 rounded-lg transition-colors"
          >
            Save
          </button>
        </div>
      </div>

      <style>{`
        .input {
          width: 100%;
          background: var(--color-surface-800);
          border: 1px solid var(--color-surface-700);
          border-radius: 8px;
          padding: 6px 12px;
          font-size: 13px;
          color: var(--color-surface-100);
        }
        .input:focus {
          outline: none;
          border-color: var(--color-accent-500);
        }
      `}</style>
    </DialogOverlay>
  );
}

// ─── Widget-specific Display Settings ───────────────────

function DisplaySettings({
  displayType,
  options,
  availableFields,
  onChange,
}: {
  displayType: string;
  options: Record<string, unknown>;
  availableFields: Record<string, DataFieldDescriptor>;
  onChange: (key: string, value: unknown) => void;
}) {
  const fieldNames = Object.keys(availableFields);
  const numericFields = fieldNames.filter((f) => {
    const t = availableFields[f]?.type;
    return t === "number" || t === "currency";
  });
  const dateFields = fieldNames.filter((f) => availableFields[f]?.type === "datetime");
  const stringFields = fieldNames.filter((f) => {
    const t = availableFields[f]?.type;
    return t === "string" || t === "richtext" || t === "url";
  });

  switch (displayType) {
    case "clock":
      return (
        <ClockDisplaySettings options={options} onChange={onChange} />
      );

    case "greeting":
      return (
        <GreetingDisplaySettings options={options} onChange={onChange} />
      );

    case "number-card":
      return (
        <>
          <FieldSelect label="Value field" value={String(options.valueField ?? "")} fields={numericFields.length ? numericFields : fieldNames} onChange={(v) => onChange("valueField", v)} />
          <Field label="Format">
            <select value={String(options.format ?? "number")} onChange={(e) => onChange("format", e.target.value)} className="input">
              <option value="number">Number</option>
              <option value="currency">Currency</option>
              <option value="percent">Percent</option>
            </select>
          </Field>
          <Field label="Decimal places">
            <input type="number" min="0" max="6" value={Number(options.decimals ?? 0)} onChange={(e) => onChange("decimals", Number(e.target.value))} className="input" />
          </Field>
          <Field label="Prefix">
            <input value={String(options.prefix ?? "")} onChange={(e) => onChange("prefix", e.target.value)} placeholder="e.g. $" className="input" />
          </Field>
          <Field label="Suffix">
            <input value={String(options.suffix ?? "")} onChange={(e) => onChange("suffix", e.target.value)} placeholder="e.g. %" className="input" />
          </Field>
          <Field label="Subtitle">
            <input value={String(options.subtitle ?? "")} onChange={(e) => onChange("subtitle", e.target.value)} className="input" />
          </Field>
          <FieldSelect label="Trend field (sparkline)" value={String(options.trendField ?? "")} fields={numericFields.length ? numericFields : fieldNames} optional onChange={(v) => onChange("trendField", v || undefined)} />
        </>
      );

    case "table":
      return (
        <>
          <Toggle label="Striped rows" checked={options.striped !== false} onChange={(v) => onChange("striped", v)} />
          <Toggle label="Compact" checked={Boolean(options.compact)} onChange={(v) => onChange("compact", v)} />
          {fieldNames.length > 0 && (
            <Field label="Visible columns">
              <p className="text-xs text-surface-600 mb-1">Leave unchecked to show all</p>
              <div className="space-y-1 max-h-[140px] overflow-auto">
                {fieldNames.map((f) => {
                  const cols = (options.columns as string[] | undefined) ?? [];
                  const checked = cols.length === 0 || cols.includes(f);
                  return (
                    <label key={f} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          let newCols = cols.length === 0 ? [...fieldNames] : [...cols];
                          if (e.target.checked) {
                            if (!newCols.includes(f)) newCols.push(f);
                          } else {
                            newCols = newCols.filter((c) => c !== f);
                          }
                          onChange("columns", newCols);
                        }}
                      />
                      <span className="text-xs text-surface-300">{availableFields[f]?.label ?? f}</span>
                    </label>
                  );
                })}
              </div>
            </Field>
          )}
        </>
      );

    case "list":
      return (
        <>
          <FieldSelect label="Title field" value={String(options.titleField ?? "")} fields={fieldNames} onChange={(v) => onChange("titleField", v)} />
          <FieldSelect label="Subtitle field" value={String(options.subtitleField ?? "")} fields={fieldNames} optional onChange={(v) => onChange("subtitleField", v || undefined)} />
          <FieldSelect label="Right-side value" value={String(options.rightField ?? "")} fields={fieldNames} optional onChange={(v) => onChange("rightField", v || undefined)} />
        </>
      );

    case "bar-chart":
      return (
        <BarChartConfig
          options={options}
          fieldNames={fieldNames}
          numericFields={numericFields}
          onChange={onChange}
        />
      );

    case "line-chart":
      return (
        <LineChartConfig
          options={options}
          fieldNames={fieldNames}
          numericFields={numericFields}
          onChange={onChange}
        />
      );

    case "pie-chart":
      return (
        <>
          <FieldSelect label="Name field" value={String(options.nameField ?? "")} fields={stringFields.length ? stringFields : fieldNames} onChange={(v) => onChange("nameField", v)} />
          <FieldSelect label="Value field" value={String(options.valueField ?? "")} fields={numericFields.length ? numericFields : fieldNames} onChange={(v) => onChange("valueField", v)} />
          <Toggle label="Show legend" checked={options.showLegend !== false} onChange={(v) => onChange("showLegend", v)} />
          <Toggle label="Show data labels" checked={Boolean(options.showDataLabels)} onChange={(v) => onChange("showDataLabels", v)} />
          <Field label="Chart title (shown without header)">
            <input type="text" className="input" value={String(options.chartTitle ?? "")} onChange={(e) => onChange("chartTitle", e.target.value)} placeholder="Optional title" />
          </Field>
        </>
      );

    case "heatmap":
      return (
        <>
          <FieldSelect label="X axis" value={String(options.xField ?? "")} fields={fieldNames} onChange={(v) => onChange("xField", v)} />
          <FieldSelect label="Y axis" value={String(options.yField ?? "")} fields={fieldNames} onChange={(v) => onChange("yField", v)} />
          <FieldSelect label="Value field" value={String(options.valueField ?? "")} fields={numericFields.length ? numericFields : fieldNames} onChange={(v) => onChange("valueField", v)} />
          <Field label="Color scale">
            <select value={String(options.colorScale ?? "blue")} onChange={(e) => onChange("colorScale", e.target.value)} className="input">
              <option value="blue">Blue</option>
              <option value="green">Green</option>
              <option value="red">Red</option>
              <option value="purple">Purple</option>
              <option value="orange">Orange</option>
            </select>
          </Field>
        </>
      );

    case "calendar-view":
      return (
        <>
          <Field label="Days to show">
            <select value={Number(options.daysToShow ?? 7)} onChange={(e) => onChange("daysToShow", Number(e.target.value))} className="input">
              <option value={5}>5 (weekdays)</option>
              <option value={7}>7 (full week)</option>
            </select>
          </Field>
          <Field label="Week starts on">
            <select value={Number(options.weekStartsOn ?? 0)} onChange={(e) => onChange("weekStartsOn", Number(e.target.value))} className="input">
              <option value={0}>Sunday</option>
              <option value={1}>Monday</option>
            </select>
          </Field>
          <Field label="Text size">
            <select value={String(options.textSize ?? "base")} onChange={(e) => onChange("textSize", e.target.value)} className="input">
              <option value="sm">Small</option>
              <option value="base">Base</option>
              <option value="lg">Large</option>
              <option value="xl">Extra Large</option>
            </select>
          </Field>
          <FieldSelect label="Date field" value={String(options.dateField ?? "startTime")} fields={dateFields.length ? dateFields : fieldNames} onChange={(v) => onChange("dateField", v)} />
          <FieldSelect label="End date field" value={String(options.endDateField ?? "endTime")} fields={dateFields.length ? dateFields : fieldNames} onChange={(v) => onChange("endDateField", v)} />
          <FieldSelect label="Title field" value={String(options.titleField ?? "title")} fields={stringFields.length ? stringFields : fieldNames} onChange={(v) => onChange("titleField", v)} />
          <FieldSelect label="All-day field" value={String(options.allDayField ?? "isAllDay")} fields={fieldNames} optional onChange={(v) => onChange("allDayField", v)} />
        </>
      );

    case "timeline":
      return (
        <>
          <FieldSelect label="Date field" value={String(options.startField ?? "startTime")} fields={dateFields.length ? dateFields : fieldNames} onChange={(v) => onChange("startField", v)} />
          <FieldSelect label="Title field" value={String(options.titleField ?? "title")} fields={stringFields.length ? stringFields : fieldNames} onChange={(v) => onChange("titleField", v)} />
          <FieldSelect label="Category field" value={String(options.categoryField ?? "")} fields={fieldNames} optional onChange={(v) => onChange("categoryField", v || undefined)} />
          <Field label="Empty message">
            <input value={String(options.emptyMessage ?? "No upcoming items")} onChange={(e) => onChange("emptyMessage", e.target.value)} className="input" />
          </Field>
        </>
      );

    case "markdown":
      return (
        <>
          <FieldSelect label="Content field" value={String(options.contentField ?? "responseText")} fields={fieldNames} onChange={(v) => onChange("contentField", v)} />
          <Field label="Static content (fallback)">
            <textarea
              value={String(options.staticContent ?? "")}
              onChange={(e) => onChange("staticContent", e.target.value)}
              rows={4}
              placeholder="Markdown text if no data source"
              className="input resize-none"
            />
          </Field>
          <Field label="Font">
            <select value={String(options.fontFamily ?? "sans")} onChange={(e) => onChange("fontFamily", e.target.value)} className="input">
              <option value="sans">Sans-serif</option>
              <option value="serif">Serif</option>
              <option value="mono">Monospace</option>
              <option value="cursive">Cursive</option>
            </select>
          </Field>
          <Field label="Font size">
            <select value={String(options.fontSize ?? "sm")} onChange={(e) => onChange("fontSize", e.target.value)} className="input">
              <option value="xs">Extra Small</option>
              <option value="sm">Small</option>
              <option value="base">Medium</option>
              <option value="lg">Large</option>
              <option value="xl">Extra Large</option>
              <option value="2xl">2X Large</option>
            </select>
          </Field>
          <Field label="Font weight">
            <select value={String(options.fontWeight ?? "normal")} onChange={(e) => onChange("fontWeight", e.target.value)} className="input">
              <option value="light">Light</option>
              <option value="normal">Normal</option>
              <option value="medium">Medium</option>
              <option value="bold">Bold</option>
            </select>
          </Field>
          <Field label="Alignment">
            <div className="flex gap-1">
              {[
                { value: "left", label: "Left" },
                { value: "center", label: "Center" },
                { value: "right", label: "Right" },
              ].map((a) => (
                <button
                  key={a.value}
                  onClick={() => onChange("textAlign", a.value)}
                  className={`flex-1 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    (options.textAlign ?? "left") === a.value
                      ? "bg-accent-500/20 text-accent-400 border border-accent-500/30"
                      : "bg-surface-850 text-surface-400 border border-surface-700/50 hover:text-surface-300"
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Text color">
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={String(options.textColor ?? "#c4c7d0")}
                onChange={(e) => onChange("textColor", e.target.value)}
                className="w-8 h-8 rounded border border-surface-700 cursor-pointer"
              />
              <input
                value={String(options.textColor ?? "")}
                onChange={(e) => onChange("textColor", e.target.value || undefined)}
                placeholder="Default"
                className="input flex-1"
              />
            </div>
          </Field>
          <Toggle label="Italic" checked={Boolean(options.italic)} onChange={(v) => onChange("italic", v)} />
          <Field label="Line height">
            <select value={String(options.lineHeight ?? "relaxed")} onChange={(e) => onChange("lineHeight", e.target.value)} className="input">
              <option value="tight">Tight</option>
              <option value="normal">Normal</option>
              <option value="relaxed">Relaxed</option>
              <option value="loose">Loose</option>
            </select>
          </Field>
        </>
      );

    case "chat":
      return (
        <>
          <Field label="Model">
            <select value={String(options.model ?? "claude-haiku-4-5-20251001")} onChange={(e) => onChange("model", e.target.value)} className="input">
              <option value="claude-haiku-4-5-20251001">Claude Haiku 4.5</option>
              <option value="claude-sonnet-4-6-20250514">Claude Sonnet 4.6</option>
            </select>
          </Field>
          <Field label="System prompt">
            <textarea
              value={String(options.systemPrompt ?? "")}
              onChange={(e) => onChange("systemPrompt", e.target.value)}
              rows={3}
              className="input resize-none"
            />
          </Field>
          <Field label="Max tokens">
            <input type="number" value={Number(options.maxTokens ?? 1024)} onChange={(e) => onChange("maxTokens", Number(e.target.value))} min={1} max={8192} className="input" />
          </Field>
        </>
      );

    case "notes":
      return <NotesDisplaySettings options={options} onChange={onChange} />;

    case "accounts":
      return (
        <AccountsDisplaySettings options={options} availableFields={availableFields} onChange={onChange} />
      );

    case "credit-cards":
      return (
        <CreditCardDisplaySettings options={options} availableFields={availableFields} onChange={onChange} />
      );

    case "card-benefits":
      return (
        <CardBenefitsDisplaySettings options={options} onChange={onChange} />
      );

    case "quick-links":
      return (
        <QuickLinksDisplaySettings options={options} onChange={onChange} />
      );

    case "search":
      return (
        <SearchDisplaySettings options={options} onChange={onChange} />
      );

    case "stock":
      return (
        <StockDisplaySettings options={options} onChange={onChange} />
      );

    case "apple-health-ring":
      return (
        <>
          <Field label="Move goal (kcal)">
            <input type="number" min={50} step={50} value={Number(options.moveGoal ?? 500)} onChange={(e) => onChange("moveGoal", Number(e.target.value))} className="input" />
          </Field>
          <Field label="Exercise goal (min)">
            <input type="number" min={1} value={Number(options.exerciseGoal ?? 30)} onChange={(e) => onChange("exerciseGoal", Number(e.target.value))} className="input" />
          </Field>
          <Field label="Stand goal (hours)">
            <input type="number" min={1} max={24} value={Number(options.standGoal ?? 8)} onChange={(e) => onChange("standGoal", Number(e.target.value))} className="input" />
          </Field>
          <ColorField label="Move ring color" value={options.moveColor as string | undefined} fallback={ACTIVITY_RING_COLORS.move} onChange={(v) => onChange("moveColor", v)} />
          <ColorField label="Exercise ring color" value={options.exerciseColor as string | undefined} fallback={ACTIVITY_RING_COLORS.exercise} onChange={(v) => onChange("exerciseColor", v)} />
          <ColorField label="Stand ring color" value={options.standColor as string | undefined} fallback={ACTIVITY_RING_COLORS.stand} onChange={(v) => onChange("standColor", v)} />
          <Field label="Move metric name">
            <input value={String(options.moveMetric ?? "active_energy")} onChange={(e) => onChange("moveMetric", e.target.value)} className="input" />
          </Field>
          <Field label="Exercise metric name">
            <input value={String(options.exerciseMetric ?? "apple_exercise_time")} onChange={(e) => onChange("exerciseMetric", e.target.value)} className="input" />
          </Field>
          <Field label="Stand metric name">
            <input value={String(options.standMetric ?? "apple_stand_hour")} onChange={(e) => onChange("standMetric", e.target.value)} className="input" />
          </Field>
        </>
      );

    case "apple-health-hr-zones":
      return (
        <>
          <Field label="Age">
            <input type="number" min={10} max={120} value={Number(options.age ?? 30)} onChange={(e) => onChange("age", Number(e.target.value))} className="input" />
          </Field>
          <Field label="Max HR override (bpm, 0 = auto from age)">
            <input type="number" min={0} max={250} value={Number(options.maxHR ?? 0)} onChange={(e) => onChange("maxHR", Number(e.target.value))} className="input" />
          </Field>
        </>
      );

    case "apple-health-body-comp":
      return (
        <>
          <Field label="Weight unit">
            <select value={String(options.weightUnit ?? "lb")} onChange={(e) => onChange("weightUnit", e.target.value)} className="input">
              <option value="lb">Pounds (lb)</option>
              <option value="kg">Kilograms (kg)</option>
            </select>
          </Field>
          <Field label="Weight goal (optional)">
            <input type="number" step="0.1" value={options.weightGoal != null ? Number(options.weightGoal) : ""} onChange={(e) => onChange("weightGoal", e.target.value === "" ? undefined : Number(e.target.value))} className="input" />
          </Field>
          <Field label="Body-fat goal % (optional)">
            <input type="number" step="0.1" min={0} max={60} value={options.bodyFatGoal != null ? Number(options.bodyFatGoal) : ""} onChange={(e) => onChange("bodyFatGoal", e.target.value === "" ? undefined : Number(e.target.value))} className="input" />
          </Field>
          <Field label="BMI goal (optional)">
            <input type="number" step="0.1" min={10} max={60} value={options.bmiGoal != null ? Number(options.bmiGoal) : ""} onChange={(e) => onChange("bmiGoal", e.target.value === "" ? undefined : Number(e.target.value))} className="input" />
          </Field>
          <Field label="Trend window (days)">
            <input type="number" min={7} max={730} value={Number(options.chartDays ?? 90)} onChange={(e) => onChange("chartDays", Number(e.target.value))} className="input" />
          </Field>
          <ColorField label="Weight color" value={options.weightColor as string | undefined} fallback="#3b82f6" onChange={(v) => onChange("weightColor", v)} />
          <ColorField label="Body-fat color" value={options.bodyFatColor as string | undefined} fallback="#f59e0b" onChange={(v) => onChange("bodyFatColor", v)} />
          <ColorField label="BMI color" value={options.bmiColor as string | undefined} fallback="#8b5cf6" onChange={(v) => onChange("bmiColor", v)} />
          <Field label="Weight metric name">
            <input value={String(options.weightMetric ?? "weight_body_mass")} onChange={(e) => onChange("weightMetric", e.target.value)} className="input" />
          </Field>
          <Field label="Body-fat metric name">
            <input value={String(options.bodyFatMetric ?? "body_fat_percentage")} onChange={(e) => onChange("bodyFatMetric", e.target.value)} className="input" />
          </Field>
          <Field label="BMI metric name">
            <input value={String(options.bmiMetric ?? "body_mass_index")} onChange={(e) => onChange("bmiMetric", e.target.value)} className="input" />
          </Field>
        </>
      );

    case "workout-calendar-heatmap":
      return (
        <>
          <Field label="Weeks to display">
            <input type="number" min={4} max={104} value={Number(options.weeks ?? 26)} onChange={(e) => onChange("weeks", Number(e.target.value))} className="input" />
          </Field>
          <ColorField label="Cell color" value={options.color as string | undefined} fallback="#22c55e" onChange={(v) => onChange("color", v)} />
          <FieldSelect label="Date field" value={String(options.dateField ?? "date")} fields={dateFields.length ? dateFields : fieldNames} onChange={(v) => onChange("dateField", v)} />
          <FieldSelect label="Intensity field (optional)" value={String(options.intensityField ?? "")} fields={numericFields.length ? numericFields : fieldNames} optional onChange={(v) => onChange("intensityField", v || undefined)} />
        </>
      );

    case "hevy-pr-tracker":
      return (
        <>
          <Field label="Top exercises to show">
            <input type="number" min={1} max={30} value={Number(options.topN ?? 8)} onChange={(e) => onChange("topN", Number(e.target.value))} className="input" />
          </Field>
          <Field label='"Recent PR" window (days)'>
            <input type="number" min={1} max={365} value={Number(options.recentDays ?? 30)} onChange={(e) => onChange("recentDays", Number(e.target.value))} className="input" />
          </Field>
        </>
      );

    case "hevy-pr-timeline":
      return (
        <>
          <Field label="Window (days)">
            <input type="number" min={7} max={3650} value={Number(options.windowDays ?? 365)} onChange={(e) => onChange("windowDays", Number(e.target.value))} className="input" />
          </Field>
          <Field label="PR types to show">
            <div className="space-y-1">
              {[
                { value: "1rm", label: "1RM (estimated)" },
                { value: "volume", label: "Set volume" },
                { value: "reps", label: "Rep PRs" },
              ].map((t) => {
                const current = Array.isArray(options.prTypes) && (options.prTypes as string[]).length > 0
                  ? (options.prTypes as string[])
                  : ["1rm", "volume", "reps"];
                const checked = current.includes(t.value);
                return (
                  <label key={t.value} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        let next = [...current];
                        if (e.target.checked) {
                          if (!next.includes(t.value)) next.push(t.value);
                        } else {
                          next = next.filter((v) => v !== t.value);
                        }
                        onChange("prTypes", next);
                      }}
                    />
                    <span className="text-xs text-surface-300">{t.label}</span>
                  </label>
                );
              })}
            </div>
          </Field>
        </>
      );

    case "hevy-split-frequency":
      return (
        <>
          <Field label="Weeks in trend">
            <input type="number" min={1} max={52} value={Number(options.weeksToTrend ?? 4)} onChange={(e) => onChange("weeksToTrend", Number(e.target.value))} className="input" />
          </Field>
          <Field label="Week starts on">
            <select value={Number(options.weekStartsOn ?? 1)} onChange={(e) => onChange("weekStartsOn", Number(e.target.value))} className="input">
              <option value={0}>Sunday</option>
              <option value={1}>Monday</option>
            </select>
          </Field>
        </>
      );

    case "hevy-streak":
      return (
        <>
          <Field label="Weekly workout goal">
            <input type="number" min={1} max={14} value={Number(options.weeklyGoal ?? 3)} onChange={(e) => onChange("weeklyGoal", Number(e.target.value))} className="input" />
          </Field>
          <Field label="Week starts on">
            <select value={Number(options.weekStartsOn ?? 1)} onChange={(e) => onChange("weekStartsOn", Number(e.target.value))} className="input">
              <option value={0}>Sunday</option>
              <option value={1}>Monday</option>
            </select>
          </Field>
        </>
      );

    case "hevy-weekly-volume":
      return (
        <>
          <Field label="Weeks to show">
            <input type="number" min={2} max={104} value={Number(options.weeks ?? 12)} onChange={(e) => onChange("weeks", Number(e.target.value))} className="input" />
          </Field>
          <Field label="Metric">
            <select value={String(options.metric ?? "volume")} onChange={(e) => onChange("metric", e.target.value)} className="input">
              <option value="volume">Volume (reps × weight)</option>
              <option value="sets">Sets</option>
              <option value="workouts">Workouts</option>
              <option value="duration">Duration (min)</option>
            </select>
          </Field>
          <Field label="Week starts on">
            <select value={Number(options.weekStartsOn ?? 1)} onChange={(e) => onChange("weekStartsOn", Number(e.target.value))} className="input">
              <option value={0}>Sunday</option>
              <option value={1}>Monday</option>
            </select>
          </Field>
        </>
      );

    case "hevy-last-workout":
      return (
        <Field label="Top-set metric">
          <select value={String(options.topSetMetric ?? "e1rm")} onChange={(e) => onChange("topSetMetric", e.target.value)} className="input">
            <option value="e1rm">Estimated 1RM</option>
            <option value="volume">Set volume</option>
            <option value="weight">Heaviest weight</option>
          </select>
        </Field>
      );

    case "hevy-1rm-trend":
      return (
        <>
          <Field label="Exercise name">
            <input value={String(options.exercise ?? "")} onChange={(e) => onChange("exercise", e.target.value)} placeholder="e.g. Bench Press (Barbell)" className="input" />
          </Field>
          <Field label="Window (days)">
            <input type="number" min={7} max={3650} value={Number(options.windowDays ?? 180)} onChange={(e) => onChange("windowDays", Number(e.target.value))} className="input" />
          </Field>
          <Toggle label="Show rolling average" checked={options.showRollingAvg !== false} onChange={(v) => onChange("showRollingAvg", v)} />
        </>
      );

    case "hevy-time-heatmap":
      return (
        <>
          <Field label="Window (days)">
            <input type="number" min={7} max={730} value={Number(options.windowDays ?? 90)} onChange={(e) => onChange("windowDays", Number(e.target.value))} className="input" />
          </Field>
          <Field label="Week starts on">
            <select value={Number(options.weekStartsOn ?? 1)} onChange={(e) => onChange("weekStartsOn", Number(e.target.value))} className="input">
              <option value={0}>Sunday</option>
              <option value={1}>Monday</option>
            </select>
          </Field>
          <ColorField label="Cell color" value={options.cellColor as string | undefined} fallback="#22c55e" onChange={(v) => onChange("cellColor", v)} />
        </>
      );

    case "hevy-plateau-flags":
      return (
        <>
          <Field label="Stale threshold (weeks)">
            <input type="number" min={1} max={52} value={Number(options.staleWeeks ?? 6)} onChange={(e) => onChange("staleWeeks", Number(e.target.value))} className="input" />
          </Field>
          <Field label="Minimum sessions in window">
            <input type="number" min={1} max={50} value={Number(options.minSessions ?? 3)} onChange={(e) => onChange("minSessions", Number(e.target.value))} className="input" />
          </Field>
          <Field label="Window (days)">
            <input type="number" min={14} max={730} value={Number(options.windowDays ?? 120)} onChange={(e) => onChange("windowDays", Number(e.target.value))} className="input" />
          </Field>
        </>
      );

    case "hevy-muscle-balance":
      return (
        <>
          <Field label="Weeks of history">
            <input type="number" min={2} max={52} value={Number(options.weeks ?? 8)} onChange={(e) => onChange("weeks", Number(e.target.value))} className="input" />
          </Field>
          <Field label="Volume metric">
            <select value={String(options.volumeMetric ?? "tonnage")} onChange={(e) => onChange("volumeMetric", e.target.value)} className="input">
              <option value="tonnage">Tonnage (reps × weight)</option>
              <option value="sets">Sets</option>
            </select>
          </Field>
          <Field label="Secondary-muscle credit (0–1)">
            <input type="number" step="0.05" min={0} max={1} value={Number(options.secondaryCredit ?? 0.5)} onChange={(e) => onChange("secondaryCredit", Number(e.target.value))} className="input" />
          </Field>
          <Field label="Week starts on">
            <select value={Number(options.weekStartsOn ?? 1)} onChange={(e) => onChange("weekStartsOn", Number(e.target.value))} className="input">
              <option value={0}>Sunday</option>
              <option value={1}>Monday</option>
            </select>
          </Field>
        </>
      );

    case "hevy-weekly-recap":
      return (
        <>
          <Field label="Compare against">
            <select value={String(options.compareTo ?? "prev-week")} onChange={(e) => onChange("compareTo", e.target.value)} className="input">
              <option value="prev-week">Previous week</option>
              <option value="4wk-avg">4-week average</option>
              <option value="12wk-avg">12-week average</option>
            </select>
          </Field>
          <Field label="Week starts on">
            <select value={Number(options.weekStartsOn ?? 1)} onChange={(e) => onChange("weekStartsOn", Number(e.target.value))} className="input">
              <option value={0}>Sunday</option>
              <option value={1}>Monday</option>
            </select>
          </Field>
        </>
      );

    case "hevy-set-quality":
      return (
        <Field label="Window (days)">
          <input type="number" min={7} max={365} value={Number(options.windowDays ?? 30)} onChange={(e) => onChange("windowDays", Number(e.target.value))} className="input" />
        </Field>
      );

    case "hevy-volume-goal":
      return (
        <>
          <Field label="Weekly volume goal">
            <input type="number" min={1000} step={500} value={Number(options.volumeGoal ?? 20000)} onChange={(e) => onChange("volumeGoal", Number(e.target.value))} className="input" />
          </Field>
          <Field label="Weekly workouts goal">
            <input type="number" min={1} max={14} value={Number(options.workoutsGoal ?? 3)} onChange={(e) => onChange("workoutsGoal", Number(e.target.value))} className="input" />
          </Field>
          <Field label="Week starts on">
            <select value={Number(options.weekStartsOn ?? 1)} onChange={(e) => onChange("weekStartsOn", Number(e.target.value))} className="input">
              <option value={0}>Sunday</option>
              <option value={1}>Monday</option>
            </select>
          </Field>
        </>
      );

    case "hevy-muscle-map":
      return (
        <>
          <Field label="View">
            <select value={String(options.view ?? "both")} onChange={(e) => onChange("view", e.target.value)} className="input">
              <option value="both">Front + back</option>
              <option value="front">Front only</option>
              <option value="back">Back only</option>
            </select>
          </Field>
          <Field label="Metric">
            <select value={String(options.metric ?? "volume")} onChange={(e) => onChange("metric", e.target.value)} className="input">
              <option value="volume">Volume (reps × weight)</option>
              <option value="sets">Sets</option>
            </select>
          </Field>
          <Field label="Secondary-muscle credit (0–1)">
            <input type="number" step="0.05" min={0} max={1} value={Number(options.secondaryCredit ?? 0.5)} onChange={(e) => onChange("secondaryCredit", Number(e.target.value))} className="input" />
          </Field>
          <Field label="Week starts on">
            <select value={Number(options.weekStartsOn ?? 1)} onChange={(e) => onChange("weekStartsOn", Number(e.target.value))} className="input">
              <option value={0}>Sunday</option>
              <option value={1}>Monday</option>
            </select>
          </Field>
        </>
      );

    default:
      return (
        <GenericDisplayOptions options={options} onChange={onChange} />
      );
  }
}

// ─── Clock Settings ─────────────────────────────────────

const COMMON_TIMEZONES = [
  { label: "New York", value: "America/New_York" },
  { label: "Chicago", value: "America/Chicago" },
  { label: "Denver", value: "America/Denver" },
  { label: "Los Angeles", value: "America/Los_Angeles" },
  { label: "London", value: "Europe/London" },
  { label: "Paris", value: "Europe/Paris" },
  { label: "Berlin", value: "Europe/Berlin" },
  { label: "Moscow", value: "Europe/Moscow" },
  { label: "Dubai", value: "Asia/Dubai" },
  { label: "Mumbai", value: "Asia/Kolkata" },
  { label: "Shanghai", value: "Asia/Shanghai" },
  { label: "Tokyo", value: "Asia/Tokyo" },
  { label: "Sydney", value: "Australia/Sydney" },
  { label: "Auckland", value: "Pacific/Auckland" },
  { label: "Honolulu", value: "Pacific/Honolulu" },
  { label: "São Paulo", value: "America/Sao_Paulo" },
];

function ClockDisplaySettings({ options, onChange }: { options: Record<string, unknown>; onChange: (k: string, v: unknown) => void }) {
  const extraZones = (options.extraTimezones as { label: string; timeZone: string }[]) ?? [];

  const addTimezone = () => {
    const first = COMMON_TIMEZONES[0]!;
    onChange("extraTimezones", [...extraZones, { label: first.label, timeZone: first.value }]);
  };

  const updateZone = (idx: number, field: "label" | "timeZone", value: string) => {
    const updated = extraZones.map((z, i) => (i === idx ? { ...z, [field]: value } : z));
    onChange("extraTimezones", updated);
  };

  const removeZone = (idx: number) => {
    onChange("extraTimezones", extraZones.filter((_, i) => i !== idx));
  };

  return (
    <>
      <Field label="Clock style">
        <select value={String(options.clockStyle ?? "default")} onChange={(e) => onChange("clockStyle", e.target.value)} className="input">
          <option value="default">Default</option>
          <option value="minimal">Minimal</option>
          <option value="compact">Compact</option>
        </select>
      </Field>
      <Toggle label="24-hour format" checked={Boolean(options.use24h)} onChange={(v) => onChange("use24h", v)} />
      <Toggle label="Show seconds" checked={options.showSeconds !== false} onChange={(v) => onChange("showSeconds", v)} />
      <Toggle label="Show date" checked={options.showDate !== false} onChange={(v) => onChange("showDate", v)} />

      <div className="pt-2 border-t border-surface-800/50">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-surface-500">Extra timezones</span>
          <button onClick={addTimezone} className="flex items-center gap-1 text-xs text-accent-400 hover:text-accent-300">
            <Plus size={12} /> Add
          </button>
        </div>
        {extraZones.map((zone, i) => (
          <div key={i} className="flex items-center gap-1.5 mb-1.5">
            <input
              value={zone.label}
              onChange={(e) => updateZone(i, "label", e.target.value)}
              placeholder="Label"
              className="input flex-1 text-xs"
            />
            <select
              value={zone.timeZone}
              onChange={(e) => {
                const match = COMMON_TIMEZONES.find((t) => t.value === e.target.value);
                updateZone(i, "timeZone", e.target.value);
                if (match && zone.label === "") updateZone(i, "label", match.label);
              }}
              className="input flex-1 text-xs"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>{tz.label}</option>
              ))}
            </select>
            <button onClick={() => removeZone(i)} className="p-1 text-surface-600 hover:text-red-400">
              <Trash2 size={12} />
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

// ─── Greeting Settings ──────────────────────────────────

function GreetingDisplaySettings({ options, onChange }: { options: Record<string, unknown>; onChange: (k: string, v: unknown) => void }) {
  const customGreetings = (options.customGreetings as string[]) ?? [];

  const addGreeting = () => {
    onChange("customGreetings", [...customGreetings, ""]);
  };

  const updateGreeting = (idx: number, value: string) => {
    onChange("customGreetings", customGreetings.map((g, i) => (i === idx ? value : g)));
  };

  const removeGreeting = (idx: number) => {
    onChange("customGreetings", customGreetings.filter((_, i) => i !== idx));
  };

  return (
    <>
      <Field label="Your name">
        <input
          value={String(options.name ?? "")}
          onChange={(e) => onChange("name", e.target.value)}
          placeholder="Leave blank for generic greeting"
          className="input"
        />
      </Field>
      <Field label="Style">
        <select value={String(options.greetingStyle ?? "default")} onChange={(e) => onChange("greetingStyle", e.target.value)} className="input">
          <option value="default">Default</option>
          <option value="bold">Bold</option>
          <option value="subtle">Subtle</option>
        </select>
      </Field>
      <Toggle label="Show time-of-day greeting" checked={options.showTimeGreeting !== false} onChange={(v) => onChange("showTimeGreeting", v)} />

      <div className="pt-2 border-t border-surface-800/50">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-surface-500">Custom greetings</span>
          <button onClick={addGreeting} className="flex items-center gap-1 text-xs text-accent-400 hover:text-accent-300">
            <Plus size={12} /> Add
          </button>
        </div>
        <p className="text-xs text-surface-600 mb-1.5">
          These cycle alongside the time-of-day greeting.
        </p>
        {customGreetings.map((g, i) => (
          <div key={i} className="flex items-center gap-1.5 mb-1.5">
            <input
              value={g}
              onChange={(e) => updateGreeting(i, e.target.value)}
              placeholder="e.g. Stay focused, Let's build something"
              className="input flex-1 text-xs"
            />
            <button onClick={() => removeGreeting(i)} className="p-1 text-surface-600 hover:text-red-400">
              <Trash2 size={12} />
            </button>
          </div>
        ))}
      </div>

      {customGreetings.length > 0 && (
        <Field label="Cycle interval (seconds)">
          <input
            type="number"
            min={3}
            max={120}
            value={Number(options.cycleIntervalSec ?? 10)}
            onChange={(e) => onChange("cycleIntervalSec", Number(e.target.value))}
            className="input"
          />
        </Field>
      )}
    </>
  );
}

// ─── Accounts Settings ──────────────────────────────────

function AccountsDisplaySettings({
  options,
  availableFields,
  onChange,
}: {
  options: Record<string, unknown>;
  availableFields: Record<string, DataFieldDescriptor>;
  onChange: (k: string, v: unknown) => void;
}) {
  const selectedAccounts = (options.selectedAccounts as string[]) ?? [];
  const [accounts, setAccounts] = useState<{ id: string; name: string; institution: string }[]>([]);

  useEffect(() => {
    (async () => {
      const keys = await new Promise<string[]>((resolve) => {
        if (typeof chrome === "undefined" || !chrome.storage) { resolve([]); return; }
        chrome.storage.local.get(null, (result) => {
          resolve(Object.keys(result).filter((k) => k.startsWith("data:")));
        });
      });

      const found: { id: string; name: string; institution: string }[] = [];
      for (const key of keys) {
        const result = await new Promise<any>((resolve) => {
          chrome.storage.local.get(key, (r) => resolve(r[key]));
        });
        const records = result?.dataset?.records ?? [];
        for (const record of records) {
          if ((record.recordType === "balance" || record.recordType == null) && record.accountId) {
            if (!found.some((f) => f.id === String(record.accountId))) {
              found.push({
                id: String(record.accountId),
                name: String(record.accountName || record.name || "Unknown"),
                institution: String(record.institution || record.institutionName || ""),
              });
            }
          }
        }
      }
      setAccounts(found);
    })();
  }, []);

  const toggleAccount = (accountId: string) => {
    const current = [...selectedAccounts];
    const idx = current.indexOf(accountId);
    if (idx >= 0) current.splice(idx, 1);
    else current.push(accountId);
    onChange("selectedAccounts", current);
  };

  return (
    <>
      <Toggle label="Show net worth summary" checked={options.showNetWorth !== false} onChange={(v) => onChange("showNetWorth", v)} />
      <Toggle label="Show credit utilization" checked={options.showUtilization !== false} onChange={(v) => onChange("showUtilization", v)} />
      <Toggle label="Group by category" checked={options.showCategories !== false} onChange={(v) => onChange("showCategories", v)} />

      <Field label="Accounts to display">
        {accounts.length === 0 ? (
          <p className="text-xs text-surface-500">
            No accounts found. Connect a financial data source first.
          </p>
        ) : (
          <>
            <p className="text-xs text-surface-600 mb-1.5">
              Leave all unchecked to show every account.
            </p>
            <div className="space-y-1 max-h-[200px] overflow-auto">
              {accounts.map((acc) => (
                <label key={acc.id} className="flex items-center gap-2 py-0.5">
                  <input
                    type="checkbox"
                    checked={selectedAccounts.includes(acc.id)}
                    onChange={() => toggleAccount(acc.id)}
                    className="rounded border-surface-600"
                  />
                  <span className="text-xs text-surface-300 flex-1 truncate">
                    {acc.name}
                  </span>
                  <span className="text-xs text-surface-500 truncate">
                    {acc.institution}
                  </span>
                </label>
              ))}
            </div>
          </>
        )}
      </Field>
    </>
  );
}

// ─── Credit Card Settings ───────────────────────────────

function CreditCardDisplaySettings({
  options,
  availableFields,
  onChange,
}: {
  options: Record<string, unknown>;
  availableFields: Record<string, DataFieldDescriptor>;
  onChange: (k: string, v: unknown) => void;
}) {
  const selectedAccounts = (options.selectedAccounts as string[]) ?? [];
  const [accounts, setAccounts] = useState<{ id: string; name: string; institution: string }[]>([]);

  // Load available accounts from connected data sources
  useEffect(() => {
    (async () => {
      // Try to find SimpleFIN data from any connected source
      const keys = await new Promise<string[]>((resolve) => {
        if (typeof chrome === "undefined" || !chrome.storage) { resolve([]); return; }
        chrome.storage.local.get(null, (result) => {
          resolve(Object.keys(result).filter((k) => k.startsWith("data:")));
        });
      });

      const found: { id: string; name: string; institution: string }[] = [];
      for (const key of keys) {
        const result = await new Promise<any>((resolve) => {
          chrome.storage.local.get(key, (r) => resolve(r[key]));
        });
        if (result?.dataset?.connectorTypeId === "simplefin") {
          for (const record of result.dataset.records ?? []) {
            if (record.recordType === "balance" && record.accountId) {
              found.push({
                id: String(record.accountId),
                name: String(record.accountName || "Unknown"),
                institution: String(record.institution || ""),
              });
            }
          }
        }
      }
      setAccounts(found);
    })();
  }, []);

  const toggleAccount = (accountId: string) => {
    const current = [...selectedAccounts];
    const idx = current.indexOf(accountId);
    if (idx >= 0) {
      current.splice(idx, 1);
    } else {
      current.push(accountId);
    }
    onChange("selectedAccounts", current);
  };

  return (
    <>
      <Field label="Accounts to display">
        {accounts.length === 0 ? (
          <p className="text-xs text-surface-500">
            No SimpleFIN accounts found. Connect a SimpleFIN data source first.
          </p>
        ) : (
          <>
            <p className="text-xs text-surface-600 mb-1.5">
              Leave all unchecked to show every account.
            </p>
            <div className="space-y-1 max-h-[200px] overflow-auto">
              {accounts.map((acc) => (
                <label key={acc.id} className="flex items-center gap-2 py-0.5">
                  <input
                    type="checkbox"
                    checked={selectedAccounts.includes(acc.id)}
                    onChange={() => toggleAccount(acc.id)}
                    className="rounded border-surface-600"
                  />
                  <span className="text-xs text-surface-300 flex-1 truncate">
                    {acc.name}
                  </span>
                  <span className="text-xs text-surface-500 truncate">
                    {acc.institution}
                  </span>
                </label>
              ))}
            </div>
          </>
        )}
      </Field>
    </>
  );
}

// ─── Card Benefits Settings ────────────────────────────

const BENEFIT_CARDS = [
  { id: "csr", name: "Chase Sapphire Reserve" },
  { id: "amex-plat", name: "Amex Platinum" },
  { id: "hyatt", name: "World of Hyatt" },
  { id: "marriott-brilliant", name: "Marriott Bonvoy Brilliant" },
];

function CardBenefitsDisplaySettings({
  options,
  onChange,
}: {
  options: Record<string, unknown>;
  onChange: (k: string, v: unknown) => void;
}) {
  // The widget stores its own selectedCards in chrome.storage,
  // but we also allow configuring from display options for initial setup
  const [selectedCards, setSelectedCards] = useState<string[]>(() => {
    // Load from chrome.storage on mount
    return BENEFIT_CARDS.map((c) => c.id); // default: all
  });

  useEffect(() => {
    // Try to load actual state from widget storage
    const key = `widget-benefits:${(options as any)?._instanceId ?? ""}`;
    if (typeof chrome !== "undefined" && chrome.storage) {
      chrome.storage.local.get(null, (result) => {
        // Find the benefits state for this widget
        for (const [k, v] of Object.entries(result)) {
          if (k.startsWith("widget-benefits:") && (v as any)?.selectedCards) {
            setSelectedCards((v as any).selectedCards);
            break;
          }
        }
      });
    }
  }, []);

  const toggleCard = (cardId: string) => {
    const next = selectedCards.includes(cardId)
      ? selectedCards.filter((id) => id !== cardId)
      : [...selectedCards, cardId];
    setSelectedCards(next);

    // Persist to all widget-benefits stores
    if (typeof chrome !== "undefined" && chrome.storage) {
      chrome.storage.local.get(null, (result) => {
        for (const [k, v] of Object.entries(result)) {
          if (k.startsWith("widget-benefits:")) {
            chrome.storage.local.set({
              [k]: { ...(v as any), selectedCards: next },
            });
          }
        }
      });
    }
  };

  return (
    <>
      <Field label="Your credit cards">
        <p className="text-xs text-surface-600 mb-1.5">
          Select the cards you have to track their benefits.
        </p>
        <div className="space-y-1">
          {BENEFIT_CARDS.map((card) => (
            <label key={card.id} className="flex items-center gap-2 py-0.5">
              <input
                type="checkbox"
                checked={selectedCards.includes(card.id)}
                onChange={() => toggleCard(card.id)}
                className="rounded border-surface-600"
              />
              <span className="text-xs text-surface-300">{card.name}</span>
            </label>
          ))}
        </div>
      </Field>
      <p className="text-xs text-surface-600 mt-2">
        Click benefits in the widget to mark them as used. They auto-reset each period.
      </p>
    </>
  );
}

// ─── Notes Display Settings ─────────────────────────────

const FONT_OPTIONS = [
  { label: "System Default", value: "system-ui, -apple-system, sans-serif" },
  { label: "Inter", value: "'Inter', system-ui, sans-serif" },
  { label: "Georgia (Serif)", value: "'Georgia', 'Times New Roman', serif" },
  { label: "Libre Baskerville", value: "'Libre Baskerville', 'Georgia', serif" },
  { label: "Merriweather", value: "'Merriweather', 'Georgia', serif" },
  { label: "Source Sans Pro", value: "'Source Sans 3', system-ui, sans-serif" },
  { label: "Fira Sans", value: "'Fira Sans', system-ui, sans-serif" },
  { label: "IBM Plex Sans", value: "'IBM Plex Sans', system-ui, sans-serif" },
  { label: "JetBrains Mono", value: "'JetBrains Mono', monospace" },
  { label: "Courier New", value: "'Courier New', Courier, monospace" },
];

const FONT_SIZE_OPTIONS = [
  { label: "Small (12px)", value: 12 },
  { label: "Default (14px)", value: 14 },
  { label: "Medium (15px)", value: 15 },
  { label: "Large (16px)", value: 16 },
  { label: "X-Large (18px)", value: 18 },
];

function NotesDisplaySettings({
  options,
  onChange,
}: {
  options: Record<string, unknown>;
  onChange: (key: string, value: unknown) => void;
}) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const currentThemeId = String(options.themeId ?? "default");
  const resolved = resolveTheme(options);

  const hasOverrides = !!(
    options.fontFamily || options.fontSize || options.lineHeight ||
    options.textColor || options.headingColor || options.linkColor ||
    options.accentColor || options.editorBgColor || options.bgSecondary ||
    options.codeTextColor || options.codeFontFamily
  );

  const clearOverrides = () => {
    const keys = [
      "fontFamily", "fontSize", "lineHeight", "headingFontFamily",
      "textColor", "textMuted", "headingColor", "linkColor", "accentColor",
      "editorBgColor", "bgSecondary", "borderColor", "codeTextColor", "codeFontFamily",
    ];
    for (const key of keys) onChange(key, undefined);
  };

  return (
    <div className="space-y-4">
      {/* Theme Presets */}
      <div>
        <label className="text-xs text-surface-500 mb-2 block">Theme</label>
        <div className="grid grid-cols-3 gap-2">
          {NOTES_THEMES.map((theme) => (
            <button
              key={theme.id}
              onClick={() => {
                onChange("themeId", theme.id);
                clearOverrides();
              }}
              className={cn(
                "relative rounded-lg border p-2 transition-all cursor-pointer text-left",
                currentThemeId === theme.id
                  ? "border-accent-500 ring-1 ring-accent-500/30"
                  : "border-surface-700/50 hover:border-surface-600",
              )}
            >
              {/* Mini preview */}
              <div
                className="rounded-md h-10 mb-1.5 flex flex-col justify-center px-2 gap-0.5 overflow-hidden"
                style={{ backgroundColor: theme.preview.bg }}
              >
                <div
                  className="h-1.5 rounded-full w-3/4"
                  style={{ backgroundColor: theme.preview.fg, opacity: 0.7 }}
                />
                <div
                  className="h-1 rounded-full w-1/2"
                  style={{ backgroundColor: theme.preview.accent }}
                />
                <div
                  className="h-1 rounded-full w-2/3"
                  style={{ backgroundColor: theme.preview.fg, opacity: 0.35 }}
                />
              </div>
              <p className="text-xs font-medium text-surface-300 truncate">{theme.name}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Quick settings */}
      <div className="space-y-2 pt-1">
        <Toggle label="Show word count" checked={options.showWordCount !== false} onChange={(v) => onChange("showWordCount", v)} />
      </div>

      {/* Typography */}
      <div className="space-y-2">
        <label className="text-xs text-surface-500 block">Typography</label>
        <Field label="Font Family">
          <select
            value={String(options.fontFamily ?? "")}
            onChange={(e) => onChange("fontFamily", e.target.value || undefined)}
            className="input"
          >
            <option value="">Theme default ({(getThemeById(currentThemeId).fontFamily.split(",")[0] ?? "").replace(/'/g, "")})</option>
            {FONT_OPTIONS.map((f) => (
              <option key={f.value} value={f.value}>{f.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Font Size">
          <select
            value={options.fontSize != null ? Number(options.fontSize) : ""}
            onChange={(e) => onChange("fontSize", e.target.value ? Number(e.target.value) : undefined)}
            className="input"
          >
            <option value="">Theme default ({getThemeById(currentThemeId).fontSize}px)</option>
            {FONT_SIZE_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Line Height">
          <input
            type="range"
            min="1.2"
            max="2.0"
            step="0.05"
            value={options.lineHeight != null ? Number(options.lineHeight) : resolved.lineHeight}
            onChange={(e) => onChange("lineHeight", Number(e.target.value))}
            className="w-full"
          />
          <span className="text-xs text-surface-600">{options.lineHeight != null ? Number(options.lineHeight).toFixed(2) : `${resolved.lineHeight} (default)`}</span>
        </Field>
      </div>

      {/* Background Image */}
      <div className="space-y-2">
        <label className="text-xs text-surface-500 block">Background Image</label>
        <Field label="Image URL">
          <input
            value={String(options.bgImage ?? "")}
            onChange={(e) => onChange("bgImage", e.target.value || undefined)}
            placeholder="https://example.com/image.jpg"
            className="input"
          />
        </Field>
        {!!options.bgImage && (
          <Field label="Image Opacity">
            <input
              type="range"
              min="0.05"
              max="0.5"
              step="0.01"
              value={options.bgImageOpacity != null ? Number(options.bgImageOpacity) : 0.15}
              onChange={(e) => onChange("bgImageOpacity", Number(e.target.value))}
              className="w-full"
            />
            <span className="text-xs text-surface-600">{((options.bgImageOpacity != null ? Number(options.bgImageOpacity) : 0.15) * 100).toFixed(0)}%</span>
          </Field>
        )}
      </div>

      {/* Advanced Color Overrides */}
      <div>
        <button
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="text-xs text-surface-500 hover:text-surface-300 transition-colors cursor-pointer flex items-center gap-1"
        >
          <span className={cn("transition-transform", showAdvanced && "rotate-90")}>&#9654;</span>
          Color overrides
          {hasOverrides && <span className="text-accent-400 text-xs">(custom)</span>}
        </button>

        {showAdvanced && (
          <div className="space-y-2 mt-2 pl-2 border-l border-surface-800/50">
            {hasOverrides && (
              <button
                onClick={clearOverrides}
                className="text-xs text-red-400 hover:text-red-300 cursor-pointer transition-colors"
              >
                Reset all to theme defaults
              </button>
            )}
            <ColorField label="Text" value={options.textColor as string | undefined} fallback={resolved.textColor} onChange={(v) => onChange("textColor", v)} />
            <ColorField label="Headings" value={options.headingColor as string | undefined} fallback={resolved.headingColor} onChange={(v) => onChange("headingColor", v)} />
            <ColorField label="Links" value={options.linkColor as string | undefined} fallback={resolved.linkColor} onChange={(v) => onChange("linkColor", v)} />
            <ColorField label="Accent" value={options.accentColor as string | undefined} fallback={resolved.accentColor} onChange={(v) => onChange("accentColor", v)} />
            <ColorField label="Background" value={options.editorBgColor as string | undefined} fallback={resolved.bgColor} onChange={(v) => onChange("editorBgColor", v)} />
            <ColorField label="Code Background" value={options.bgSecondary as string | undefined} fallback={resolved.bgSecondary} onChange={(v) => onChange("bgSecondary", v)} />
            <ColorField label="Code Text" value={options.codeTextColor as string | undefined} fallback={resolved.codeTextColor} onChange={(v) => onChange("codeTextColor", v)} />
          </div>
        )}
      </div>
    </div>
  );
}

function ColorField({
  label,
  value,
  fallback,
  onChange,
}: {
  label: string;
  value: string | undefined;
  fallback: string;
  onChange: (v: string | undefined) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <label className="text-xs text-surface-500 w-20 shrink-0">{label}</label>
      <input
        type="color"
        value={value ?? fallback}
        onChange={(e) => onChange(e.target.value)}
        className="w-6 h-6 rounded border border-surface-700 cursor-pointer bg-transparent [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded [&::-webkit-color-swatch]:border-0"
      />
      <input
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value || undefined)}
        placeholder={fallback}
        className="input flex-1 text-xs"
      />
      {value && (
        <button onClick={() => onChange(undefined)} className="text-surface-600 hover:text-surface-300 text-xs cursor-pointer">
          Reset
        </button>
      )}
    </div>
  );
}

// ─── Shared form components ─────────────────────────────

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-xs text-surface-500 mb-1 block">{label}</label>
      {children}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between py-1">
      <span className="text-xs text-surface-500">{label}</span>
      <div
        onClick={() => onChange(!checked)}
        className={cn(
          "w-9 h-5 rounded-full relative cursor-pointer transition-colors flex-shrink-0",
          checked ? "bg-accent-500" : "bg-surface-700",
        )}
      >
        <div
          className={cn(
            "absolute top-[3px] left-[3px] w-3.5 h-3.5 rounded-full bg-white transition-transform",
            checked && "translate-x-[16px]",
          )}
        />
      </div>
    </label>
  );
}

function FieldSelect({
  label,
  value,
  fields,
  optional,
  onChange,
}: {
  label: string;
  value: string;
  fields: string[];
  optional?: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="input">
        {optional && <option value="">None</option>}
        {fields.length === 0 && <option value="">Connect a data source first</option>}
        {fields.map((f) => (
          <option key={f} value={f}>{f}</option>
        ))}
      </select>
    </Field>
  );
}

// ─── Chart Target Lines ────────────────────────────────

interface ChartTarget {
  label: string;
  value: number;
  color: string;
}

function ChartTargetsEditor({
  options,
  onChange,
}: {
  options: Record<string, unknown>;
  onChange: (key: string, value: unknown) => void;
}) {
  const targets = (options.targets as ChartTarget[]) ?? [];

  const addTarget = () => {
    onChange("targets", [...targets, { label: "Target", value: 0, color: "#ef4444" }]);
  };

  const removeTarget = (idx: number) => {
    onChange("targets", targets.filter((_, i) => i !== idx));
  };

  const updateTarget = (idx: number, patch: Partial<ChartTarget>) => {
    const updated = targets.map((t, i) => (i === idx ? { ...t, ...patch } : t));
    onChange("targets", updated);
  };

  return (
    <div className="border-t border-surface-800 pt-3 mt-2">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-surface-500">Target Lines</span>
        <button
          onClick={addTarget}
          className="text-xs text-accent-400 hover:text-accent-300 cursor-pointer"
        >
          + Add target
        </button>
      </div>
      <div className="space-y-1.5">
        {targets.map((target, idx) => (
          <div key={idx} className="flex items-center gap-1.5">
            <input
              type="color"
              value={target.color}
              onChange={(e) => updateTarget(idx, { color: e.target.value })}
              className="w-6 h-6 rounded border border-surface-700 cursor-pointer shrink-0"
            />
            <input
              value={target.label}
              onChange={(e) => updateTarget(idx, { label: e.target.value })}
              placeholder="Label"
              className="input flex-[2] min-w-0 text-xs !py-1"
            />
            <input
              type="number"
              value={target.value}
              onChange={(e) => updateTarget(idx, { value: Number(e.target.value) })}
              placeholder="Value"
              className="input flex-[1] min-w-0 max-w-[80px] text-xs !py-1 tabular-nums"
            />
            <button
              onClick={() => removeTarget(idx)}
              className="text-surface-600 hover:text-red-400 cursor-pointer"
            >
              <X size={12} />
            </button>
          </div>
        ))}
        {targets.length === 0 && (
          <p className="text-xs text-surface-600">
            Add horizontal reference lines to compare against goals or thresholds.
          </p>
        )}
      </div>
    </div>
  );
}

// ─── Bar Chart Config ──────────────────────────────────

const DEFAULT_CHART_COLORS = ["#6366f1", "#22c55e", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#f97316", "#ec4899"];

function BarChartConfig({
  options,
  fieldNames,
  numericFields,
  onChange,
}: {
  options: Record<string, unknown>;
  fieldNames: string[];
  numericFields: string[];
  onChange: (key: string, value: unknown) => void;
}) {
  const yFields = (options.yFields as string[]) ?? (options.yField ? [options.yField as string] : []);
  const colors = (options.colors as string[]) ?? (options.color ? [options.color as string] : DEFAULT_CHART_COLORS);
  const pool = numericFields.length ? numericFields : fieldNames;

  const addYField = () => {
    const available = pool.filter((f) => !yFields.includes(f));
    if (available.length > 0) {
      onChange("yFields", [...yFields, available[0]!]);
    }
  };

  const removeYField = (idx: number) => {
    onChange("yFields", yFields.filter((_, i) => i !== idx));
  };

  const updateYField = (idx: number, value: string) => {
    const next = [...yFields];
    next[idx] = value;
    onChange("yFields", next);
  };

  const updateColor = (idx: number, color: string) => {
    const next = [...colors];
    next[idx] = color;
    onChange("colors", next);
  };

  return (
    <>
      <Field label="Chart title (shown without header)">
        <input value={String(options.chartTitle ?? "")} onChange={(e) => onChange("chartTitle", e.target.value)} placeholder="Optional title" className="input" />
      </Field>
      <FieldSelect label="X axis (category)" value={String(options.xField ?? "")} fields={fieldNames} onChange={(v) => onChange("xField", v)} />

      <Field label="Y axis fields">
        {yFields.map((field, idx) => (
          <div key={idx} className="flex items-center gap-2 mb-1">
            <input
              type="color"
              value={colors[idx] ?? DEFAULT_CHART_COLORS[idx % DEFAULT_CHART_COLORS.length]!}
              onChange={(e) => updateColor(idx, e.target.value)}
              className="w-6 h-6 rounded border border-surface-700 cursor-pointer shrink-0"
            />
            <select
              value={field}
              onChange={(e) => updateYField(idx, e.target.value)}
              className="input flex-1"
            >
              {pool.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
            <button
              onClick={() => removeYField(idx)}
              className="text-surface-600 hover:text-red-400 cursor-pointer"
            >
              <X size={12} />
            </button>
          </div>
        ))}
        <button
          onClick={addYField}
          className="text-xs text-accent-400 hover:text-accent-300 cursor-pointer mt-1"
        >
          + Add series
        </button>
      </Field>

      <Field label="Bar mode">
        <select value={String(options.barMode ?? "grouped")} onChange={(e) => onChange("barMode", e.target.value)} className="input">
          <option value="grouped">Grouped</option>
          <option value="stacked">Stacked</option>
        </select>
      </Field>

      <Toggle label="Show data labels" checked={Boolean(options.showDataLabels)} onChange={(v) => onChange("showDataLabels", v)} />
      <Toggle label="Show legend" checked={Boolean(options.showLegend)} onChange={(v) => onChange("showLegend", v)} />

      <ChartTargetsEditor options={options} onChange={onChange} />
    </>
  );
}

// ─── Line Chart Config ─────────────────────────────────

function LineChartConfig({
  options,
  fieldNames,
  numericFields,
  onChange,
}: {
  options: Record<string, unknown>;
  fieldNames: string[];
  numericFields: string[];
  onChange: (key: string, value: unknown) => void;
}) {
  const yFields = (options.yFields as string[]) ?? [numericFields[0] ?? fieldNames[1] ?? ""];
  const colors = (options.colors as string[]) ?? DEFAULT_CHART_COLORS;
  const pool = numericFields.length ? numericFields : fieldNames;

  const addYField = () => {
    const available = pool.filter((f) => !yFields.includes(f));
    if (available.length > 0) {
      onChange("yFields", [...yFields, available[0]!]);
    }
  };

  const removeYField = (idx: number) => {
    onChange("yFields", yFields.filter((_, i) => i !== idx));
  };

  const updateYField = (idx: number, value: string) => {
    const next = [...yFields];
    next[idx] = value;
    onChange("yFields", next);
  };

  const updateColor = (idx: number, color: string) => {
    const next = [...colors];
    next[idx] = color;
    onChange("colors", next);
  };

  return (
    <>
      <Field label="Chart title (shown without header)">
        <input value={String(options.chartTitle ?? "")} onChange={(e) => onChange("chartTitle", e.target.value)} placeholder="Optional title" className="input" />
      </Field>
      <FieldSelect label="X axis" value={String(options.xField ?? "")} fields={fieldNames} onChange={(v) => onChange("xField", v)} />

      <Field label="Y axis fields">
        {yFields.map((field, idx) => (
          <div key={idx} className="flex items-center gap-2 mb-1">
            <input
              type="color"
              value={colors[idx] ?? DEFAULT_CHART_COLORS[idx % DEFAULT_CHART_COLORS.length]!}
              onChange={(e) => updateColor(idx, e.target.value)}
              className="w-6 h-6 rounded border border-surface-700 cursor-pointer shrink-0"
            />
            <select
              value={field}
              onChange={(e) => updateYField(idx, e.target.value)}
              className="input flex-1"
            >
              {pool.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
            <button
              onClick={() => removeYField(idx)}
              className="text-surface-600 hover:text-red-400 cursor-pointer"
            >
              <X size={12} />
            </button>
          </div>
        ))}
        <button
          onClick={addYField}
          className="text-xs text-accent-400 hover:text-accent-300 cursor-pointer mt-1"
        >
          + Add series
        </button>
      </Field>

      <Toggle label="Area mode" checked={Boolean(options.areaMode)} onChange={(v) => onChange("areaMode", v)} />
      {Boolean(options.areaMode) && (
        <Toggle label="Stacked" checked={Boolean(options.stackMode)} onChange={(v) => onChange("stackMode", v)} />
      )}
      <Toggle label="Show data labels" checked={Boolean(options.showDataLabels)} onChange={(v) => onChange("showDataLabels", v)} />
      <Toggle label="Show legend" checked={Boolean(options.showLegend)} onChange={(v) => onChange("showLegend", v)} />

      <ChartTargetsEditor options={options} onChange={onChange} />
    </>
  );
}

// ─── Quick Links Settings ──────────────────────────────

interface QuickLink {
  title: string;
  url: string;
  icon?: string;
}

function QuickLinksDisplaySettings({
  options,
  onChange,
}: {
  options: Record<string, unknown>;
  onChange: (key: string, value: unknown) => void;
}) {
  const links = (options.links as QuickLink[]) ?? [];
  const columns = (options.columns as number) ?? 4;
  const showLabels = (options.showLabels as boolean) ?? true;
  const iconSize = (options.iconSize as string) ?? "large";

  const updateLink = (index: number, patch: Partial<QuickLink>) => {
    const updated = links.map((l, i) => (i === index ? { ...l, ...patch } : l));
    onChange("links", updated);
  };

  const addLink = () => {
    onChange("links", [...links, { title: "", url: "https://" }]);
  };

  const removeLink = (index: number) => {
    onChange("links", links.filter((_, i) => i !== index));
  };

  const moveLink = (from: number, to: number) => {
    if (to < 0 || to >= links.length) return;
    const updated = [...links];
    const [item] = updated.splice(from, 1);
    updated.splice(to, 0, item!);
    onChange("links", updated);
  };

  return (
    <>
      <Field label="Columns">
        <select value={columns} onChange={(e) => onChange("columns", Number(e.target.value))} className="input">
          {[2, 3, 4, 5, 6, 8].map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
      </Field>
      <Field label="Icon Size">
        <select value={iconSize} onChange={(e) => onChange("iconSize", e.target.value)} className="input">
          <option value="small">Small</option>
          <option value="medium">Medium</option>
          <option value="large">Large</option>
        </select>
      </Field>
      <Toggle label="Show labels" checked={showLabels} onChange={(v) => onChange("showLabels", v)} />

      <div className="border-t border-surface-800 pt-3 mt-2">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-surface-500">Links</span>
          <button
            onClick={addLink}
            className="flex items-center gap-1 text-xs text-accent-400 hover:text-accent-300 cursor-pointer"
          >
            <Plus size={12} /> Add Link
          </button>
        </div>

        <div className="space-y-2 max-h-64 overflow-auto">
          {links.map((link, i) => (
            <div key={i} className="bg-surface-800/50 rounded-lg p-2 space-y-1.5">
              <div className="flex items-center gap-1.5">
                {/* Favicon preview */}
                <div className="w-6 h-6 rounded bg-surface-700 flex items-center justify-center flex-shrink-0 overflow-hidden">
                  {link.url && link.url !== "https://" ? (
                    <img
                      src={link.icon || `https://www.google.com/s2/favicons?domain=${(() => { try { return new URL(link.url).hostname; } catch { return ""; } })()}&sz=32`}
                      alt=""
                      className="w-4 h-4"
                      onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                    />
                  ) : null}
                </div>
                <input
                  value={link.title}
                  onChange={(e) => updateLink(i, { title: e.target.value })}
                  placeholder="Title"
                  className="input flex-1 text-xs !py-1"
                />
                <button onClick={() => moveLink(i, i - 1)} disabled={i === 0} className="text-surface-500 hover:text-surface-300 disabled:opacity-30 cursor-pointer text-xs px-0.5">▲</button>
                <button onClick={() => moveLink(i, i + 1)} disabled={i === links.length - 1} className="text-surface-500 hover:text-surface-300 disabled:opacity-30 cursor-pointer text-xs px-0.5">▼</button>
                <button onClick={() => removeLink(i)} className="text-surface-600 hover:text-red-400 cursor-pointer"><Trash2 size={12} /></button>
              </div>
              <input
                value={link.url}
                onChange={(e) => updateLink(i, { url: e.target.value })}
                placeholder="https://..."
                className="input w-full text-xs !py-1"
              />
            </div>
          ))}
          {links.length === 0 && (
            <p className="text-xs text-surface-500 py-2 text-center">
              No links added. Default links will be shown.
            </p>
          )}
        </div>
      </div>
    </>
  );
}

// ─── Search Settings ───────────────────────────────────

function SearchDisplaySettings({
  options,
  onChange,
}: {
  options: Record<string, unknown>;
  onChange: (key: string, value: unknown) => void;
}) {
  return (
    <>
      <Field label="Default Search Engine">
        <select
          value={String(options.defaultEngine ?? "google")}
          onChange={(e) => onChange("defaultEngine", e.target.value)}
          className="input"
        >
          <option value="google">Google</option>
          <option value="bing">Bing</option>
          <option value="duckduckgo">DuckDuckGo</option>
        </select>
      </Field>
      <p className="text-xs text-surface-500 mt-1">
        You can cycle between engines by clicking the engine name in the search bar.
      </p>
    </>
  );
}

// ─── Help Tab ─────────────────────────────────────────

function HelpTabContent({ displayTypeId }: { displayTypeId: string }) {
  const doc = getWidgetDoc(displayTypeId);

  if (!doc) {
    return (
      <p className="text-xs text-surface-500">
        No schema documentation available for this widget type.
      </p>
    );
  }

  const required = doc.fields.filter((f) => f.required);
  const optional = doc.fields.filter((f) => !f.required);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-medium text-surface-200">{doc.label}</h3>
        <p className="text-xs text-surface-400 mt-1">{doc.summary}</p>
      </div>

      {/* Data shape */}
      <div className="bg-surface-850 rounded-lg p-3">
        <div className="flex items-center gap-2 mb-1">
          <span
            className={cn(
              "px-1.5 py-0.5 rounded text-xs font-semibold uppercase tracking-wider",
              doc.dataShape === "dynamic" && "bg-accent-500/15 text-accent-400",
              doc.dataShape === "fixed" && "bg-amber-500/15 text-amber-400",
              doc.dataShape === "none" && "bg-surface-700 text-surface-400",
            )}
          >
            {doc.dataShape === "dynamic" ? "Dynamic" : doc.dataShape === "fixed" ? "Fixed" : "Self-Managed"}
          </span>
        </div>
        <p className="text-xs text-surface-400 leading-relaxed">
          {doc.dataShapeNote}
        </p>
      </div>

      {/* Fields */}
      {doc.fields.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold text-surface-400 uppercase tracking-wider mb-1.5">
            Expected Fields
          </h4>
          <div className="space-y-1">
            {required.map((f) => (
              <div key={f.name} className="flex items-start gap-2 text-xs">
                <code className="bg-surface-800 px-1.5 py-0.5 rounded text-surface-200 font-mono shrink-0">
                  {f.name}
                </code>
                <span className="text-red-400 text-xs font-semibold shrink-0 mt-0.5">REQ</span>
                <span className="text-surface-500">{f.type}</span>
                <span className="text-surface-400 ml-auto text-right">{f.description}</span>
              </div>
            ))}
            {optional.map((f) => (
              <div key={f.name} className="flex items-start gap-2 text-xs">
                <code className="bg-surface-800 px-1.5 py-0.5 rounded text-surface-300 font-mono shrink-0">
                  {f.name}
                </code>
                <span className="text-surface-600 text-xs shrink-0 mt-0.5">opt</span>
                <span className="text-surface-500">{f.type}</span>
                <span className="text-surface-400 ml-auto text-right">{f.description}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Notes */}
      {doc.notes && doc.notes.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold text-surface-400 uppercase tracking-wider mb-1.5">
            Notes
          </h4>
          <ul className="space-y-1">
            {doc.notes.map((note, i) => (
              <li
                key={i}
                className="text-xs text-surface-400 leading-relaxed pl-2 border-l-2 border-surface-700"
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

// ─── Stock Settings ───────────────────────────────────

function StockDisplaySettings({
  options,
  onChange,
}: {
  options: Record<string, unknown>;
  onChange: (key: string, value: unknown) => void;
}) {
  return (
    <>
      <Field label="Alpha Vantage Symbols (optional)">
        <input
          value={String(options.symbols ?? "")}
          onChange={(e) => onChange("symbols", e.target.value)}
          placeholder="AAPL, GOOGL, MSFT"
          className="input"
        />
        <p className="text-xs text-surface-500 mt-1">
          Comma-separated tickers for self-fetch mode. Leave empty to use pipeline data from any connected source.
        </p>
      </Field>
    </>
  );
}

// Fallback for unknown widget types
function GenericDisplayOptions({
  options,
  onChange,
}: {
  options: Record<string, unknown>;
  onChange: (key: string, value: unknown) => void;
}) {
  const [newKey, setNewKey] = useState("");
  const [newValue, setNewValue] = useState("");

  return (
    <>
      <p className="text-xs text-surface-500 mb-2">
        Configure display options as key-value pairs.
      </p>
      {Object.entries(options).map(([key, value]) => (
        <div key={key} className="flex items-center gap-2">
          <input
            value={key}
            readOnly
            className="input flex-1 text-xs bg-surface-800/70"
          />
          <input
            value={typeof value === "object" ? JSON.stringify(value) : String(value ?? "")}
            onChange={(e) => {
              let parsed: unknown = e.target.value;
              if (e.target.value === "true") parsed = true;
              else if (e.target.value === "false") parsed = false;
              else if (!isNaN(Number(e.target.value)) && e.target.value !== "") parsed = Number(e.target.value);
              onChange(key, parsed);
            }}
            className="input flex-1 text-xs"
          />
          <button
            onClick={() => {
              const newOpts = { ...options };
              delete newOpts[key];
              // Need parent to do a full replacement — use onChange hack
              onChange(key, undefined);
            }}
            className="text-surface-600 hover:text-red-400"
          >
            <X size={12} />
          </button>
        </div>
      ))}
      <div className="flex items-center gap-2">
        <input value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder="Key" className="input flex-1 text-xs" />
        <input value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder="Value" className="input flex-1 text-xs" />
        <button
          onClick={() => {
            if (!newKey) return;
            let parsed: unknown = newValue;
            if (newValue === "true") parsed = true;
            else if (newValue === "false") parsed = false;
            else if (!isNaN(Number(newValue)) && newValue !== "") parsed = Number(newValue);
            onChange(newKey, parsed);
            setNewKey("");
            setNewValue("");
          }}
          className="px-2 py-1 text-xs text-accent-400 hover:bg-accent-500/20 rounded"
        >
          Add
        </button>
      </div>
    </>
  );
}
