import type { StoredCredential } from "@/core/types/connector.js";
import type { ConnectorInstanceId } from "@/core/types/common.js";

/**
 * Google OAuth client ID. Pulled from the manifest at build time so the web
 * auth flow and getAuthToken path stay in sync.
 */
const GOOGLE_CLIENT_ID =
  (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID) ||
  "588774409717-cfsj58a74j3toes2vdrha0v9169550oo.apps.googleusercontent.com";

/**
 * Google requires `client_secret` on the token endpoint for "Web application"
 * OAuth clients, even when using PKCE. It's not really secret in a distributed
 * extension — this is Google's API-side enforcement, not a meaningful security
 * boundary for installed apps. Leave undefined if your OAuth client is a
 * "Desktop app" type (no secret required).
 */
const GOOGLE_CLIENT_SECRET: string | undefined =
  (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_GOOGLE_CLIENT_SECRET) ||
  undefined;

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";

/** Scopes Google always needs so we can identify which account was chosen. */
const ACCOUNT_SCOPES = ["openid", "email", "profile"];

// ─── PKCE helpers ───────────────────────────────────────

const PKCE_VERIFIER_BYTES = 32; // → 43-char base64url string

function base64UrlEncode(bytes: Uint8Array): string {
  let str = "";
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]!);
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function generateCodeVerifier(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(PKCE_VERIFIER_BYTES));
  return base64UrlEncode(bytes);
}

async function deriveCodeChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return base64UrlEncode(new Uint8Array(digest));
}

// ─── Auth URL builder ───────────────────────────────────

/**
 * Build the Google OAuth authorization URL for the auth-code (+ PKCE) flow.
 * Returns a refresh token (when `access_type=offline` + `prompt=consent`) so
 * we can refresh access tokens server-style without launching another popup.
 */
function buildGoogleAuthUrl(params: {
  scopes: string[];
  codeChallenge: string;
  prompt: "select_account" | "none" | "consent";
  loginHint?: string;
}): string {
  const redirectUri = chrome.identity.getRedirectURL();
  const mergedScopes = Array.from(new Set([...ACCOUNT_SCOPES, ...params.scopes]));
  const qs = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: mergedScopes.join(" "),
    code_challenge: params.codeChallenge,
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: params.prompt,
    include_granted_scopes: "true",
  });
  if (params.loginHint) qs.set("login_hint", params.loginHint);
  return `${GOOGLE_AUTH_URL}?${qs.toString()}`;
}

/**
 * Legacy implicit-flow URL builder, kept only for `refreshGoogleAccessTokenSilent`
 * fallback used by credentials that have no refresh_token on file (created
 * before the PKCE migration).
 */
