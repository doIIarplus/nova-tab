/**
 * Keeps persisted Zustand stores in step across open new-tab pages.
 *
 * Every NTP holds its own in-memory copy of each store and persists the whole
 * slice on change. Without this, a tab opened before you added a widget
 * elsewhere would write its stale widget list back the next time you dragged
 * something — silently deleting the new widget. Here we listen for storage
 * changes made by other tabs and fold them into the local store.
 */
import { rememberStoredValue, stableStringify } from "./persist-storage.js";
import { useWidgetStore } from "./widget-store.js";
import { useConnectorStore } from "./connector-store.js";
import { usePageStore } from "./page-store.js";
import { useThemeStore } from "./theme-store.js";
import { useLayoutStore } from "./layout-store.js";
import { useManualDatasetStore } from "./manual-dataset-store.js";
import { useDerivedDatasetStore } from "./derived-dataset-store.js";

interface SyncableStore {
  getState: () => object;
  setState: (partial: Record<string, unknown>) => unknown;
  persist: {
    getOptions: () => { name?: string; version?: number };
    hasHydrated: () => boolean;
  };
}

interface SyncTarget {
  store: SyncableStore;
  area: "local" | "sync";
  /** Persisted fields to mirror. Omit to mirror every persisted field. */
  fields?: string[];
  /** Adjust the incoming slice before applying (e.g. keep per-tab state). */
  adapt?: (incoming: Record<string, unknown>) => Record<string, unknown>;
}

function pick(obj: object, keys: string[]): Record<string, unknown> {
  const src = obj as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    if (typeof src[k] !== "function") out[k] = src[k];
  }
  return out;
}

const targets: SyncTarget[] = [
  { store: useWidgetStore as unknown as SyncableStore, area: "local", fields: ["widgets"] },
  { store: useConnectorStore as unknown as SyncableStore, area: "local", fields: ["instances"] },
  { store: useManualDatasetStore as unknown as SyncableStore, area: "local", fields: ["datasets"] },
  { store: useDerivedDatasetStore as unknown as SyncableStore, area: "sync", fields: ["datasets"] },
  { store: useLayoutStore as unknown as SyncableStore, area: "sync", fields: ["gridConfig"] },
  { store: useThemeStore as unknown as SyncableStore, area: "sync" },
  {
    store: usePageStore as unknown as SyncableStore,
    area: "sync",
    // The page list is shared; which page is showing is per-tab.
    fields: ["pages"],
    adapt: (incoming) => {
      const pages = incoming.pages as { id: string; lockType?: string }[];
      const { currentPageId } = usePageStore.getState();
      if (pages.some((p) => p.id === currentPageId)) return incoming;
      const fallback = pages.find((p) => !p.lockType) ?? pages[0];
      return { ...incoming, currentPageId: fallback?.id ?? "home" };
    },
  },
];

let started = false;

export function enableCrossTabSync(): void {
  if (started) return;
  if (typeof chrome === "undefined" || !chrome.storage?.onChanged) return;
  started = true;

  chrome.storage.onChanged.addListener((changes, areaName) => {
    for (const target of targets) {
      if (target.area !== areaName) continue;
      const { name, version } = target.store.persist.getOptions();
      if (!name || !(name in changes)) continue;

      const newValue = changes[name]!.newValue as
        | { state?: Record<string, unknown>; version?: number }
        | undefined;
      // Storage now holds this payload — writing it back would be a no-op.
      rememberStoredValue(name, newValue);
      if (!newValue?.state || typeof newValue.state !== "object") continue;
      // A tab running different code (mid-update) — don't mix shapes.
      if ((newValue.version ?? 0) !== (version ?? 0)) continue;
      // Hydration will read the fresh value itself.
      if (!target.store.persist.hasHydrated()) continue;

      const keys = target.fields ?? Object.keys(newValue.state);
      const incoming = pick(newValue.state, keys);
      const current = pick(target.store.getState(), keys);
      if (stableStringify(incoming) === stableStringify(current)) continue;

      target.store.setState(target.adapt ? target.adapt(incoming) : incoming);
    }
  });
}
