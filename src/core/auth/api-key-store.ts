import { encryptValue, decryptValue, isEncryptedValue } from "@/core/crypto/vault.js";

const STORAGE_PREFIX = "apikey:";

function getStorage(): chrome.storage.LocalStorageArea {
  if (typeof chrome === "undefined" || !chrome.storage) {
    throw new Error("chrome.storage is required — API keys cannot be stored outside the extension context");
  }
  return chrome.storage.local;
}

export async function setApiKey(
  service: string,
  key: string,
): Promise<void> {
  const storage = getStorage();
  const value = await encryptValue(key);
  await storage.set({ [STORAGE_PREFIX + service]: value });
}

export async function getApiKey(
  service: string,
): Promise<string | null> {
  const storage = getStorage();
  const result = await storage.get(STORAGE_PREFIX + service);
  const raw = result[STORAGE_PREFIX + service];
  if (!raw) return null;

  // Encrypted value
  if (isEncryptedValue(raw)) {
    const plaintext = await decryptValue(raw);
    return plaintext;
  }

  // Legacy unencrypted string
  return raw as string;
}

export async function deleteApiKey(service: string): Promise<void> {
  const storage = getStorage();
  await storage.remove(STORAGE_PREFIX + service);
}

export async function hasApiKey(service: string): Promise<boolean> {
  const key = await getApiKey(service);
  return key !== null && key.length > 0;
}
