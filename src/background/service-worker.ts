import { registerAllConnectors } from "@/connectors/index.js";
import { connectorRegistry } from "@/core/registry/connector-registry.js";
import { getCredential, storeCredential } from "@/core/auth/token-cache.js";
import {
  refreshGoogleAccessTokenSilent,
  refreshGoogleAccessTokenWithRefreshToken,
} from "@/core/auth/oauth-manager.js";
import { resolveConfigMacros } from "@/core/connector-config-resolver.js";
import type { ConnectorInstanceConfig, StoredDataEntry, StoredCredential } from "@/core/types/connector.js";

registerAllConnectors();

const ALARM_PREFIX = "fetch:";
const INSTANCE_STORAGE_KEY = "nova-tab-connectors";
const DATA_PREFIX = "data:";

// Allow extension pages (newtab) to access session storage
chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" });

chrome.runtime.onInstalled.addListener(() => {
  scheduleAllConnectors();
  // On install / update (extension reload counts as "update") immediately
  // retry any instance whose last fetch errored. This ensures stale errors
  // from a previous code version don't survive a reload until the next
  // 30-min alarm tick.
  retryErroredInstances();
});

// Also reschedule on startup (service worker can restart)
chrome.runtime.onStartup.addListener(() => {
  scheduleAllConnectors();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (!alarm.name.startsWith(ALARM_PREFIX)) return;
  const instanceId = alarm.name.slice(ALARM_PREFIX.length);
  await executeFetch(instanceId);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Only accept messages from this extension
  if (sender.id !== chrome.runtime.id) {
    sendResponse({ ok: false, error: "Untrusted sender" });
    return true;
  }

  if (message.type === "REFRESH_CONNECTOR" && message.instanceId) {
    // Accept optional config in payload to avoid race condition with Zustand persist
    executeFetch(message.instanceId as string, message.config as ConnectorInstanceConfig | undefined).then(() =>
      sendResponse({ ok: true }),
    );
    return true;
  }

  if (message.type === "RESCHEDULE_CONNECTORS") {
    scheduleAllConnectors().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (message.type === "REFRESH_ALL") {
    refreshAllConnectors().then((count) => sendResponse({ ok: true, count }));
    return true;
  }

  if (message.type === "RETRY_ERRORED") {
    // Cheap retry of just the errored instances. The NTP fires this on mount
    // so a tab open recovers from stale AUTH_EXPIRED states without forcing
    // a full refresh of every connector.
    retryErroredInstances().then((count) => sendResponse({ ok: true, count }));
    return true;
  }

  if (message.type === "CLAIM_SIMPLEFIN_TOKEN") {
    handleClaimSimplefinToken(message.setupToken as string).then(sendResponse);
    return true;
  }

  if (message.type === "CREATE_CALENDAR_EVENT") {
    handleCreateCalendarEvent(message.payload as any).then(sendResponse);
    return true;
  }

  if (message.type === "DELETE_CALENDAR_EVENT") {
    handleDeleteCalendarEvent(message.payload as any).then(sendResponse);
    return true;
  }

  if (message.type === "CREATE_TASK") {
    handleCreateTask(message.payload as any).then(sendResponse);
    return true;
  }

  if (message.type === "FETCH_URL_METADATA") {
    handleFetchUrlMetadata(message.payload as { url: string }).then(sendResponse);
    return true;
  }

  sendResponse({ ok: true });
  return true;
});

async function getInstances(): Promise<ConnectorInstanceConfig[]> {
  const result = await chrome.storage.sync.get(INSTANCE_STORAGE_KEY);
  const raw = result[INSTANCE_STORAGE_KEY];
  if (!raw) return [];

  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    return parsed.state?.instances ?? parsed.instances ?? [];
  } catch {
    return [];
  }
}

async function scheduleAllConnectors() {
  await chrome.alarms.clearAll();

  const instances = await getInstances();

  for (const instance of instances) {
    if (!instance.enabled) continue;
    if (instance.refreshIntervalMs <= 0) continue;

    const periodInMinutes = Math.max(1, instance.refreshIntervalMs / 60000);
    chrome.alarms.create(ALARM_PREFIX + instance.instanceId, {
      periodInMinutes,
      delayInMinutes: 0.1,
    });
  }
}

