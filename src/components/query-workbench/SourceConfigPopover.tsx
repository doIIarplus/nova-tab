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
  /** Called when the user clicks "Try live". Receives the current draft;
   *  parent is responsible for triggering runQuery(true) with it as a
   *  one-shot override. Popover does NOT close automatically — lets the user
   *  iterate rapidly. */
  onFetchLive: (draft: Record<string, unknown>) => void;
  /** Persist the draft to the connector store. Popover closes on save. */
  onSave: (draft: Record<string, unknown>) => void;
  onClose: () => void;
}

const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";

/** Per-chip popover inside DatasetSelector for editing a connector instance's
 *  API parameters without leaving the Query Workbench. Draft state lives
 *  locally here so closing the popover discards unsaved changes — only
 *  explicit Save or Try live pushes the draft out. */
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
    <div
      role="dialog"
      aria-label={`${displayName} parameters`}
      className="w-80 bg-surface-850 border border-surface-700/50 rounded-lg shadow-md shadow-black/30 p-3 space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm text-surface-100 font-semibold truncate">{displayName}</p>
          <p className="text-xs text-surface-400 truncate">{connectorDisplayName} parameters</p>
        </div>
        <button
          onClick={onClose}
          className={cn("w-7 h-7 flex items-center justify-center rounded-md text-surface-500 hover:text-surface-200 hover:bg-surface-800 transition-colors cursor-pointer shrink-0", FOCUS_RING)}
          aria-label="Close parameters"
        >
          <X size={16} />
        </button>
      </div>

      {schema.length === 0 ? (
        <p className="text-sm text-surface-400 py-2 text-center">
          This connector has no parameters to edit.
        </p>
      ) : (
        <div className="space-y-3 max-h-[360px] overflow-auto pr-1">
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

      <div className="flex items-center gap-1.5 pt-2 border-t border-surface-800/50">
        <button
          onClick={handleRevert}
          disabled={!isDirty}
          title="Revert to saved values"
          aria-label="Revert to saved values"
          className={cn(
            "w-8 h-8 flex items-center justify-center rounded-lg transition-colors",
            FOCUS_RING,
            isDirty
              ? "text-surface-400 hover:text-surface-100 hover:bg-surface-800 cursor-pointer"
              : "text-surface-600 opacity-50 cursor-not-allowed",
          )}
        >
          <RotateCcw size={14} />
        </button>
        <button
          onClick={() => onFetchLive(draft)}
          title="Run the query against the live API with these parameters, without saving them"
          className={cn("flex-1 flex items-center justify-center gap-1.5 px-2 h-8 text-xs font-medium bg-warning-muted text-warning-default hover:bg-warning-default/25 rounded-lg transition-colors cursor-pointer", FOCUS_RING)}
        >
          <Zap size={14} />
          Try live
        </button>
        <button
          onClick={() => onSave(draft)}
          disabled={!isDirty}
          title={isDirty ? "Save these parameters to the data source" : "No changes to save"}
          className={cn(
            "flex items-center justify-center gap-1.5 px-3 h-8 text-xs font-medium rounded-lg transition-colors",
            FOCUS_RING,
            isDirty
              ? "bg-accent-500 text-white hover:bg-accent-400 cursor-pointer"
              : "bg-surface-800 text-surface-500 cursor-not-allowed",
          )}
        >
          <Save size={14} />
          Save
        </button>
      </div>
    </div>
  );
}
