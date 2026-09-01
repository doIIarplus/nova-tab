import { useEffect, useState } from "react";
import {
  Database, Plus, X, Trash2, RefreshCw, Check, AlertCircle, Pencil,
  Mail, Calendar, CheckSquare, Sparkles, BookOpen, Landmark, Globe, Wallet, Table2, HeartPulse, UserCog,
  Activity, CloudSun, Coins, Dumbbell, Plane, Receipt, TrendingUp, Wind, ExternalLink,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useConnectorStore, getStoredData } from "@/stores/connector-store.js";
import { connectorRegistry } from "@/core/registry/connector-registry.js";
import { registerAllConnectors } from "@/connectors/index.js";
import { storeCredential, deleteCredential, getCredential } from "@/core/auth/token-cache.js";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog.js";
import { useToastStore } from "@/stores/toast-store.js";
import { setApiKey } from "@/core/auth/api-key-store.js";
import { authenticateGoogle, revokeGoogleToken } from "@/core/auth/oauth-manager.js";
import type { ConnectorInstanceConfig, StoredCredential } from "@/core/types/connector.js";
import { ManualDatasetManager } from "./ManualDatasetEditor.js";
import { ConfigFieldRenderer } from "./ConfigFieldRenderer.js";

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
  "heart-pulse": <HeartPulse size={16} />,
  activity: <Activity size={16} />,
  "cloud-sun": <CloudSun size={16} />,
  coins: <Coins size={16} />,
  dumbbell: <Dumbbell size={16} />,
  plane: <Plane size={16} />,
  receipt: <Receipt size={16} />,
  "trending-up": <TrendingUp size={16} />,
  wind: <Wind size={16} />,
};

interface InstanceStatus {
  status: "fresh" | "stale" | "error";
  errorCode?: string;
  errorMessage?: string;
}

