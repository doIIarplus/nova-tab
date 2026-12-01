import { useState } from "react";
import { Plus, X, Database, Layers, Table2, Settings } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useConnectorStore } from "@/stores/connector-store.js";
import { useDerivedDatasetStore } from "@/stores/derived-dataset-store.js";
import { useManualDatasetStore } from "@/stores/manual-dataset-store.js";
import { connectorRegistry } from "@/core/registry/connector-registry.js";
import { SourceConfigPopover } from "./SourceConfigPopover.js";
import { useEscapeLayer } from "./escape-layer.js";

export interface SelectedSource {
  id: string;
  alias: string;
  type: "connector" | "derived" | "manual";
  displayName: string;
}

interface DatasetSelectorProps {
  sources: SelectedSource[];
  onChange: (sources: SelectedSource[]) => void;
  /** Called when the user clicks "Fetch live" inside a connector source popover.
   *  Parent should stash the draft and trigger runQuery(true). */
  onFetchLiveWithDraft?: (instanceId: string, draft: Record<string, unknown>) => void;
  /** Called when the user clicks "Save" inside a connector source popover. */
  onSaveDraft?: (instanceId: string, draft: Record<string, unknown>) => void;
  /** When set, the "add" popover opens on mount (used for the empty state CTA). */
  pickerOpenSignal?: number;
}

const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";

/** SQL-safe alias: letters/digits/underscore, not starting with a digit. */
function toAlias(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 20);
  if (!cleaned) return "source";
  return /^[0-9]/.test(cleaned) ? `t_${cleaned}` : cleaned;
}

function uniqueAlias(base: string, taken: string[]): string {
  let alias = base;
  let counter = 2;
  while (taken.includes(alias)) alias = `${base}_${counter++}`;
  return alias;
}

function SourceIcon({ type }: { type: SelectedSource["type"] }) {
  if (type === "manual") return <Table2 size={14} className="text-accent-400 shrink-0" />;
  if (type === "derived") return <Layers size={14} className="text-info-default shrink-0" />;
  return <Database size={14} className="text-surface-400 shrink-0" />;
}

