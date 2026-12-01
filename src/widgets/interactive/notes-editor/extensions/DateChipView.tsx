import { NodeViewWrapper } from "@tiptap/react";
import type { NodeViewProps } from "@tiptap/react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { format, parseISO, isValid } from "date-fns";
import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn.js";

/* ── Inline calendar picker ── */

const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function CalendarPicker({
  value,
  onChange,
  onClose,
}: {
  value: Date;
  onChange: (date: Date) => void;
  onClose: () => void;
}) {
  const [viewYear, setViewYear] = useState(value.getFullYear());
  const [viewMonth, setViewMonth] = useState(value.getMonth());

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const daysInPrev = new Date(viewYear, viewMonth, 0).getDate();

  const prevMonth = () => {
    if (viewMonth === 0) { setViewYear((y) => y - 1); setViewMonth(11); }
    else setViewMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) { setViewYear((y) => y + 1); setViewMonth(0); }
    else setViewMonth((m) => m + 1);
  };

  const handleSelect = (day: number) => {
    const selected = new Date(viewYear, viewMonth, day);
    onChange(selected);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onClose();
  };

  // Build grid cells
  const cells: { day: number; inMonth: boolean; isToday: boolean; isSelected: boolean }[] = [];

  // Leading days from previous month
  for (let i = firstDay - 1; i >= 0; i--) {
    cells.push({ day: daysInPrev - i, inMonth: false, isToday: false, isSelected: false });
  }
  // Current month
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(viewYear, viewMonth, d);
    date.setHours(0, 0, 0, 0);
    cells.push({
      day: d,
      inMonth: true,
      isToday: date.getTime() === today.getTime(),
      isSelected:
        d === value.getDate() &&
        viewMonth === value.getMonth() &&
        viewYear === value.getFullYear(),
    });
  }
  // Trailing days
  const remaining = 42 - cells.length;
  for (let d = 1; d <= remaining; d++) {
    cells.push({ day: d, inMonth: false, isToday: false, isSelected: false });
  }

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div onKeyDown={handleKeyDown} className="select-none" style={{ fontSize: "16px" }}>
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <button
          type="button"
          onClick={prevMonth}
          aria-label="Previous month"
          className="p-1 rounded-md hover:bg-surface-700/50 text-surface-400 hover:text-surface-200 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
        >
          <ChevronLeft size={14} />
        </button>
        <span className="text-sm font-semibold text-surface-200 tabular-nums" aria-live="polite">
          {format(new Date(viewYear, viewMonth), "MMMM yyyy")}
        </span>
        <button
          type="button"
          onClick={nextMonth}
          aria-label="Next month"
          className="p-1 rounded-md hover:bg-surface-700/50 text-surface-400 hover:text-surface-200 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
        >
          <ChevronRight size={14} />
        </button>
      </div>

      {/* Day labels */}
      <div className="grid grid-cols-7 gap-0">
        {DAYS.map((d) => (
          <div key={d} className="text-xs text-surface-500 font-medium text-center py-1">
            {d}
          </div>
        ))}
      </div>

      {/* Day grid */}
      <div className="grid grid-cols-7 gap-0">
        {cells.map((cell, i) => (
          <button
            key={i}
            type="button"
            disabled={!cell.inMonth}
            aria-hidden={!cell.inMonth || undefined}
            aria-pressed={cell.inMonth ? cell.isSelected : undefined}
            aria-current={cell.isToday ? "date" : undefined}
            onClick={() => cell.inMonth && handleSelect(cell.day)}
            className={cn(
              "w-8 h-8 rounded-md text-xs tabular-nums flex items-center justify-center transition-colors cursor-pointer",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
              !cell.inMonth && "text-surface-600 cursor-default",
              cell.inMonth && !cell.isSelected && !cell.isToday &&
                "text-surface-300 hover:bg-surface-700/50",
              cell.isToday && !cell.isSelected &&
                "text-accent-400 font-semibold hover:bg-surface-700/50",
              cell.isSelected &&
                "bg-accent-500 text-white font-semibold",
            )}
          >
            {cell.day}
          </button>
        ))}
      </div>

      {/* Today shortcut */}
      <div className="mt-1.5 pt-1.5 border-t border-surface-700/50 flex justify-center">
        <button
          type="button"
          onClick={() => onChange(today)}
          className="text-xs font-medium text-accent-400 hover:text-accent-500 transition-colors cursor-pointer px-2 py-1 rounded-md hover:bg-surface-700/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
        >
          Today
        </button>
      </div>
    </div>
  );
}

