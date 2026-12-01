import { useEffect, useState, useCallback, useRef } from "react";
import { AlertTriangle, RefreshCw, X } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useConnectorStore, getStoredData } from "@/stores/connector-store.js";
import { connectorRegistry } from "@/core/registry/connector-registry.js";
import { authenticateGoogle } from "@/core/auth/oauth-manager.js";
import { storeCredential } from "@/core/auth/token-cache.js";
import { useToastStore } from "@/stores/toast-store.js";
import type { ConnectorInstanceConfig } from "@/core/types/connector.js";

interface BrokenInstance {
  instance: ConnectorInstanceConfig;
  isGoogleOAuth: boolean;
  errorMessage?: string;
}

const DATA_PREFIX = "data:";

const actionButton = cn(
  "flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-medium",
  "text-danger-default bg-danger-muted ring-1 ring-danger-subtle hover:bg-danger-default/25 disabled:opacity-50",
  "transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
);
const DISMISS_KEY = "nova-auth-warning-dismissed";

function readDismissed(): Set<string> {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function writeDismissed(ids: Set<string>) {
  try {
    localStorage.setItem(DISMISS_KEY, JSON.stringify([...ids]));
  } catch {
    // non-fatal — dismissal just won't survive the tab
  }
}

export function AuthWarningBar() {
  const instances = useConnectorStore((s) => s.instances);
  const addToast = useToastStore((s) => s.addToast);
  const [broken, setBroken] = useState<BrokenInstance[]>([]);
  const [reconnectingId, setReconnectingId] = useState<string | null>(null);
  // Dismissals persist across tab opens; a dismissal is cleared once the
  // connector recovers, so a future auth break alerts again.
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(readDismissed);
  // Storage changes arrive in bursts; only the newest scan may commit, so a
  // slow older scan can't overwrite fresher results.
  const scanRef = useRef(0);

  const refresh = useCallback(async () => {
    const scan = ++scanRef.current;
    const next: BrokenInstance[] = [];
    for (const inst of instances) {
      if (!inst.enabled) continue;
      const manifest = connectorRegistry.getConnector(inst.typeId)?.manifest;
      if (!manifest || manifest.auth.kind === "none") continue;

      const entry = await getStoredData(inst.instanceId);
      if (entry?.status !== "error" || entry.lastError?.code !== "AUTH_EXPIRED") continue;

      next.push({
        instance: inst,
        isGoogleOAuth:
          manifest.auth.kind === "oauth2" && manifest.auth.provider === "google",
        errorMessage: entry.lastError?.message,
      });
    }
    if (scan !== scanRef.current) return;
    setBroken(next);
    setDismissedIds((prev) => {
      const brokenIds = new Set(next.map((b) => b.instance.instanceId));
      const pruned = new Set([...prev].filter((id) => brokenIds.has(id)));
      if (pruned.size !== prev.size) writeDismissed(pruned);
      return pruned;
    });
  }, [instances]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Live updates: refetch when any data: entry changes.
  useEffect(() => {
    if (typeof chrome === "undefined" || !chrome.storage) return;
    const listener = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== "local") return;
      if (Object.keys(changes).some((k) => k.startsWith(DATA_PREFIX))) {
        refresh();
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, [refresh]);

  const handleReconnect = async (b: BrokenInstance) => {
    if (!b.isGoogleOAuth) return;
    const manifest = connectorRegistry.getConnector(b.instance.typeId)?.manifest;
    if (!manifest || manifest.auth.kind !== "oauth2") return;

    setReconnectingId(b.instance.instanceId);
    try {
      // Don't revoke the old access token here — Google treats reconnect-to-
      // same-account as the same grant, so revoking the old token cascades to
      // the new one we just minted. Old token expires naturally in ~1h.
      const newCred = await authenticateGoogle(
        b.instance.instanceId,
        manifest.auth.scopes,
      );
      await storeCredential(newCred);
      if (typeof chrome !== "undefined" && chrome.runtime) {
        chrome.runtime.sendMessage({
          type: "REFRESH_CONNECTOR",
          instanceId: b.instance.instanceId,
        });
      }
      addToast(`Reconnected ${b.instance.displayName}`, "success");
    } catch (e) {
      addToast(
        e instanceof Error
          ? `Couldn't reconnect ${b.instance.displayName} — ${e.message}`
          : `Couldn't reconnect ${b.instance.displayName} — try again`,
        "error",
      );
    } finally {
      setReconnectingId(null);
    }
  };

  const visible = broken.filter((b) => !dismissedIds.has(b.instance.instanceId));
  if (visible.length === 0) return null;

  return (
    <div
      role="alert"
      className="mx-2 mt-2 mb-3 rounded-xl bg-surface-900/90 ring-1 ring-danger-subtle backdrop-blur-md"
      style={{ fontSize: "16px" }}
    >
      <div className="flex items-start gap-3 p-3 rounded-xl bg-danger-muted">
        <AlertTriangle size={20} className="text-danger-default shrink-0 mt-0.5" aria-hidden />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-surface-50">
            {visible.length === 1
              ? "1 connector signed out"
              : `${visible.length} connectors signed out`}
          </p>
          <p className="text-sm text-surface-300 mt-0.5">
            Reconnect to resume fetching data.
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {visible.map((b) => (
              <li
                key={b.instance.instanceId}
                className="flex items-center gap-2 pl-2.5 pr-1 py-1 rounded-lg bg-surface-900/70 ring-1 ring-danger-subtle"
              >
                <span className="text-sm text-surface-100 truncate max-w-[200px]">
                  {b.instance.displayName}
                </span>
                {b.isGoogleOAuth ? (
                  <button
                    onClick={() => handleReconnect(b)}
                    disabled={reconnectingId === b.instance.instanceId}
                    className={actionButton}
                  >
                    <RefreshCw
                      size={12}
                      className={
                        reconnectingId === b.instance.instanceId ? "animate-spin" : ""
                      }
                    />
                    {reconnectingId === b.instance.instanceId ? "Reconnecting…" : "Reconnect"}
                  </button>
                ) : (
                  <button
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent("nova:open-connector-manager", {
                          detail: { instanceId: b.instance.instanceId },
                        }),
                      )
                    }
                    className={actionButton}
                  >
                    Fix
                  </button>
                )}
                <button
                  onClick={() =>
                    setDismissedIds((s) => {
                      const n = new Set(s);
                      n.add(b.instance.instanceId);
                      writeDismissed(n);
                      return n;
                    })
                  }
                  aria-label={`Dismiss warning for ${b.instance.displayName}`}
                  title="Dismiss"
                  className="p-1 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
