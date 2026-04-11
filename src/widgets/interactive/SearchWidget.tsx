import { useState, useRef, useCallback } from "react";
import { Search } from "lucide-react";
import type { WidgetConfig } from "@/core/types/widget.js";
import { cn } from "@/lib/cn.js";

type SearchEngine = "google" | "bing" | "duckduckgo";

const ENGINES: Record<SearchEngine, { label: string; url: string; color: string }> = {
  google: { label: "Google", url: "https://www.google.com/search?q=", color: "text-blue-400" },
  bing: { label: "Bing", url: "https://www.bing.com/search?q=", color: "text-cyan-400" },
  duckduckgo: { label: "DuckDuckGo", url: "https://duckduckgo.com/?q=", color: "text-orange-400" },
};

export function SearchWidget({ config }: { config: WidgetConfig }) {
  const defaultEngine = (config.displayOptions.defaultEngine as SearchEngine) ?? "google";
  const [engine, setEngine] = useState<SearchEngine>(defaultEngine);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSearch = useCallback(() => {
    const q = query.trim();
    if (!q) return;
    const url = ENGINES[engine].url + encodeURIComponent(q);
    window.open(url, "_blank", "noopener");
    setQuery("");
  }, [query, engine]);

  const cycleEngine = useCallback(() => {
    const keys = Object.keys(ENGINES) as SearchEngine[];
    const idx = keys.indexOf(engine);
    setEngine(keys[(idx + 1) % keys.length]!);
  }, [engine]);

  const eng = ENGINES[engine];

  return (
    <div className="h-full flex items-center justify-center px-2">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSearch();
        }}
        className="w-full max-w-lg"
      >
        <div className="flex items-center gap-2 bg-surface-800/80 border border-surface-700/50 rounded-2xl px-4 py-3 focus-within:border-accent-500/50 focus-within:ring-1 focus-within:ring-accent-500/20 transition-all">
          {/* Engine toggle */}
          <button
            type="button"
            onClick={cycleEngine}
            className={cn(
              "text-xs font-medium px-2 py-0.5 rounded-md transition-colors cursor-pointer flex-shrink-0",
              "hover:bg-surface-700",
              eng.color,
            )}
            title={`Search with ${eng.label} (click to switch)`}
          >
            {eng.label}
          </button>

          {/* Search input */}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search the web..."
            className="flex-1 bg-transparent text-surface-100 placeholder:text-surface-500 text-sm outline-none min-w-0"
            autoComplete="off"
          />

          {/* Submit */}
          <button
            type="submit"
            className={cn(
              "p-1.5 rounded-lg transition-colors cursor-pointer flex-shrink-0",
              query.trim()
                ? "text-accent-400 hover:bg-accent-500/10"
                : "text-surface-600",
            )}
            aria-label="Search"
          >
            <Search size={16} />
          </button>
        </div>
      </form>
    </div>
  );
}
