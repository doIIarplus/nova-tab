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
  const bytesUsed = await chrome.storage.local.getBytesInUse(null);
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all);

  // Estimate per-prefix usage
  const prefixMap = new Map<string, { bytes: number; count: number }>();
  for (const key of keys) {
    const prefix = key.includes(":") ? key.split(":")[0]! + ":" : "(other)";
    const entry = prefixMap.get(prefix) ?? { bytes: 0, count: 0 };
    // Estimate size as JSON string length (rough but cheap)
    const size = JSON.stringify(all[key]).length * 2; // ~2 bytes per char in V8
    entry.bytes += size;
    entry.count += 1;
    prefixMap.set(prefix, entry);
  }

  const breakdown = Array.from(prefixMap.entries())
    .map(([prefix, { bytes, count }]) => ({ prefix, bytes, count }))
    .sort((a, b) => b.bytes - a.bytes);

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
