import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Database, X, Trash2, RefreshCw, Check, AlertCircle, Pencil,
  Mail, Calendar, CheckSquare, Sparkles, BookOpen, Landmark, Globe, Wallet, Table2, HeartPulse, UserCog,
  Activity, CloudSun, Coins, Dumbbell, Plane, Receipt, TrendingUp, Wind, ExternalLink, Loader2,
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
import type { ConnectorInstanceConfig, ConnectorManifest, StoredCredential } from "@/core/types/connector.js";
import { ConfigFieldRenderer, CONFIG_INPUT_CLS, isConfigValueEmpty } from "./ConfigFieldRenderer.js";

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

/** Shared button shells (STYLE_GUIDE §7.1). */
const BTN_FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";
const BTN_PRIMARY = cn(
  "flex-1 h-9 px-3 text-sm font-medium rounded-lg transition-colors duration-150 cursor-pointer",
  "bg-accent-500 hover:bg-accent-400 active:bg-accent-600 text-white",
  "disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-accent-500",
  BTN_FOCUS,
);
const BTN_SECONDARY = cn(
  "flex-1 h-9 px-3 text-sm rounded-lg transition-colors duration-150 cursor-pointer",
  "bg-surface-800 hover:bg-surface-700 text-surface-200",
  BTN_FOCUS,
);
const ICON_BTN = cn(
  "w-8 h-8 flex items-center justify-center rounded-lg text-surface-500 transition-colors cursor-pointer shrink-0",
  BTN_FOCUS,
);

/** Refresh cadence choices for the edit form. 0 = never on a timer. */
const REFRESH_INTERVALS: { value: number; label: string }[] = [
  { value: 300_000, label: "Every 5 minutes" },
  { value: 900_000, label: "Every 15 minutes" },
  { value: 1_800_000, label: "Every 30 minutes" },
  { value: 3_600_000, label: "Every hour" },
  { value: 10_800_000, label: "Every 3 hours" },
  { value: 21_600_000, label: "Every 6 hours" },
  { value: 43_200_000, label: "Every 12 hours" },
  { value: 86_400_000, label: "Once a day" },
  { value: 0, label: "Manual only" },
];

function formatInterval(ms: number): string {
  const known = REFRESH_INTERVALS.find((r) => r.value === ms);
  if (known) return known.label;
  const min = Math.round(ms / 60_000);
  return min < 60 ? `Every ${min} min` : `Every ${Math.round(min / 60)}h`;
}

/** Fields the user must fill before the connector can be saved. */
function missingRequiredFields(manifest: ConnectorManifest, options: Record<string, unknown>): string[] {
  return manifest.configSchema
    .filter((f) => f.required && f.type !== "toggle" && isConfigValueEmpty(options[f.key] ?? f.default))
    .map((f) => f.label);
}

function sendRuntimeMessage(message: Record<string, unknown>, onResponse?: () => void) {
  if (typeof chrome === "undefined" || !chrome.runtime) {
    onResponse?.();
    return;
  }
  if (onResponse) {
    chrome.runtime.sendMessage(message, () => {
      // Reading lastError silences the "receiving end does not exist" warning
      // when the service worker is asleep; the UI just stops spinning.
      void chrome.runtime.lastError;
      onResponse();
    });
  } else {
    chrome.runtime.sendMessage(message);
  }
}

interface InstanceStatus {
  status: "fresh" | "stale" | "error";
  errorCode?: string;
  errorMessage?: string;
  /** Raw technical text behind the friendly message (FetchError.detail). */
  errorDetail?: string;
  fetchedAt?: number;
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
  const [refreshingIds, setRefreshingIds] = useState<Set<string>>(new Set());
  const [statusVersion, setStatusVersion] = useState(0);
  const addToast = useToastStore((s) => s.addToast);
  const instances = useConnectorStore((s) => s.instances);
  const addInstance = useConnectorStore((s) => s.addInstance);
  const removeInstance = useConnectorStore((s) => s.removeInstance);
  const updateInstance = useConnectorStore((s) => s.updateInstance);

  const manifests = connectorRegistry.getAllManifests();

  const closePanel = useCallback(() => {
    setOpen(false);
    setAddingType(null);
    setEditingId(null);
  }, []);

  useEffect(() => {
    if (!openRequest) return;
    setOpen(true);
    if (openRequest.instanceId) setEditingId(openRequest.instanceId);
    onOpenRequestHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRequest]);

