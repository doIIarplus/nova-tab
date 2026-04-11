import { useState } from "react";
import {
  Database, Plus, X, Trash2, RefreshCw, Check, AlertCircle, Pencil,
  Mail, Calendar, CheckSquare, Sparkles, BookOpen, Landmark, Globe, Wallet, Table2,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useConnectorStore } from "@/stores/connector-store.js";
import { connectorRegistry } from "@/core/registry/connector-registry.js";
import { registerAllConnectors } from "@/connectors/index.js";
import { storeCredential, deleteCredential } from "@/core/auth/token-cache.js";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog.js";
import { useToastStore } from "@/stores/toast-store.js";
import { setApiKey } from "@/core/auth/api-key-store.js";
import { authenticateGoogle } from "@/core/auth/oauth-manager.js";
import type { ConnectorInstanceConfig, StoredCredential } from "@/core/types/connector.js";
import { ManualDatasetManager } from "./ManualDatasetEditor.js";

registerAllConnectors();

const iconMap: Record<string, React.ReactNode> = {
  mail: <Mail size={16} />,
  calendar: <Calendar size={16} />,
  "check-square": <CheckSquare size={16} />,
  sparkles: <Sparkles size={16} />,
  "book-open": <BookOpen size={16} />,
  landmark: <Landmark size={16} />,
  wallet: <Wallet size={16} />,
  globe: <Globe size={16} />,
};

