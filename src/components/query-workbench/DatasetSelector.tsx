import { useState } from "react";
import { Plus, X, Database, Layers, Table2 } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useConnectorStore } from "@/stores/connector-store.js";
import { useDerivedDatasetStore } from "@/stores/derived-dataset-store.js";
import { useManualDatasetStore } from "@/stores/manual-dataset-store.js";
import { connectorRegistry } from "@/core/registry/connector-registry.js";

export interface SelectedSource {
  id: string;
  alias: string;
  type: "connector" | "derived" | "manual";
  displayName: string;
}

interface DatasetSelectorProps {
  sources: SelectedSource[];
  onChange: (sources: SelectedSource[]) => void;
}

export function DatasetSelector({ sources, onChange }: DatasetSelectorProps) {
  const [showPicker, setShowPicker] = useState(false);
  const instances = useConnectorStore((s) => s.instances);
  const datasets = useDerivedDatasetStore((s) => s.datasets);
  const manualDatasets = useManualDatasetStore((s) => s.datasets);

  const addSource = (id: string, displayName: string, type: SelectedSource["type"]) => {
    const baseAlias = displayName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 20) || "source";
    // Ensure unique alias
    let alias = baseAlias;
    let counter = 2;
    while (sources.some((s) => s.alias === alias)) {
      alias = `${baseAlias}_${counter++}`;
    }
    onChange([...sources, { id, alias, type, displayName }]);
    setShowPicker(false);
  };

  const removeSource = (idx: number) => {
    onChange(sources.filter((_, i) => i !== idx));
  };

  const updateAlias = (idx: number, alias: string) => {
    const next = [...sources];
    next[idx] = { ...next[idx]!, alias };
    onChange(next);
  };

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {sources.map((src, idx) => (
        <div
          key={`${src.id}-${idx}`}
          className="flex items-center gap-1 bg-surface-800 border border-surface-700/50 rounded-lg px-2 py-1"
        >
          {src.type === "manual" ? (
            <Table2 size={12} className="text-teal-400 shrink-0" />
          ) : src.type === "derived" ? (
            <Layers size={12} className="text-purple-400 shrink-0" />
          ) : (
            <Database size={12} className="text-accent-400 shrink-0" />
          )}
          <input
            type="text"
            value={src.alias}
            onChange={(e) => updateAlias(idx, e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))}
            className="bg-transparent text-xs text-surface-200 font-mono w-20 focus:outline-none focus:ring-1 focus:ring-accent-500/50 rounded px-0.5"
            title={src.displayName}
          />
          <button
            onClick={() => removeSource(idx)}
            className="text-surface-600 hover:text-red-400 transition-colors cursor-pointer"
          >
            <X size={10} />
          </button>
        </div>
      ))}

      <div className="relative">
        <button
          onClick={() => setShowPicker(!showPicker)}
          className={cn(
            "flex items-center gap-1 px-2 py-1 text-xs rounded-lg transition-colors cursor-pointer",
            sources.length === 0
              ? "bg-accent-500/20 text-accent-300 hover:bg-accent-500/30"
              : "text-surface-400 hover:text-surface-200 hover:bg-surface-800",
          )}
        >
          <Plus size={12} />
          {sources.length === 0 ? "Select dataset" : "Join"}
        </button>

        {showPicker && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setShowPicker(false)} />
            <div className="absolute top-full left-0 mt-1 z-20 bg-surface-850 border border-surface-700/50 rounded-xl shadow-2xl p-2 min-w-[240px] max-h-[300px] overflow-auto">
              {instances.length > 0 && (
                <div className="mb-1">
                  <p className="text-[9px] uppercase tracking-wider text-surface-500 px-2 py-1">Connectors</p>
                  {instances.map((inst) => {
                    const manifest = connectorRegistry.getConnector(inst.typeId)?.manifest;
                    const alreadyAdded = sources.some((s) => s.id === inst.instanceId);
                    return (
                      <button
                        key={inst.instanceId}
                        onClick={() => addSource(inst.instanceId, inst.displayName, "connector")}
                        disabled={alreadyAdded}
                        className={cn(
                          "w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-xs transition-colors",
                          alreadyAdded
                            ? "text-surface-600 cursor-default"
                            : "text-surface-300 hover:bg-surface-800 hover:text-surface-100 cursor-pointer",
                        )}
                      >
                        <Database size={12} className="text-accent-400 shrink-0" />
                        <span className="truncate">{inst.displayName}</span>
                        <span className="text-[9px] text-surface-600 ml-auto shrink-0">{manifest?.displayName}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {datasets.length > 0 && (
                <div>
                  <p className="text-[9px] uppercase tracking-wider text-surface-500 px-2 py-1">Derived Datasets</p>
                  {datasets.map((ds) => {
                    const alreadyAdded = sources.some((s) => s.id === ds.id);
                    return (
                      <button
                        key={ds.id}
                        onClick={() => addSource(ds.id, ds.displayName, "derived")}
                        disabled={alreadyAdded}
                        className={cn(
                          "w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-xs transition-colors",
                          alreadyAdded
                            ? "text-surface-600 cursor-default"
                            : "text-surface-300 hover:bg-surface-800 hover:text-surface-100 cursor-pointer",
                        )}
                      >
                        <Layers size={12} className="text-purple-400 shrink-0" />
                        <span className="truncate">{ds.displayName}</span>
                        <span className="text-[9px] text-surface-600 ml-auto shrink-0">derived</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {manualDatasets.length > 0 && (
                <div className="mb-1">
                  <p className="text-[9px] uppercase tracking-wider text-surface-500 px-2 py-1">Tables</p>
                  {manualDatasets.map((ds) => {
                    const alreadyAdded = sources.some((s) => s.id === ds.id);
                    return (
                      <button
                        key={ds.id}
                        onClick={() => addSource(ds.id, ds.displayName, "manual")}
                        disabled={alreadyAdded}
                        className={cn(
                          "w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-xs transition-colors",
                          alreadyAdded
                            ? "text-surface-600 cursor-default"
                            : "text-surface-300 hover:bg-surface-800 hover:text-surface-100 cursor-pointer",
                        )}
                      >
                        <Table2 size={12} className="text-teal-400 shrink-0" />
                        <span className="truncate">{ds.displayName}</span>
                        <span className="text-[9px] text-surface-600 ml-auto shrink-0">{Object.keys(ds.fields).length} cols</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {instances.length === 0 && datasets.length === 0 && manualDatasets.length === 0 && (
                <p className="text-xs text-surface-500 px-2 py-3 text-center">No data sources available</p>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