/* ── Date chip node view ── */

export function DateChipView({ node, updateAttributes }: NodeViewProps) {
  const [showPicker, setShowPicker] = useState(false);
  const [pickerPos, setPickerPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const pickerRef = useRef<HTMLDivElement>(null);
  const chipRef = useRef<HTMLSpanElement>(null);

  const rawDate = node.attrs.date;
  // A malformed date attribute (e.g. from pasted HTML) used to throw inside
  // format() and take the whole Notes widget down with it.
  const parsed = rawDate === "today" ? new Date() : parseISO(String(rawDate ?? ""));
  const dateObj = isValid(parsed) ? parsed : new Date();

  // Day diff from "today" (midnight-aligned) to color the chip by urgency
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const startOfTarget = new Date(dateObj);
  startOfTarget.setHours(0, 0, 0, 0);
  const diffDays = Math.round(
    (startOfTarget.getTime() - startOfToday.getTime()) / 86400000,
  );
  const urgency: "past" | "urgent" | "soon" | "upcoming" =
    diffDays < 0 ? "past"
    : diffDays <= 4 ? "urgent"
    : diffDays <= 10 ? "soon"
    : "upcoming";

  const relativeLabel =
    diffDays === 0 ? "Today"
    : diffDays === 1 ? "Tomorrow"
    : diffDays === 2 ? "In 2 days"
    : null;
  const dateStr = relativeLabel
    ? `${format(dateObj, "EEE, MMM d, yyyy")} (${relativeLabel})`
    : format(dateObj, "EEE, MMM d, yyyy");

  // Close on outside click — only close if click is outside both picker AND chip
  useEffect(() => {
    if (!showPicker) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        pickerRef.current && !pickerRef.current.contains(target) &&
        chipRef.current && !chipRef.current.contains(target)
      ) {
        setShowPicker(false);
      }
    };
    // Use setTimeout to avoid the opening click from immediately closing
    const id = setTimeout(() => {
      document.addEventListener("mousedown", handler);
    }, 0);
    return () => {
      clearTimeout(id);
      document.removeEventListener("mousedown", handler);
    };
  }, [showPicker]);

  // Close on Escape
  useEffect(() => {
    if (!showPicker) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowPicker(false);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [showPicker]);

  const handleChipClick = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    // Position picker below the chip, clamped to viewport
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - 264));
    const top = rect.bottom + 4;
    setPickerPos({ left, top: top > window.innerHeight - 340 ? Math.max(8, rect.top - 344) : top });
    setShowPicker((v) => !v);
  }, []);

  const handleDateChange = useCallback((date: Date) => {
    const iso = format(date, "yyyy-MM-dd");
    updateAttributes({ date: iso });
    setShowPicker(false);
  }, [updateAttributes]);

  return (
    <NodeViewWrapper
      as="span"
      className="date-chip"
      contentEditable={false}
      data-type="date-chip"
      data-date={node.attrs.date}
      data-urgency={urgency}
    >
      <span
        ref={chipRef}
        onClick={handleChipClick}
        className="inline-flex items-center gap-1 cursor-pointer tabular-nums"
        title={rawDate === "today" ? "Always shows today's date — click to pick a fixed date" : "Click to change the date"}
        aria-haspopup="dialog"
        aria-expanded={showPicker}
      >
        <CalendarDays size={12} />
        {dateStr}
      </span>
      {showPicker &&
        createPortal(
          <div
            ref={pickerRef}
            style={{
              position: "fixed",
              left: `${pickerPos.left}px`,
              top: `${pickerPos.top}px`,
              zIndex: 9999,
            }}
            role="dialog"
            aria-label="Pick a date"
            className="bg-surface-850 border border-surface-700/50 rounded-lg shadow-md shadow-black/30 p-3"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <CalendarPicker
              value={dateObj}
              onChange={handleDateChange}
              onClose={() => setShowPicker(false)}
            />
          </div>,
          document.body,
        )}
    </NodeViewWrapper>
  );
}
