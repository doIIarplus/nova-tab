import { useState } from "react";
import { Clock, ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn.js";

export interface TimeRange {
  preset: string;
  customStart?: string;
  customEnd?: string;
}

const presets = [
  { id: "all", label: "All time" },
  { id: "1h", label: "Last 1h" },
  { id: "6h", label: "Last 6h" },
  { id: "24h", label: "Last 24h" },
  { id: "7d", label: "Last 7d" },
  { id: "30d", label: "Last 30d" },
  { id: "90d", label: "Last 90d" },
  { id: "custom", label: "Custom" },
];

interface TimeRangePickerProps {
  value: TimeRange;
  onChange: (range: TimeRange) => void;
}

export function TimeRangePicker({ value, onChange }: TimeRangePickerProps) {
  const [open, setOpen] = useState(false);
  const activePreset = presets.find((p) => p.id === value.preset) ?? presets[0]!;

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-surface-300 hover:text-surface-100 bg-surface-800 hover:bg-surface-750 border border-surface-700/50 rounded-lg transition-colors cursor-pointer"
      >
        <Clock size={12} />
        {activePreset.label}
        <ChevronDown size={10} />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute top-full right-0 mt-1 z-20 bg-surface-850 border border-surface-700/50 rounded-xl shadow-2xl p-2 min-w-[200px]">
            <div className="grid grid-cols-2 gap-0.5 mb-1">
              {presets.filter((p) => p.id !== "custom").map((p) => (
                <button
                  key={p.id}
                  onClick={() => { onChange({ preset: p.id }); setOpen(false); }}
                  className={cn(
                    "px-2.5 py-1.5 text-xs rounded-lg transition-colors cursor-pointer text-left",
                    value.preset === p.id
                      ? "bg-accent-500/20 text-accent-300"
                      : "text-surface-400 hover:bg-surface-800 hover:text-surface-200",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="border-t border-surface-800/50 pt-2 mt-1">
              <p className="text-[9px] uppercase tracking-wider text-surface-500 px-1 mb-1.5">Custom Range</p>
              <div className="flex flex-col gap-1.5">
                <input
                  type="datetime-local"
                  value={value.customStart ?? ""}
                  onChange={(e) => onChange({ preset: "custom", customStart: e.target.value, customEnd: value.customEnd })}
                  className="w-full bg-surface-800 border border-surface-700/50 rounded-md px-2 py-1 text-[11px] text-surface-300 focus:outline-none focus:ring-1 focus:ring-accent-500/50"
                />
                <input
                  type="datetime-local"
                  value={value.customEnd ?? ""}
                  onChange={(e) => onChange({ preset: "custom", customStart: value.customStart, customEnd: e.target.value })}
                  className="w-full bg-surface-800 border border-surface-700/50 rounded-md px-2 py-1 text-[11px] text-surface-300 focus:outline-none focus:ring-1 focus:ring-accent-500/50"
                />
                <button
                  onClick={() => setOpen(false)}
                  className="px-2 py-1 text-xs bg-accent-500/20 text-accent-300 hover:bg-accent-500/30 rounded-lg transition-colors cursor-pointer"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** Convert a TimeRange to a { start, end } Date pair (or null for "all") */
export function resolveTimeRange(range: TimeRange): { start: Date; end: Date } | null {
  if (range.preset === "all") return null;
  if (range.preset === "custom") {
    if (!range.customStart || !range.customEnd) return null;
    return { start: new Date(range.customStart), end: new Date(range.customEnd) };
  }
  const now = new Date();
  const ms: Record<string, number> = {
    "1h": 3600_000,
    "6h": 21600_000,
    "24h": 86400_000,
    "7d": 604800_000,
    "30d": 2592000_000,
    "90d": 7776000_000,
  };
  const delta = ms[range.preset];
  if (!delta) return null;
  return { start: new Date(now.getTime() - delta), end: now };
}
