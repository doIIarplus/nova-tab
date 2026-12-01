/**
 * User-facing copy for connector fetch errors (STYLE_GUIDE §11: say what
 * happened and what to do — "Couldn't reach Oura — check your connection and
 * retry." — never raw exception text like "TypeError: Failed to fetch").
 *
 * Connectors return whatever they have (often an HTTP status line or an
 * exception message). The service worker runs every error through
 * {@link humanizeFetchError} before persisting it, so every surface that
 * shows `lastError.message` (widget error states, the auth warning bar,
 * Connector Manager, Data Explorer) gets the same readable copy. The raw
 * text is preserved in `detail`.
 */

import type { ConnectorManifest, FetchError } from "@/core/types/connector.js";

/** Patterns that mark a message as technical rather than user-facing. */
const TECHNICAL_RE =
  /HTTP \d{3}|^(?:Error|TypeError|SyntaxError|RangeError|AbortError)\b|\b(?:4\d\d|5\d\d)\b|Failed to fetch|NetworkError|Load failed|network error|fetch failed|ECONN|ETIMEDOUT|ENOTFOUND|Unexpected (?:token|end)|is not (?:a function|iterable|defined)|Cannot read prop|undefined|Unexpected response format|Drive (?:API|download)|Proxy error|^Rate limit (?:exceeded|hit)$|^Network error$|^Unknown error$|^Unauthorized$|^Fetch failed$|signal is aborted|aborted/i;

export function isTechnicalMessage(message: string | undefined | null): boolean {
  if (!message) return true;
  if (message.length > 220) return true; // pasted response bodies
  // "JSON" only in caps (parse errors) — ".json" in a file name is fine
  return TECHNICAL_RE.test(message) || /JSON/.test(message);
}

/** "Plaid (Banking)" → "Plaid"; "Apple Health (Auto Export)" → "Apple Health". */
export function serviceNameFor(manifest: Pick<ConnectorManifest, "displayName">): string {
  return manifest.displayName.replace(/\s*\([^)]*\)\s*$/, "").trim() || manifest.displayName;
}

/** Compact relative duration for retry copy: "in 2 min", "in about 3 h". */
export function formatRetryIn(ms: number | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return "shortly";
  const min = Math.round(ms / 60_000);
  if (min < 1) return "in a moment";
  if (min < 60) return `in ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `in about ${h} h`;
  return "tomorrow";
}

function httpStatus(message: string | undefined): number | null {
  const m = /\b([45]\d\d)\b/.exec(message ?? "");
  return m ? Number(m[1]) : null;
}

const MISSING_CREDENTIAL_RE = /required|missing|not configured|no .* configured|sign[- ]in required|is not set/i;

export interface HumanizeOptions {
  /** Display name for the service (defaults to the manifest's). */
  serviceName?: string;
  /** When the scheduler will try again, for rate-limit / outage copy. */
  retryInMs?: number;
}

/**
 * Rewrite a connector's FetchError into user-facing copy. Messages that are
 * already written for people (e.g. "Pick a Drive folder containing
 * HealthAutoExport files") are kept; technical ones are replaced and the
 * original moved to `detail`. Idempotent: an already-humanized error passes
 * through unchanged.
 */
export function humanizeFetchError(
  error: FetchError | undefined,
  manifest: Pick<ConnectorManifest, "displayName" | "auth">,
  opts: HumanizeOptions = {},
): FetchError {
  const name = opts.serviceName || serviceNameFor(manifest);
  const raw = error?.message ?? "";
  const code = error?.code ?? "API_ERROR";
  const technical = isTechnicalMessage(raw);
  const withDetail = (message: string): FetchError => ({
    ...(error ?? { code }),
    code,
    message,
    ...(raw && raw !== message ? { detail: error?.detail ?? raw } : {}),
  });

  switch (code) {
    case "NETWORK_ERROR":
      // Connectors put the thrown exception text here; it's never useful copy.
      if (raw.startsWith("Couldn't reach")) return { ...error!, code };
      return withDetail(`Couldn't reach ${name} — check your connection and retry.`);

    case "AUTH_EXPIRED": {
      if (!technical && /reconnect|update it|add your|sign in/i.test(raw)) return { ...error!, code };
      const isOAuth = manifest.auth.kind === "oauth2";
      const label = manifest.auth.kind === "api_key" ? manifest.auth.label : "credentials";
      if (MISSING_CREDENTIAL_RE.test(raw) && !technical) {
        return withDetail(
          isOAuth
            ? `Sign in to ${name} in Connectors to start syncing.`
            : `Add your ${label} for ${name} in Connectors to start syncing.`,
        );
      }
      return withDetail(
        isOAuth
          ? `${name} sign-in expired — reconnect it in Connectors to resume updates.`
          : `${name} didn't accept the ${label} — update it in Connectors.`,
      );
    }

    case "RATE_LIMITED":
      if (!technical) return { ...error!, code };
      return withDetail(
        `${name} is limiting requests — Nova Tab will retry ${formatRetryIn(opts.retryInMs ?? error?.retryAfterMs)}.`,
      );

    case "CONFIG_INVALID":
      if (!technical) return { ...error!, code };
      return withDetail(`This ${name} connector's settings need attention — open Connectors to fix them.`);

    case "API_ERROR":
    default: {
      if (!technical) return { ...error!, code };
      const status = httpStatus(raw);
      if (status != null && status >= 500) {
        return withDetail(`${name} is having trouble right now — Nova Tab will retry ${formatRetryIn(opts.retryInMs)}.`);
      }
      if (status === 404) {
        return withDetail(`${name} couldn't find what this connector points to — check its settings in Connectors.`);
      }
      if (status === 400 || status === 422) {
        return withDetail(`${name} rejected the request — check this connector's settings in Connectors.`);
      }
      if (/JSON|Unexpected (?:token|end)|response format/i.test(raw)) {
        return withDetail(`${name} sent data Nova Tab couldn't read — it will retry ${formatRetryIn(opts.retryInMs)}.`);
      }
      return withDetail(`${name} returned an error — Nova Tab will retry ${formatRetryIn(opts.retryInMs)}.`);
    }
  }
}

/** Map a thrown exception (network failure, bad JSON) to a FetchError. */
export function errorFromException(e: unknown): FetchError {
  const message = e instanceof Error ? e.message : String(e ?? "Unknown error");
  const isParse = e instanceof SyntaxError || /JSON|Unexpected (?:token|end)/i.test(message);
  return { code: isParse ? "API_ERROR" : "NETWORK_ERROR", message };
}
