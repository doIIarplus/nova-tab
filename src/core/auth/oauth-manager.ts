import type { StoredCredential } from "@/core/types/connector.js";
import type { ConnectorInstanceId } from "@/core/types/common.js";

/**
 * Google OAuth client ID. Pulled from the manifest at build time so the web
 * auth flow and getAuthToken path stay in sync.
 */
const GOOGLE_CLIENT_ID =
  (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID) ||
  "588774409717-cfsj58a74j3toes2vdrha0v9169550oo.apps.googleusercontent.com";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";

/** Scopes Google always needs so we can identify which account was chosen. */
const ACCOUNT_SCOPES = ["openid", "email", "profile"];

/**
 * Build the Google OAuth authorization URL for the implicit (token) flow.
 * Implicit flow avoids the need for a client secret or PKCE code exchange —
 * Google returns the access token directly in the redirect URL fragment.
 */
function buildGoogleAuthUrl(params: {
  scopes: string[];
  prompt: "select_account" | "none" | "consent";
  loginHint?: string;
}): string {
  const redirectUri = chrome.identity.getRedirectURL();
  const mergedScopes = Array.from(new Set([...ACCOUNT_SCOPES, ...params.scopes]));
  const qs = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "token",
    scope: mergedScopes.join(" "),
    prompt: params.prompt,
    include_granted_scopes: "true",
  });
  if (params.loginHint) qs.set("login_hint", params.loginHint);
  return `${GOOGLE_AUTH_URL}?${qs.toString()}`;
}

interface ParsedTokenResponse {
  accessToken: string;
  expiresAt?: number;
}

/**
 * Parse the redirect URL returned by Google's implicit flow. Token is in the
 * URL fragment, not the query string.
 */
function parseTokenResponse(responseUrl: string): ParsedTokenResponse {
  const url = new URL(responseUrl);
  const fragment = url.hash.startsWith("#") ? url.hash.slice(1) : url.hash;
  const params = new URLSearchParams(fragment || url.search);

  const error = params.get("error");
  if (error) {
    throw new Error(`OAuth error: ${params.get("error_description") ?? error}`);
  }

  const accessToken = params.get("access_token");
  if (!accessToken) {
    throw new Error("No access token in response");
  }

  const expiresInRaw = params.get("expires_in");
  const expiresAt = expiresInRaw
    ? Date.now() + Number.parseInt(expiresInRaw, 10) * 1000
    : undefined;

  return { accessToken, expiresAt };
}

/** Fetch the Google userinfo endpoint to learn which account was picked. */
async function fetchGoogleUserEmail(accessToken: string): Promise<string | undefined> {
  try {
    const res = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return undefined;
    const json = (await res.json()) as { email?: string };
    return json.email;
  } catch {
    return undefined;
  }
}

function launchWebAuthFlow(url: string, interactive: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof chrome === "undefined" || !chrome.identity) {
      reject(new Error("chrome.identity API not available"));
      return;
    }
    chrome.identity.launchWebAuthFlow({ url, interactive }, (responseUrl) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!responseUrl) {
        reject(new Error("No response URL"));
        return;
      }
      resolve(responseUrl);
    });
  });
}

/**
 * Interactive Google OAuth flow that shows the account picker. Use this when
 * the user is first connecting a connector or explicitly switching accounts.
 * Unlike `chrome.identity.getAuthToken`, this is NOT tied to the signed-in
 * Chrome profile, so the user can pick any Google account.
 */
export async function authenticateGoogle(
  instanceId: ConnectorInstanceId,
  scopes: string[],
): Promise<StoredCredential> {
  const authUrl = buildGoogleAuthUrl({ scopes, prompt: "select_account" });
  const responseUrl = await launchWebAuthFlow(authUrl, true);
  const { accessToken, expiresAt } = parseTokenResponse(responseUrl);
  const accountEmail = await fetchGoogleUserEmail(accessToken);

  return {
    connectorInstanceId: instanceId,
    authKind: "oauth2",
    accessToken,
    expiresAt,
    accountEmail,
  };
}

/**
 * Attempt a silent token refresh for a Google account using `prompt=none` and
 * the stored `accountEmail` as `login_hint`. Returns `null` if silent refresh
 * fails for any reason (user needs to re-auth interactively).
 */
export async function refreshGoogleAccessTokenSilent(
  credential: StoredCredential,
  scopes: string[],
): Promise<StoredCredential | null> {
  if (!credential.accountEmail) {
    console.warn(
      "[Nova Tab] Silent Google refresh skipped — credential has no accountEmail",
      { instanceId: credential.connectorInstanceId },
    );
    return null;
  }
  try {
    const authUrl = buildGoogleAuthUrl({
      scopes,
      prompt: "none",
      loginHint: credential.accountEmail,
    });
    const responseUrl = await launchWebAuthFlow(authUrl, false);
    const { accessToken, expiresAt } = parseTokenResponse(responseUrl);
    return {
      ...credential,
      accessToken,
      expiresAt,
    };
  } catch (e) {
    // Surface the real reason so the service worker logs can tell us whether
    // the user needs to re-auth (no Google session, cookies blocked, consent
    // revoked) vs a transient failure. Without this we were flying blind.
    const msg = e instanceof Error ? e.message : String(e);
    console.warn("[Nova Tab] Silent Google refresh failed", {
      instanceId: credential.connectorInstanceId,
      accountEmail: credential.accountEmail,
      scopes,
      error: msg,
    });
    return null;
  }
}

/**
 * Revoke a Google access token at the provider. This invalidates the token
 * server-side so future API calls with it will fail. Safe to call on
 * already-revoked tokens — Google returns 400 which we swallow.
 */
export async function revokeGoogleToken(token: string): Promise<void> {
  if (!token) return;
  try {
    await fetch(`${GOOGLE_REVOKE_URL}?token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
  } catch {
    // Network failure; token may still be valid server-side, but nothing we
    // can do from the client besides drop our local copy.
  }
}

/**
 * Generic OAuth2 implicit-flow helper for non-Google providers that still use
 * `response_type=token`. Keeps the old signature so existing callers (if any)
 * keep working.
 */
export async function authenticateOAuth2(
  instanceId: ConnectorInstanceId,
  authUrl: string,
  _redirectUrl: string,
): Promise<StoredCredential> {
  const responseUrl = await launchWebAuthFlow(authUrl, true);
  const { accessToken, expiresAt } = parseTokenResponse(responseUrl);
  return {
    connectorInstanceId: instanceId,
    authKind: "oauth2",
    accessToken,
    expiresAt,
  };
}
