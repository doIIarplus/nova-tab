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
  const encrypted = await encryptValue(JSON.stringify(credential));
  // encryptValue returns a plain string when no vault is configured. Storing
  // that string would break getCredential (which casts it to StoredCredential
  // without parsing, leaving accessToken === undefined). Store the original
  // object instead — matches the legacy "unencrypted object" branch on read.
  const toStore = typeof encrypted === "string" ? credential : encrypted;
  await storage.set({ [key]: toStore });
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

  // Legacy unencrypted *string* (older buggy writes stored JSON.stringify(cred))
  if (typeof raw === "string") {
    try { return JSON.parse(raw) as StoredCredential; } catch { return null; }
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