/**
 * Refresh an expired Google OAuth token. Prefers the refresh-token grant
 * (a plain HTTPS POST to oauth2.googleapis.com/token), which works reliably
 * from MV3 service workers. Falls back to the legacy silent prompt flow for
 * credentials created before the PKCE migration, then to the profile-bound
 * `chrome.identity.getAuthToken` for credentials with no accountEmail.
 */
async function refreshGoogleToken(
  instanceId: string,
  scopes: string[],
  existing: StoredCredential | null,
): Promise<StoredCredential | null> {
  // Preferred: refresh-token grant.
  if (existing?.refreshToken) {
    const refreshed = await refreshGoogleAccessTokenWithRefreshToken(existing);
    if (refreshed) {
      await storeCredential(refreshed);
      return refreshed;
    }
    console.warn(
      `[Nova Tab] Refresh-token grant failed for ${instanceId} (${existing.accountEmail ?? "?"}) — user must reconnect`,
    );
    return null;
  }

  // Legacy path A: silent prompt flow for old credentials with accountEmail.
  if (existing?.accountEmail) {
    const refreshed = await refreshGoogleAccessTokenSilent(existing, scopes);
    if (refreshed) {
      await storeCredential(refreshed);
      return refreshed;
    }
    console.warn(
      `[Nova Tab] Silent refresh failed for ${instanceId} (${existing.accountEmail}) — user must reconnect to migrate to refresh-token flow`,
    );
    return null;
  }

  // Legacy path B: no accountEmail on file, fall back to profile-bound token.
  try {
    return await new Promise<StoredCredential | null>((resolve) => {
      chrome.identity.getAuthToken({ interactive: false, scopes }, (result) => {
        if (chrome.runtime.lastError || !result) {
          resolve(null);
          return;
        }
        const token = typeof result === "string" ? result : (result as any)?.token;
        if (!token) {
          resolve(null);
          return;
        }
        const credential: StoredCredential = {
          connectorInstanceId: instanceId,
          authKind: "oauth2",
          accessToken: token,
        };
        storeCredential(credential).then(() => resolve(credential));
      });
    });
  } catch {
    return null;
  }
}

/** Force-fetch every enabled connector instance in parallel. Resets the
 *  circuit-breaker counter first so previously errored instances also retry. */
async function refreshAllConnectors(): Promise<number> {
  const instances = (await getInstances()).filter((i) => i.enabled);
  await Promise.all(
    instances.map(async (inst) => {
      await clearStoredError(inst.instanceId);
      await executeFetch(inst.instanceId, inst);
    }),
  );
  return instances.length;
}

/** Reset the circuit-breaker error counter for an instance, so an immediate
 *  retry isn't blocked even if the stale state had many consecutive errors. */
async function clearStoredError(instanceId: string): Promise<void> {
  try {
    const key = DATA_PREFIX + instanceId;
    const result = await chrome.storage.local.get(key);
    const prev = result[key] as StoredDataEntry | undefined;
    if (!prev) return;
    await chrome.storage.local.set({
      [key]: { ...prev, consecutiveErrors: 0 },
    });
  } catch { /* ignore */ }
}

/** On reload, immediately refetch any instance whose last stored entry errored.
 *  Common case: a code fix lands but the stored error state survives until the
 *  next alarm tick. This forces a clean retry with the latest code. */
async function retryErroredInstances(): Promise<number> {
  const instances = await getInstances();
  const tasks: Promise<unknown>[] = [];
  for (const instance of instances) {
    if (!instance.enabled) continue;
    try {
      const key = DATA_PREFIX + instance.instanceId;
      const result = await chrome.storage.local.get(key);
      const prev = result[key] as StoredDataEntry | undefined;
      if (!prev || prev.status !== "error") continue;
      await clearStoredError(instance.instanceId);
      tasks.push(executeFetch(instance.instanceId, instance).catch(() => undefined));
    } catch { /* ignore */ }
  }
  await Promise.all(tasks);
  return tasks.length;
}

async function getPreviousEntry(
  instanceId: string,
): Promise<StoredDataEntry | undefined> {
  try {
    const key = DATA_PREFIX + instanceId;
    const result = await chrome.storage.local.get(key);
    return result[key] as StoredDataEntry | undefined;
  } catch {
    return undefined;
  }
}

