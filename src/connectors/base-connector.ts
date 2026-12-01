import type {
  DataConnector,
  ConnectorManifest,
  FetchResult,
  ValidationResult,
  StoredCredential,
} from "@/core/types/connector.js";
import { humanizeFetchError, errorFromException } from "@/core/fetch-error-copy.js";

/**
 * Abstract base class for all connectors. Provides a default {@link validateConfig}
 * implementation and serves as the standard way to create new data source plugins.
 *
 * **How to extend:**
 * 1. Create a new class that extends `BaseConnector`
 * 2. Define a `readonly manifest` property with your connector's metadata
 * 3. Implement `fetch()` to retrieve and normalize data from your API
 * 4. Optionally override `validateConfig()` for cheaper validation logic
 * 5. Export a singleton instance and register it in `src/connectors/index.ts`
 *
 * **Fetch contract:**
 * - `fetch()` must return a {@link FetchResult}, never throw
 * - The returned {@link NormalizedDataSet} must contain only flat records
 *   (values are `string | number | boolean | null`)
 * - Set `connectorInstanceId` to `""` in the dataset; the service worker fills it in
 * - Dates must be ISO 8601 strings (e.g. `"2025-04-11T14:30:00Z"`)
 * - On error, return `{ success: false, error: { code, message }, data: emptyDataset }`
 *
 * @example
 * import { BaseConnector } from "@/connectors/base-connector.js";
 * import type {
 *   ConnectorManifest,
 *   FetchResult,
 *   StoredCredential,
 * } from "@/core/types/connector.js";
 *
 * class DadJokeConnector extends BaseConnector {
 *   readonly manifest: ConnectorManifest = {
 *     typeId: "dad-joke",
 *     displayName: "Dad Joke",
 *     description: "Random dad joke from icanhazdadjoke.com",
 *     icon: "laugh",
 *     auth: { kind: "none" },
 *     configSchema: [],
 *     provides: ["jokes"],
 *     outputSchema: {
 *       joke: { type: "string", label: "Joke" },
 *     },
 *     defaultRefreshIntervalMs: 3_600_000, // 1 hour
 *     minRefreshIntervalMs: 60_000,        // 1 minute
 *   };
 *
 *   async fetch(
 *     _options: Record<string, unknown>,
 *     _credential: StoredCredential,
 *   ): Promise<FetchResult> {
 *     try {
 *       const res = await fetch("https://icanhazdadjoke.com/", {
 *         headers: { Accept: "application/json" },
 *       });
 *       if (!res.ok) {
 *         return {
 *           success: false,
 *           data: this.emptyDataset(),
 *           error: { code: "API_ERROR", message: `HTTP ${res.status}` },
 *           metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
 *         };
 *       }
 *       const json = await res.json();
 *       return {
 *         success: true,
 *         data: {
 *           schemaVersion: 1,
 *           connectorTypeId: this.manifest.typeId,
 *           connectorInstanceId: "",
 *           fields: this.manifest.outputSchema,
 *           records: [{ joke: json.joke }],
 *         },
 *         metadata: { fetchedAt: Date.now(), recordCount: 1, truncated: false },
 *       };
 *     } catch (e) {
 *       return {
 *         success: false,
 *         data: this.emptyDataset(),
 *         error: {
 *           code: "NETWORK_ERROR",
 *           message: e instanceof Error ? e.message : "Unknown error",
 *         },
 *         metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
 *       };
 *     }
 *   }
 *
 *   private emptyDataset() {
 *     return {
 *       schemaVersion: 1,
 *       connectorTypeId: this.manifest.typeId,
 *       connectorInstanceId: "",
 *       fields: this.manifest.outputSchema,
 *       records: [],
 *     };
 *   }
 * }
 *
 * export const dadJokeConnector = new DadJokeConnector();
 */
export abstract class BaseConnector implements DataConnector {
  /**
   * Static metadata describing this connector's identity, auth requirements,
   * configuration schema, and output shape. Must be defined as a `readonly`
   * property in the subclass.
   *
   * @see {@link ConnectorManifest} for the full interface definition.
   */
  abstract readonly manifest: ConnectorManifest;

  /**
   * Fetches data from the external API and returns a normalized dataset.
   *
   * Subclasses must implement this method. It is called by the background
   * service worker on a schedule (via `chrome.alarms`). The method must:
   * - Never throw -- always return a {@link FetchResult}
   * - Return flat records (no nested objects or arrays in values)
   * - Set `connectorInstanceId` to `""` (the system fills it in)
   * - Use ISO 8601 strings for all date/time values
   *
   * @param options - User-configured values from the connector settings form.
   *   Keys correspond to the `key` values in `manifest.configSchema`.
   * @param credential - The stored credential for this instance. Contains
   *   `apiKey` for API key auth, `accessToken`/`refreshToken` for OAuth2,
   *   or is mostly empty for `{ kind: "none" }` connectors.
   * @returns A {@link FetchResult} with either the data or structured error details.
   */
  abstract fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult>;

