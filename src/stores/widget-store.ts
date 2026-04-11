import { create } from "zustand";
import { persist } from "zustand/middleware";
import { localStorage_ } from "@/core/storage/chrome-storage.js";
import type { WidgetConfig, WidgetLayout } from "@/core/types/widget.js";

/** Storage key prefixes that hold per-widget instance data */
const WIDGET_DATA_PREFIXES = ["widget-notes:", "widget-benefits:", "widget-chat:"];

/** Copy all per-instance sidecar data from one widget to another.
 *  Data stays encrypted — we copy the ciphertext as-is. */
async function cloneWidgetData(oldId: string, newId: string): Promise<void> {
  const storage =
    typeof chrome !== "undefined" && chrome.storage
      ? chrome.storage.local
      : null;

  for (const prefix of WIDGET_DATA_PREFIXES) {
    const oldKey = prefix + oldId;
    const newKey = prefix + newId;
    if (storage) {
      const result = await storage.get(oldKey);
      const raw = result[oldKey];
      if (raw !== undefined) {
        // If encrypted, decrypt and re-encrypt so each copy has its own ciphertext
        if (typeof raw === "object" && raw !== null && (raw as any).__encrypted) {
          const { decryptValue, encryptValue } = await import("@/core/crypto/vault.js");
          const plaintext = await decryptValue(raw);
          if (plaintext) {
            const encrypted = await encryptValue(plaintext);
            await storage.set({ [newKey]: encrypted });
          }
        } else {
          await storage.set({ [newKey]: raw });
        }
      }
    } else {
      const value = localStorage.getItem(oldKey);
      if (value !== null) {
        localStorage.setItem(newKey, value);
      }
    }
  }
}

interface WidgetStore {
  widgets: WidgetConfig[];
  /** Clipboard for copy-paste (not persisted) */
  clipboard: WidgetConfig | null;
  addWidget: (widget: WidgetConfig) => void;
  removeWidget: (instanceId: string) => void;
  removeWidgetsByPage: (pageId: string) => void;
  updateWidget: (instanceId: string, updates: Partial<WidgetConfig>) => void;
  updateWidgetLayout: (instanceId: string, layout: WidgetLayout) => void;
  updateAllLayouts: (layouts: { i: string; x: number; y: number; w: number; h: number }[]) => void;
  copyWidget: (instanceId: string) => void;
  pasteWidget: (pageId: string) => void;
  duplicateWidget: (instanceId: string) => void;
}

export const useWidgetStore = create<WidgetStore>()(
  persist(
    (set, get) => ({
      widgets: [],
      clipboard: null,
      addWidget: (widget) =>
        set((s) => ({ widgets: [...s.widgets, widget] })),
      removeWidget: (instanceId) =>
        set((s) => ({
          widgets: s.widgets.filter((w) => w.instanceId !== instanceId),
        })),
      removeWidgetsByPage: (pageId) =>
        set((s) => ({
          widgets: s.widgets.filter((w) => w.pageId !== pageId),
        })),
      updateWidget: (instanceId, updates) =>
        set((s) => ({
          widgets: s.widgets.map((w) =>
            w.instanceId === instanceId
              ? { ...w, ...updates, updatedAt: Date.now() }
              : w,
          ),
        })),
      updateWidgetLayout: (instanceId, layout) =>
        set((s) => ({
          widgets: s.widgets.map((w) =>
            w.instanceId === instanceId ? { ...w, layout } : w,
          ),
        })),
      updateAllLayouts: (layouts) =>
        set((s) => ({
          widgets: s.widgets.map((w) => {
            const updated = layouts.find((l) => l.i === w.instanceId);
            if (!updated) return w;
            return {
              ...w,
              layout: {
                ...w.layout,
                x: updated.x,
                y: updated.y,
                w: updated.w,
                h: updated.h,
              },
            };
          }),
        })),
      copyWidget: (instanceId) => {
        const widget = get().widgets.find((w) => w.instanceId === instanceId);
        if (widget) set({ clipboard: structuredClone(widget) });
      },
      pasteWidget: (pageId) => {
        const { clipboard, widgets } = get();
        if (!clipboard) return;
        const now = Date.now();
        const newId = `${clipboard.displayTypeId}-${now}-${Math.random().toString(36).slice(2, 6)}`;
        const newWidget: WidgetConfig = {
          ...structuredClone(clipboard),
          instanceId: newId,
          pageId,
          layout: { ...clipboard.layout, x: 0, y: 0 },
          createdAt: now,
          updatedAt: now,
        };
        set({ widgets: [...widgets, newWidget] });
        cloneWidgetData(clipboard.instanceId, newId);
      },
      duplicateWidget: (instanceId) => {
        const { widgets } = get();
        const widget = widgets.find((w) => w.instanceId === instanceId);
        if (!widget) return;
        const now = Date.now();
        const newId = `${widget.displayTypeId}-${now}-${Math.random().toString(36).slice(2, 6)}`;
        const newWidget: WidgetConfig = {
          ...structuredClone(widget),
          instanceId: newId,
          layout: { ...widget.layout, x: 0, y: 0 },
          createdAt: now,
          updatedAt: now,
        };
        set({ widgets: [...widgets, newWidget] });
        cloneWidgetData(instanceId, newId);
      },
    }),
    {
      name: "nova-tab-widgets",
      storage: localStorage_,
      version: 1,
      partialize: (state) => ({ widgets: state.widgets }),
      migrate: (persisted: any) => {
        // v0 → v1: add pageId to all widgets
        if (Array.isArray(persisted?.widgets)) {
          return {
            ...persisted,
            widgets: persisted.widgets.map((w: any) => ({
              ...w,
              pageId: w.pageId ?? "home",
            })),
          };
        }
        return persisted;
      },
    },
  ),
);