function buildLegacyImplicitAuthUrl(params: {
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

// ─── Response parsing ───────────────────────────────────

/** Parse the `code` from a code-flow redirect URL (`?code=...&state=...`). */
function parseCodeResponse(responseUrl: string): string {
  const url = new URL(responseUrl);
  const params = new URLSearchParams(url.search);

  const error = params.get("error");
  if (error) {
    throw new Error(`OAuth error: ${params.get("error_description") ?? error}`);
  }

  const code = params.get("code");
  if (!code) throw new Error("No authorization code in response");
  return code;
}

interface ParsedTokenResponse {
  accessToken: string;
  expiresAt?: number;
}

/** Parse the implicit-flow redirect URL (token in fragment). Legacy only. */
function parseImplicitTokenResponse(responseUrl: string): ParsedTokenResponse {
  const url = new URL(responseUrl);
  const fragment = url.hash.startsWith("#") ? url.hash.slice(1) : url.hash;
  const params = new URLSearchParams(fragment || url.search);

  const error = params.get("error");
  if (error) {
    throw new Error(`OAuth error: ${params.get("error_description") ?? error}`);
  }

  const accessToken = params.get("access_token");
  if (!accessToken) throw new Error("No access token in response");

  const expiresInRaw = params.get("expires_in");
  const expiresAt = expiresInRaw
    ? Date.now() + Number.parseInt(expiresInRaw, 10) * 1000
    : undefined;
  return { accessToken, expiresAt };
}

// ─── Token endpoint ─────────────────────────────────────

interface GoogleTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
  id_token?: string;
}

async function exchangeCodeForTokens(
  code: string,
  codeVerifier: string,
): Promise<GoogleTokenResponse> {
  const params: Record<string, string> = {
    grant_type: "authorization_code",
    code,
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: chrome.identity.getRedirectURL(),
    code_verifier: codeVerifier,
  };
  if (GOOGLE_CLIENT_SECRET) params.client_secret = GOOGLE_CLIENT_SECRET;

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Token exchange failed (${res.status}): ${text}`);
  }
  return (await res.json()) as GoogleTokenResponse;
}

async function exchangeRefreshToken(
  refreshToken: string,
): Promise<GoogleTokenResponse> {
  const params: Record<string, string> = {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: GOOGLE_CLIENT_ID,
  };
  if (GOOGLE_CLIENT_SECRET) params.client_secret = GOOGLE_CLIENT_SECRET;

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(`Refresh token exchange failed (${res.status}): ${body?.error ?? res.statusText}`);
  }
  return (await res.json()) as GoogleTokenResponse;
}

// ─── userinfo ───────────────────────────────────────────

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

// ─── launchWebAuthFlow wrapper ──────────────────────────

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

// ─── Public API ─────────────────────────────────────────

/**
 * Interactive Google OAuth flow that shows the account picker. Uses the
 * authorization-code flow with PKCE + `access_type=offline` so we receive a
 * refresh token. `prompt=consent` is required to guarantee Google issues a
 * fresh refresh token (it omits one if the user has already consented to the
 * same scopes recently).
 */
export async function authenticateGoogle(
  instanceId: ConnectorInstanceId,
  scopes: string[],
): Promise<StoredCredential> {
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = await deriveCodeChallenge(codeVerifier);

  const authUrl = buildGoogleAuthUrl({
    scopes,
    codeChallenge,
    prompt: "consent",
  });
  const responseUrl = await launchWebAuthFlow(authUrl, true);
  const code = parseCodeResponse(responseUrl);
  const tokens = await exchangeCodeForTokens(code, codeVerifier);
  const accountEmail = await fetchGoogleUserEmail(tokens.access_token);

  return {
    connectorInstanceId: instanceId,
    authKind: "oauth2",
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAt: tokens.expires_in
      ? Date.now() + tokens.expires_in * 1000
      : undefined,
    accountEmail,
  };
}

/**
 * Refresh an access token using the stored refresh_token. Works reliably from
 * MV3 service workers since it's a plain HTTPS POST — no popups, no cookies,
 * no Chrome session dependency. Returns null on failure (refresh token revoked,
 * expired, or never granted).
 */
export async function refreshGoogleAccessTokenWithRefreshToken(
  credential: StoredCredential,
): Promise<StoredCredential | null> {
  if (!credential.refreshToken) return null;
  try {
    const tokens = await exchangeRefreshToken(credential.refreshToken);
    return {
      ...credential,
      accessToken: tokens.access_token,
      // Google sometimes rotates refresh tokens; preserve old one if not returned.
      refreshToken: tokens.refresh_token ?? credential.refreshToken,
      expiresAt: tokens.expires_in
        ? Date.now() + tokens.expires_in * 1000
        : undefined,
    };
  } catch (e) {
    // No account email in logs — console output ends up in bug reports.
    console.warn("[Nova Tab] Refresh-token exchange failed", {
      instanceId: credential.connectorInstanceId,
      error: e instanceof Error ? e.message : String(e),
    });
    return null;
  }
}

/**
 * LEGACY fallback for credentials that have no refresh_token (created before
 * the PKCE migration). Uses `launchWebAuthFlow({ interactive: false })` with
 * `prompt=none` and `login_hint`. This is unreliable from MV3 service workers
 * — prefer `refreshGoogleAccessTokenWithRefreshToken` whenever possible.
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
    const authUrl = buildLegacyImplicitAuthUrl({
      scopes,
      prompt: "none",
      loginHint: credential.accountEmail,
    });
    const responseUrl = await launchWebAuthFlow(authUrl, false);
    const { accessToken, expiresAt } = parseImplicitTokenResponse(responseUrl);
    return { ...credential, accessToken, expiresAt };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn("[Nova Tab] Silent Google refresh failed", {
      instanceId: credential.connectorInstanceId,
      scopes,
      error: msg,
    });
    return null;
  }
}

/**
 * Revoke a Google access or refresh token at the provider. Safe to call on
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
    // Network failure; nothing we can do from the client besides drop our copy.
  }
}

/**
 * Generic OAuth2 implicit-flow helper for non-Google providers that still use
 * `response_type=token`. Kept to preserve the old signature for any callers.
 */
export async function authenticateOAuth2(
  instanceId: ConnectorInstanceId,
  authUrl: string,
  _redirectUrl: string,
): Promise<StoredCredential> {
  const responseUrl = await launchWebAuthFlow(authUrl, true);
  const { accessToken, expiresAt } = parseImplicitTokenResponse(responseUrl);
  return {
    connectorInstanceId: instanceId,
    authKind: "oauth2",
    accessToken,
    expiresAt,
  };
}
