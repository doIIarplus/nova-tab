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
