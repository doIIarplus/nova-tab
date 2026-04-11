/**
 * In-memory session store for page unlock state.
 * Backed by chrome.storage.session — persists across new tab opens
 * but automatically clears when Chrome restarts.
 */

import { create } from "zustand";

const SESSION_PREFIX = "page-unlocked:";

function getSessionStorage() {
  if (typeof chrome !== "undefined" && chrome.storage?.session) {
    return chrome.storage.session;
  }
  return null;
}

interface PageSecurityStore {
  unlockedPages: Record<string, boolean>;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  unlock: (pageId: string) => Promise<void>;
  lock: (pageId: string) => Promise<void>;
  isUnlocked: (pageId: string) => boolean;
  lockAll: () => Promise<void>;
}

export const usePageSecurityStore = create<PageSecurityStore>()((set, get) => ({
  unlockedPages: {},
  hydrated: false,

  hydrate: async () => {
    const storage = getSessionStorage();
    if (!storage) {
      set({ hydrated: true });
      return;
    }
    const all = await storage.get(null);
    const unlocked: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(all)) {
      if (key.startsWith(SESSION_PREFIX) && value === true) {
        unlocked[key.slice(SESSION_PREFIX.length)] = true;
      }
    }
    set({ unlockedPages: unlocked, hydrated: true });
  },

  unlock: async (pageId) => {
    set((s) => ({
      unlockedPages: { ...s.unlockedPages, [pageId]: true },
    }));
    const storage = getSessionStorage();
    if (storage) {
      await storage.set({ [SESSION_PREFIX + pageId]: true });
    }
  },

  lock: async (pageId) => {
    set((s) => {
      const next = { ...s.unlockedPages };
      delete next[pageId];
      return { unlockedPages: next };
    });
    const storage = getSessionStorage();
    if (storage) {
      await storage.remove(SESSION_PREFIX + pageId);
    }
  },

  isUnlocked: (pageId) => {
    return get().unlockedPages[pageId] === true;
  },

  lockAll: async () => {
    const keys = Object.keys(get().unlockedPages).map(
      (id) => SESSION_PREFIX + id,
    );
    set({ unlockedPages: {} });
    const storage = getSessionStorage();
    if (storage && keys.length > 0) {
      await storage.remove(keys);
    }
  },
}));
