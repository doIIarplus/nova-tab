import { registerAllConnectors } from "@/connectors/index.js";
import { connectorRegistry } from "@/core/registry/connector-registry.js";
import { getCredential, storeCredential } from "@/core/auth/token-cache.js";
import {
  refreshGoogleAccessTokenSilent,
  refreshGoogleAccessTokenWithRefreshToken,
} from "@/core/auth/oauth-manager.js";
import { resolveConfigMacros } from "@/core/connector-config-resolver.js";
import { humanizeFetchError, errorFromException } from "@/core/fetch-error-copy.js";
import type {
  ConnectorInstanceConfig,
  StoredDataEntry,
  StoredCredential,
  NormalizedDataSet,
  FetchError,
  FetchResult,
  DataConnector,
} from "@/core/types/connector.js";

registerAllConnectors();

const ALARM_PREFIX = "fetch:";
const INSTANCE_STORAGE_KEY = "nova-tab-connectors";
const DATA_PREFIX = "data:";
const MAX_CONSECUTIVE_ERRORS = 5;
const MAX_BACKOFF_MS = 6 * 60 * 60 * 1000;
const DEFAULT_REFRESH_MS = 600_000;
/** Upper bound on a single connector fetch. A hung request would otherwise
 *  hold the per-instance lock until the service worker is killed. */
const FETCH_TIMEOUT_MS = 120_000;

/** Error codes a retry can't fix on its own — they need the user to
 *  reconnect or edit settings, which triggers a forced refresh. Everything
 *  else (network, rate limit, upstream 5xx) keeps retrying at the capped
 *  backoff instead of stopping for good. */
const PERMANENT_ERROR_CODES = new Set<FetchError["code"]>(["AUTH_EXPIRED", "CONFIG_INVALID"]);

/** Fetches currently running, per instance. Concurrent callers (an alarm
 *  tick, an NTP mount, a manual refresh) share the running fetch instead of
 *  starting a second one or returning before it finishes. */
const inFlight = new Map<string, Promise<void>>();

/** A forced refresh that arrives while a fetch is running (e.g. the user just
 *  saved new settings) runs once more after it, with the newest config. */
const queuedForce = new Map<string, ConnectorInstanceConfig | undefined>();

/** Token refreshes in progress, per instance, so two fetches (or a fetch and
 *  a calendar write) don't both spend the refresh token at once. */
const refreshInFlight = new Map<string, Promise<StoredCredential | null>>();

// Session storage holds the vault key while unlocked. Extension pages are
// trusted contexts and can already read it; keep it out of reach of any
// content script (the default level, set explicitly in case a previous
// version widened it — the setting persists for the browser session).
chrome.storage.session
  .setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })
  .catch(() => {
    /* older Chrome without setAccessLevel — default is already trusted-only */
  });

chrome.runtime.onInstalled.addListener(() => {
  void scheduleAllConnectors();
  // On install / update (extension reload counts as "update") immediately
  // retry any instance whose last fetch errored, resetting counters — a code
  // fix should not stay blocked behind an old circuit-breaker state.
  void retryErroredInstances(true);
});

// Also reschedule on startup (service worker can restart)
chrome.runtime.onStartup.addListener(() => {
  void scheduleAllConnectors();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (!alarm.name.startsWith(ALARM_PREFIX)) return;
  const instanceId = alarm.name.slice(ALARM_PREFIX.length);
  try {
    await executeFetch(instanceId);
  } catch (e) {
    console.warn(`[Nova Tab] Scheduled fetch failed for ${instanceId}`, e);
  }
});

type Handler = (message: any) => Promise<unknown>;

const handlers: Record<string, Handler> = {
  // Accept optional config in payload to avoid race condition with Zustand
  // persist. Manual refreshes are forced: they bypass backoff and the circuit
  // breaker.
  REFRESH_CONNECTOR: async (message) => {
    if (typeof message.instanceId !== "string") return { ok: false, error: "Missing connector id" };
    await executeFetch(
      message.instanceId,
      message.config as ConnectorInstanceConfig | undefined,
      { force: true },
    );
    return { ok: true };
  },
  RESCHEDULE_CONNECTORS: async () => {
    await scheduleAllConnectors();
    return { ok: true };
  },
  REFRESH_ALL: async () => ({ ok: true, count: await refreshAllConnectors() }),
  // Cheap retry of just the errored instances. The NTP fires this on mount;
  // it respects backoff and the circuit breaker so opening tabs doesn't
  // hammer a failing API or reset the error counters.
  RETRY_ERRORED: async () => ({ ok: true, count: await retryErroredInstances(false) }),
  CLAIM_SIMPLEFIN_TOKEN: (message) => handleClaimSimplefinToken(message.setupToken),
  CREATE_CALENDAR_EVENT: (message) => handleCreateCalendarEvent(message.payload ?? {}),
  DELETE_CALENDAR_EVENT: (message) => handleDeleteCalendarEvent(message.payload ?? {}),
  CREATE_TASK: (message) => handleCreateTask(message.payload ?? {}),
  FETCH_URL_METADATA: (message) => handleFetchUrlMetadata(message.payload ?? {}),
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Only accept messages from this extension's own pages
  if (sender.id !== chrome.runtime.id) {
    sendResponse({ ok: false, error: "Untrusted sender" });
    return false;
  }

  const handler = message && typeof message.type === "string" ? handlers[message.type] : undefined;
  // Unknown message types are left for other listeners; answering them here
  // would pre-empt any extension page that does handle them.
  if (!handler) return false;

  handler(message)
    .then(sendResponse)
    .catch((e) => {
      console.warn(`[Nova Tab] ${message.type} failed`, e);
      sendResponse({ ok: false, error: "Something went wrong in the background — try again." });
    });
  return true; // keep the channel open for the async response
});