export function ConnectorManager({ onOpenTables }: { onOpenTables?: () => void }) {
  const [open, setOpen] = useState(false);
  const [addingType, setAddingType] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const addToast = useToastStore((s) => s.addToast);
  const instances = useConnectorStore((s) => s.instances);
  const addInstance = useConnectorStore((s) => s.addInstance);
  const removeInstance = useConnectorStore((s) => s.removeInstance);
  const updateInstance = useConnectorStore((s) => s.updateInstance);

  const manifests = connectorRegistry.getAllManifests();

  const handleAddConnector = (typeId: string) => {
    setAddingType(typeId);
  };

  const handleRemoveConnector = async (instanceId: string) => {
    removeInstance(instanceId);
    await deleteCredential(instanceId);
    // Remove cached data
    if (typeof chrome !== "undefined" && chrome.storage) {
      await chrome.storage.local.remove("data:" + instanceId);
    }
    // Reschedule to remove the alarm
    if (typeof chrome !== "undefined" && chrome.runtime) {
      chrome.runtime.sendMessage({ type: "RESCHEDULE_CONNECTORS" });
    }
  };

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className={cn(
          "flex items-center gap-2 px-3 py-2 rounded-lg text-sm cursor-pointer w-full text-left",
          "text-surface-300 hover:text-surface-100 hover:bg-surface-800/60 transition-colors",
          open && "text-accent-400",
        )}
      >
        {open ? <X size={16} /> : <Database size={16} />}
        <span>Data</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0" onClick={() => { setOpen(false); setAddingType(null); }} />
          <div className="absolute bottom-0 right-full mr-2 bg-surface-850 border border-surface-700/50 rounded-xl shadow-2xl p-4 min-w-[320px] max-h-[450px] overflow-auto">
            <p className="text-xs text-surface-500 mb-3">Data Sources</p>

            {/* Active instances */}
            {instances.length > 0 && (
              <div className="mb-3 space-y-1">
                {instances.map((inst) => {
                  const manifest = connectorRegistry.getConnector(inst.typeId)?.manifest;
                  return (
                    <div key={inst.instanceId}>
                      <div className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-surface-800/50">
                        <span className="text-surface-400">
                          {iconMap[manifest?.icon ?? "globe"] ?? <Globe size={16} />}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-surface-200 truncate">
                            {inst.displayName}
                          </p>
                          <p className="text-[10px] text-surface-500">
                            {manifest?.displayName} &middot; {inst.enabled ? "Active" : "Paused"}
                          </p>
                        </div>
                        <button
                          onClick={() => setEditingId(editingId === inst.instanceId ? null : inst.instanceId)}
                          aria-label="Edit connector"
                          className="p-1.5 text-surface-600 hover:text-accent-400 transition-colors cursor-pointer"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          onClick={() => setConfirmRemoveId(inst.instanceId)}
                          aria-label="Remove connector"
                          className="p-1.5 text-surface-600 hover:text-red-400 transition-colors cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                      {editingId === inst.instanceId && (
                        <EditConnectorForm
                          instance={inst}
                          onDone={(updated) => {
                            if (updated) {
                              updateInstance(inst.instanceId, updated);
                              if (typeof chrome !== "undefined" && chrome.runtime) {
                                chrome.runtime.sendMessage({ type: "REFRESH_CONNECTOR", instanceId: inst.instanceId });
                              }
                              addToast("Connector updated", "success");
                            }
                            setEditingId(null);
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Manual tables */}
            {onOpenTables && (
              <button
                onClick={() => { onOpenTables(); setOpen(false); }}
                className="flex items-center gap-2 w-full px-2 py-1.5 mb-3 rounded-lg text-sm text-surface-300 hover:bg-surface-800 transition-colors text-left"
              >
                <Table2 size={16} className="text-teal-400" />
                <span>Tables</span>
                <span className="text-[10px] text-surface-500 ml-auto">custom data</span>
              </button>
            )}

            {/* Add new */}
            {addingType ? (
              <AddConnectorForm
                typeId={addingType}
                onDone={(config) => {
                  if (config) addInstance(config);
                  setAddingType(null);
                }}
              />
            ) : (
              <div>
                <p className="text-[10px] uppercase tracking-wider text-surface-500 mb-1">
                  Add connector
                </p>
                <div className="grid grid-cols-2 gap-1">
                  {manifests.map((m) => (
                    <button
                      key={m.typeId}
                      onClick={() => handleAddConnector(m.typeId)}
                      className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-sm text-surface-300 hover:bg-surface-800 transition-colors text-left"
                    >
                      <span className="text-surface-500">
                        {iconMap[m.icon] ?? <Globe size={16} />}
                      </span>
                      <span className="truncate">{m.displayName}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {confirmRemoveId && (
        <ConfirmDialog
          title="Remove connector?"
          message={`This will remove "${instances.find((i) => i.instanceId === confirmRemoveId)?.displayName}" and its cached data.`}
          confirmLabel="Remove"
          onConfirm={() => { handleRemoveConnector(confirmRemoveId); setConfirmRemoveId(null); addToast("Connector removed", "info"); }}
          onCancel={() => setConfirmRemoveId(null)}
        />
      )}
    </div>
  );
}

function AddConnectorForm({
  typeId,
  onDone,
}: {
  typeId: string;
  onDone: (config: ConnectorInstanceConfig | null) => void;
}) {
  const connector = connectorRegistry.getConnector(typeId);
  const manifest = connector?.manifest;
  const [name, setName] = useState(manifest?.displayName ?? "");
  const [key, setKey] = useState("");
  const [oauthStatus, setOauthStatus] = useState<"idle" | "pending" | "success" | "error">("idle");
  const [oauthError, setOauthError] = useState("");
  const [oauthCredential, setOauthCredential] = useState<StoredCredential | null>(null);
  const [simplefinSetupToken, setSimplefinSetupToken] = useState("");
  const [simplefinStatus, setSimplefinStatus] = useState<"idle" | "pending" | "success" | "error">("idle");
  const [simplefinError, setSimplefinError] = useState("");
  const [options, setOptions] = useState<Record<string, unknown>>(() => {
    const defaults: Record<string, unknown> = {};
    for (const field of manifest?.configSchema ?? []) {
      if (field.default !== undefined) {
        defaults[field.key] = field.default;
      }
    }
    return defaults;
  });

  if (!manifest) {
    onDone(null);
    return null;
  }

  const needsKey = manifest.auth.kind === "api_key";
  const needsOAuth = manifest.auth.kind === "oauth2";
  const isGoogleOAuth = needsOAuth && manifest.auth.kind === "oauth2" && manifest.auth.provider === "google";
  const isSimplefin = typeId === "simplefin";

  const handleClaimSimplefin = async () => {
    if (!simplefinSetupToken.trim()) return;
    setSimplefinStatus("pending");
    setSimplefinError("");

    try {
      const response = await new Promise<{ ok: boolean; accessUrl?: string; error?: string }>((resolve) => {
        chrome.runtime.sendMessage(
          { type: "CLAIM_SIMPLEFIN_TOKEN", setupToken: simplefinSetupToken.trim() },
          resolve,
        );
      });

      if (!response.ok) {
        setSimplefinStatus("error");
        setSimplefinError(response.error || "Failed to claim token");
        return;
      }

      // Store the access URL as the API key
      setKey(response.accessUrl!);
      setSimplefinStatus("success");
    } catch (e) {
      setSimplefinStatus("error");
      setSimplefinError(e instanceof Error ? e.message : "Claim failed");
    }
  };

  const handleOAuthSignIn = async () => {
    if (!needsOAuth || manifest.auth.kind !== "oauth2") return;
    setOauthStatus("pending");
    setOauthError("");

    const instanceId = `${typeId}-${Date.now()}`;

    try {
      if (isGoogleOAuth) {
        const credential = await authenticateGoogle(instanceId, manifest.auth.scopes);
        setOauthCredential(credential);
        setOauthStatus("success");
      } else {
        setOauthStatus("error");
        setOauthError("Unsupported OAuth provider");
      }
    } catch (e) {
      setOauthStatus("error");
      setOauthError(e instanceof Error ? e.message : "Authentication failed");
    }
  };

  const handleSave = async () => {
    let instanceId: string;

    if (needsOAuth && oauthCredential) {
      instanceId = oauthCredential.connectorInstanceId;
      await storeCredential(oauthCredential);
    } else if (needsKey) {
      instanceId = `${typeId}-${Date.now()}`;
      if (key) {
        const credential: StoredCredential = {
          connectorInstanceId: instanceId,
          authKind: "api_key",
          apiKey: key,
        };
        await storeCredential(credential);

        if (typeId === "claude") {
          await setApiKey("claude", key);
        }
      }
    } else {
      instanceId = `${typeId}-${Date.now()}`;
    }

    const config: ConnectorInstanceConfig = {
      instanceId,
      typeId,
      displayName: name || manifest.displayName,
      enabled: true,
      refreshIntervalMs: manifest.defaultRefreshIntervalMs,
      options,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    onDone(config);

    // Reschedule alarms and trigger immediate fetch
    // Pass config directly to avoid race condition with Zustand persist
    if (typeof chrome !== "undefined" && chrome.runtime) {
      chrome.runtime.sendMessage({ type: "RESCHEDULE_CONNECTORS" });
      chrome.runtime.sendMessage({ type: "REFRESH_CONNECTOR", instanceId, config });
    }
  };

  const canSave = needsOAuth
    ? oauthStatus === "success"
    : isSimplefin
      ? !!key // key is set either by direct paste or after claiming setup token
      : true;

  return (
    <div className="space-y-2">
      <p className="text-sm text-surface-200 font-medium">
        Add {manifest.displayName}
      </p>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Display name"
        className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm text-surface-200"
      />

      {needsOAuth && (
        <div className="space-y-1.5">
          {oauthStatus === "idle" && (
            <button
              onClick={handleOAuthSignIn}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              Sign in with Google
            </button>
          )}
          {oauthStatus === "pending" && (
            <div className="flex items-center gap-2 px-3 py-2 text-sm text-surface-400 bg-surface-800 rounded-lg">
              <RefreshCw size={14} className="animate-spin" />
              Waiting for authentication...
            </div>
          )}
          {oauthStatus === "success" && (
            <div className="flex items-center gap-2 px-3 py-2 text-sm text-green-400 bg-green-500/10 rounded-lg">
              <Check size={14} />
              Authenticated
            </div>
          )}
          {oauthStatus === "error" && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 px-3 py-2 text-sm text-red-400 bg-red-500/10 rounded-lg">
                <AlertCircle size={14} />
                {oauthError || "Authentication failed"}
              </div>
              <button
                onClick={handleOAuthSignIn}
                className="w-full px-3 py-1.5 text-sm text-surface-300 hover:text-surface-100 bg-surface-800 rounded-lg transition-colors"
              >
                Try again
              </button>
            </div>
          )}
        </div>
      )}

      {needsKey && !isSimplefin && (
        <input
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={(manifest.auth as { label: string }).label}
          className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm text-surface-200"
        />
      )}

      {isSimplefin && (
        <div className="space-y-1.5">
          <p className="text-[10px] text-surface-500">
            Paste your SimpleFIN setup token, or an access URL if you already have one.
          </p>
          {simplefinStatus === "success" ? (
            <div className="flex items-center gap-2 px-3 py-2 text-sm text-green-400 bg-green-500/10 rounded-lg">
              <Check size={14} />
              Connected
            </div>
          ) : (
            <>
              <input
                value={simplefinSetupToken}
                onChange={(e) => setSimplefinSetupToken(e.target.value)}
                placeholder="Setup token (base64) or Access URL"
                className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm text-surface-200 font-mono text-xs"
              />
              {simplefinSetupToken.trim().startsWith("http") ? (
                // Direct access URL — just store it
                <button
                  onClick={() => { setKey(simplefinSetupToken.trim()); setSimplefinStatus("success"); }}
                  className="w-full px-3 py-1.5 text-sm text-white bg-accent-500 hover:bg-accent-600 rounded-lg transition-colors"
                >
                  Use Access URL
                </button>
              ) : (
                <button
                  onClick={handleClaimSimplefin}
                  disabled={!simplefinSetupToken.trim() || simplefinStatus === "pending"}
                  className={cn(
                    "w-full px-3 py-1.5 text-sm rounded-lg transition-colors",
                    simplefinSetupToken.trim() && simplefinStatus !== "pending"
                      ? "text-white bg-accent-500 hover:bg-accent-600"
                      : "text-surface-500 bg-surface-700 cursor-not-allowed",
                  )}
                >
                  {simplefinStatus === "pending" ? "Claiming…" : "Claim Setup Token"}
                </button>
              )}
              {simplefinStatus === "error" && (
                <div className="flex items-center gap-2 px-3 py-2 text-sm text-red-400 bg-red-500/10 rounded-lg">
                  <AlertCircle size={14} />
                  {simplefinError}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {manifest.configSchema.map((field) => (
        <div key={field.key}>
          <label className="text-[10px] text-surface-500 mb-0.5 block">
            {field.label}
          </label>
          {field.type === "select" ? (
            <select
              value={String(options[field.key] ?? field.default ?? "")}
              onChange={(e) =>
                setOptions((o) => ({ ...o, [field.key]: e.target.value }))
              }
              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm text-surface-200"
            >
              {field.options?.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          ) : field.type === "toggle" ? (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(options[field.key] ?? field.default)}
                onChange={(e) =>
                  setOptions((o) => ({ ...o, [field.key]: e.target.checked }))
                }
                className="rounded"
              />
              <span className="text-sm text-surface-300">{field.label}</span>
            </label>
          ) : (
            <input
              type={field.type === "number" ? "number" : "text"}
              value={String(options[field.key] ?? field.default ?? "")}
              onChange={(e) =>
                setOptions((o) => ({
                  ...o,
                  [field.key]:
                    field.type === "number"
                      ? Number(e.target.value)
                      : e.target.value,
                }))
              }
              placeholder={field.label}
              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm text-surface-200"
            />
          )}
        </div>
      ))}

      <div className="flex gap-2 pt-1">
        <button
          onClick={() => onDone(null)}
          className="flex-1 px-3 py-1.5 text-sm text-surface-400 hover:text-surface-200 bg-surface-800 rounded-lg transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={handleSave}
          disabled={!canSave}
          className={cn(
            "flex-1 px-3 py-1.5 text-sm rounded-lg transition-colors",
            canSave
              ? "text-white bg-accent-500 hover:bg-accent-600"
              : "text-surface-500 bg-surface-700 cursor-not-allowed",
          )}
        >
          Add
        </button>
      </div>
    </div>
  );
}

function EditConnectorForm({
  instance,
  onDone,
}: {
  instance: ConnectorInstanceConfig;
  onDone: (updates: Partial<ConnectorInstanceConfig> | null) => void;
}) {
  const connector = connectorRegistry.getConnector(instance.typeId);
  const manifest = connector?.manifest;
  const [name, setName] = useState(instance.displayName);
  const [options, setOptions] = useState<Record<string, unknown>>({ ...instance.options });

  if (!manifest) return null;

  return (
    <div className="mt-1 p-2 bg-surface-800/50 rounded-lg space-y-2">
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Display name"
        className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm text-surface-200"
      />

      {manifest.configSchema.map((field) => (
        <div key={field.key}>
          <label className="text-[10px] text-surface-500 mb-0.5 block">
            {field.label}
          </label>
          {field.type === "select" ? (
            <select
              value={String(options[field.key] ?? field.default ?? "")}
              onChange={(e) => setOptions((o) => ({ ...o, [field.key]: e.target.value }))}
              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm text-surface-200"
            >
              {field.options?.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          ) : field.type === "toggle" ? (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(options[field.key] ?? field.default)}
                onChange={(e) => setOptions((o) => ({ ...o, [field.key]: e.target.checked }))}
                className="rounded"
              />
              <span className="text-sm text-surface-300">{field.label}</span>
            </label>
          ) : (
            <input
              type={field.type === "number" ? "number" : "text"}
              value={String(options[field.key] ?? field.default ?? "")}
              onChange={(e) => setOptions((o) => ({
                ...o,
                [field.key]: field.type === "number" ? Number(e.target.value) : e.target.value,
              }))}
              placeholder={field.label}
              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm text-surface-200"
            />
          )}
        </div>
      ))}

      <div className="flex gap-2 pt-1">
        <button
          onClick={() => onDone(null)}
          className="flex-1 px-3 py-1.5 text-sm text-surface-400 hover:text-surface-200 bg-surface-800 rounded-lg transition-colors cursor-pointer"
        >
          Cancel
        </button>
        <button
          onClick={() => onDone({ displayName: name || instance.displayName, options })}
          className="flex-1 px-3 py-1.5 text-sm text-white bg-accent-500 hover:bg-accent-600 rounded-lg transition-colors cursor-pointer"
        >
          Save
        </button>
      </div>
    </div>
  );
}
