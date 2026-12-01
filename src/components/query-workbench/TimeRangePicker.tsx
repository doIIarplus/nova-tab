import { useState } from "react";
import { Clock, ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { FilterCondition } from "@/core/types/transform.js";
import { useEscapeLayer } from "./escape-layer.js";

export interface TimeRange {
  preset: string;
  customStart?: string;
  customEnd?: string;
}

const presets = [
  { id: "all", label: "All time" },
  { id: "1h", label: "Last hour" },
  { id: "6h", label: "Last 6 hours" },
  { id: "24h", label: "Last 24 hours" },
  { id: "7d", label: "Last 7 days" },
  { id: "30d", label: "Last 30 days" },
  { id: "90d", label: "Last 90 days" },
  { id: "custom", label: "Custom" },
];

/** Relative presets map onto date macros so a query saved as a widget or
 *  dataset keeps a rolling window instead of freezing the dates it was
 *  saved with. The pipeline engine resolves macros at run time. */
const PRESET_MACROS: Record<string, string> = {
  "1h": "{{now-1h}}",
  "6h": "{{now-6h}}",
  "24h": "{{now-24h}}",
  "7d": "{{now-7d}}",
  "30d": "{{now-30d}}",
  "90d": "{{now-90d}}",
};

interface TimeRangePickerProps {
  value: TimeRange;
  onChange: (range: TimeRange) => void;
  /** Datetime field the range filters on; null when the sources have none. */
  dateField?: string | null;
  /** Set in SQL mode, where the range isn't applied. */
  disabledReason?: string;
}

const INPUT_CLS =
  "w-full bg-surface-800 border border-surface-700 rounded-md px-2 h-8 text-xs text-surface-100 tabular-nums " +
  "focus:outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30";

export function TimeRangePicker({ value, onChange, dateField, disabledReason }: TimeRangePickerProps) {
  const [open, setOpen] = useState(false);
  const activePreset = presets.find((p) => p.id === value.preset) ?? presets[0]!;
  useEscapeLayer(open, () => setOpen(false));

  const label =
    value.preset === "custom" && (value.customStart || value.customEnd)
      ? formatCustomLabel(value)
      : activePreset.label;
  // A range is selected but nothing to filter on — flag it so the user knows
  // the results aren't actually time-bounded.
  const inactive = !disabledReason && value.preset !== "all" && dateField === null;

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        disabled={!!disabledReason}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={
          disabledReason ??
          (dateField ? `Filters on ${dateField}` : dateField === null ? "No date field in the selected sources" : undefined)
        }
        className={cn(
          "flex items-center gap-1.5 px-2.5 h-8 text-xs text-surface-300 hover:text-surface-100 bg-surface-800 hover:bg-surface-700 border border-surface-700/50 rounded-lg transition-colors cursor-pointer",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
          "disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-surface-800",
          inactive && "text-warning-default hover:text-warning-strong",
        )}
      >
        <Clock size={14} />
        <span className="tabular-nums">{label}</span>
        <ChevronDown size={14} className="text-surface-400" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div
            role="dialog"
            aria-label="Time range"
            className="absolute top-full right-0 mt-1 z-20 bg-surface-850 border border-surface-700/50 rounded-lg shadow-md shadow-black/30 p-2 w-[248px]"
          >
            <div className="grid grid-cols-2 gap-0.5 mb-1">
              {presets.filter((p) => p.id !== "custom").map((p) => (
                <button
                  key={p.id}
                  onClick={() => { onChange({ preset: p.id }); setOpen(false); }}
                  aria-pressed={value.preset === p.id}
                  className={cn(
                    "px-2.5 h-8 text-xs rounded-lg transition-colors cursor-pointer text-left",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                    value.preset === p.id
                      ? "bg-accent-500/20 text-accent-400 font-medium"
                      : "text-surface-300 hover:bg-surface-800 hover:text-surface-100",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="border-t border-surface-800/50 pt-2 mt-1">
              <p className="text-xs font-medium text-surface-300 px-1 mb-1.5">Custom range</p>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs text-surface-400 px-1">
                  From
                  <input
                    type="datetime-local"
                    value={value.customStart ?? ""}
                    onChange={(e) => onChange({ preset: "custom", customStart: e.target.value || undefined, customEnd: value.customEnd })}
                    className={cn(INPUT_CLS, "mt-0.5")}
                  />
                </label>
                <label className="text-xs text-surface-400 px-1">
                  To <span className="text-surface-500">(blank = now)</span>
                  <input
                    type="datetime-local"
                    value={value.customEnd ?? ""}
                    onChange={(e) => onChange({ preset: "custom", customStart: value.customStart, customEnd: e.target.value || undefined })}
                    className={cn(INPUT_CLS, "mt-0.5")}
                  />
                </label>
                <button
                  onClick={() => setOpen(false)}
                  className="h-8 px-2 text-xs font-medium bg-accent-500/20 text-accent-400 hover:bg-accent-500/30 rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
                >
                  Done
                </button>
              </div>
            </div>
            <p className="text-xs text-surface-500 px-1 pt-2">
              {dateField
                ? <>Filters on <span className="font-mono text-surface-300">{dateField}</span></>
                : dateField === null
                  ? "The selected sources have no date field, so this has no effect."
                  : "Applies to the first date field in your sources."}
            </p>
          </div>
        </>
      )}
    </div>
  );
}

function formatCustomLabel(range: TimeRange): string {
  const fmt = (s?: string) =>
    s ? new Date(s).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";
  if (range.customStart && range.customEnd) return `${fmt(range.customStart)} – ${fmt(range.customEnd)}`;
  if (range.customStart) return `Since ${fmt(range.customStart)}`;
  return `Until ${fmt(range.customEnd)}`;
}

/** Convert a TimeRange to a { start, end } Date pair (or null for "all") */
export function resolveTimeRange(range: TimeRange): { start: Date; end: Date } | null {
  if (range.preset === "all") return null;
  if (range.preset === "custom") {
    if (!range.customStart && !range.customEnd) return null;
    return {
      start: range.customStart ? new Date(range.customStart) : new Date(0),
      end: range.customEnd ? new Date(range.customEnd) : new Date(),
    };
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

/** Filter conditions for a time range on `dateField`. Relative presets use
 *  date macros so saved widgets/datasets keep rolling forward. */
export function timeRangeToConditions(range: TimeRange, dateField: string): FilterCondition[] {
  if (range.preset === "all") return [];
  if (range.preset === "custom") {
    const conds: FilterCondition[] = [];
    if (range.customStart) {
      const d = new Date(range.customStart);
      if (!isNaN(d.getTime())) conds.push({ field: dateField, operator: "gte", value: d.toISOString() });
    }
    if (range.customEnd) {
      const d = new Date(range.customEnd);
      if (!isNaN(d.getTime())) conds.push({ field: dateField, operator: "lte", value: d.toISOString() });
    } else if (conds.length > 0) {
      conds.push({ field: dateField, operator: "lte", value: "{{now}}" });
    }
    return conds;
  }
  const start = PRESET_MACROS[range.preset];
  if (!start) return [];
  return [
    { field: dateField, operator: "gte", value: start },
    { field: dateField, operator: "lte", value: "{{now}}" },
  ];
}