async function getInstances(): Promise<ConnectorInstanceConfig[]> {
  // The connector store lives in chrome.storage.local (migrated from sync to
  // escape the 8KB per-item quota). Fall back to sync for profiles that
  // haven't opened the NTP since the migration ran.
  for (const area of [chrome.storage.local, chrome.storage.sync]) {
    try {
      const result = await area.get(INSTANCE_STORAGE_KEY);
      const raw = result[INSTANCE_STORAGE_KEY];
      if (!raw) continue;
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      const instances = parsed.state?.instances ?? parsed.instances;
      if (Array.isArray(instances)) return instances;
    } catch {
      /* try next area */
    }
  }
  return [];
}

function refreshIntervalOf(instance: ConnectorInstanceConfig): number {
  const n = Number(instance.refreshIntervalMs);
  return Number.isFinite(n) ? n : DEFAULT_REFRESH_MS;
}

let scheduling: Promise<void> | null = null;

/** (Re)create one periodic alarm per enabled instance. Serialized so the
 *  install, startup and RESCHEDULE paths can't interleave clear/create. */
function scheduleAllConnectors(): Promise<void> {
  const run = async () => {
    // Clear only our own fetch alarms, not every alarm in the extension.
    const alarms = await chrome.alarms.getAll();
    await Promise.all(
      alarms
        .filter((a) => a.name.startsWith(ALARM_PREFIX))
        .map((a) => chrome.alarms.clear(a.name)),
    );

    const instances = await getInstances();

    for (const instance of instances) {
      if (!instance.enabled) continue;
      const interval = refreshIntervalOf(instance);
      if (interval <= 0) continue;

      // Chrome clamps alarm periods below 30 s; keep a 1-minute floor.
      const periodInMinutes = Math.max(1, interval / 60000);

      // Freshness-aware first tick: if the cached data is still within its
      // expiry window, schedule the first fetch for when it expires instead
      // of refetching on every service-worker restart.
      let delayInMinutes = 0.1;
      const entry = await getPreviousEntry(instance.instanceId);
      if (entry?.status === "fresh" && entry.expiresAt > Date.now()) {
        delayInMinutes = Math.min(
          periodInMinutes,
          Math.max(0.1, (entry.expiresAt - Date.now()) / 60000),
        );
      } else if (entry?.nextRetryAt != null && entry.nextRetryAt > Date.now()) {
        // In backoff: first tick when the retry window opens, not in 6 s.
        delayInMinutes = Math.min(
          periodInMinutes,
          Math.max(0.1, (entry.nextRetryAt - Date.now()) / 60000),
        );
      }

      await chrome.alarms.create(ALARM_PREFIX + instance.instanceId, {
        periodInMinutes,
        delayInMinutes,
      });
    }
  };
  const next = (scheduling ?? Promise.resolve()).catch(() => undefined).then(run);
  scheduling = next.finally(() => {
    if (scheduling === next) scheduling = null;
  });
  return next;
}

/**
 * Refresh an expired Google OAuth token. Prefers the refresh-token grant
 * (a plain HTTPS POST to oauth2.googleapis.com/token), which works reliably
 * from MV3 service workers. Falls back to the legacy silent prompt flow for
 * credentials created before the PKCE migration, then to the profile-bound
 * `chrome.identity.getAuthToken` for credentials with no accountEmail.
 *
 * Concurrent calls for the same instance share one refresh.
 */
function refreshGoogleToken(
  instanceId: string,
  scopes: string[],
  existing: StoredCredential | null,
): Promise<StoredCredential | null> {
  const running = refreshInFlight.get(instanceId);
  if (running) return running;
  const p = refreshGoogleTokenInner(instanceId, scopes, existing)
    .catch((e) => {
      console.warn(`[Nova Tab] Token refresh failed for ${instanceId}`, e);
      return null;
    })
    .finally(() => refreshInFlight.delete(instanceId));
  refreshInFlight.set(instanceId, p);
  return p;
}

