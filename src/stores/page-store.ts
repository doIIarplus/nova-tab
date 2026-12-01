import { create } from "zustand";
import { persist } from "zustand/middleware";
import { persistSyncStorage } from "./persist-storage.js";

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
  updatePage: (id: string, updates: Partial<Pick<Page, "name" | "lockType">>) => void;
  reorderPages: (ids: string[]) => void;
}

/** Page to land on: home if it's unlocked, else the first unlocked page,
 *  else home / the first page (the grid then shows its unlock prompt). */
function pickLandingPage(pages: Page[]): string {
  const home = pages.find((p) => p.id === "home");
  if (home && !home.lockType) return home.id;
  const open = pages.find((p) => !p.lockType);
  return open?.id ?? home?.id ?? pages[0]?.id ?? "home";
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
            currentPageId === id ? pickLandingPage(remaining) : currentPageId,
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
          const ordered = ids.map((id) => byId.get(id)).filter((p): p is Page => !!p);
          // Never drop pages that a partial id list forgot to mention.
          for (const p of s.pages) if (!ids.includes(p.id)) ordered.push(p);
          const unchanged = ordered.every((p, i) => p === s.pages[i]);
          return unchanged ? s : { pages: ordered };
        }),
    }),
    {
      name: "nova-tab-pages",
      version: 1,
      storage: persistSyncStorage,
      migrate: (persisted: any) => {
        // v0 → v1: lockType field added to Page (undefined = no lock)
        // No transform needed — existing pages without lockType work as-is
        return persisted;
      },
      // Always boot on the home page (or the first page if home was deleted).
      // Locked pages are skipped when possible so a new tab never opens onto
      // a page that needs unlocking. Per-tab navigation is intentionally not
      // sticky across new-tab opens.
      merge: (persisted, current) => {
        const merged = { ...current, ...(persisted as PageStore) };
        if (!Array.isArray(merged.pages) || merged.pages.length === 0) {
          merged.pages = current.pages;
        }
        merged.currentPageId = pickLandingPage(merged.pages);
        return merged;
      },
    },
  ),
);