  /**
   * Fetches a URL and parses the JSON body, translating HTTP failures into
   * the structured error shape connectors return. Never throws for HTTP
   * errors or unparseable bodies — only for network failures (which the
   * caller's outer try/catch should map to NETWORK_ERROR).
   *
   * - 401        → AUTH_EXPIRED
   * - 403        → classified from the body: Google-style quota/rate errors
   *                → RATE_LIMITED, "API not enabled" → API_ERROR, otherwise
   *                AUTH_EXPIRED (revoked token / missing scope)
   * - 429        → RATE_LIMITED, with `retryAfterMs` parsed from the
   *                `Retry-After` header when present (seconds or HTTP date)
   * - other !ok  → API_ERROR with the status line
   * - non-JSON   → API_ERROR "Unexpected response format"
   *
   * @returns `{ ok: true, json }` on success, else `{ ok: false, code,
   *   message, retryAfterMs? }` for the caller to wrap in its error result.
   */
  protected async fetchJson<T = unknown>(
    url: string,
    init?: RequestInit,
  ): Promise<
    | { ok: true; json: T }
    | {
        ok: false;
        code: "AUTH_EXPIRED" | "RATE_LIMITED" | "API_ERROR";
        message: string;
        retryAfterMs?: number;
      }
  > {
    const res = await fetch(url, init);
    if (res.status === 401) {
      return { ok: false, code: "AUTH_EXPIRED", message: `Authentication failed (HTTP ${res.status})` };
    }
    if (res.status === 403) {
      // Google APIs use 403 for quota and "API not enabled" as well as for
      // revoked access — only the last one should send the user to reconnect.
      const body = await res.text().catch(() => "");
      if (/rateLimitExceeded|userRateLimitExceeded|RATE_LIMIT_EXCEEDED|quotaExceeded|RESOURCE_EXHAUSTED/i.test(body)) {
        return {
          ok: false,
          code: "RATE_LIMITED",
          message: "Rate limit exceeded",
          retryAfterMs: parseRetryAfter(res) ?? 60_000,
        };
      }
      if (/SERVICE_DISABLED|accessNotConfigured|has not been used in project|is disabled/i.test(body)) {
        return { ok: false, code: "API_ERROR", message: "HTTP 403: API not enabled for this OAuth client" };
      }
      return { ok: false, code: "AUTH_EXPIRED", message: `Authentication failed (HTTP ${res.status})` };
    }
    if (res.status === 429) {
      const retryAfterMs = parseRetryAfter(res);
      return {
        ok: false,
        code: "RATE_LIMITED",
        message: "Rate limit exceeded",
        ...(retryAfterMs ? { retryAfterMs } : {}),
      };
    }
    if (!res.ok) {
      return { ok: false, code: "API_ERROR", message: `HTTP ${res.status}: ${res.statusText}` };
    }
    try {
      return { ok: true, json: (await res.json()) as T };
    } catch {
      return { ok: false, code: "API_ERROR", message: "Unexpected response format (invalid JSON)" };
    }
  }

  /**
   * Validates that the connector's configuration and credentials are correct.
   *
   * The default implementation performs a trial `fetch()` and returns `{ valid: true }`
   * if it succeeds, or `{ valid: false, error: "..." }` if it fails. Override this
   * method if you want cheaper validation (e.g. checking required fields or testing
   * an auth endpoint without fetching full data).
   *
   * Called when the user clicks "Save" in the connector settings panel.
   *
   * @param options - User-configured values to validate.
   * @param credential - The credential to validate.
   * @returns A {@link ValidationResult} indicating success or failure.
   */
  async validateConfig(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<ValidationResult> {
    try {
      const result = await this.fetch(options, credential);
      return result.success
        ? { valid: true }
        : { valid: false, error: humanizeFetchError(result.error, this.manifest).message };
    } catch (e) {
      return {
        valid: false,
        error: humanizeFetchError(errorFromException(e), this.manifest).message,
      };
    }
  }
}

/** Parse a `Retry-After` header (delta-seconds or HTTP-date) into ms. */
export function parseRetryAfter(res: Response): number | undefined {
  const raw = res.headers.get("Retry-After");
  if (!raw) return undefined;
  const secs = Number(raw);
  if (Number.isFinite(secs) && secs > 0) return secs * 1000;
  const at = Date.parse(raw);
  if (!Number.isNaN(at)) {
    const ms = at - Date.now();
    return ms > 0 ? ms : undefined;
  }
  return undefined;
}

/**
 * Map over items with at most `limit` promises in flight. Used for fan-out
 * requests (Gmail message metadata, Drive downloads) so a large first sync
 * doesn't fire hundreds of parallel requests and trip per-user rate limits.
 * Results keep input order; the first rejection rejects the whole call.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Read a numeric connector option that may arrive as a number, a numeric
 * string (select/text inputs store strings) or be blank. Returns `fallback`
 * for blank/invalid values and clamps into [min, max].
 */
export function intOption(value: unknown, fallback: number, min: number, max: number): number {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Format a Date as local `YYYY-MM-DD` (not UTC, which `toISOString` uses). */
export function localIsoDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Parse a configured date option. Bare `YYYY-MM-DD` is read as local
 * midnight (not UTC midnight, which lands on the previous day west of
 * Greenwich); macro-resolved ISO datetimes parse normally. Returns null for
 * blank or invalid input.
 */
export function parseDateOption(value: unknown): Date | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}