async function refreshGoogleTokenInner(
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
    console.warn(`[Nova Tab] Refresh-token grant failed for ${instanceId} — user must reconnect`);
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
      `[Nova Tab] Silent refresh failed for ${instanceId} — user must reconnect to migrate to refresh-token flow`,
    );
    return null;
  }

  // Legacy path B: no accountEmail on file, fall back to profile-bound token.
  const token = await getProfileAuthToken(scopes);
  if (!token) return null;
  const credential: StoredCredential = {
    connectorInstanceId: instanceId,
    authKind: "oauth2",
    accessToken: token,
  };
  await storeCredential(credential);
  return credential;
}

function getProfileAuthToken(scopes: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      chrome.identity.getAuthToken({ interactive: false, scopes }, (result) => {
        if (chrome.runtime.lastError || !result) {
          resolve(null);
          return;
        }
        const token = typeof result === "string" ? result : (result as any)?.token;
        resolve(token || null);
      });
    } catch {
      resolve(null);
    }
  });
}

/** Force-fetch every enabled connector instance in parallel. Resets the
 *  circuit-breaker counter first so previously errored instances also retry. */
async function refreshAllConnectors(): Promise<number> {
  const instances = (await getInstances()).filter((i) => i.enabled);
  await Promise.all(
    instances.map(async (inst) => {
      await clearStoredError(inst.instanceId);
      await executeFetch(inst.instanceId, inst, { force: true }).catch(() => undefined);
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
      [key]: { ...prev, consecutiveErrors: 0, nextRetryAt: undefined },
    });
  } catch { /* ignore */ }
}

/** Whether a failing instance is still allowed to retry automatically. */
function mayAutoRetry(prev: StoredDataEntry, now = Date.now()): boolean {
  if (prev.nextRetryAt != null && now < prev.nextRetryAt) return false;
  if (
    prev.consecutiveErrors >= MAX_CONSECUTIVE_ERRORS &&
    (!prev.lastError || PERMANENT_ERROR_CODES.has(prev.lastError.code))
  ) {
    return false;
  }
  return true;
}

/** Refetch instances whose last stored entry errored.
 *
 *  With `resetCounters` (extension install/update): counters are cleared
 *  first so a code fix isn't blocked by an old circuit-breaker state.
 *  Without it (NTP mount): backoff windows and the circuit breaker are
 *  respected, so opening tabs can't hammer a failing API. */
