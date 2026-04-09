import type { StoredCredential } from "@/core/types/connector.js";
import type { ConnectorInstanceId } from "@/core/types/common.js";

const CRED_PREFIX = "cred:";

function getStorage() {
  if (typeof chrome !== "undefined" && chrome.storage) {
    return chrome.storage.local;
  }
  return null;
}

export async function storeCredential(
  credential: StoredCredential,
): Promise<void> {
  const storage = getStorage();
  const key = CRED_PREFIX + credential.connectorInstanceId;
  if (storage) {
    await storage.set({ [key]: credential });
  } else {
    localStorage.setItem(key, JSON.stringify(credential));
  }
}

export async function getCredential(
  instanceId: ConnectorInstanceId,
): Promise<StoredCredential | null> {
  const storage = getStorage();
  const key = CRED_PREFIX + instanceId;
  if (storage) {
    const result = await storage.get(key);
    return (result[key] as StoredCredential) ?? null;
  }
  const raw = localStorage.getItem(key);
  return raw ? (JSON.parse(raw) as StoredCredential) : null;
}

export async function deleteCredential(
  instanceId: ConnectorInstanceId,
): Promise<void> {
  const storage = getStorage();
  const key = CRED_PREFIX + instanceId;
  if (storage) {
    await storage.remove(key);
  } else {
    localStorage.removeItem(key);
  }
}

export function isExpired(credential: StoredCredential): boolean {
  if (!credential.expiresAt) return false;
  return Date.now() >= credential.expiresAt;
}
