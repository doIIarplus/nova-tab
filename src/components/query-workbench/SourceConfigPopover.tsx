import { useMemo, useState } from "react";
import { Zap, Save, RotateCcw, X } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { ConfigFieldRenderer } from "@/components/ConfigFieldRenderer.js";
import { connectorRegistry } from "@/core/registry/connector-registry.js";
import { getCredential } from "@/core/auth/token-cache.js";
import type { ConnectorConfigField, RemoteSelectOption } from "@/core/types/connector.js";

interface SourceConfigPopoverProps {
  displayName: string;
  connectorDisplayName: string;
  /** Connector typeId, so the popover can look up the runtime connector for
   *  `loadFieldOptions()`. */
  connectorTypeId: string;
  /** Connector instance ID, used to fetch the stored credential. */
  instanceId: string;
  savedOptions: Record<string, unknown>;
  schema: ConnectorConfigField[];
  /** Called when the user clicks "Fetch Live". Receives the current draft;
   *  parent is responsible for stashing it, triggering runQuery(true), and
   *  eventually clearing the stash. Popover does NOT close automatically —
   *  lets the user iterate rapidly. */
  onFetchLive: (draft: Record<string, unknown>) => void;
  /** Persist the draft to the connector store. Popover closes on save. */
  onSave: (draft: Record<string, unknown>) => void;
  onClose: () => void;
}

/** Per-chip popover inside DatasetSelector for editing a connector instance's
 *  API parameters without leaving the Query Workbench. Draft state lives
 *  locally here so closing the popover discards unsaved changes — only
 *  explicit Save or Fetch Live pushes the draft out. */
export function SourceConfigPopover({
  displayName,
  connectorDisplayName,
  connectorTypeId,
  instanceId,
  savedOptions,
  schema,
  onFetchLive,
  onSave,
  onClose,
}: SourceConfigPopoverProps) {
  const [draft, setDraft] = useState<Record<string, unknown>>(() => ({ ...savedOptions }));

  const loadOptions = async (fieldKey: string): Promise<RemoteSelectOption[]> => {
    const connector = connectorRegistry.getConnector(connectorTypeId);
    if (!connector?.loadFieldOptions) return [];
    const cred = await getCredential(instanceId);
    return connector.loadFieldOptions(fieldKey, cred, draft);
  };

  const isDirty = useMemo(() => {
    const keys = new Set([...Object.keys(draft), ...Object.keys(savedOptions)]);
    for (const k of keys) {
      if (draft[k] !== savedOptions[k]) return true;
    }
    return false;
  }, [draft, savedOptions]);

  const handleRevert = () => {
    setDraft({ ...savedOptions });
  };

  const handleFieldChange = (key: string, value: unknown) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div className="w-72 bg-surface-850 border border-surface-700/50 rounded-xl shadow-2xl p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm text-surface-200 font-medium truncate">{displayName}</p>
          <p className="text-xs text-surface-500 truncate">{connectorDisplayName}</p>
        </div>
        <button
          onClick={onClose}
          className="text-surface-600 hover:text-surface-300 transition-colors cursor-pointer shrink-0"
          aria-label="Close"
        >
          <X size={14} />
        </button>
      </div>

      {schema.length === 0 ? (
        <p className="text-xs text-surface-500 py-2 text-center">
          This connector has no editable parameters.
        </p>
      ) : (
        <div className="space-y-2 max-h-[320px] overflow-auto pr-1">
          {schema.map((field) => (
            <ConfigFieldRenderer
              key={field.key}
              field={field}
              value={draft[field.key]}
              onChange={(v) => handleFieldChange(field.key, v)}
              onLoadOptions={loadOptions}
              dependencyValues={Object.fromEntries(
                (field.dependsOn ?? []).map((k) => [k, draft[k]]),
              )}
            />
          ))}
        </div>
      )}

      <div className="flex items-center gap-1.5 pt-1 border-t border-surface-800/50">
        <button
          onClick={handleRevert}
          disabled={!isDirty}
          title="Revert to saved values"
          className={cn(
            "p-1.5 rounded-md transition-colors",
            isDirty
              ? "text-surface-400 hover:text-surface-100 hover:bg-surface-800 cursor-pointer"
              : "text-surface-700 cursor-not-allowed",
          )}
        >
          <RotateCcw size={12} />
        </button>
        <button
          onClick={() => onFetchLive(draft)}
          className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 rounded-md transition-colors cursor-pointer"
        >
          <Zap size={12} />
          Fetch Live
        </button>
        <button
          onClick={() => onSave(draft)}
          disabled={!isDirty}
          className={cn(
            "flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs rounded-md transition-colors",
            isDirty
              ? "bg-accent-500/20 text-accent-300 hover:bg-accent-500/30 cursor-pointer"
              : "bg-surface-800 text-surface-600 cursor-not-allowed",
          )}
        >
          <Save size={12} />
          Save
        </button>
      </div>
    </div>
  );
}