export function DatasetSelector({ sources, onChange, onFetchLiveWithDraft, onSaveDraft, pickerOpenSignal }: DatasetSelectorProps) {
  const [showPicker, setShowPicker] = useState(false);
  const [openConfigId, setOpenConfigId] = useState<string | null>(null);
  const [lastSignal, setLastSignal] = useState(pickerOpenSignal);
  const instances = useConnectorStore((s) => s.instances);
  const datasets = useDerivedDatasetStore((s) => s.datasets);
  const manualDatasets = useManualDatasetStore((s) => s.datasets);

  // Open the picker when the parent bumps the signal (empty-state CTA).
  if (pickerOpenSignal !== lastSignal) {
    setLastSignal(pickerOpenSignal);
    if (pickerOpenSignal) setShowPicker(true);
  }

  useEscapeLayer(showPicker, () => setShowPicker(false));
  useEscapeLayer(openConfigId !== null, () => setOpenConfigId(null));

  const addSource = (id: string, displayName: string, type: SelectedSource["type"]) => {
    const alias = uniqueAlias(toAlias(displayName), sources.map((s) => s.alias));
    onChange([...sources, { id, alias, type, displayName }]);
    setShowPicker(false);
  };

  const removeSource = (idx: number) => {
    if (sources[idx]?.id === openConfigId) setOpenConfigId(null);
    onChange(sources.filter((_, i) => i !== idx));
  };

  const updateAlias = (idx: number, alias: string) => {
    const next = [...sources];
    next[idx] = { ...next[idx]!, alias };
    onChange(next);
  };

  // An empty, duplicate or digit-leading alias breaks the generated SQL —
  // normalize it when the field loses focus.
  const normalizeAlias = (idx: number) => {
    const src = sources[idx];
    if (!src) return;
    const others = sources.filter((_, i) => i !== idx).map((s) => s.alias);
    const base = src.alias ? toAlias(src.alias) : toAlias(src.displayName);
    const fixed = uniqueAlias(base, others);
    if (fixed !== src.alias) updateAlias(idx, fixed);
  };

  const nothingAvailable = instances.length === 0 && datasets.length === 0 && manualDatasets.length === 0;

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {sources.map((src, idx) => {
        const inst = src.type === "connector"
          ? instances.find((i) => i.instanceId === src.id)
          : undefined;
        const manifest = inst ? connectorRegistry.getConnector(inst.typeId)?.manifest : undefined;
        const canConfigure = !!inst && !!manifest;
        const isConfigOpen = openConfigId === src.id;
        const duplicate = sources.some((s, i) => i !== idx && s.alias === src.alias);
        const invalid = !src.alias || duplicate || /^[0-9]/.test(src.alias);

        return (
          <div key={`${src.id}-${idx}`} className="relative">
            <div
              className={cn(
                "flex items-center gap-1 bg-surface-800 border rounded-lg pl-2 pr-0.5 h-8",
                invalid ? "border-danger-default" : "border-surface-700/50",
              )}
              title={src.displayName}
            >
              <SourceIcon type={src.type} />
              <input
                type="text"
                value={src.alias}
                onChange={(e) => updateAlias(idx, e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))}
                onBlur={() => normalizeAlias(idx)}
                aria-label={`Table name for ${src.displayName} (used in SQL)`}
                aria-invalid={invalid}
                className="bg-transparent text-xs text-surface-100 font-mono w-24 h-6 focus:outline-none focus:ring-2 focus:ring-accent-500/40 rounded-md px-1"
              />
              {canConfigure && (
                <button
                  onClick={() => setOpenConfigId(isConfigOpen ? null : src.id)}
                  className={cn(
                    "w-6 h-6 flex items-center justify-center rounded-md transition-colors cursor-pointer",
                    FOCUS_RING,
                    isConfigOpen
                      ? "text-accent-400"
                      : "text-surface-500 hover:text-accent-400",
                  )}
                  aria-label={`Edit ${src.displayName} parameters`}
                  aria-expanded={isConfigOpen}
                  title="Edit API parameters"
                >
                  <Settings size={14} />
                </button>
              )}
              <button
                onClick={() => removeSource(idx)}
                aria-label={`Remove ${src.displayName}`}
                title="Remove source"
                className={cn("w-6 h-6 flex items-center justify-center rounded-md text-surface-500 hover:text-danger-default transition-colors cursor-pointer", FOCUS_RING)}
              >
                <X size={14} />
              </button>
            </div>

            {isConfigOpen && inst && manifest && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setOpenConfigId(null)}
                />
                <div className="absolute top-full right-0 mt-1 z-20">
                  <SourceConfigPopover
                    displayName={inst.displayName}
                    connectorDisplayName={manifest.displayName}
                    connectorTypeId={inst.typeId}
                    instanceId={inst.instanceId}
                    savedOptions={inst.options}
                    schema={manifest.configSchema}
                    onFetchLive={(draft) => {
                      onFetchLiveWithDraft?.(src.id, draft);
                    }}
                    onSave={(draft) => {
                      onSaveDraft?.(src.id, draft);
                      setOpenConfigId(null);
                    }}
                    onClose={() => setOpenConfigId(null)}
                  />
                </div>
              </>
            )}
          </div>
        );
      })}

      <div className="relative">
        <button
          onClick={() => setShowPicker(!showPicker)}
          aria-haspopup="listbox"
          aria-expanded={showPicker}
          className={cn(
            "flex items-center gap-1 px-2.5 h-8 text-xs font-medium rounded-lg transition-colors cursor-pointer",
            FOCUS_RING,
            sources.length === 0
              ? "bg-accent-500 text-white hover:bg-accent-400"
              : "text-surface-300 hover:text-surface-100 hover:bg-surface-800",
          )}
          title={sources.length > 0 ? "Add another source — rows from all sources are combined" : undefined}
        >
          <Plus size={14} />
          {sources.length === 0 ? "Choose data" : "Add source"}
        </button>

        {showPicker && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setShowPicker(false)} />
            <div
              role="listbox"
              aria-label="Data sources"
              className="absolute top-full right-0 mt-1 z-20 bg-surface-850 border border-surface-700/50 rounded-lg shadow-md shadow-black/30 p-2 w-[280px] max-h-[360px] overflow-auto"
            >
              {instances.length > 0 && (
                <PickerGroup label="Connectors">
                  {instances.map((inst) => {
                    const manifest = connectorRegistry.getConnector(inst.typeId)?.manifest;
                    const alreadyAdded = sources.some((s) => s.id === inst.instanceId);
                    return (
                      <PickerItem
                        key={inst.instanceId}
                        type="connector"
                        name={inst.displayName}
                        meta={alreadyAdded ? "Added" : manifest?.displayName}
                        disabled={alreadyAdded}
                        onClick={() => addSource(inst.instanceId, inst.displayName, "connector")}
                      />
                    );
                  })}
                </PickerGroup>
              )}
              {manualDatasets.length > 0 && (
                <PickerGroup label="Tables">
                  {manualDatasets.map((ds) => {
                    const alreadyAdded = sources.some((s) => s.id === ds.id);
                    return (
                      <PickerItem
                        key={ds.id}
                        type="manual"
                        name={ds.displayName}
                        meta={alreadyAdded ? "Added" : `${Object.keys(ds.fields).length} columns`}
                        disabled={alreadyAdded}
                        onClick={() => addSource(ds.id, ds.displayName, "manual")}
                      />
                    );
                  })}
                </PickerGroup>
              )}
              {datasets.length > 0 && (
                <PickerGroup label="Saved queries">
                  {datasets.map((ds) => {
                    const alreadyAdded = sources.some((s) => s.id === ds.id);
                    return (
                      <PickerItem
                        key={ds.id}
                        type="derived"
                        name={ds.displayName}
                        meta={alreadyAdded ? "Added" : ds.mode === "sql" ? "SQL" : "Visual"}
                        disabled={alreadyAdded}
                        onClick={() => addSource(ds.id, ds.displayName, "derived")}
                      />
                    );
                  })}
                </PickerGroup>
              )}
              {nothingAvailable && (
                <div className="px-2 py-4 text-center">
                  <p className="text-sm font-medium text-surface-300">No data to query yet</p>
                  <p className="text-xs text-surface-500 mt-1">Add a connector or table from the Data menu, then come back.</p>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function PickerGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-1 last:mb-0">
      <p className="text-xs font-medium text-surface-400 px-2 py-1">{label}</p>
      {children}
    </div>
  );
}

function PickerItem({
  type,
  name,
  meta,
  disabled,
  onClick,
}: {
  type: SelectedSource["type"];
  name: string;
  meta?: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      role="option"
      aria-selected={disabled}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "w-full flex items-center gap-2 px-2 h-8 rounded-lg text-left text-sm transition-colors",
        FOCUS_RING,
        disabled
          ? "text-surface-500 cursor-not-allowed"
          : "text-surface-200 hover:bg-surface-800 hover:text-surface-50 cursor-pointer",
      )}
    >
      <SourceIcon type={type} />
      <span className="truncate">{name}</span>
      {meta && <span className="text-xs text-surface-500 ml-auto shrink-0">{meta}</span>}
    </button>
  );
}