async function executeFetch(instanceId: string, providedConfig?: ConnectorInstanceConfig) {
  const config = providedConfig ?? (await getInstances()).find((i) => i.instanceId === instanceId);
  if (!config || !config.enabled) return;

  const connector = connectorRegistry.getConnector(config.typeId);
  if (!connector) return;

  let credential = await getCredential(instanceId);
  if (!credential && connector.manifest.auth.kind !== "none") {
    console.warn(`[Nova Tab] No credential for ${instanceId}, skipping fetch`);
    return;
  }

  // Proactive refresh: if a Google OAuth token is within 60s of expiry (or
  // already expired), refresh it before the fetch so we don't waste a request
  // round-trip just to get back AUTH_EXPIRED. Only meaningful for credentials
  // that have a refresh token; legacy creds will fall through to the reactive
  // refresh path below on AUTH_EXPIRED.
  if (
    credential?.refreshToken &&
    connector.manifest.auth.kind === "oauth2" &&
    connector.manifest.auth.provider === "google" &&
    credential.expiresAt != null &&
    credential.expiresAt - Date.now() < 60_000
  ) {
    const refreshed = await refreshGoogleToken(
      instanceId,
      connector.manifest.auth.scopes,
      credential,
    );
    if (refreshed) credential = refreshed;
  }

  const previousEntry = await getPreviousEntry(instanceId);
  const previousErrors = previousEntry?.consecutiveErrors ?? 0;

  // Circuit breaker: skip after 5 consecutive errors (will retry on next manual refresh)
  if (previousErrors >= 5) {
    console.warn(`[Nova Tab] Circuit breaker: ${instanceId} has ${previousErrors} consecutive errors, skipping`);
    return;
  }

  // Resolve date macros (e.g. {{today}}, {{now-7d}}) to ISO datetimes at
  // fetch time so stored macro strings stay evergreen while connectors
  // receive concrete values.
  const resolvedOptions = resolveConfigMacros(
    config.options,
    connector.manifest.configSchema,
  );

  try {
    let fetchResult = await connector.fetch(
      resolvedOptions,
      credential ?? { connectorInstanceId: instanceId, authKind: "none" },
    );

    // If AUTH_EXPIRED and it's a Google OAuth connector, try refreshing the token
    if (
      !fetchResult.success &&
      fetchResult.error?.code === "AUTH_EXPIRED" &&
      connector.manifest.auth.kind === "oauth2" &&
      connector.manifest.auth.provider === "google"
    ) {
      // For legacy (profile-bound) credentials without accountEmail, clear
      // the Chrome-identity token cache so getAuthToken doesn't hand us back
      // the same stale token on the next call.
      if (credential?.accessToken && !credential.accountEmail) {
        try {
          await new Promise<void>((resolve) => {
            chrome.identity.removeCachedAuthToken(
              { token: credential.accessToken! },
              () => resolve(),
            );
          });
        } catch { /* ignore */ }
      }

      const newCredential = await refreshGoogleToken(
        instanceId,
        connector.manifest.auth.scopes,
        credential,
      );

      if (newCredential) {
        fetchResult = await connector.fetch(resolvedOptions, newCredential);
      }
    }

    // On failure, preserve the last successful dataset so widgets keep
    // showing stale data instead of going blank for transient errors
    // (network hiccup, rate limit, brief 401, etc). `fetchedAt` stays at
    // the prior successful time since that's when the dataset is actually
    // from — the error surfaces via `status`/`lastError` for the UI.
    const hasPriorData =
      previousEntry != null && previousEntry.dataset.records.length > 0;

    const entry: StoredDataEntry = fetchResult.success
      ? {
          connectorInstanceId: instanceId,
          dataset: {
            ...fetchResult.data,
            connectorInstanceId: instanceId,
          },
          fetchedAt: Date.now(),
          expiresAt: Date.now() + (config.refreshIntervalMs || 600_000),
          status: "fresh",
          consecutiveErrors: 0,
        }
      : {
          connectorInstanceId: instanceId,
          dataset: hasPriorData
            ? previousEntry!.dataset
            : { ...fetchResult.data, connectorInstanceId: instanceId },
          fetchedAt: hasPriorData ? previousEntry!.fetchedAt : Date.now(),
          expiresAt: Date.now() + (config.refreshIntervalMs || 600_000),
          status: "error",
          lastError: fetchResult.error,
          consecutiveErrors: previousErrors + 1,
        };

    await chrome.storage.local.set({ [DATA_PREFIX + instanceId]: entry });
  } catch (e) {
    // Same preservation logic for uncaught exceptions.
    const hasPriorData =
      previousEntry != null && previousEntry.dataset.records.length > 0;

    const entry: StoredDataEntry = {
      connectorInstanceId: instanceId,
      dataset: hasPriorData
        ? previousEntry!.dataset
        : {
            schemaVersion: 1,
            connectorTypeId: config.typeId,
            connectorInstanceId: instanceId,
            fields: {},
            records: [],
          },
      fetchedAt: hasPriorData ? previousEntry!.fetchedAt : Date.now(),
      expiresAt: Date.now() + (config.refreshIntervalMs || 600_000),
      status: "error",
      lastError: {
        code: "NETWORK_ERROR",
        message: e instanceof Error ? e.message : "Unknown error",
      },
      consecutiveErrors: previousErrors + 1,
    };

    await chrome.storage.local.set({ [DATA_PREFIX + instanceId]: entry });
  }
}

