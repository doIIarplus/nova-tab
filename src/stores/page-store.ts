import { create } from "zustand";
import { persist } from "zustand/middleware";
import { syncStorage } from "@/core/storage/chrome-storage.js";

export interface Page {
  id: string;
  name: string;
  lockType?: "pin" | "totp";
}

interface PageStore {
  pages: Page[];
  currentPageId: string;
  setCurrentPage: (id: string) => void;
  addPage: (name: string) => string;
  removePage: (id: string) => void;
  updatePage: (id: string, updates: Partial<Pick<Page, "name">>) => void;
  reorderPages: (ids: string[]) => void;
}

export const usePageStore = create<PageStore>()(
  persist(
    (set, get) => ({
      pages: [{ id: "home", name: "Home" }],
      currentPageId: "home",

      setCurrentPage: (id) => set({ currentPageId: id }),

      addPage: (name) => {
        const id = `page-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        set((s) => ({
          pages: [...s.pages, { id, name }],
          currentPageId: id,
        }));
        return id;
      },

      removePage: (id) => {
        const { pages, currentPageId } = get();
        if (pages.length <= 1) return;
        const remaining = pages.filter((p) => p.id !== id);
        set({
          pages: remaining,
          currentPageId:
            currentPageId === id ? remaining[0]!.id : currentPageId,
        });
      },

      updatePage: (id, updates) =>
        set((s) => ({
          pages: s.pages.map((p) =>
            p.id === id ? { ...p, ...updates } : p,
          ),
        })),

      reorderPages: (ids) =>
        set((s) => {
          const byId = new Map(s.pages.map((p) => [p.id, p]));
          return {
            pages: ids.map((id) => byId.get(id)!).filter(Boolean),
          };
        }),
    }),
    {
      name: "nova-tab-pages",
      version: 1,
      storage: syncStorage,
      migrate: (persisted: any) => {
        // v0 → v1: lockType field added to Page (undefined = no lock)
        // No transform needed — existing pages without lockType work as-is
        return persisted;
      },
      // Always boot on the home page (or first available page if home was
      // deleted). Per-tab navigation away from home is intentional but not
      // sticky across new-tab opens.
      merge: (persisted, current) => {
        const merged = { ...current, ...(persisted as PageStore) };
        const home = merged.pages.find((p) => p.id === "home");
        merged.currentPageId = home?.id ?? merged.pages[0]?.id ?? "home";
        return merged;
      },
    },
  ),
);
