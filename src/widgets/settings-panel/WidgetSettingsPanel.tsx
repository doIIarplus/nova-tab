import { useState, useEffect } from "react";
import { X, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetConfig, WidgetStyle } from "@/core/types/widget.js";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type { TransformStep } from "@/core/types/transform.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { useConnectorStore, getStoredData } from "@/stores/connector-store.js";
import { inferOutputSchema } from "@/core/pipeline/schema-inference.js";
import { QueryTab } from "./query-builder/QueryTab.js";
import { NOTES_THEMES, getThemeById, resolveTheme, type NotesTheme } from "@/widgets/interactive/notes-editor/themes.js";

interface Props {
  config: WidgetConfig;
  onClose: () => void;
}

type Tab = "general" | "data" | "query" | "display" | "style";

export function WidgetSettingsPanel({ config, onClose }: Props) {
  const updateWidget = useWidgetStore((s) => s.updateWidget);
  const connectorInstances = useConnectorStore((s) => s.instances);
  const [tab, setTab] = useState<Tab>("general");
  const [draft, setDraft] = useState<WidgetConfig>({ ...config });
  const [rawFields, setRawFields] = useState<Record<string, DataFieldDescriptor>>({});

  // Load available fields from connected data sources
  useEffect(() => {
    (async () => {
      const allFields: Record<string, DataFieldDescriptor> = {};
      for (const ds of draft.dataSources) {
        const entry = await getStoredData(ds.connectorInstanceId);
        if (entry?.dataset.fields) {
          Object.assign(allFields, entry.dataset.fields);
        }
      }
      setRawFields(allFields);
    })();
  }, [draft.dataSources]);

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
  ];

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center">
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
                  {[
                    "clock", "greeting", "quick-links", "number-card", "table",
                    "list", "bar-chart", "line-chart", "pie-chart", "calendar-view",
                    "timeline", "markdown", "accounts", "credit-cards", "chat", "notes",
                  ].map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </Field>
            </>
          )}

          {tab === "data" && (
            <>
              <p className="text-xs text-surface-500">
                Connect data sources to this widget. Add connectors via the Data button in the toolbar.
              </p>
              {draft.dataSources.map((ds, i) => (
                <div key={i} className="flex items-center gap-2 bg-surface-800/50 rounded-lg px-3 py-2">
                  <span className="text-sm text-surface-300 flex-1">
                    {connectorInstances.find((c) => c.instanceId === ds.connectorInstanceId)?.displayName ?? ds.connectorInstanceId}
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
              ))}
              {connectorInstances.length > 0 && (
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
                  {connectorInstances.map((c) => (
                    <option key={c.instanceId} value={c.instanceId}>
                      {c.displayName}
                    </option>
                  ))}
                </select>
              )}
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
          background: oklch(0.2 0.03 260);
          border: 1px solid oklch(0.35 0.03 260);
          border-radius: 8px;
          padding: 6px 12px;
          font-size: 13px;
          color: oklch(0.88 0.02 260);
        }
        .input:focus {
          outline: none;
          border-color: oklch(0.65 0.18 250 / 0.5);
        }
      `}</style>
    </div>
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
        </>
      );

    case "table":
      return (
        <>
          <Toggle label="Striped rows" checked={options.striped !== false} onChange={(v) => onChange("striped", v)} />
          <Toggle label="Compact" checked={Boolean(options.compact)} onChange={(v) => onChange("compact", v)} />
          {fieldNames.length > 0 && (
            <Field label="Visible columns">
              <p className="text-[10px] text-surface-600 mb-1">Leave unchecked to show all</p>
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
        <>
          <FieldSelect label="X axis (category)" value={String(options.xField ?? "")} fields={fieldNames} onChange={(v) => onChange("xField", v)} />
          <FieldSelect label="Y axis (value)" value={String(options.yField ?? "")} fields={numericFields.length ? numericFields : fieldNames} onChange={(v) => onChange("yField", v)} />
          <Field label="Bar color">
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={String(options.color ?? "#6366f1")}
                onChange={(e) => onChange("color", e.target.value)}
                className="w-8 h-8 rounded border border-surface-700 cursor-pointer"
              />
              <input
                value={String(options.color ?? "#6366f1")}
                onChange={(e) => onChange("color", e.target.value)}
                className="input flex-1"
              />
            </div>
          </Field>
        </>
      );

    case "line-chart":
      return (
        <>
          <FieldSelect label="X axis" value={String(options.xField ?? "")} fields={fieldNames} onChange={(v) => onChange("xField", v)} />
          <FieldSelect label="Y axis" value={String((options.yFields as string[])?.[0] ?? "")} fields={numericFields.length ? numericFields : fieldNames} onChange={(v) => onChange("yFields", [v])} />
        </>
      );

    case "pie-chart":
      return (
        <>
          <FieldSelect label="Name field" value={String(options.nameField ?? "")} fields={stringFields.length ? stringFields : fieldNames} onChange={(v) => onChange("nameField", v)} />
          <FieldSelect label="Value field" value={String(options.valueField ?? "")} fields={numericFields.length ? numericFields : fieldNames} onChange={(v) => onChange("valueField", v)} />
          <Toggle label="Show legend" checked={options.showLegend !== false} onChange={(v) => onChange("showLegend", v)} />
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
          <span className="text-[11px] text-surface-500">Extra timezones</span>
          <button onClick={addTimezone} className="flex items-center gap-1 text-[10px] text-accent-400 hover:text-accent-300">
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
          <span className="text-[11px] text-surface-500">Custom greetings</span>
          <button onClick={addGreeting} className="flex items-center gap-1 text-[10px] text-accent-400 hover:text-accent-300">
            <Plus size={12} /> Add
          </button>
        </div>
        <p className="text-[10px] text-surface-600 mb-1.5">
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
            <p className="text-[10px] text-surface-600 mb-1.5">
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
                  <span className="text-[10px] text-surface-500 truncate">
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
            <p className="text-[10px] text-surface-600 mb-1.5">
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
                  <span className="text-[10px] text-surface-500 truncate">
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
        <p className="text-[10px] text-surface-600 mb-1.5">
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
      <p className="text-[10px] text-surface-600 mt-2">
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
        <label className="text-[11px] text-surface-500 mb-2 block">Theme</label>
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
              <p className="text-[10px] font-medium text-surface-300 truncate">{theme.name}</p>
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
        <label className="text-[11px] text-surface-500 block">Typography</label>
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
          <span className="text-[10px] text-surface-600">{options.lineHeight != null ? Number(options.lineHeight).toFixed(2) : `${resolved.lineHeight} (default)`}</span>
        </Field>
      </div>

      {/* Background Image */}
      <div className="space-y-2">
        <label className="text-[11px] text-surface-500 block">Background Image</label>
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
            <span className="text-[10px] text-surface-600">{((options.bgImageOpacity != null ? Number(options.bgImageOpacity) : 0.15) * 100).toFixed(0)}%</span>
          </Field>
        )}
      </div>

      {/* Advanced Color Overrides */}
      <div>
        <button
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="text-[11px] text-surface-500 hover:text-surface-300 transition-colors cursor-pointer flex items-center gap-1"
        >
          <span className={cn("transition-transform", showAdvanced && "rotate-90")}>&#9654;</span>
          Color overrides
          {hasOverrides && <span className="text-accent-400 text-[9px]">(custom)</span>}
        </button>

        {showAdvanced && (
          <div className="space-y-2 mt-2 pl-2 border-l border-surface-800/50">
            {hasOverrides && (
              <button
                onClick={clearOverrides}
                className="text-[10px] text-red-400 hover:text-red-300 cursor-pointer transition-colors"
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
      <label className="text-[10px] text-surface-500 w-20 shrink-0">{label}</label>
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
        <button onClick={() => onChange(undefined)} className="text-surface-600 hover:text-surface-300 text-[10px] cursor-pointer">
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
      <label className="text-[11px] text-surface-500 mb-1 block">{label}</label>
      {children}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between py-1">
      <span className="text-[11px] text-surface-500">{label}</span>
      <div
        onClick={() => onChange(!checked)}
        className={cn(
          "w-8 h-[18px] rounded-full relative cursor-pointer transition-colors",
          checked ? "bg-accent-500" : "bg-surface-700",
        )}
      >
        <div
          className={cn(
            "absolute top-0.5 w-3.5 h-3.5 rounded-full bg-white transition-transform",
            checked ? "translate-x-[14px]" : "translate-x-0.5",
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