  // Escape closes the panel. Listens on document (bubble), so an open
  // ConfirmDialog — which stops propagation at the window capture phase —
  // gets Escape first and only closes itself.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (addingType || editingId) {
        // First Escape backs out of the inline form, second closes the panel.
        setAddingType(null);
        setEditingId(null);
      } else {
        closePanel();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, addingType, editingId, closePanel]);

  // Re-read cached fetch status whenever the background writes new data, so
  // errors clear (or appear) while the panel is open.
  useEffect(() => {
    if (!open || typeof chrome === "undefined" || !chrome.storage?.onChanged) return;
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local") return;
      if (Object.keys(changes).some((k) => k.startsWith("data:"))) setStatusVersion((v) => v + 1);
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, [open]);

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
            errorDetail: entry.lastError?.detail,
            fetchedAt: entry.fetchedAt,
          };
        }
      }
      if (!cancelled) {
        setAccountEmails(nextEmails);
        setInstanceStatuses(nextStatuses);
      }
    })();
    return () => { cancelled = true; };
  }, [open, instances, statusVersion]);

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
      sendRuntimeMessage({ type: "REFRESH_CONNECTOR", instanceId });
      addToast("Reconnected — refreshing data", "success");
    } catch (e) {
      addToast(
        e instanceof Error
          ? `Couldn't reconnect: ${e.message}. Try again, or remove and re-add the source.`
          : "Couldn't reconnect — try again, or remove and re-add the source.",
        "error",
      );
    } finally {
      setReconnectingId(null);
    }
  };

  const handleRefreshNow = (inst: ConnectorInstanceConfig) => {
    if (refreshingIds.has(inst.instanceId)) return;
    setRefreshingIds((prev) => new Set(prev).add(inst.instanceId));
    // Pass the config so the worker never fetches with a stale persisted copy.
    sendRuntimeMessage({ type: "REFRESH_CONNECTOR", instanceId: inst.instanceId, config: inst }, () => {
      setRefreshingIds((prev) => {
        const next = new Set(prev);
        next.delete(inst.instanceId);
        return next;
      });
      setStatusVersion((v) => v + 1);
    });
  };

  const handleRemoveConnector = async (instanceId: string) => {
    const inst = instances.find((i) => i.instanceId === instanceId);
    const manifest = inst ? connectorRegistry.getConnector(inst.typeId)?.manifest : undefined;
    try {
      if (manifest?.auth.kind === "oauth2" && manifest.auth.provider === "google") {
        const cred = await getCredential(instanceId);
        if (cred?.accessToken) void revokeGoogleToken(cred.accessToken);
      }
      removeInstance(instanceId);
      if (editingId === instanceId) setEditingId(null);
      await deleteCredential(instanceId);
      // Remove cached data
      if (typeof chrome !== "undefined" && chrome.storage) {
        await chrome.storage.local.remove("data:" + instanceId);
      }
      // Reschedule to remove the alarm
      sendRuntimeMessage({ type: "RESCHEDULE_CONNECTORS" });
      addToast(`Removed ${inst?.displayName ?? "data source"}`, "info");
    } catch (e) {
      addToast(
        `Removed the source, but couldn't clear its saved data${e instanceof Error ? `: ${e.message}` : ""}.`,
        "error",
      );
    }
  };

  const removingInstance = confirmRemoveId
    ? instances.find((i) => i.instanceId === confirmRemoveId)
    : undefined;

  return (
    <div className="relative">
      <button
        onClick={() => (open ? closePanel() : setOpen(true))}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={cn(
          "flex items-center gap-2 px-3 py-2 rounded-lg text-sm cursor-pointer w-full text-left",
          "text-surface-300 hover:text-surface-100 hover:bg-surface-800/60 transition-colors",
          BTN_FOCUS,
          open && "text-accent-400",
        )}
      >
        {open ? <X size={16} /> : <Database size={16} />}
        <span>Data</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0" onClick={closePanel} aria-hidden="true" />
          <div
            role="dialog"
            aria-label="Data sources"
            className="absolute bottom-0 right-full mr-2 bg-surface-850 border border-surface-700/50 rounded-xl shadow-2xl shadow-black/60 p-4 w-[360px] max-h-[min(560px,80vh)] overflow-auto"
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-surface-200">Data sources</h2>
              <button onClick={closePanel} aria-label="Close data sources" className={cn(ICON_BTN, "hover:text-surface-200 hover:bg-surface-800")}>
                <X size={16} />
              </button>
            </div>

            {/* Active instances */}
            {instances.length === 0 && !addingType && (
              <div className="mb-4 px-3 py-4 rounded-lg bg-surface-800/50 text-center">
                <p className="text-sm font-medium text-surface-300">No data sources yet</p>
                <p className="text-xs text-surface-500 mt-1">Pick a service below to connect your first one.</p>
              </div>
            )}
            {instances.length > 0 && (
              <ul className="mb-4 space-y-1.5">
                {instances.map((inst) => {
                  const manifest = connectorRegistry.getConnector(inst.typeId)?.manifest;
                  const status = instanceStatuses[inst.instanceId];
                  const isAuthError = status?.status === "error" && status.errorCode === "AUTH_EXPIRED";
                  const isOtherError = status?.status === "error" && !isAuthError;
                  const isGoogleOAuth =
                    manifest?.auth.kind === "oauth2" && manifest.auth.provider === "google";
                  const isReconnecting = reconnectingId === inst.instanceId;
                  const isRefreshing = refreshingIds.has(inst.instanceId);
                  const isEditing = editingId === inst.instanceId;
                  return (
                    <li key={inst.instanceId}>
                      <div
                        className={cn(
                          "flex items-center gap-2 pl-2.5 pr-1 py-1.5 rounded-lg",
                          isAuthError
                            ? "bg-danger-muted ring-1 ring-danger-subtle"
                            : isOtherError
                              ? "bg-warning-muted ring-1 ring-warning-subtle"
                              : "bg-surface-800/50",
                        )}
                      >
                        <span className={cn("shrink-0", isAuthError ? "text-danger-default" : "text-surface-400")}>
                          {iconMap[manifest?.icon ?? "globe"] ?? <Globe size={16} />}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-surface-100 truncate">
                            {inst.displayName}
                          </p>
                          <p className="text-xs text-surface-400 truncate">
                            {manifest?.displayName ?? "Unknown connector"} &middot; {inst.enabled ? "Active" : "Paused"}
                            {accountEmails[inst.instanceId] && (
                              <> &middot; {accountEmails[inst.instanceId]}</>
                            )}
                          </p>
                        </div>
                        {isAuthError && isGoogleOAuth && (
                          <button
                            onClick={() => handleReconnectGoogle(inst.instanceId)}
                            disabled={isReconnecting}
                            className={cn(
                              "flex items-center gap-1 h-7 px-2 rounded-lg text-xs font-medium text-danger-strong bg-danger-default/15 hover:bg-danger-default/25 disabled:opacity-50 transition-colors cursor-pointer",
                              BTN_FOCUS,
                            )}
                          >
                            <RefreshCw size={12} className={isReconnecting ? "animate-spin" : ""} />
                            {isReconnecting ? "Reconnecting…" : "Reconnect"}
                          </button>
                        )}
                        {!isAuthError && inst.enabled && (
                          <button
                            onClick={() => handleRefreshNow(inst)}
                            disabled={isRefreshing}
                            aria-label={`Refresh ${inst.displayName} now`}
                            title="Refresh now"
                            className={cn(ICON_BTN, "hover:text-accent-400 hover:bg-surface-800 disabled:cursor-not-allowed")}
                          >
                            <RefreshCw size={14} className={isRefreshing ? "animate-spin" : ""} />
                          </button>
                        )}
                        <button
                          onClick={() => { setAddingType(null); setEditingId(isEditing ? null : inst.instanceId); }}
                          aria-label={`Edit ${inst.displayName}`}
                          aria-expanded={isEditing}
                          title="Edit"
                          className={cn(ICON_BTN, "hover:text-accent-400 hover:bg-surface-800", isEditing && "text-accent-400")}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => setConfirmRemoveId(inst.instanceId)}
                          aria-label={`Remove ${inst.displayName}`}
                          title="Remove"
                          className={cn(ICON_BTN, "hover:text-danger-default hover:bg-surface-800")}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      {status?.status === "error" && status.errorMessage && (
                        <div
                          className={cn(
                            "mt-1 px-2.5 py-1.5 text-xs rounded-md flex items-start gap-1.5",
                            isAuthError ? "text-danger-default bg-danger-muted" : "text-warning-default bg-warning-muted",
                          )}
                        >
                          <AlertCircle size={12} className="mt-0.5 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <p className="break-words">
                              {isAuthError
                                ? isGoogleOAuth
                                  ? "Signed out — reconnect to keep fetching."
                                  : "The saved key was rejected — edit this source and paste a new one."
                                : status.errorMessage}
                            </p>
                            {status.errorDetail && status.errorDetail !== status.errorMessage && (
                              <details className="mt-1 group">
                                <summary className="cursor-pointer select-none text-surface-400 hover:text-surface-200 w-fit rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40">
                                  Details
                                </summary>
                                <p className="mt-1 font-mono text-surface-300 break-all">{status.errorDetail}</p>
                              </details>
                            )}
                          </div>
                        </div>
                      )}
                      {isEditing && (
                        <EditConnectorForm
                          instance={inst}
                          onDone={(updated) => {
                            if (updated) {
                              const merged = { ...inst, ...updated };
                              updateInstance(inst.instanceId, updated);
                              // Schedule changes need the alarms rebuilt.
                              if (
                                updated.enabled !== inst.enabled ||
                                updated.refreshIntervalMs !== inst.refreshIntervalMs
                              ) {
                                sendRuntimeMessage({ type: "RESCHEDULE_CONNECTORS" });
                              }
                              // Pass the merged config: the persisted copy may
                              // not have flushed yet, and fetching with the old
                              // options would show stale data until next alarm.
                              if (merged.enabled) {
                                sendRuntimeMessage({ type: "REFRESH_CONNECTOR", instanceId: inst.instanceId, config: merged });
                              }
                              addToast(`Saved ${merged.displayName}`, "success");
                            }
                            setEditingId(null);
                          }}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Manual tables */}
            {onOpenTables && (
              <button
                onClick={() => { onOpenTables(); closePanel(); }}
                className={cn(
                  "flex items-center gap-2 w-full px-2.5 h-9 mb-4 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800 transition-colors text-left cursor-pointer",
                  BTN_FOCUS,
                )}
              >
                <Table2 size={16} className="text-accent-400" />
                <span>Tables and saved queries</span>
              </button>
            )}

            {/* Add new */}
            {addingType ? (
              <AddConnectorForm
                key={addingType}
                typeId={addingType}
                onDone={(config) => {
                  if (config) {
                    addInstance(config);
                    addToast(`Added ${config.displayName} — fetching data`, "success");
                  }
                  setAddingType(null);
                }}
              />
            ) : (
              <div>
                <p className="text-xs font-medium text-surface-300 mb-1.5">
                  Add a data source
                </p>
                <div className="grid grid-cols-2 gap-1">
                  {manifests.map((m) => (
                    <button
                      key={m.typeId}
                      onClick={() => { setEditingId(null); setAddingType(m.typeId); }}
                      title={m.description}
                      className={cn(
                        "flex items-center gap-2 px-2 h-9 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800 transition-colors text-left cursor-pointer",
                        BTN_FOCUS,
                      )}
                    >
                      <span className="text-surface-500 shrink-0">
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

      {confirmRemoveId &&
        createPortal(
          // Portal out of the hamburger menu: its backdrop-filter makes it the
          // containing block for `position: fixed`, which squeezed the dialog
          // into the menu's box. Stopping mousedown keeps App's outside-click
          // handler from closing the menu (and unmounting us) mid-confirm.
          <div onMouseDown={(e) => e.stopPropagation()}>
            <ConfirmDialog
              title="Remove data source?"
              message={`"${removingInstance?.displayName ?? "This source"}" and its cached data will be removed. Widgets that use it will show no data until you connect another source.`}
              confirmLabel="Remove"
              onConfirm={() => {
                const id = confirmRemoveId;
                setConfirmRemoveId(null);
                void handleRemoveConnector(id);
              }}
              onCancel={() => setConfirmRemoveId(null)}
            />
          </div>,
          document.body,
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
  const [saveStatus, setSaveStatus] = useState<"idle" | "testing" | "saving">("idle");
  const [saveError, setSaveError] = useState("");

  // Unknown type (e.g. registry changed under us): bail out after render
  // instead of setting parent state during render.
  useEffect(() => {
    if (!manifest) onDone(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manifest]);

  if (!manifest) return null;

  const needsKey = manifest.auth.kind === "api_key";
  const needsOAuth = manifest.auth.kind === "oauth2";
  const isGoogleOAuth = needsOAuth && manifest.auth.kind === "oauth2" && manifest.auth.provider === "google";
  const isSimplefin = typeId === "simplefin";
  const keyLabel = (manifest.auth as { label?: string }).label ?? "API key";
  const helpUrl = (manifest.auth as { helpUrl?: string }).helpUrl;

  const handleClaimSimplefin = async () => {
    if (!simplefinSetupToken.trim()) return;
    setSimplefinStatus("pending");
    setSimplefinError("");

    try {
      const response = await new Promise<{ ok: boolean; accessUrl?: string; error?: string } | undefined>((resolve) => {
        chrome.runtime.sendMessage(
          { type: "CLAIM_SIMPLEFIN_TOKEN", setupToken: simplefinSetupToken.trim() },
          resolve,
        );
      });

      if (!response?.ok || !response.accessUrl) {
        setSimplefinStatus("error");
        setSimplefinError(
          response?.error
            ? `Couldn't claim the token: ${response.error}. Setup tokens work once — generate a new one if this one was used.`
            : "Couldn't claim the token. Setup tokens work once — generate a new one and retry.",
        );
        return;
      }

      // Store the access URL as the API key
      setKey(response.accessUrl);
      setSimplefinStatus("success");
    } catch (e) {
      setSimplefinStatus("error");
      setSimplefinError(e instanceof Error ? `Couldn't claim the token: ${e.message}` : "Couldn't claim the token — retry.");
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
        setOauthError("This sign-in provider isn't supported yet.");
      }
    } catch (e) {
      setOauthStatus("error");
      setOauthError(
        e instanceof Error
          ? `Sign-in didn't finish: ${e.message}`
          : "Sign-in didn't finish — try again.",
      );
    }
  };

  const missingRequired = missingRequiredFields(manifest, options);

  // custom-api can hit public endpoints, so its key stays optional
  const keyOptional = typeId === "custom-api";
  const authReady = needsOAuth
    ? oauthStatus === "success"
    : isSimplefin
      ? !!key // key is set either by direct paste or after claiming setup token
      : needsKey
        ? keyOptional || !!key.trim()
        : true;
  const canSave = saveStatus === "idle" && authReady && missingRequired.length === 0;

  const handleSave = async () => {
    if (!canSave) return;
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
          error: e instanceof Error ? e.message : undefined,
        }));
      if (!result.valid) {
        setSaveStatus("idle");
        setSaveError(
          result.error
            ? `Couldn't connect: ${result.error}. Check the key and settings, then retry.`
            : "Couldn't connect — check the key and settings, then retry.",
        );
        return;
      }
    }

    setSaveStatus("saving");
    try {
      if (credentialToStore) {
        await storeCredential(credentialToStore);
        if (needsKey && typeId === "claude") {
          await setApiKey("claude", credentialToStore.apiKey!);
        }
      }
    } catch (e) {
      setSaveStatus("idle");
      setSaveError(
        e instanceof Error
          ? `Couldn't save the credential: ${e.message}. Unlock the vault if it's locked, then retry.`
          : "Couldn't save the credential — unlock the vault if it's locked, then retry.",
      );
      return;
    }

    const config: ConnectorInstanceConfig = {
      instanceId,
      typeId,
      displayName: name.trim() || manifest.displayName,
      enabled: true,
      refreshIntervalMs: manifest.defaultRefreshIntervalMs,
      options,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    onDone(config);

    // Reschedule alarms and trigger immediate fetch
    // Pass config directly to avoid race condition with Zustand persist
    sendRuntimeMessage({ type: "RESCHEDULE_CONNECTORS" });
    sendRuntimeMessage({ type: "REFRESH_CONNECTOR", instanceId, config });
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => { e.preventDefault(); void handleSave(); }}
      aria-label={`Add ${manifest.displayName}`}
    >
      <div>
        <p className="text-sm text-surface-100 font-semibold">Add {manifest.displayName}</p>
        {manifest.description && (
          <p className="text-xs text-surface-400 mt-0.5">{manifest.description}</p>
        )}
      </div>
      <div>
        <label htmlFor="add-connector-name" className="text-xs font-medium text-surface-300 mb-1 block">Display name</label>
        <input
          id="add-connector-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={manifest.displayName}
          className={CONFIG_INPUT_CLS}
        />
      </div>

      {needsOAuth && (
        <div className="space-y-1.5" aria-live="polite">
          {oauthStatus === "idle" && (
            <button type="button" onClick={handleOAuthSignIn} className={cn(BTN_PRIMARY, "w-full flex items-center justify-center gap-2")}>
              Sign in with Google
            </button>
          )}
          {oauthStatus === "pending" && (
            <div className="flex items-center gap-2 px-3 h-9 text-sm text-surface-300 bg-surface-800 rounded-lg">
              <Loader2 size={14} className="animate-spin" />
              Finish signing in in the Google window…
            </div>
          )}
          {oauthStatus === "success" && (
            <div className="flex items-center gap-2 px-3 h-9 text-sm text-success-default bg-success-muted rounded-lg">
              <Check size={14} />
              Signed in{oauthCredential?.accountEmail ? ` as ${oauthCredential.accountEmail}` : ""}
            </div>
          )}
          {oauthStatus === "error" && (
            <div className="space-y-1.5">
              <div role="alert" className="flex items-start gap-2 px-3 py-2 text-sm text-danger-default bg-danger-muted rounded-lg">
                <AlertCircle size={14} className="mt-0.5 shrink-0" />
                <span className="break-words">{oauthError || "Sign-in didn't finish — try again."}</span>
              </div>
              <button type="button" onClick={handleOAuthSignIn} className={cn(BTN_SECONDARY, "w-full")}>
                Try again
              </button>
            </div>
          )}
        </div>
      )}

      {needsKey && !isSimplefin && (
        <div className="space-y-1">
          <label htmlFor="add-connector-key" className="text-xs font-medium text-surface-300 block">
            {keyLabel}
            {keyOptional && <span className="text-surface-500 font-normal"> (optional)</span>}
          </label>
          <input
            id="add-connector-key"
            type="password"
            autoComplete="off"
            value={key}
            onChange={(e) => { setKey(e.target.value); setSaveError(""); }}
            placeholder={keyOptional ? "Leave blank for public endpoints" : `Paste your ${keyLabel.toLowerCase()}`}
            aria-invalid={!!saveError}
            className={cn(CONFIG_INPUT_CLS, saveError && "border-danger-default focus:border-danger-default focus:ring-danger-default/30")}
          />
          {helpUrl && (
            <a
              href={helpUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-accent-400 hover:underline"
            >
              <ExternalLink size={12} />
              Where do I get this key?
            </a>
          )}
        </div>
      )}

      {isSimplefin && (
        <div className="space-y-1.5">
          <label htmlFor="add-simplefin-token" className="text-xs font-medium text-surface-300 block">Setup token or access URL</label>
          <p className="text-xs text-surface-500">
            Paste your SimpleFIN setup token, or an access URL if you already have one.
          </p>
          {simplefinStatus === "success" ? (
            <div className="flex items-center gap-2 px-3 h-9 text-sm text-success-default bg-success-muted rounded-lg">
              <Check size={14} />
              Connected
            </div>
          ) : (
            <>
              <input
                id="add-simplefin-token"
                value={simplefinSetupToken}
                onChange={(e) => setSimplefinSetupToken(e.target.value)}
                placeholder="Setup token (base64) or access URL"
                autoComplete="off"
                className={cn(CONFIG_INPUT_CLS, "font-mono")}
              />
              {simplefinSetupToken.trim().startsWith("http") ? (
                // Direct access URL — just store it
                <button
                  type="button"
                  onClick={() => { setKey(simplefinSetupToken.trim()); setSimplefinStatus("success"); }}
                  className={cn(BTN_PRIMARY, "w-full")}
                >
                  Use access URL
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleClaimSimplefin}
                  disabled={!simplefinSetupToken.trim() || simplefinStatus === "pending"}
                  className={cn(BTN_PRIMARY, "w-full")}
                >
                  {simplefinStatus === "pending" ? "Claiming…" : "Claim setup token"}
                </button>
              )}
              {simplefinStatus === "error" && (
                <div role="alert" className="flex items-start gap-2 px-3 py-2 text-sm text-danger-default bg-danger-muted rounded-lg">
                  <AlertCircle size={14} className="mt-0.5 shrink-0" />
                  <span className="break-words">{simplefinError}</span>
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
          onChange={(v) => { setOptions((o) => ({ ...o, [field.key]: v })); setSaveError(""); }}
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
        <div role="alert" className="flex items-start gap-2 px-3 py-2 text-sm text-danger-default bg-danger-muted rounded-lg">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          <span className="break-words">{saveError}</span>
        </div>
      )}

      {!saveError && authReady && missingRequired.length > 0 && (
        <p className="text-xs text-surface-400">
          Fill in {missingRequired.join(", ")} to continue.
        </p>
      )}

      <div className="flex gap-2 pt-1">
        <button type="button" onClick={() => onDone(null)} className={BTN_SECONDARY}>
          Cancel
        </button>
        <button type="submit" disabled={!canSave} className={cn(BTN_PRIMARY, "flex items-center justify-center gap-1.5")}>
          {saveStatus === "testing" ? (
            <><Loader2 size={14} className="animate-spin" />Testing…</>
          ) : saveStatus === "saving" ? (
            <><Loader2 size={14} className="animate-spin" />Adding…</>
          ) : (
            "Add source"
          )}
        </button>
      </div>
    </form>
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
  const [enabled, setEnabled] = useState(instance.enabled);
  const [refreshIntervalMs, setRefreshIntervalMs] = useState(instance.refreshIntervalMs);
  const [currentEmail, setCurrentEmail] = useState<string | null>(null);
  const [switchStatus, setSwitchStatus] = useState<"idle" | "pending" | "error">("idle");
  const [switchError, setSwitchError] = useState("");
  const [saveStatus, setSaveStatus] = useState<"idle" | "testing" | "saving">("idle");
  const [saveError, setSaveError] = useState("");
  const addToast = useToastStore((s) => s.addToast);

  const isGoogleOAuth =
    manifest?.auth.kind === "oauth2" && manifest.auth.provider === "google";
  const isApiKey = manifest?.auth.kind === "api_key";
  const [newKey, setNewKey] = useState("");
  const idPrefix = `edit-${instance.instanceId}`;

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
      sendRuntimeMessage({ type: "REFRESH_CONNECTOR", instanceId: instance.instanceId });
    } catch (e) {
      setSwitchStatus("error");
      setSwitchError(
        e instanceof Error ? `Couldn't switch accounts: ${e.message}` : "Couldn't switch accounts — try again.",
      );
    }
  };

  if (!manifest) {
    return (
      <div className="mt-1 p-3 bg-surface-800/50 rounded-lg space-y-2">
        <p className="text-xs text-surface-400">
          This source's connector type ({instance.typeId}) isn't available anymore, so it can't be edited. Remove it and add a replacement.
        </p>
        <button type="button" onClick={() => onDone(null)} className={cn(BTN_SECONDARY, "w-full")}>Close</button>
      </div>
    );
  }

  const missingRequired = missingRequiredFields(manifest, options);
  const intervalOptions = REFRESH_INTERVALS.some((r) => r.value === refreshIntervalMs)
    ? REFRESH_INTERVALS
    : [...REFRESH_INTERVALS, { value: refreshIntervalMs, label: formatInterval(refreshIntervalMs) }];

  const handleSave = async () => {
    if (saveStatus !== "idle" || missingRequired.length > 0) return;
    setSaveError("");
    const trimmedKey = newKey.trim();
    if (isApiKey && trimmedKey) {
      const cred: StoredCredential = {
        connectorInstanceId: instance.instanceId,
        authKind: "api_key",
        apiKey: trimmedKey,
      };
      // Same guard as the Add flow: test a replacement key before it
      // overwrites a working one.
      if (connector && instance.typeId !== "simplefin") {
        setSaveStatus("testing");
        const result = await connector
          .validateConfig(options, cred)
          .catch((e: unknown) => ({ valid: false, error: e instanceof Error ? e.message : undefined }));
        if (!result.valid) {
          setSaveStatus("idle");
          setSaveError(
            result.error
              ? `The new key didn't work: ${result.error}. Your current key is unchanged.`
              : "The new key didn't work — your current key is unchanged.",
          );
          return;
        }
      }
      setSaveStatus("saving");
      try {
        await storeCredential(cred);
        if (instance.typeId === "claude") {
          await setApiKey("claude", trimmedKey);
        }
      } catch (e) {
        setSaveStatus("idle");
        setSaveError(
          e instanceof Error
            ? `Couldn't save the key: ${e.message}. Unlock the vault if it's locked, then retry.`
            : "Couldn't save the key — unlock the vault if it's locked, then retry.",
        );
        return;
      }
    }
    onDone({
      displayName: name.trim() || instance.displayName,
      options,
      enabled,
      refreshIntervalMs,
    });
  };

  return (
    <form
      className="mt-1.5 p-3 bg-surface-800/40 ring-1 ring-surface-700/50 rounded-lg space-y-3"
      onSubmit={(e) => { e.preventDefault(); void handleSave(); }}
      aria-label={`Edit ${instance.displayName}`}
    >
      <div>
        <label htmlFor={`${idPrefix}-name`} className="text-xs font-medium text-surface-300 mb-1 block">Display name</label>
        <input
          id={`${idPrefix}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={instance.displayName}
          className={CONFIG_INPUT_CLS}
        />
      </div>

      {isGoogleOAuth && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 px-2.5 h-9 bg-surface-800 rounded-lg">
            <UserCog size={14} className="text-surface-500 shrink-0" />
            <p className="text-xs text-surface-300 truncate flex-1">
              {currentEmail ?? "Account unknown"}
            </p>
            <button
              type="button"
              onClick={handleSwitchAccount}
              disabled={switchStatus === "pending"}
              className={cn(
                "text-xs font-medium h-7 px-2 rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed",
                BTN_FOCUS,
                switchStatus === "pending"
                  ? "text-surface-500 bg-surface-800"
                  : "text-accent-400 bg-accent-500/10 hover:bg-accent-500/20",
              )}
            >
              {switchStatus === "pending" ? "Switching…" : "Switch account"}
            </button>
          </div>
          {switchStatus === "error" && (
            <div role="alert" className="flex items-start gap-2 px-2.5 py-1.5 text-xs text-danger-default bg-danger-muted rounded-md">
              <AlertCircle size={12} className="mt-0.5 shrink-0" />
              <span className="break-words">{switchError}</span>
            </div>
          )}
        </div>
      )}

      {isApiKey && (
        <div>
          <label htmlFor={`${idPrefix}-key`} className="text-xs font-medium text-surface-300 mb-1 block">
            Replace {((manifest.auth as { label?: string }).label ?? "API key").toLowerCase()}
          </label>
          <input
            id={`${idPrefix}-key`}
            type="password"
            autoComplete="off"
            value={newKey}
            onChange={(e) => { setNewKey(e.target.value); setSaveError(""); }}
            placeholder="Leave blank to keep the current key"
            className={CONFIG_INPUT_CLS}
          />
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
            const cred = await getCredential(instance.instanceId);
            return connector.loadFieldOptions(fieldKey, cred, options);
          }}
          dependencyValues={Object.fromEntries(
            (field.dependsOn ?? []).map((k) => [k, options[k]]),
          )}
        />
      ))}

      <div className="grid grid-cols-[1fr_auto] items-end gap-3">
        <div>
          <label htmlFor={`${idPrefix}-interval`} className="text-xs font-medium text-surface-300 mb-1 block">Refresh</label>
          <select
            id={`${idPrefix}-interval`}
            value={refreshIntervalMs}
            onChange={(e) => setRefreshIntervalMs(Number(e.target.value))}
            disabled={!enabled}
            className={CONFIG_INPUT_CLS}
          >
            {intervalOptions.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 h-9 text-sm text-surface-200 cursor-pointer">
          <input
            type="checkbox"
            checked={!enabled}
            onChange={(e) => setEnabled(!e.target.checked)}
            className="w-4 h-4 rounded-md accent-[var(--color-accent-500)] cursor-pointer"
          />
          Paused
        </label>
      </div>

      {saveError && (
        <div role="alert" className="flex items-start gap-2 px-3 py-2 text-sm text-danger-default bg-danger-muted rounded-lg">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          <span className="break-words">{saveError}</span>
        </div>
      )}
      {!saveError && missingRequired.length > 0 && (
        <p className="text-xs text-surface-400">Fill in {missingRequired.join(", ")} to save.</p>
      )}

      <div className="flex gap-2">
        <button type="button" onClick={() => onDone(null)} className={BTN_SECONDARY}>
          Cancel
        </button>
        <button
          type="submit"
          disabled={saveStatus !== "idle" || missingRequired.length > 0}
          className={cn(BTN_PRIMARY, "flex items-center justify-center gap-1.5")}
        >
          {saveStatus === "testing" ? (
            <><Loader2 size={14} className="animate-spin" />Testing key…</>
          ) : saveStatus === "saving" ? (
            <><Loader2 size={14} className="animate-spin" />Saving…</>
          ) : (
            "Save"
          )}
        </button>
      </div>
    </form>
  );
}
