import type { StoredCredential } from "@/core/types/connector.js";
import type { ConnectorInstanceId } from "@/core/types/common.js";
import { encryptValue, decryptValue, isEncryptedValue } from "@/core/crypto/vault.js";

const CRED_PREFIX = "cred:";

function getStorage(): chrome.storage.LocalStorageArea {
  if (typeof chrome === "undefined" || !chrome.storage) {
    throw new Error("chrome.storage is required — credentials cannot be stored outside the extension context");
  }
  return chrome.storage.local;
}

export async function storeCredential(
  credential: StoredCredential,
): Promise<void> {
  const storage = getStorage();
  const key = CRED_PREFIX + credential.connectorInstanceId;
  const value = await encryptValue(JSON.stringify(credential));
  await storage.set({ [key]: value });
}

export async function getCredential(
  instanceId: ConnectorInstanceId,
): Promise<StoredCredential | null> {
  const storage = getStorage();
  const key = CRED_PREFIX + instanceId;
  const result = await storage.get(key);
  const raw = result[key];
  if (!raw) return null;

  // Encrypted value — decrypt first
  if (isEncryptedValue(raw)) {
    const plaintext = await decryptValue(raw);
    if (!plaintext) return null; // Vault locked
    try { return JSON.parse(plaintext) as StoredCredential; } catch { return null; }
  }

  // Legacy unencrypted object
  return raw as StoredCredential;
}

export async function deleteCredential(
  instanceId: ConnectorInstanceId,
): Promise<void> {
  const storage = getStorage();
  const key = CRED_PREFIX + instanceId;
  await storage.remove(key);
}

export function isExpired(credential: StoredCredential): boolean {
  if (!credential.expiresAt) return false;
  return Date.now() >= credential.expiresAt;
}
