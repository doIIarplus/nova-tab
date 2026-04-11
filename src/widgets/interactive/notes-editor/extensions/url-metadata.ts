/**
 * Fetch URL metadata (title + favicon) for smart chips.
 * Uses the service worker bridge for cross-origin fetching.
 */

import { sendMessage } from "@/core/messaging/bridge.js";
import type { ChipType } from "./smart-chip.js";

export interface UrlMetadata {
  title: string;
  favicon: string | null;
  chipType: ChipType;
}

/** Detect the chip type from a URL pattern */
export function detectChipType(url: string): ChipType {
  try {
    const u = new URL(url);
    const host = u.hostname;

    if (host.includes("docs.google.com")) {
      if (u.pathname.includes("/document")) return "gdocs";
      if (u.pathname.includes("/spreadsheets")) return "gsheets";
      if (u.pathname.includes("/presentation")) return "gslides";
    }
    if (host.includes("google.com/maps") || host.includes("maps.google")) return "maps";
    if (host.includes("youtube.com") || host.includes("youtu.be")) return "youtube";
    if (host.includes("github.com")) return "github";
  } catch { /* invalid URL */ }
  return "link";
}

/** Check if a string looks like a URL */
export function isUrl(text: string): boolean {
  const trimmed = text.trim();
  if (/\s/.test(trimmed)) return false;
  try {
    const url = new URL(trimmed);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** Fetch metadata for a URL. Falls back to domain name + Google favicon API. */
export async function fetchUrlMetadata(url: string): Promise<UrlMetadata> {
  const chipType = detectChipType(url);
  const fallbackTitle = getFallbackTitle(url, chipType);
  const fallbackFavicon = `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=32`;

  try {
    const response = await sendMessage({
      type: "FETCH_URL_METADATA",
      payload: { url },
    });

    if (response.ok && response.data) {
      const data = response.data as { title?: string; favicon?: string };
      return {
        title: data.title || fallbackTitle,
        favicon: data.favicon || fallbackFavicon,
        chipType,
      };
    }
  } catch { /* service worker unavailable */ }

  return { title: fallbackTitle, favicon: fallbackFavicon, chipType };
}

function getFallbackTitle(url: string, chipType: ChipType): string {
  try {
    const u = new URL(url);
    switch (chipType) {
      case "gdocs": return "Google Doc";
      case "gsheets": return "Google Sheet";
      case "gslides": return "Google Slides";
      case "maps": return "Google Maps";
      case "youtube": return "YouTube";
      case "github": {
        // Extract repo name: github.com/owner/repo
        const parts = u.pathname.split("/").filter(Boolean);
        if (parts.length >= 2) return `${parts[0]}/${parts[1]}`;
        return "GitHub";
      }
      default: return u.hostname.replace(/^www\./, "");
    }
  } catch {
    return url;
  }
}
