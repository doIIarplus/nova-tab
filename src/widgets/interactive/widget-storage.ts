/**
 * Shared persistence for interactive widgets (chat, notes, card benefits).
 *
 * Values live in chrome.storage.local under a per-instance key
 * (`widget-chat:<id>`, `widget-notes:<id>`, `widget-benefits:<id>`) and are
 * transparently encrypted when the passkey vault is configured.
 *
 * Stored formats this module must keep reading:
 *   - `{ __encrypted: true, data }`   vault ciphertext
 *   - plain object                    structured state (chat / benefits), no vault
 *   - plain string                    notes HTML, or JSON text written by older
 *                                     builds that stringified state before saving
 *
 * Writes are serialised per key so two saves can never land out of order, and
 * our own writes are fingerprinted so storage.onChanged only reports changes
 * made by *other* tabs.
 */

import { useEffect, useRef } from "react";

export type LoadResult =
  | { status: "ok"; text: string | null; raw: unknown }
  | { status: "locked" }
  | { status: "error"; message: string };

function getArea(): chrome.storage.LocalStorageArea | null {
  if (typeof chrome !== "undefined" && chrome.storage?.local) return chrome.storage.local;
  return null;
}

function isEncrypted(v: unknown): v is { __encrypted: true; data: string } {
  return typeof v === "object" && v !== null && (v as { __encrypted?: unknown }).__encrypted === true;
}

/** Turn a raw stored value into plaintext. Never throws. */
export async function decodeWidgetRaw(raw: unknown): Promise<LoadResult> {
  try {
    if (raw === undefined || raw === null || raw === "") return { status: "ok", text: null, raw };
    if (isEncrypted(raw)) {
      const { decryptValue } = await import("@/core/crypto/vault.js");
      const plaintext = await decryptValue(raw);
      if (plaintext === null) return { status: "locked" };
      return { status: "ok", text: plaintext, raw };
    }
    if (typeof raw === "string") return { status: "ok", text: raw, raw };
    return { status: "ok", text: JSON.stringify(raw), raw };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

/** Read and decode a widget's stored value. Never throws. */
export async function readWidgetValue(key: string): Promise<LoadResult> {
  try {
    const area = getArea();
    if (!area) return { status: "ok", text: localStorage.getItem(key), raw: null };
    const result = await area.get(key);
    return decodeWidgetRaw(result[key]);
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

/** Parse JSON text from storage, tolerating the double-encoded form older builds wrote. */
export function parseStoredJson<T>(text: string | null): T | null {
  if (!text) return null;
  try {
    let value: unknown = JSON.parse(text);
    if (typeof value === "string") value = JSON.parse(value);
    return value as T;
  } catch {
    return null;
  }
}

// ─── Own-write fingerprints ─────────────────────────────

const ownWrites = new Map<string, string[]>();

function fingerprint(stored: unknown): string {
  if (isEncrypted(stored)) return "e:" + stored.data;
  if (typeof stored === "string") return "s:" + stored;
  try {
    return "o:" + JSON.stringify(stored);
  } catch {
    return "o:?";
  }
}

function rememberOwnWrite(key: string, stored: unknown) {
  const list = ownWrites.get(key) ?? [];
  list.push(fingerprint(stored));
  // onChanged doesn't fire when a value is rewritten unchanged, so cap the list.
  while (list.length > 8) list.shift();
  ownWrites.set(key, list);
}

function consumeOwnWrite(key: string, stored: unknown): boolean {
  const list = ownWrites.get(key);
  if (!list?.length) return false;
  const idx = list.indexOf(fingerprint(stored));
  if (idx === -1) return false;
  list.splice(0, idx + 1);
  return true;
}

// ─── Writes ─────────────────────────────────────────────

const writeChains = new Map<string, Promise<void>>();

/**
 * Persist a widget value (string or JSON-serialisable object), encrypting it
 * when the vault is on. Writes to the same key run strictly in call order.
 * Rejects when the write fails (e.g. the vault locked in another tab).
 */
export function writeWidgetValue(key: string, value: string | object): Promise<void> {
  const task = async () => {
    const plaintext = typeof value === "string" ? value : JSON.stringify(value);
    const area = getArea();
    if (!area) {
      localStorage.setItem(key, plaintext);
      return;
    }
    const { encryptValue } = await import("@/core/crypto/vault.js");
    const encrypted = await encryptValue(plaintext);
    // No vault → encryptValue hands the plaintext back. Keep structured state as
    // an object so every other reader (export, vault removal, settings) agrees.
    const stored = typeof encrypted === "string" ? value : encrypted;
    rememberOwnWrite(key, stored);
    await area.set({ [key]: stored });
  };
  const prev = writeChains.get(key) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  writeChains.set(key, next);
  void next.finally(() => {
    if (writeChains.get(key) === next) writeChains.delete(key);
  }).catch(() => undefined);
  return next;
}

/** Human copy for a failed save. */
export function describeSaveError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/vault is locked/i.test(msg)) return "Couldn't save — the vault locked. Reload the tab to unlock it.";
  if (/quota/i.test(msg)) return "Couldn't save — storage is full. Remove large images and retry.";
  return "Couldn't save your changes. Retry in a moment.";
}

// ─── Cross-tab change subscription ──────────────────────

/**
 * Call `onExternalChange` with the new raw value whenever another tab (or
 * another part of the extension) rewrites `key`. Our own writes are ignored.
 */
export function subscribeWidgetKey(key: string, onExternalChange: (raw: unknown) => void): () => void {
  if (typeof chrome === "undefined" || !chrome.storage?.onChanged) return () => {};
  const listener = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
    if (areaName !== "local" || !(key in changes)) return;
    const newValue = changes[key]!.newValue;
    if (newValue === undefined) return; // removed — the widget is going away
    if (consumeOwnWrite(key, newValue)) return;
    onExternalChange(newValue);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

/**
 * Run `flush` when the page is hidden or being unloaded, so a debounced save
 * isn't lost when the user switches or closes the tab.
 */
export function useFlushOnHide(flush: () => void) {
  const ref = useRef(flush);
  ref.current = flush;
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") ref.current();
    };
    const onPageHide = () => ref.current();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, []);
}
