import type { StoredCredential } from "@/core/types/connector.js";
import type { ConnectorInstanceId } from "@/core/types/common.js";

export async function authenticateGoogle(
  instanceId: ConnectorInstanceId,
  scopes: string[],
): Promise<StoredCredential> {
  return new Promise((resolve, reject) => {
    if (typeof chrome === "undefined" || !chrome.identity) {
      reject(new Error("chrome.identity API not available"));
      return;
    }

    chrome.identity.getAuthToken(
      { interactive: true, scopes },
      (result) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        const token = typeof result === "string" ? result : (result as any)?.token;
        if (!token) {
          reject(new Error("No token returned"));
          return;
        }
        resolve({
          connectorInstanceId: instanceId,
          authKind: "oauth2",
          accessToken: token,
        });
      },
    );
  });
}

export async function revokeGoogleToken(token: string): Promise<void> {
  if (typeof chrome === "undefined" || !chrome.identity) return;
  return new Promise((resolve) => {
    chrome.identity.removeCachedAuthToken({ token }, resolve);
  });
}

export async function authenticateOAuth2(
  instanceId: ConnectorInstanceId,
  authUrl: string,
  redirectUrl: string,
): Promise<StoredCredential> {
  return new Promise((resolve, reject) => {
    if (typeof chrome === "undefined" || !chrome.identity) {
      reject(new Error("chrome.identity API not available"));
      return;
    }

    chrome.identity.launchWebAuthFlow(
      { url: authUrl, interactive: true },
      (responseUrl) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!responseUrl) {
          reject(new Error("No response URL"));
          return;
        }
        const url = new URL(responseUrl);
        const accessToken =
          url.searchParams.get("access_token") ||
          url.hash
            .slice(1)
            .split("&")
            .find((p) => p.startsWith("access_token="))
            ?.split("=")[1];

        if (!accessToken) {
          reject(new Error("No access token in response"));
          return;
        }

        resolve({
          connectorInstanceId: instanceId,
          authKind: "oauth2",
          accessToken,
        });
      },
    );
  });
}
