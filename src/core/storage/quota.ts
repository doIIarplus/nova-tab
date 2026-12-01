/**
 * Storage quota monitoring for chrome.storage.local.
 * Provides usage stats and warnings when approaching limits.
 */

export interface StorageUsage {
  bytesUsed: number;
  /** Formatted human-readable size (e.g. "2.4 MB") */
  formatted: string;
  /** Percentage of estimated safe limit used (chrome.storage.local has ~10 GB with unlimitedStorage) */
  percentUsed: number;
  /** Number of keys in storage */
  keyCount: number;
  /** Breakdown by prefix */
  breakdown: { prefix: string; bytes: number; count: number }[];
}

// With the "unlimitedStorage" permission, the limit is effectively the disk.
// We use 512 MB as a "soft warning" threshold — if you're using this much, something is probably wrong.
const SOFT_LIMIT_BYTES = 512 * 1024 * 1024;

export async function getStorageUsage(): Promise<StorageUsage> {
  const area = chrome.storage.local;
  const bytesUsed = await area.getBytesInUse(null);

  // Prefer listing keys and asking Chrome for exact per-prefix byte counts.
  // The old approach loaded *every* value (cached datasets, Apple Health
  // caches — easily tens of MB) and JSON-stringified it just to estimate.
  const getKeys = (area as unknown as { getKeys?: () => Promise<string[]> }).getKeys;
  let keys: string[];
  let all: Record<string, unknown> | null = null;
  if (typeof getKeys === "function") {
    keys = await getKeys.call(area);
  } else {
    const everything = await chrome.storage.local.get(null);
    all = everything as Record<string, unknown>;
    keys = Object.keys(all);
  }

  const prefixKeys = new Map<string, string[]>();
  for (const key of keys) {
    const prefix = key.includes(":") ? key.split(":")[0]! + ":" : "(other)";
    const list = prefixKeys.get(prefix) ?? [];
    list.push(key);
    prefixKeys.set(prefix, list);
  }

  const breakdown = await Promise.all(
    Array.from(prefixKeys.entries()).map(async ([prefix, list]) => {
      let bytes: number;
      try {
        bytes = await area.getBytesInUse(list);
      } catch {
        // Rough fallback: JSON length (UTF-16 ≈ 2 bytes/char)
        bytes = all ? list.reduce((n, k) => n + JSON.stringify(all![k] ?? null).length * 2, 0) : 0;
      }
      return { prefix, bytes, count: list.length };
    }),
  );
  breakdown.sort((a, b) => b.bytes - a.bytes);

  return {
    bytesUsed,
    formatted: formatBytes(bytesUsed),
    percentUsed: (bytesUsed / SOFT_LIMIT_BYTES) * 100,
    keyCount: keys.length,
    breakdown,
  };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
