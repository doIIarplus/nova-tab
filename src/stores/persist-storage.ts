/**
 * Persist-storage wrappers shared by the Zustand stores.
 *
 * Wraps the raw chrome.storage adapters with:
 *  - **Write dedupe** — skips `set` calls whose payload already matches what
 *    is in storage. Zustand persists the whole slice on every `setState`, and
 *    most of those (hydration write-back, RGL re-emitting an unchanged layout,
 *    cross-tab echoes) are no-ops that would otherwise burn sync quota.
 *  - **Debounce (sync area only)** — chrome.storage.sync allows ~120 writes per
 *    minute. Dragging a slider (text scale, background opacity) or reordering
 *    page tabs used to blow through that and silently drop the final value.
 *    Pending writes are flushed when the tab is hidden or closed.
 *  - **Error reporting** — failed writes surface a toast instead of an
 *    unhandled promise rejection.
 */
import { syncStorage, localStorage_ } from "@/core/storage/chrome-storage.js";
import { useToastStore } from "@/stores/toast-store.js";

type Adapter = typeof syncStorage;
type StoredValue = Parameters<Adapter["setItem"]>[1];

/** JSON with sorted object keys — chrome.storage hands values back with keys
 *  re-ordered, so plain JSON.stringify would report spurious differences. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const obj = v as Record<string, unknown>;
      const sorted: Record<string, unknown> = {};
      for (const k of Object.keys(obj).sort()) sorted[k] = obj[k];
      return sorted;
    }
    return v;
  });
}

/** Stable JSON of the value we believe is currently in storage, per key. */
const knownStored = new Map<string, string>();

/** Record a value observed in storage (e.g. from chrome.storage.onChanged),
 *  so writing the same payload back is skipped. */
export function rememberStoredValue(name: string, value: unknown): void {
  if (value == null) knownStored.delete(name);
  else knownStored.set(name, stableStringify(value));
}

/** Whether storage held a value for `name` when last read/written — lets the
 *  app tell a brand-new install from a store that was deliberately emptied. */
export function hasStoredValue(name: string): boolean {
  return knownStored.has(name);
}

interface PendingWrite {
  timer: ReturnType<typeof setTimeout>;
  run: () => Promise<void>;
  /** Settles the caller's promise when a newer write supersedes this one —
   *  Zustand awaits setItem during migrations, so it must never hang. */
  cancel: () => void;
}
const pending = new Map<string, PendingWrite>();

function cancelPending(name: string) {
  const prev = pending.get(name);
  if (!prev) return;
  clearTimeout(prev.timer);
  pending.delete(name);
  prev.cancel();
}

let lastErrorToastAt = 0;
function reportWriteError(name: string, err: unknown) {
  console.warn(`[Nova Tab] Couldn't save "${name}":`, err);
  const now = Date.now();
  if (now - lastErrorToastAt < 10_000) return;
  lastErrorToastAt = now;
  const msg = err instanceof Error ? err.message : String(err);
  const hint = /PER_ITEM/i.test(msg)
    ? "that setting is too large to sync (8 KB limit)"
    : /WRITE_OPERATIONS/i.test(msg)
      ? "too many changes in a short time — wait a minute and try again"
      : /QUOTA/i.test(msg)
        ? "browser storage is full — free up space in Settings → Security"
        : "check that the extension still has storage access";
  useToastStore.getState().addToast(`Couldn't save your changes — ${hint}`, "error");
}

async function write(adapter: Adapter, name: string, value: StoredValue, json: string) {
  knownStored.set(name, json);
  try {
    await adapter.setItem(name, value);
  } catch (err) {
    if (knownStored.get(name) === json) knownStored.delete(name);
    reportWriteError(name, err);
  }
}

function flushAll() {
  for (const [name, p] of pending) {
    clearTimeout(p.timer);
    pending.delete(name);
    void p.run();
  }
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  window.addEventListener("pagehide", flushAll);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushAll();
  });
}

function wrap(adapter: Adapter, debounceMs: number): Adapter {
  return {
    getItem: async (name) => {
      const value = await adapter.getItem(name);
      rememberStoredValue(name, value);
      return value;
    },
    setItem: (name, value) => {
      const json = stableStringify(value);
      cancelPending(name);
      if (knownStored.get(name) === json) return Promise.resolve();
      if (debounceMs <= 0) return write(adapter, name, value, json);
      return new Promise<void>((resolve) => {
        const run = () => write(adapter, name, value, json).finally(resolve);
        const timer = setTimeout(() => {
          pending.delete(name);
          void run();
        }, debounceMs);
        pending.set(name, { timer, run, cancel: resolve });
      });
    },
    removeItem: async (name) => {
      cancelPending(name);
      knownStored.delete(name);
      await adapter.removeItem(name);
    },
  };
}

/** chrome.storage.sync — deduped + debounced (write-rate quota). */
export const persistSyncStorage = wrap(syncStorage, 400);
/** chrome.storage.local — deduped, written immediately. */
export const persistLocalStorage = wrap(localStorage_, 0);
