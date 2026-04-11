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

function getStorage() {
  if (typeof chrome !== "undefined" && chrome.storage) return chrome.storage.local;
  return null;
}

export async function getPageLockConfig(
  pageId: string,
): Promise<PageLockConfig | null> {
  const storage = getStorage();
  if (storage) {
    const result = await storage.get(STORAGE_PREFIX + pageId);
    return (result[STORAGE_PREFIX + pageId] as PageLockConfig) ?? null;
  }
  const raw = localStorage.getItem(STORAGE_PREFIX + pageId);
  return raw ? JSON.parse(raw) : null;
}

export async function setPageLockConfig(
  config: PageLockConfig,
): Promise<void> {
  const storage = getStorage();
  if (storage) {
    await storage.set({ [STORAGE_PREFIX + config.pageId]: config });
  } else {
    localStorage.setItem(
      STORAGE_PREFIX + config.pageId,
      JSON.stringify(config),
    );
  }
}

export async function deletePageLockConfig(
  pageId: string,
): Promise<void> {
  const storage = getStorage();
  if (storage) {
    await storage.remove(STORAGE_PREFIX + pageId);
  } else {
    localStorage.removeItem(STORAGE_PREFIX + pageId);
  }
}
