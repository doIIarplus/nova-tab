/**
 * CRUD for per-page lock configuration stored in chrome.storage.local.
 * Encrypts configs when the vault is enabled.
 */

import { encryptValue, decryptValue, isEncryptedValue } from "@/core/crypto/vault.js";

const STORAGE_PREFIX = "page-lock:";

export interface PageLockConfig {
  pageId: string;
  lockType: "pin" | "totp";
  pinHash?: string;
  totpSecret?: string;
  recoveryCodes?: string[];
}

function getStorage(): chrome.storage.LocalStorageArea {
  if (typeof chrome === "undefined" || !chrome.storage) {
    throw new Error("chrome.storage is required — page lock config cannot be stored outside the extension context");
  }
  return chrome.storage.local;
}

export async function getPageLockConfig(
  pageId: string,
): Promise<PageLockConfig | null> {
  const storage = getStorage();
  const key = STORAGE_PREFIX + pageId;
  const result = await storage.get(key);
  const raw = result[key];
  if (!raw) return null;

  // Encrypted value — decrypt first
  if (isEncryptedValue(raw)) {
    const plaintext = await decryptValue(raw);
    if (!plaintext) return null; // Vault locked
    try { return JSON.parse(plaintext) as PageLockConfig; } catch { return null; }
  }

  // Legacy unencrypted object
  return raw as PageLockConfig;
}

export async function setPageLockConfig(
  config: PageLockConfig,
): Promise<void> {
  const storage = getStorage();
  const value = await encryptValue(JSON.stringify(config));
  await storage.set({ [STORAGE_PREFIX + config.pageId]: value });
}

export async function deletePageLockConfig(
  pageId: string,
): Promise<void> {
  const storage = getStorage();
  await storage.remove(STORAGE_PREFIX + pageId);
}