async function retryErroredInstances(resetCounters: boolean): Promise<number> {
  const instances = await getInstances();
  const tasks: Promise<unknown>[] = [];
  for (const instance of instances) {
    if (!instance.enabled) continue;
    try {
      const prev = await getPreviousEntry(instance.instanceId);
      if (!prev || prev.status !== "error") continue;
      if (resetCounters) {
        await clearStoredError(instance.instanceId);
      } else if (!mayAutoRetry(prev)) {
        continue;
      }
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
    const entry = result[key] as StoredDataEntry | undefined;
    // Guard against a malformed entry (older versions, manual edits) so a
    // bad cache can't wedge the instance forever.
    if (entry && (!entry.dataset || !Array.isArray(entry.dataset.records))) return undefined;
    return entry;
  } catch {
    return undefined;
  }
}

/** Delay before the next retry after a failure: the API's own Retry-After
 *  when it gave one, otherwise exponential backoff on the refresh interval,
 *  capped at 6 hours. */
function computeBackoffMs(
  retryAfterMs: number | undefined,
  refreshIntervalMs: number,
  consecutiveErrors: number,
): number {
  if (retryAfterMs && retryAfterMs > 0) return Math.min(retryAfterMs, MAX_BACKOFF_MS * 4);
  const base = refreshIntervalMs > 0 ? refreshIntervalMs : DEFAULT_REFRESH_MS;
  const exponent = Math.min(Math.max(0, consecutiveErrors - 1), 20);
  return Math.min(base * 2 ** exponent, MAX_BACKOFF_MS);
}

/** Stamp provenance columns onto a fetched dataset so widgets can route rows
 *  by origin (e.g. HealthSummary telling Oura and Apple Health apart) instead
 *  of duck-typing field names. `dataSource` is the connector type id;
 *  `dataset` is the configured data type / record mode when the connector has
 *  one. Values a connector already emitted for these keys win. */
function stampProvenance(
  dataset: NormalizedDataSet,
  typeId: string,
  options: Record<string, unknown>,
): NormalizedDataSet {
  const datasetOption =
    typeof options.dataType === "string"
      ? options.dataType
      : typeof options.recordMode === "string"
        ? options.recordMode
        : typeof options.dataset === "string"
          ? options.dataset
          : null;

  const fields = { ...dataset.fields };
  if (!fields.dataSource) {
    fields.dataSource = { type: "string", label: "Data Source" };
  }
  if (datasetOption && !fields.dataset) {
    fields.dataset = { type: "string", label: "Dataset" };
  }

  const records = dataset.records.map((r) => ({
    dataSource: typeId,
    ...(datasetOption ? { dataset: datasetOption } : {}),
    ...r,
  }));

  return { ...dataset, fields, records };
}

/**
 * Fetch one connector instance and store the result. One fetch per instance
 * runs at a time; concurrent callers wait for the running fetch. A forced
 * refresh that arrives mid-fetch (usually "settings saved") is queued to run
 * once more afterwards so the new settings are always applied.
 */
function executeFetch(
  instanceId: string,
  providedConfig?: ConnectorInstanceConfig,
  opts: { force?: boolean } = {},
): Promise<void> {
  const force = opts.force ?? false;
  const running = inFlight.get(instanceId);
  if (running) {
    if (!force) return running;
    // Keep the newest config; several queued forces collapse into one run.
    queuedForce.set(instanceId, providedConfig ?? queuedForce.get(instanceId));
    return running.then(() => {
      if (!queuedForce.has(instanceId)) return inFlight.get(instanceId) ?? undefined;
      const config = queuedForce.get(instanceId);
      queuedForce.delete(instanceId);
      return executeFetch(instanceId, config, { force: true });
    });
  }

  const p = executeFetchInner(instanceId, providedConfig, force)
    .catch((e) => {
      console.warn(`[Nova Tab] Fetch failed for ${instanceId}`, e);
    })
    .finally(() => {
      if (inFlight.get(instanceId) === p) inFlight.delete(instanceId);
    });
  inFlight.set(instanceId, p);
  return p;
}

/** Run a connector fetch, never throwing and never hanging past the timeout. */
async function runConnectorFetch(
  connector: DataConnector,
  options: Record<string, unknown>,
  credential: StoredCredential,
): Promise<FetchResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<FetchResult>((resolve) => {
    timer = setTimeout(
      () =>
        resolve({
          success: false,
          data: emptyDataset(connector.manifest.typeId),
          error: { code: "NETWORK_ERROR", message: "Request timed out" },
          metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
        }),
      FETCH_TIMEOUT_MS,
    );
  });
  try {
    const result = await Promise.race([connector.fetch(options, credential), timeout]);
    // Defend against connectors that break the "never throw, always return
    // a dataset" contract.
    if (!result || typeof result !== "object") throw new Error("Connector returned no result");
    if (!result.data || !Array.isArray(result.data.records)) {
      return {
        ...result,
        data: emptyDataset(connector.manifest.typeId),
        ...(result.success
          ? { success: false, error: { code: "API_ERROR", message: "Unexpected response format" } }
          : {}),
      };
    }
    return result;
  } catch (e) {
    return {
      success: false,
      data: emptyDataset(connector.manifest.typeId),
      error: errorFromException(e),
      metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function emptyDataset(typeId: string, instanceId = ""): NormalizedDataSet {
  return {
    schemaVersion: 1,
    connectorTypeId: typeId,
    connectorInstanceId: instanceId,
    fields: {},
    records: [],
  };
}

async function executeFetchInner(
  instanceId: string,
  providedConfig: ConnectorInstanceConfig | undefined,
  force: boolean,
) {
  let config = providedConfig;
  if (!config) {
    const all = await getInstances();
    config = all.find((i) => i.instanceId === instanceId);
    // Deleted or disabled instance: stop its periodic alarm so the service
    // worker isn't woken up for nothing. (An empty list may just mean the
    // store couldn't be read, so only clear when we know it's gone.)
    if ((!config && all.length > 0) || (config && !config.enabled)) {
      await chrome.alarms.clear(ALARM_PREFIX + instanceId).catch(() => false);
    }
  }
  if (!config || !config.enabled) return;

  const connector = connectorRegistry.getConnector(config.typeId);
  if (!connector) return;

  const previousEntry = await getPreviousEntry(instanceId);
  const previousErrors = previousEntry?.consecutiveErrors ?? 0;
  const refreshIntervalMs = refreshIntervalOf(config);

  let credential: StoredCredential | null = null;
  try {
    credential = await getCredential(instanceId);
  } catch (e) {
    console.warn(`[Nova Tab] Couldn't read credential for ${instanceId}`, e);
  }
  if (!credential && connector.manifest.auth.kind !== "none") {
    // Vault locked or never connected. Mark cached data stale — without
    // burning circuit-breaker budget — so the UI can show "unlock to refresh"
    // instead of presenting aging data as fresh.
    if (previousEntry && previousEntry.status === "fresh") {
      await chrome.storage.local.set({
        [DATA_PREFIX + instanceId]: { ...previousEntry, status: "stale" },
      });
    }
    return;
  }

  if (!force && previousEntry && previousEntry.status === "error" && !mayAutoRetry(previousEntry)) {
    if (previousErrors >= MAX_CONSECUTIVE_ERRORS) {
      console.warn(
        `[Nova Tab] Circuit breaker: ${instanceId} has ${previousErrors} consecutive errors, waiting for the user`,
      );
    }
    return;
  }

  // Offline: don't spend a request (or circuit-breaker budget) on a fetch
  // that can't succeed. The next alarm tick or NTP mount retries.
  if (!force && typeof navigator !== "undefined" && navigator.onLine === false) {
    return;
  }

  const isGoogleOAuth =
    connector.manifest.auth.kind === "oauth2" && connector.manifest.auth.provider === "google";
  const scopes = connector.manifest.auth.kind === "oauth2" ? connector.manifest.auth.scopes : [];

  // Proactive refresh: if a Google OAuth token is within 60s of expiry (or
  // already expired), refresh it before the fetch so we don't waste a request
  // round-trip just to get back AUTH_EXPIRED. Only meaningful for credentials
  // that have a refresh token; legacy creds will fall through to the reactive
  // refresh path below on AUTH_EXPIRED.
  let refreshFailed = false;
  if (
    credential?.refreshToken &&
    isGoogleOAuth &&
    credential.expiresAt != null &&
    credential.expiresAt - Date.now() < 60_000
  ) {
    const refreshed = await refreshGoogleToken(instanceId, scopes, credential);
    if (refreshed) credential = refreshed;
    else refreshFailed = true;
  }

  // Resolve date macros (e.g. {{today}}, {{now-7d}}) to ISO datetimes at
  // fetch time so stored macro strings stay evergreen while connectors
  // receive concrete values.
  const resolvedOptions = resolveConfigMacros(config.options ?? {}, connector.manifest.configSchema);
  const fetchCredential = credential ?? { connectorInstanceId: instanceId, authKind: "none" as const };

  let fetchResult = await runConnectorFetch(connector, resolvedOptions, fetchCredential);

  // If AUTH_EXPIRED and it's a Google OAuth connector, try refreshing the token
  // (Skipped when the proactive refresh above already failed — a second
  // token request would fail the same way.)
  if (!fetchResult.success && fetchResult.error?.code === "AUTH_EXPIRED" && isGoogleOAuth && !refreshFailed) {
    // For legacy (profile-bound) credentials without accountEmail, clear
    // the Chrome-identity token cache so getAuthToken doesn't hand us back
    // the same stale token on the next call.
    if (credential?.accessToken && !credential.accountEmail && !credential.refreshToken) {
      await new Promise<void>((resolve) => {
        try {
          chrome.identity.removeCachedAuthToken({ token: credential!.accessToken! }, () => resolve());
        } catch {
          resolve();
        }
      });
    }

    const newCredential = await refreshGoogleToken(instanceId, scopes, credential);
    if (newCredential) {
      fetchResult = await runConnectorFetch(connector, resolvedOptions, newCredential);
    }
  }

  // On failure, preserve the last successful dataset so widgets keep
  // showing stale data instead of going blank for transient errors
  // (network hiccup, rate limit, brief 401, etc). `fetchedAt` stays at
  // the prior successful time since that's when the dataset is actually
  // from — the error surfaces via `status`/`lastError` for the UI.
  const now = Date.now();
  let entry: StoredDataEntry;
  if (fetchResult.success) {
    entry = {
      connectorInstanceId: instanceId,
      dataset: stampProvenance(
        { ...fetchResult.data, connectorInstanceId: instanceId },
        config.typeId,
        resolvedOptions,
      ),
      fetchedAt: now,
      expiresAt: now + (refreshIntervalMs > 0 ? refreshIntervalMs : DEFAULT_REFRESH_MS),
      status: "fresh",
      consecutiveErrors: 0,
    };
  } else {
    const hasPriorData = previousEntry != null && previousEntry.dataset.records.length > 0;
    const consecutiveErrors = previousErrors + 1;
    const backoffMs = computeBackoffMs(
      fetchResult.error?.retryAfterMs,
      refreshIntervalMs,
      consecutiveErrors,
    );
    entry = {
      connectorInstanceId: instanceId,
      dataset: hasPriorData
        ? previousEntry!.dataset
        : { ...(fetchResult.data ?? emptyDataset(config.typeId)), connectorInstanceId: instanceId },
      fetchedAt: hasPriorData ? previousEntry!.fetchedAt : now,
      expiresAt: now + (refreshIntervalMs > 0 ? refreshIntervalMs : DEFAULT_REFRESH_MS),
      status: "error",
      // User-facing copy (STYLE_GUIDE §11); raw text kept in `detail`.
      lastError: humanizeFetchError(fetchResult.error, connector.manifest, {
        serviceName: config.typeId === "custom-api" ? config.displayName : undefined,
        retryInMs: backoffMs,
      }),
      consecutiveErrors,
      nextRetryAt: now + backoffMs,
    };
  }

  await chrome.storage.local.set({ [DATA_PREFIX + instanceId]: entry });
}

// ─── Write API helpers ─────────────────────────────────

const NOT_SIGNED_IN = "Connect Google Calendar or Google Tasks in Connectors first, then try again.";

interface GoogleTokenHandle {
  token: string;
  /** Instance whose credential supplied the token (null for profile token). */
  instanceId: string | null;
  scopes: string[];
}

/** Pick the Google credential for a write call, preferring an instance of the
 *  connector type that owns the API (a Gmail token may lack Calendar scope). */
async function getGoogleToken(
  scopes: string[],
  preferredTypes: string[],
): Promise<GoogleTokenHandle | null> {
  const instances = await getInstances();
  const googleTypes = ["google-calendar", "google-tasks", "gmail", "apple-health-drive", "fitbit"];
  const candidates = [
    ...instances.filter((i) => preferredTypes.includes(i.typeId)),
    ...instances.filter((i) => !preferredTypes.includes(i.typeId) && googleTypes.includes(i.typeId)),
  ];
  for (const inst of candidates) {
    let cred: StoredCredential | null = null;
    try {
      cred = await getCredential(inst.instanceId);
    } catch {
      continue;
    }
    // Refresh a token that is expired or about to expire instead of handing
    // the write API a dead bearer token.
    if (cred?.accessToken && cred.expiresAt != null && cred.expiresAt - Date.now() < 60_000) {
      cred = await refreshGoogleToken(inst.instanceId, scopes, cred);
    }
    if (cred?.accessToken) return { token: cred.accessToken, instanceId: inst.instanceId, scopes };
  }

  // Fall back to the browser profile's token
  const token = await getProfileAuthToken(scopes);
  return token ? { token, instanceId: null, scopes } : null;
}

/** Call a Google write API, refreshing the token once on 401. */
async function googleWrite(
  handle: GoogleTokenHandle,
  url: string,
  init: RequestInit,
): Promise<Response> {
  const send = (token: string) =>
    fetch(url, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
    });
  let res = await send(handle.token);
  if (res.status === 401 && handle.instanceId) {
    const existing = await getCredential(handle.instanceId).catch(() => null);
    const refreshed = await refreshGoogleToken(handle.instanceId, handle.scopes, existing);
    if (refreshed?.accessToken) res = await send(refreshed.accessToken);
  }
  return res;
}

/** User-facing copy for a failed Google write call. */
async function googleWriteError(res: Response, service: string, what: string): Promise<string> {
  const body = await res.text().catch(() => "");
  console.warn(`[Nova Tab] ${service} ${what} failed: HTTP ${res.status}`, body.slice(0, 500));
  if (res.status === 401) return `${service} sign-in expired — reconnect it in Connectors, then try again.`;
  if (res.status === 403) {
    return /insufficient|scope/i.test(body)
      ? `${service} needs permission to make changes — reconnect it in Connectors to grant access.`
      : `${service} didn't allow this change — check that you can edit this ${what === "task" ? "task list" : "calendar"}.`;
  }
  if (res.status === 404) return `${service} couldn't find that ${what === "task" ? "task list" : "calendar or event"} — it may have been deleted.`;
  if (res.status === 400) return `${service} didn't accept those details — check the dates and try again.`;
  if (res.status === 429) return `${service} is limiting requests — wait a moment and try again.`;
  return `${service} couldn't save the ${what} right now — try again in a moment.`;
}

async function handleCreateCalendarEvent(payload: {
  calendarId?: string;
  summary?: string;
  description?: string;
  location?: string;
  startDateTime?: string;
  endDateTime?: string;
  allDay?: boolean;
}): Promise<{ ok: boolean; data?: any; error?: string }> {
  if (!payload.summary || !payload.startDateTime || !payload.endDateTime) {
    return { ok: false, error: "Add a title and a start and end time." };
  }
  const handle = await getGoogleToken(["https://www.googleapis.com/auth/calendar"], ["google-calendar"]);
  if (!handle) return { ok: false, error: NOT_SIGNED_IN };

  const calendarId = payload.calendarId || "primary";

  const body: Record<string, unknown> = {
    summary: payload.summary,
    description: payload.description || "",
    location: payload.location || "",
  };

  const dateOnly = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v.trim());
  // Date-only inputs are all-day events whatever the flag says — Google
  // rejects a bare date in `dateTime`.
  if (payload.allDay || (dateOnly(payload.startDateTime) && dateOnly(payload.endDateTime))) {
    // All-day events use date (YYYY-MM-DD), not dateTime. Use the *local*
    // calendar day: the UI sends ISO strings, and slicing the UTC form would
    // book the event on the wrong day for evening times west of Greenwich.
    body.start = { date: localDayOf(payload.startDateTime) };
    let end = localDayOf(payload.endDateTime);
    // Google treats the end date as exclusive; a same-day all-day event
    // needs end = start + 1 day.
    if (end <= (body.start as { date: string }).date) {
      end = addDays((body.start as { date: string }).date, 1);
    }
    body.end = { date: end };
  } else {
    body.start = { dateTime: payload.startDateTime };
    body.end = { dateTime: payload.endDateTime };
  }

  try {
    const res = await googleWrite(
      handle,
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );

    if (!res.ok) {
      return { ok: false, error: await googleWriteError(res, "Google Calendar", "event") };
    }

    const event = await res.json();

    // Refresh the calendar connector so the new event appears
    await refreshGoogleConnector("google-calendar");

    return { ok: true, data: { id: event.id, htmlLink: event.htmlLink } };
  } catch {
    return { ok: false, error: "Couldn't reach Google Calendar — check your connection and retry." };
  }
}

async function handleDeleteCalendarEvent(payload: {
  calendarId?: string;
  eventId?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!payload.eventId) return { ok: false, error: "That event couldn't be identified — refresh and try again." };
  const handle = await getGoogleToken(["https://www.googleapis.com/auth/calendar"], ["google-calendar"]);
  if (!handle) return { ok: false, error: NOT_SIGNED_IN };

  const calendarId = payload.calendarId || "primary";

  try {
    const res = await googleWrite(
      handle,
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(payload.eventId)}`,
      { method: "DELETE" },
    );

    // 410 Gone = already deleted; treat as success
    if (!res.ok && res.status !== 204 && res.status !== 410) {
      return { ok: false, error: await googleWriteError(res, "Google Calendar", "event") };
    }

    await refreshGoogleConnector("google-calendar");
    return { ok: true };
  } catch {
    return { ok: false, error: "Couldn't reach Google Calendar — check your connection and retry." };
  }
}

async function handleCreateTask(payload: {
  taskListId?: string;
  title?: string;
  notes?: string;
  due?: string;
}): Promise<{ ok: boolean; data?: any; error?: string }> {
  if (!payload.title) return { ok: false, error: "Add a title for the task." };
  const handle = await getGoogleToken(["https://www.googleapis.com/auth/tasks"], ["google-tasks"]);
  if (!handle) return { ok: false, error: NOT_SIGNED_IN };

  const taskListId = payload.taskListId || "@default";

  const body: Record<string, unknown> = {
    title: payload.title,
    notes: payload.notes || "",
  };
  if (payload.due) {
    // Google Tasks stores only the date part of `due` and interprets it as
    // UTC midnight. Send the user's *local* day so an evening due time
    // doesn't roll over to tomorrow.
    body.due = `${localDayOf(payload.due)}T00:00:00.000Z`;
  }

  try {
    const res = await googleWrite(
      handle,
      `https://www.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );

    if (!res.ok) {
      return { ok: false, error: await googleWriteError(res, "Google Tasks", "task") };
    }

    const task = await res.json();

    await refreshGoogleConnector("google-tasks");
    return { ok: true, data: { id: task.id } };
  } catch {
    return { ok: false, error: "Couldn't reach Google Tasks — check your connection and retry." };
  }
}

function localDayOf(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.split("T")[0] ?? iso;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const dt = new Date(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

/** Refresh every enabled connector of a given type so UI updates immediately */
async function refreshGoogleConnector(typeId: string) {
  const instances = (await getInstances()).filter((i) => i.typeId === typeId && i.enabled);
  await Promise.all(
    instances.map((i) => executeFetch(i.instanceId, i, { force: true }).catch(() => undefined)),
  );
}

// ─── URL metadata fetching ─────────────────────────────

function decodeHtmlEntities(s: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, ent: string) => {
    if (ent[0] === "#") {
      const code = ent[1]?.toLowerCase() === "x" ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return named[ent.toLowerCase()] ?? m;
  });
}

/** Only http(s) pages and http(s)/data-image icons are acceptable. */
function safeHttpUrl(raw: string, base?: string): string | null {
  try {
    const u = new URL(raw, base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

/** Fetch with a timeout that also covers reading the body. */
async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

/** Try to fetch video title via YouTube oEmbed (public, no auth, no consent wall). */
async function tryYouTubeOembed(
  url: string,
): Promise<{ title: string; favicon: string | null } | null> {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    const isYouTube =
      host === "youtu.be" || host === "youtube.com" || host.endsWith(".youtube.com");
    if (!isYouTube) return null;

    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
    const res = await fetchWithTimeout(oembedUrl, {}, 5000);
    if (!res.ok) return null;

    const data = (await res.json()) as { title?: string; thumbnail_url?: string };
    if (!data.title) return null;

    return {
      title: data.title.slice(0, 200),
      favicon: `https://www.google.com/s2/favicons?domain=youtube.com&sz=32`,
    };
  } catch {
    return null;
  }
}

async function handleFetchUrlMetadata(
  payload: { url?: string },
): Promise<{ ok: boolean; data?: { title: string; favicon: string | null }; error?: string }> {
  const pageUrl = typeof payload.url === "string" ? safeHttpUrl(payload.url) : null;
  if (!pageUrl) return { ok: false, error: "Only web links (http or https) can be previewed." };

  try {
    // YouTube oEmbed — direct HTML fetch fails due to consent pages
    const ytResult = await tryYouTubeOembed(pageUrl);
    if (ytResult) return { ok: true, data: ytResult };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    let html = "";
    try {
      const res = await fetch(pageUrl, {
        signal: controller.signal,
        headers: { Accept: "text/html" },
        credentials: "omit",
      });

      if (!res.ok) {
        return { ok: false, error: "That page didn't respond — the link preview will use the site name." };
      }

      // Only read the first 16KB to extract <title> and <link rel="icon">;
      // the timeout still applies while the body streams in.
      const reader = res.body?.getReader();
      if (!reader) return { ok: false, error: "That page didn't send any content." };

      const decoder = new TextDecoder();
      while (html.length < 16384) {
        const { done, value } = await reader.read();
        if (done) break;
        html += decoder.decode(value, { stream: true });
      }
      reader.cancel().catch(() => undefined);
    } finally {
      clearTimeout(timeout);
    }

    const hostname = new URL(pageUrl).hostname;

    // Extract title
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch
      ? decodeHtmlEntities(titleMatch[1]!).replace(/\s+/g, " ").trim().slice(0, 200) || hostname
      : hostname;

    // Extract favicon
    const iconMatch = html.match(/<link[^>]*rel=["'](?:shortcut )?icon["'][^>]*href=["']([^"']+)["']/i)
      ?? html.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["'](?:shortcut )?icon["']/i);

    // Never pass through javascript:/other schemes from untrusted HTML
    const favicon =
      (iconMatch?.[1] ? safeHttpUrl(decodeHtmlEntities(iconMatch[1]), pageUrl) : null) ??
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=32`;

    return { ok: true, data: { title, favicon } };
  } catch {
    return { ok: false, error: "Couldn't load a preview for that link — it will show the site name instead." };
  }
}

// ─── SimpleFIN token claim ──────────────────────────────

async function handleClaimSimplefinToken(
  setupToken: unknown,
): Promise<{ ok: boolean; accessUrl?: string; error?: string }> {
  if (typeof setupToken !== "string" || !setupToken.trim()) {
    return { ok: false, error: "Paste the setup token from SimpleFIN Bridge first." };
  }

  // Setup token is a base64-encoded claim URL
  let claimUrl: string;
  try {
    claimUrl = atob(setupToken.trim());
  } catch {
    return { ok: false, error: "That doesn't look like a SimpleFIN setup token — copy it again from SimpleFIN Bridge." };
  }
  let parsed: URL;
  try {
    parsed = new URL(claimUrl);
  } catch {
    return { ok: false, error: "That doesn't look like a SimpleFIN setup token — copy it again from SimpleFIN Bridge." };
  }
  // The claim POST hands back bank credentials; never send it over plain HTTP.
  if (parsed.protocol !== "https:") {
    return { ok: false, error: "That setup token points to an insecure address — generate a new one in SimpleFIN Bridge." };
  }

  try {
    const res = await fetchWithTimeout(parsed.href, { method: "POST", credentials: "omit" }, 20_000);
    if (!res.ok) {
      console.warn(`[Nova Tab] SimpleFIN claim failed: HTTP ${res.status}`);
      return {
        ok: false,
        error:
          res.status === 403 || res.status === 404
            ? "This setup token was already used or has expired — generate a new one in SimpleFIN Bridge."
            : "SimpleFIN couldn't claim this token right now — try again in a moment.",
      };
    }

    const accessUrl = (await res.text()).trim();
    if (!accessUrl || !/^https:\/\//i.test(accessUrl)) {
      return { ok: false, error: "SimpleFIN sent an unexpected response — generate a new setup token and try again." };
    }

    return { ok: true, accessUrl };
  } catch {
    return { ok: false, error: "Couldn't reach SimpleFIN — check your connection and retry." };
  }
}

export {};