// ─── Write API helpers ─────────────────────────────────

async function getGoogleToken(scopes: string[]): Promise<string | null> {
  // Try to find an existing Google connector credential first
  const instances = await getInstances();
  const googleInstance = instances.find(
    (i) => i.typeId === "google-calendar" || i.typeId === "google-tasks" || i.typeId === "gmail",
  );
  if (googleInstance) {
    const cred = await getCredential(googleInstance.instanceId);
    if (cred?.accessToken) return cred.accessToken;
  }

  // Fall back to requesting a token directly
  return new Promise((resolve) => {
    chrome.identity.getAuthToken({ interactive: false, scopes }, (result) => {
      if (chrome.runtime.lastError || !result) {
        resolve(null);
        return;
      }
      const token = typeof result === "string" ? result : (result as any)?.token;
      resolve(token || null);
    });
  });
}

async function handleCreateCalendarEvent(payload: {
  calendarId?: string;
  summary: string;
  description?: string;
  location?: string;
  startDateTime: string;
  endDateTime: string;
  allDay?: boolean;
}): Promise<{ ok: boolean; data?: any; error?: string }> {
  const token = await getGoogleToken(["https://www.googleapis.com/auth/calendar"]);
  if (!token) return { ok: false, error: "Not authenticated with Google" };

  const calendarId = payload.calendarId || "primary";

  const body: Record<string, unknown> = {
    summary: payload.summary,
    description: payload.description || "",
    location: payload.location || "",
  };

  if (payload.allDay) {
    // All-day events use date (YYYY-MM-DD), not dateTime
    body.start = { date: payload.startDateTime.split("T")[0] };
    body.end = { date: payload.endDateTime.split("T")[0] };
  } else {
    body.start = { dateTime: payload.startDateTime };
    body.end = { dateTime: payload.endDateTime };
  }

  try {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
    );

    if (!res.ok) {
      const text = await res.text();
      return { ok: false, error: `HTTP ${res.status}: ${text}` };
    }

    const event = await res.json();

    // Refresh the calendar connector so the new event appears
    await refreshGoogleConnector("google-calendar");

    return { ok: true, data: { id: event.id, htmlLink: event.htmlLink } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Network error" };
  }
}

async function handleDeleteCalendarEvent(payload: {
  calendarId?: string;
  eventId: string;
}): Promise<{ ok: boolean; error?: string }> {
  const token = await getGoogleToken(["https://www.googleapis.com/auth/calendar"]);
  if (!token) return { ok: false, error: "Not authenticated with Google" };

  const calendarId = payload.calendarId || "primary";

  try {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(payload.eventId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      },
    );

    if (!res.ok && res.status !== 204) {
      const text = await res.text();
      return { ok: false, error: `HTTP ${res.status}: ${text}` };
    }

    await refreshGoogleConnector("google-calendar");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Network error" };
  }
}

