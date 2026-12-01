import { useState, useRef, useCallback, useEffect } from "react";
import { Search } from "lucide-react";
import type { WidgetConfig } from "@/core/types/widget.js";
import { cn } from "@/lib/cn.js";

type SearchEngine = "google" | "bing" | "duckduckgo";

const ENGINES: Record<SearchEngine, { label: string; url: string }> = {
  google: { label: "Google", url: "https://www.google.com/search?q=" },
  bing: { label: "Bing", url: "https://www.bing.com/search?q=" },
  duckduckgo: { label: "DuckDuckGo", url: "https://duckduckgo.com/?q=" },
};

function isEngine(v: unknown): v is SearchEngine {
  return typeof v === "string" && v in ENGINES;
}

/** A typed http(s) URL goes straight to the page instead of a search. */
function directUrl(q: string): string | null {
  if (!/^https?:\/\/\S+$/i.test(q)) return null;
  try {
    return new URL(q).href;
  } catch {
    return null;
  }
}

export function SearchWidget({ config }: { config: WidgetConfig }) {
  const defaultEngine: SearchEngine = isEngine(config.displayOptions.defaultEngine)
    ? config.displayOptions.defaultEngine
    : "google";
  const [engine, setEngine] = useState<SearchEngine>(defaultEngine);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // Changing the default engine in settings should take effect right away.
  useEffect(() => setEngine(defaultEngine), [defaultEngine]);

  const handleSearch = useCallback(
    (newTab: boolean) => {
      const q = query.trim();
      if (!q) return;
      const url = directUrl(q) ?? ENGINES[engine].url + encodeURIComponent(q);
      if (newTab) {
        window.open(url, "_blank", "noopener,noreferrer");
        setQuery("");
      } else {
        // Like Chrome's own new tab page: search replaces this tab.
        window.location.assign(url);
      }
    },
    [query, engine],
  );

  const cycleEngine = useCallback(() => {
    const keys = Object.keys(ENGINES) as SearchEngine[];
    const idx = keys.indexOf(engine);
    setEngine(keys[(idx + 1) % keys.length]!);
  }, [engine]);

  const eng = ENGINES[engine];

  return (
    <div className="h-full flex items-center justify-center px-2">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          handleSearch(false);
        }}
        className="w-full max-w-lg"
      >
        <div className="flex items-center gap-2 bg-surface-800/80 border border-surface-700/50 rounded-xl pl-2 pr-1.5 py-1.5 focus-within:border-accent-500/60 focus-within:ring-2 focus-within:ring-accent-500/20 transition-colors">
          {/* Engine toggle */}
          <button
            type="button"
            onClick={cycleEngine}
            className="text-xs font-medium text-surface-200 h-7 px-2 rounded-md transition-colors cursor-pointer shrink-0 hover:bg-surface-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
            title={`Searching with ${eng.label} — click to switch`}
            aria-label={`Search engine: ${eng.label}. Click to switch.`}
          >
            {eng.label}
          </button>

          {/* Search input */}
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.preventDefault();
                setQuery("");
              } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey || e.shiftKey)) {
                // Modifier + Enter keeps this page and opens results in a new tab.
                e.preventDefault();
                handleSearch(true);
              }
            }}
            placeholder={`Search ${eng.label} or type a URL`}
            aria-label={`Search ${eng.label}`}
            className="flex-1 bg-transparent text-surface-100 placeholder:text-surface-500 text-sm outline-none min-w-0 [&::-webkit-search-cancel-button]:hidden"
            autoComplete="off"
            spellCheck={false}
          />

          {/* Submit */}
          <button
            type="submit"
            disabled={!query.trim()}
            className={cn(
              "p-2 rounded-lg transition-colors cursor-pointer shrink-0 disabled:cursor-default",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
              query.trim() ? "text-accent-400 hover:bg-accent-500/10" : "text-surface-500",
            )}
            aria-label="Search"
            title="Search (Ctrl+Enter for a new tab)"
          >
            <Search size={16} />
          </button>
        </div>
      </form>
    </div>
  );
}
