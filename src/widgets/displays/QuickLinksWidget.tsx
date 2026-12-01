import { useState } from "react";
import { Globe } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetConfig } from "@/core/types/widget.js";

export interface QuickLink {
  title: string;
  url: string;
  icon?: string;
}

const defaultLinks: QuickLink[] = [
  { title: "Gmail", url: "https://mail.google.com" },
  { title: "Reddit", url: "https://reddit.com" },
  { title: "YouTube", url: "https://youtube.com" },
  { title: "Amazon", url: "https://amazon.com" },
  { title: "r/manga", url: "https://reddit.com/r/manga" },
  { title: "X", url: "https://x.com" },
  { title: "Maps", url: "https://maps.google.com" },
  { title: "Claude", url: "https://claude.ai" },
];

/**
 * Normalize a user-entered URL. "github.com" (no scheme) used to become a
 * relative link inside the extension (chrome-extension://…/github.com) and
 * lost its favicon. Script URLs are refused outright.
 */
export function normalizeLinkUrl(raw: string): string | null {
  const url = (raw ?? "").trim();
  if (!url) return null;
  if (/^(javascript|data|vbscript):/i.test(url)) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return url; // has a scheme (https:, chrome:, mailto:…)
  if (url.startsWith("//")) return `https:${url}`;
  return `https://${url}`;
}

function getFavicon(url: string | null): string {
  if (!url) return "";
  try {
    const { protocol, hostname } = new URL(url);
    if (!/^https?:$/.test(protocol) || !hostname) return "";
    return `https://www.google.com/s2/favicons?domain=${hostname}&sz=64`;
  } catch {
    return "";
  }
}

function LinkIcon({ src, size }: { src: string; size: number }) {
  // React state instead of poking at sibling DOM nodes on error.
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <Globe size={20} className="text-surface-400" aria-hidden />;
  }
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      className="rounded-md"
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

export function QuickLinksWidget({ config }: { config: WidgetConfig }) {
  const links = (config.displayOptions.links as QuickLink[]) ?? [];
  const display = links.length > 0 ? links : defaultLinks;
  const columns = Math.max(1, Math.min(12, Number(config.displayOptions.columns ?? 4) || 4));
  const showLabels = (config.displayOptions.showLabels as boolean) ?? true;
  const iconSize = (config.displayOptions.iconSize as string) ?? "large";

  const squircleSize = iconSize === "small" ? "w-10 h-10" : iconSize === "medium" ? "w-12 h-12" : "w-14 h-14";
  const imgSize = iconSize === "small" ? 18 : iconSize === "medium" ? 22 : 26;

  return (
    <div
      className="h-full grid place-content-center-safe gap-y-3 gap-x-2 overflow-auto"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {display.map((link, i) => {
        const href = normalizeLinkUrl(link.url);
        const favicon = link.icon || getFavicon(href);
        const label = link.title || href || "Link";
        return (
          <a
            key={`${link.url}-${i}`}
            href={href ?? undefined}
            aria-label={label}
            title={href && href !== label ? `${label} — ${href}` : label}
            className={cn(
              "flex flex-col items-center gap-1.5 group outline-none min-w-0",
              !href && "pointer-events-none opacity-50",
            )}
          >
            <div
              className={cn(
                squircleSize,
                "rounded-2xl bg-surface-800/80 flex items-center justify-center shrink-0",
                "group-hover:bg-surface-700 group-focus-visible:ring-2 group-focus-visible:ring-accent-500/40",
                "transition-[background-color,transform] duration-150 ease-out group-hover:scale-105 group-active:scale-95",
              )}
            >
              <LinkIcon key={favicon} src={favicon} size={imgSize} />
            </div>
            {showLabels && (
              <span className="text-xs text-surface-300 truncate w-full text-center group-hover:text-surface-100 transition-colors duration-150 leading-tight">
                {link.title}
              </span>
            )}
          </a>
        );
      })}
    </div>
  );
}
