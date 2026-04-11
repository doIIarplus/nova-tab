/**
 * Cryptographic utilities for page lock feature.
 * Uses Web Crypto API (available in Chrome extension secure contexts).
 */

/** SHA-256 hash a string, return hex digest. */
export async function sha256(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Generate `count` random alphanumeric recovery codes of given length. */
export function generateRecoveryCodes(count = 8, length = 8): string[] {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous chars (0/O, 1/I)
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = crypto.getRandomValues(new Uint8Array(length));
    codes.push(Array.from(bytes, (b) => chars[b % chars.length]).join(""));
  }
  return codes;
}

/** Hash all recovery codes for storage. */
export async function hashRecoveryCodes(codes: string[]): Promise<string[]> {
  return Promise.all(codes.map((c) => sha256(c.toUpperCase())));
}
