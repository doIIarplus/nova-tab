import type { StorageValue } from "zustand/middleware";

interface PersistStorageAdapter {
  getItem: (name: string) => Promise<StorageValue<unknown> | null>;
  setItem: (name: string, value: StorageValue<unknown>) => Promise<void>;
  removeItem: (name: string) => Promise<void>;
}

function createChromeStorageAdapter(area: "sync" | "local"): PersistStorageAdapter {
  const storage = typeof chrome !== "undefined" && chrome.storage
    ? chrome.storage[area]
    : null;

  return {
    getItem: async (name: string) => {
      if (!storage) {
        const raw = localStorage.getItem(name);
        return raw ? (JSON.parse(raw) as StorageValue<unknown>) : null;
      }
      const result = await storage.get(name);
      return (result[name] as StorageValue<unknown>) ?? null;
    },
    setItem: async (name: string, value: StorageValue<unknown>) => {
      if (!storage) {
        localStorage.setItem(name, JSON.stringify(value));
        return;
      }
      await storage.set({ [name]: value });
    },
    removeItem: async (name: string) => {
      if (!storage) {
        localStorage.removeItem(name);
        return;
      }
      await storage.remove(name);
    },
  };
}

export const syncStorage = createChromeStorageAdapter("sync");
export const localStorage_ = createChromeStorageAdapter("local");

/**
 * One-time migration: copy a key from chrome.storage.sync → chrome.storage.local
 * if it exists in sync but not yet in local. This lets stores move from sync
 * (8 KB per-item limit) to local (unlimited) without losing data.
 */
export async function migrateSyncToLocal(key: string): Promise<void> {
  if (typeof chrome === "undefined" || !chrome.storage) return;
  try {
    const local = await chrome.storage.local.get(key);
    if (local[key] != null) return; // already migrated

    const sync = await chrome.storage.sync.get(key);
    if (sync[key] == null) return; // nothing to migrate

    await chrome.storage.local.set({ [key]: sync[key] });
    // Clean up sync to free quota
    await chrome.storage.sync.remove(key);
  } catch {
    // Non-fatal — store will just start fresh if migration fails
  }
}