export function ConnectorManager({
  onOpenTables,
  openRequest,
  onOpenRequestHandled,
}: {
  onOpenTables?: () => void;
  /** External request (e.g. AuthWarningBar "Fix") to open the panel, optionally jumping to one instance's edit form. */
  openRequest?: { instanceId?: string } | null;
  onOpenRequestHandled?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [addingType, setAddingType] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [accountEmails, setAccountEmails] = useState<Record<string, string>>({});
  const [instanceStatuses, setInstanceStatuses] = useState<Record<string, InstanceStatus>>({});
  const [reconnectingId, setReconnectingId] = useState<string | null>(null);
  const addToast = useToastStore((s) => s.addToast);
  const instances = useConnectorStore((s) => s.instances);
  const addInstance = useConnectorStore((s) => s.addInstance);
  const removeInstance = useConnectorStore((s) => s.removeInstance);
  const updateInstance = useConnectorStore((s) => s.updateInstance);

  const manifests = connectorRegistry.getAllManifests();

  useEffect(() => {
    if (!openRequest) return;
    setOpen(true);
    if (openRequest.instanceId) setEditingId(openRequest.instanceId);
    onOpenRequestHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRequest]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      const nextEmails: Record<string, string> = {};
      const nextStatuses: Record<string, InstanceStatus> = {};
      for (const inst of instances) {
        const manifest = connectorRegistry.getConnector(inst.typeId)?.manifest;
        if (manifest?.auth.kind === "oauth2") {
          const cred = await getCredential(inst.instanceId);
          if (cred?.accountEmail) nextEmails[inst.instanceId] = cred.accountEmail;
        }
        const entry = await getStoredData(inst.instanceId);
        if (entry) {
          nextStatuses[inst.instanceId] = {
            status: entry.status,
            errorCode: entry.lastError?.code,
            errorMessage: entry.lastError?.message,
          };
        }
      }
      if (!cancelled) {
        setAccountEmails(nextEmails);
        setInstanceStatuses(nextStatuses);
      }
    })();
    return () => { cancelled = true; };
  }, [open, instances]);

  const handleReconnectGoogle = async (instanceId: string) => {
    const inst = instances.find((i) => i.instanceId === instanceId);
    const manifest = inst ? connectorRegistry.getConnector(inst.typeId)?.manifest : undefined;
    if (!inst || manifest?.auth.kind !== "oauth2" || manifest.auth.provider !== "google") return;
    setReconnectingId(instanceId);
    try {
      // Don't revoke the old access token here — Google treats reconnect-to-
      // same-account as the same grant, so revoking the old token cascades to
      // the new one we just minted. Old token expires naturally in ~1h.
      const newCred = await authenticateGoogle(instanceId, manifest.auth.scopes);
      await storeCredential(newCred);
      if (newCred.accountEmail) {
        setAccountEmails((prev) => ({ ...prev, [instanceId]: newCred.accountEmail! }));
      }
      setInstanceStatuses((prev) => {
        const next = { ...prev };
        delete next[instanceId];
        return next;
      });
      if (typeof chrome !== "undefined" && chrome.runtime) {
        chrome.runtime.sendMessage({ type: "REFRESH_CONNECTOR", instanceId });
      }
      addToast("Reconnected — refreshing data", "success");
    } catch (e) {
      addToast(
        e instanceof Error ? `Reconnect failed: ${e.message}` : "Reconnect failed",
        "error",
      );
    } finally {
      setReconnectingId(null);
    }
  };

  const handleAddConnector = (typeId: string) => {
    setAddingType(typeId);
  };

  const handleRemoveConnector = async (instanceId: string) => {
    const inst = instances.find((i) => i.instanceId === instanceId);
    const manifest = inst ? connectorRegistry.getConnector(inst.typeId)?.manifest : undefined;
    if (manifest?.auth.kind === "oauth2" && manifest.auth.provider === "google") {
      const cred = await getCredential(instanceId);
      if (cred?.accessToken) void revokeGoogleToken(cred.accessToken);
    }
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
                  const status = instanceStatuses[inst.instanceId];
                  const isAuthError = status?.status === "error" && status.errorCode === "AUTH_EXPIRED";
                  const isOtherError = status?.status === "error" && !isAuthError;
                  const isGoogleOAuth =
                    manifest?.auth.kind === "oauth2" && manifest.auth.provider === "google";
                  const isReconnecting = reconnectingId === inst.instanceId;
                  return (
                    <div key={inst.instanceId}>
                      <div
                        className={cn(
                          "flex items-center gap-2 px-2 py-1.5 rounded-lg",
                          isAuthError
                            ? "bg-red-900/20 ring-1 ring-red-500/30"
                            : isOtherError
                              ? "bg-orange-900/15 ring-1 ring-orange-500/20"
                              : "bg-surface-800/50",
                        )}
                      >
                        <span className={cn(isAuthError ? "text-red-400" : "text-surface-400")}>
                          {iconMap[manifest?.icon ?? "globe"] ?? <Globe size={16} />}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-surface-200 truncate">
                            {inst.displayName}
                          </p>
                          <p className="text-xs text-surface-500 truncate">
                            {manifest?.displayName} &middot; {inst.enabled ? "Active" : "Paused"}
                            {accountEmails[inst.instanceId] && (
                              <> &middot; {accountEmails[inst.instanceId]}</>
                            )}
                          </p>
                        </div>
                        {isAuthError && isGoogleOAuth && (
                          <button
                            onClick={() => handleReconnectGoogle(inst.instanceId)}
                            disabled={isReconnecting}
                            className="flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-red-200 bg-red-500/20 hover:bg-red-500/30 disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            <RefreshCw size={12} className={isReconnecting ? "animate-spin" : ""} />
                            {isReconnecting ? "…" : "Reconnect"}
                          </button>
                        )}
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
                      {status?.status === "error" && status.errorMessage && (
                        <div className="mt-1 px-2 py-1 text-xs text-red-300/90 bg-red-500/5 rounded flex items-start gap-1.5">
                          <AlertCircle size={12} className="mt-0.5 shrink-0" />
                          <span className="break-words">
                            {isAuthError ? "Signed out — reconnect to continue fetching" : status.errorMessage}
                          </span>
                        </div>
                      )}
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
                <span className="text-xs text-surface-500 ml-auto">custom data</span>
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
                <p className="text-xs uppercase tracking-wider text-surface-500 mb-1">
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
  const [saveStatus, setSaveStatus] = useState<"idle" | "testing">("idle");
  const [saveError, setSaveError] = useState("");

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
    let credentialToStore: StoredCredential | null = null;

    if (needsOAuth && oauthCredential) {
      instanceId = oauthCredential.connectorInstanceId;
      credentialToStore = oauthCredential;
    } else if (needsKey) {
      instanceId = `${typeId}-${Date.now()}`;
      if (key.trim()) {
        credentialToStore = {
          connectorInstanceId: instanceId,
          authKind: "api_key",
          apiKey: key.trim(),
        };
      }
    } else {
      instanceId = `${typeId}-${Date.now()}`;
    }

    // Test the key with a trial fetch before saving, so a typo'd key fails
    // here with a visible error instead of silently erroring in the background.
    if (needsKey && credentialToStore && connector && !isSimplefin) {
      setSaveStatus("testing");
      setSaveError("");
      const result = await connector
        .validateConfig(options, credentialToStore)
        .catch((e: unknown) => ({
          valid: false,
          error: e instanceof Error ? e.message : "Validation failed",
        }));
      setSaveStatus("idle");
      if (!result.valid) {
        setSaveError(result.error || "Couldn't connect — check the key and settings");
        return;
      }
    }

    if (credentialToStore) {
      await storeCredential(credentialToStore);
      if (needsKey && typeId === "claude") {
        await setApiKey("claude", credentialToStore.apiKey!);
      }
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

  // custom-api can hit public endpoints, so its key stays optional
  const keyOptional = typeId === "custom-api";
  const canSave =
    saveStatus !== "testing" &&
    (needsOAuth
      ? oauthStatus === "success"
      : isSimplefin
        ? !!key // key is set either by direct paste or after claiming setup token
        : needsKey
          ? keyOptional || !!key.trim()
          : true);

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
        <div className="space-y-1">
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder={(manifest.auth as { label: string }).label}
            className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm text-surface-200"
          />
          {(manifest.auth as { helpUrl?: string }).helpUrl && (
            <a
              href={(manifest.auth as { helpUrl?: string }).helpUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-accent-400 hover:text-accent-300 hover:underline"
            >
              <ExternalLink size={12} />
              Where do I get this key?
            </a>
          )}
        </div>
      )}

      {isSimplefin && (
        <div className="space-y-1.5">
          <p className="text-xs text-surface-500">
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
        <ConfigFieldRenderer
          key={field.key}
          field={field}
          value={options[field.key]}
          onChange={(v) => setOptions((o) => ({ ...o, [field.key]: v }))}
          onLoadOptions={async (fieldKey) => {
            if (!connector?.loadFieldOptions) return [];
            // In the Add flow, the credential isn't persisted yet — pass the
            // in-memory draft OAuth credential if we have one.
            return connector.loadFieldOptions(fieldKey, oauthCredential, options);
          }}
          dependencyValues={Object.fromEntries(
            (field.dependsOn ?? []).map((k) => [k, options[k]]),
          )}
        />
      ))}

      {saveError && (
        <div className="flex items-start gap-2 px-3 py-2 text-sm text-red-400 bg-red-500/10 rounded-lg">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          <span className="break-words">{saveError}</span>
        </div>
      )}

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
          {saveStatus === "testing" ? "Testing…" : "Add"}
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
  const [currentEmail, setCurrentEmail] = useState<string | null>(null);
  const [switchStatus, setSwitchStatus] = useState<"idle" | "pending" | "error">("idle");
  const [switchError, setSwitchError] = useState("");
  const addToast = useToastStore((s) => s.addToast);

  const isGoogleOAuth =
    manifest?.auth.kind === "oauth2" && manifest.auth.provider === "google";
  const isApiKey = manifest?.auth.kind === "api_key";
  const [newKey, setNewKey] = useState("");

  useEffect(() => {
    if (!isGoogleOAuth) return;
    let cancelled = false;
    (async () => {
      const cred = await getCredential(instance.instanceId);
      if (!cancelled) setCurrentEmail(cred?.accountEmail ?? null);
    })();
    return () => { cancelled = true; };
  }, [instance.instanceId, isGoogleOAuth]);

  const handleSwitchAccount = async () => {
    if (!isGoogleOAuth || manifest?.auth.kind !== "oauth2") return;
    setSwitchStatus("pending");
    setSwitchError("");
    try {
      // Don't revoke the old access token — if the user switches back to the
      // same account (or Google reuses the grant), revocation cascades to the
      // new tokens. Old token expires naturally in ~1h; user can fully revoke
      // via myaccount.google.com if they want to.
      const newCred = await authenticateGoogle(instance.instanceId, manifest.auth.scopes);
      await storeCredential(newCred);
      setCurrentEmail(newCred.accountEmail ?? null);
      setSwitchStatus("idle");
      addToast(
        newCred.accountEmail
          ? `Switched to ${newCred.accountEmail}`
          : "Account switched",
        "success",
      );
      // Trigger an immediate refetch with the new credential.
      if (typeof chrome !== "undefined" && chrome.runtime) {
        chrome.runtime.sendMessage({
          type: "REFRESH_CONNECTOR",
          instanceId: instance.instanceId,
        });
      }
    } catch (e) {
      setSwitchStatus("error");
      setSwitchError(e instanceof Error ? e.message : "Failed to switch account");
    }
  };

  if (!manifest) return null;

  return (
    <div className="mt-1 p-2 bg-surface-800/50 rounded-lg space-y-2">
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Display name"
        className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm text-surface-200"
      />

      {isGoogleOAuth && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 px-2 py-1.5 bg-surface-800 rounded-lg">
            <UserCog size={12} className="text-surface-500 shrink-0" />
            <p className="text-xs text-surface-400 truncate flex-1">
              {currentEmail ?? "No account info"}
            </p>
            <button
              onClick={handleSwitchAccount}
              disabled={switchStatus === "pending"}
              className={cn(
                "text-xs px-2 py-0.5 rounded transition-colors cursor-pointer",
                switchStatus === "pending"
                  ? "text-surface-500 bg-surface-800"
                  : "text-accent-300 hover:text-accent-200 bg-accent-500/10 hover:bg-accent-500/20",
              )}
            >
              {switchStatus === "pending" ? "…" : "Switch"}
            </button>
          </div>
          {switchStatus === "error" && (
            <div className="flex items-center gap-2 px-2 py-1.5 text-xs text-red-400 bg-red-500/10 rounded-lg">
              <AlertCircle size={12} />
              {switchError}
            </div>
          )}
        </div>
      )}

      {isApiKey && (
        <input
          type="password"
          value={newKey}
          onChange={(e) => setNewKey(e.target.value)}
          placeholder="Replace API key (leave blank to keep current)"
          className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm text-surface-200"
        />
      )}

      {manifest.configSchema.map((field) => (
        <ConfigFieldRenderer
          key={field.key}
          field={field}
          value={options[field.key]}
          onChange={(v) => setOptions((o) => ({ ...o, [field.key]: v }))}
          onLoadOptions={async (fieldKey) => {
            if (!connector?.loadFieldOptions) return [];
            const cred = await getCredential(instance.instanceId);
            return connector.loadFieldOptions(fieldKey, cred, options);
          }}
          dependencyValues={Object.fromEntries(
            (field.dependsOn ?? []).map((k) => [k, options[k]]),
          )}
        />
      ))}

      <div className="flex gap-2 pt-1">
        <button
          onClick={() => onDone(null)}
          className="flex-1 px-3 py-1.5 text-sm text-surface-400 hover:text-surface-200 bg-surface-800 rounded-lg transition-colors cursor-pointer"
        >
          Cancel
        </button>
        <button
          onClick={async () => {
            if (isApiKey && newKey.trim()) {
              await storeCredential({
                connectorInstanceId: instance.instanceId,
                authKind: "api_key",
                apiKey: newKey.trim(),
              });
              if (instance.typeId === "claude") {
                await setApiKey("claude", newKey.trim());
              }
            }
            onDone({ displayName: name || instance.displayName, options });
          }}
          className="flex-1 px-3 py-1.5 text-sm text-white bg-accent-500 hover:bg-accent-600 rounded-lg transition-colors cursor-pointer"
        >
          Save
        </button>
      </div>
    </div>
  );
}