async function handleCreateTask(payload: {
  taskListId?: string;
  title: string;
  notes?: string;
  due?: string;
}): Promise<{ ok: boolean; data?: any; error?: string }> {
  const token = await getGoogleToken(["https://www.googleapis.com/auth/tasks"]);
  if (!token) return { ok: false, error: "Not authenticated with Google" };

  const taskListId = payload.taskListId || "@default";

  const body: Record<string, unknown> = {
    title: payload.title,
    notes: payload.notes || "",
  };
  if (payload.due) {
    body.due = payload.due;
  }

  try {
    const res = await fetch(
      `https://www.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
    );

    if (!res.ok) {
      const text = await res.text();
      return { ok: false, error: `HTTP ${res.status}: ${text}` };
    }

    const task = await res.json();

    await refreshGoogleConnector("google-tasks");
    return { ok: true, data: { id: task.id } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Network error" };
  }
}

/** Refresh the first enabled connector of a given type so UI updates immediately */
async function refreshGoogleConnector(typeId: string) {
  const instances = await getInstances();
  const instance = instances.find((i) => i.typeId === typeId && i.enabled);
  if (instance) {
    await executeFetch(instance.instanceId, instance);
  }
}

// ─── URL metadata fetching ─────────────────────────────

/** Try to fetch video title via YouTube oEmbed (public, no auth, no consent wall). */
async function tryYouTubeOembed(
  url: string,
): Promise<{ title: string; favicon: string | null } | null> {
  try {
    const u = new URL(url);
    const isYouTube =
      u.hostname.includes("youtube.com") || u.hostname.includes("youtu.be");
    if (!isYouTube) return null;

    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const res = await fetch(oembedUrl, { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) return null;

    const data = (await res.json()) as { title?: string; thumbnail_url?: string };
    if (!data.title) return null;

    return {
      title: data.title,
      favicon: `https://www.google.com/s2/favicons?domain=youtube.com&sz=32`,
    };
  } catch {
    return null;
  }
}

async function handleFetchUrlMetadata(
  payload: { url: string },
): Promise<{ ok: boolean; data?: { title: string; favicon: string | null }; error?: string }> {
  try {
    // YouTube oEmbed — direct HTML fetch fails due to consent pages
    const ytResult = await tryYouTubeOembed(payload.url);
    if (ytResult) return { ok: true, data: ytResult };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const res = await fetch(payload.url, {
      signal: controller.signal,
      headers: { "Accept": "text/html" },
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }

    // Only read the first 16KB to extract <title> and <link rel="icon">
    const reader = res.body?.getReader();
    if (!reader) return { ok: false, error: "No body" };

    let html = "";
    const decoder = new TextDecoder();
    while (html.length < 16384) {
      const { done, value } = await reader.read();
      if (done) break;
      html += decoder.decode(value, { stream: true });
    }
    reader.cancel();

    // Extract title
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch
      ? titleMatch[1]!.replace(/\s+/g, " ").trim().slice(0, 200)
      : new URL(payload.url).hostname;

    // Extract favicon
    const iconMatch = html.match(/<link[^>]*rel=["'](?:shortcut )?icon["'][^>]*href=["']([^"']+)["']/i)
      ?? html.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["'](?:shortcut )?icon["']/i);

    let favicon: string | null = null;
    if (iconMatch?.[1]) {
      try {
        favicon = new URL(iconMatch[1], payload.url).href;
      } catch {
        favicon = iconMatch[1];
      }
    } else {
      // Fall back to Google's favicon service
      favicon = `https://www.google.com/s2/favicons?domain=${new URL(payload.url).hostname}&sz=32`;
    }

    return { ok: true, data: { title, favicon } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Fetch failed" };
  }
}

// ─── SimpleFIN token claim ──────────────────────────────

async function handleClaimSimplefinToken(
  setupToken: string,
): Promise<{ ok: boolean; accessUrl?: string; error?: string }> {
  try {
    // Setup token is base64-encoded claim URL
    const claimUrl = atob(setupToken.trim());

    const res = await fetch(claimUrl, { method: "POST" });
    if (!res.ok) {
      const text = await res.text();
      return { ok: false, error: `Claim failed: HTTP ${res.status} — ${text}` };
    }

    const accessUrl = await res.text();
    if (!accessUrl || !accessUrl.startsWith("http")) {
      return { ok: false, error: "Invalid response from SimpleFIN" };
    }

    return { ok: true, accessUrl: accessUrl.trim() };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to claim token" };
  }
}

export {};
