import { create } from "zustand";
import { persist } from "zustand/middleware";
import { persistLocalStorage } from "./persist-storage.js";
import { useLayoutStore } from "./layout-store.js";
import { findFreeSlot } from "@/grid/placement.js";
import type { WidgetConfig, WidgetLayout } from "@/core/types/widget.js";

/** Storage key prefixes that hold per-widget instance data */
const WIDGET_DATA_PREFIXES = ["widget-notes:", "widget-benefits:", "widget-chat:"];

/** Copy all per-instance sidecar data (notes, chat history, benefits) from one
 *  widget to another. Encrypted values are re-encrypted so each copy has its
 *  own ciphertext. Never throws — a failed copy just leaves the clone empty. */
export async function cloneWidgetData(oldId: string, newId: string): Promise<void> {
  try {
    await cloneWidgetDataUnsafe(oldId, newId);
  } catch (err) {
    console.warn("[Nova Tab] Couldn't copy widget data:", err);
  }
}

/** Move `widget` to the first free grid slot on its page (or beside
 *  `preferred` when that spot is open), so it never lands on top of an
 *  existing widget under free placement. */
function placeWidget(
  widget: WidgetConfig,
  existing: WidgetConfig[],
  preferred?: { x: number; y: number },
): WidgetConfig {
  const cols = useLayoutStore.getState().gridConfig.columns;
  const occupied = existing
    .filter((w) => w.pageId === widget.pageId && w.instanceId !== widget.instanceId)
    .map((w) => w.layout);
  const slot = findFreeSlot(occupied, widget.layout.w, widget.layout.h, cols, preferred);
  return { ...widget, layout: { ...widget.layout, ...slot } };
}

async function cloneWidgetDataUnsafe(oldId: string, newId: string): Promise<void> {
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

/** Delete per-instance sidecar data (notes, chat history, benefits) for
 *  widgets that no longer exist. Never throws. */
async function deleteWidgetData(instanceIds: string[]): Promise<void> {
  if (instanceIds.length === 0) return;
  const keys = instanceIds.flatMap((id) => WIDGET_DATA_PREFIXES.map((p) => p + id));
  try {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      await chrome.storage.local.remove(keys);
    } else {
      keys.forEach((k) => localStorage.removeItem(k));
    }
  } catch (err) {
    console.warn("[Nova Tab] Couldn't clean up removed widget data:", err);
  }
}

/** Clean up data for removed widgets — except one still held on the
 *  clipboard, whose data a later paste will copy (copy → delete → paste is a
 *  "move"). That one is released when the clipboard moves on.
 *
 *  Deletion waits a moment: an unmounting Notes widget flushes its pending
 *  (debounced, possibly encrypted) save on the way out, and deleting first
 *  would let that late write recreate the orphan. Ids are re-checked before
 *  deleting in case the widget came back (e.g. another tab re-synced it). */
function releaseWidgetData(removedIds: string[], clipboard: WidgetConfig | null) {
  const ids = removedIds.filter((id) => id !== clipboard?.instanceId);
  if (ids.length === 0) return;
  setTimeout(() => {
    const { widgets, clipboard: current } = useWidgetStore.getState();
    const live = new Set(widgets.map((w) => w.instanceId));
    void deleteWidgetData(ids.filter((id) => !live.has(id) && id !== current?.instanceId));
  }, 3000);
}

interface WidgetStore {
  widgets: WidgetConfig[];
  /** Clipboard for copy-paste (not persisted) */
  clipboard: WidgetConfig | null;
  /** `autoPlace` moves the widget to the first free slot on its page
   *  (use for user-initiated adds; imports/templates keep their layout). */
  addWidget: (widget: WidgetConfig, opts?: { autoPlace?: boolean }) => void;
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
      addWidget: (widget, opts) =>
        set((s) => ({
          widgets: [...s.widgets, opts?.autoPlace ? placeWidget(widget, s.widgets) : widget],
        })),
      removeWidget: (instanceId) => {
        set((s) => ({
          widgets: s.widgets.filter((w) => w.instanceId !== instanceId),
        }));
        releaseWidgetData([instanceId], get().clipboard);
      },
      removeWidgetsByPage: (pageId) => {
        const removed = get()
          .widgets.filter((w) => w.pageId === pageId)
          .map((w) => w.instanceId);
        set((s) => ({
          widgets: s.widgets.filter((w) => w.pageId !== pageId),
        }));
        releaseWidgetData(removed, get().clipboard);
      },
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
        set((s) => {
          const byId = new Map(layouts.map((l) => [l.i, l]));
          let changed = false;
          const widgets = s.widgets.map((w) => {
            const u = byId.get(w.instanceId);
            if (
              !u ||
              (u.x === w.layout.x && u.y === w.layout.y && u.w === w.layout.w && u.h === w.layout.h)
            ) {
              return w;
            }
            changed = true;
            return { ...w, layout: { ...w.layout, x: u.x, y: u.y, w: u.w, h: u.h } };
          });
          // RGL re-emits unchanged layouts on mount/resize — keep identity so
          // nothing re-renders or re-persists.
          return changed ? { widgets } : s;
        }),
      copyWidget: (instanceId) => {
        const { widgets, clipboard: previous } = get();
        const widget = widgets.find((w) => w.instanceId === instanceId);
        if (!widget) return;
        set({ clipboard: structuredClone(widget) });
        // The old clipboard entry may be a widget that was removed after it
        // was copied (kept alive so it could still be pasted). Now that it
        // can't be pasted any more, release its data.
        if (
          previous &&
          previous.instanceId !== instanceId &&
          !widgets.some((w) => w.instanceId === previous.instanceId)
        ) {
          void deleteWidgetData([previous.instanceId]);
        }
      },
      pasteWidget: (pageId) => {
        const { clipboard, widgets } = get();
        if (!clipboard) return;
        const now = Date.now();
        const newId = `${clipboard.displayTypeId}-${now}-${Math.random().toString(36).slice(2, 6)}`;
        const newWidget = placeWidget(
          {
            ...structuredClone(clipboard),
            instanceId: newId,
            pageId,
            createdAt: now,
            updatedAt: now,
          },
          widgets,
        );
        set({ widgets: [...widgets, newWidget] });
        void cloneWidgetData(clipboard.instanceId, newId);
      },
      duplicateWidget: (instanceId) => {
        const { widgets } = get();
        const widget = widgets.find((w) => w.instanceId === instanceId);
        if (!widget) return;
        const now = Date.now();
        const newId = `${widget.displayTypeId}-${now}-${Math.random().toString(36).slice(2, 6)}`;
        // Prefer the slot immediately to the right, then directly below.
        const cols = useLayoutStore.getState().gridConfig.columns;
        const { x, y, w, h } = widget.layout;
        const preferred = x + w + w <= cols ? { x: x + w, y } : { x, y: y + h };
        const newWidget = placeWidget(
          {
            ...structuredClone(widget),
            instanceId: newId,
            createdAt: now,
            updatedAt: now,
          },
          widgets,
          preferred,
        );
        set({ widgets: [...widgets, newWidget] });
        void cloneWidgetData(instanceId, newId);
      },
    }),
    {
      name: "nova-tab-widgets",
      storage: persistLocalStorage,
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
