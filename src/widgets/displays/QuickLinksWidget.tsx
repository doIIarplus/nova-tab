import { Globe } from "lucide-react";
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

function getFavicon(url: string): string {
  try {
    const hostname = new URL(url).hostname;
    return `https://www.google.com/s2/favicons?domain=${hostname}&sz=64`;
  } catch {
    return "";
  }
}

export function QuickLinksWidget({ config }: { config: WidgetConfig }) {
  const links = (config.displayOptions.links as QuickLink[]) ?? [];
  const display = links.length > 0 ? links : defaultLinks;
  const columns = (config.displayOptions.columns as number) ?? 4;
  const showLabels = (config.displayOptions.showLabels as boolean) ?? true;
  const iconSize = (config.displayOptions.iconSize as string) ?? "large";

  const squircleSize = iconSize === "small" ? "w-10 h-10" : iconSize === "medium" ? "w-12 h-12" : "w-14 h-14";
  const imgSize = iconSize === "small" ? 18 : iconSize === "medium" ? 22 : 26;

  return (
    <div
      className="h-full grid place-content-center gap-y-3 gap-x-2"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {display.map((link, i) => {
        const favicon = link.icon || getFavicon(link.url);
        return (
          <a
            key={`${link.url}-${i}`}
            href={link.url}
            className="flex flex-col items-center gap-1.5 group outline-none"
            title={link.title}
          >
            <div
              className={`${squircleSize} rounded-2xl bg-surface-800/80 flex items-center justify-center group-hover:bg-surface-700 group-focus-visible:ring-2 group-focus-visible:ring-accent-500/50 transition-all duration-150 group-hover:scale-105 group-active:scale-95`}
            >
              {favicon ? (
                <img
                  src={favicon}
                  alt=""
                  width={imgSize}
                  height={imgSize}
                  className="rounded"
                  loading="lazy"
                  onError={(e) => {
                    // Fall back to globe icon on error
                    (e.target as HTMLImageElement).style.display = "none";
                    (e.target as HTMLImageElement).nextElementSibling?.classList.remove("hidden");
                  }}
                />
              ) : null}
              <Globe
                size={imgSize}
                className={favicon ? "hidden text-surface-400" : "text-surface-400"}
              />
            </div>
            {showLabels && (
              <span className="text-[11px] text-surface-400 truncate w-full text-center group-hover:text-surface-200 transition-colors leading-tight">
                {link.title}
              </span>
            )}
          </a>
        );
      })}
    </div>
  );
}
