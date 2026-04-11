/**
 * CRUD for per-page lock configuration stored in chrome.storage.local.
 * Follows the same pattern as api-key-store.ts.
 */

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
  const result = await storage.get(STORAGE_PREFIX + pageId);
  return (result[STORAGE_PREFIX + pageId] as PageLockConfig) ?? null;
}

export async function setPageLockConfig(
  config: PageLockConfig,
): Promise<void> {
  const storage = getStorage();
  await storage.set({ [STORAGE_PREFIX + config.pageId]: config });
}

export async function deletePageLockConfig(
  pageId: string,
): Promise<void> {
  const storage = getStorage();
  await storage.remove(STORAGE_PREFIX + pageId);
}
