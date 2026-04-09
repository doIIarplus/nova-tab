import { Globe, Plus } from "lucide-react";
import type { WidgetConfig } from "@/core/types/widget.js";

interface QuickLink {
  title: string;
  url: string;
  icon?: string;
}

const defaultLinks: QuickLink[] = [
  { title: "Gmail", url: "https://mail.google.com" },
  { title: "Calendar", url: "https://calendar.google.com" },
  { title: "GitHub", url: "https://github.com" },
  { title: "Claude", url: "https://claude.ai" },
];

export function QuickLinksWidget({ config }: { config: WidgetConfig }) {
  const links = (config.displayOptions.links as QuickLink[]) ?? defaultLinks;

  return (
    <div className="h-full flex flex-wrap gap-3 content-start">
      {links.map((link) => (
        <a
          key={link.url}
          href={link.url}
          className="flex flex-col items-center gap-1.5 w-16 group"
          title={link.title}
        >
          <div className="w-10 h-10 rounded-lg bg-surface-800 flex items-center justify-center group-hover:bg-surface-700 transition-colors">
            {link.icon ? (
              <img src={link.icon} alt="" className="w-5 h-5 rounded" />
            ) : (
              <Globe size={18} className="text-surface-400" />
            )}
          </div>
          <span className="text-[10px] text-surface-400 truncate w-full text-center group-hover:text-surface-200 transition-colors">
            {link.title}
          </span>
        </a>
      ))}
    </div>
  );
}
