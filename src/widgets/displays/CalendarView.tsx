import { useState, useRef, useEffect, useMemo, useId } from "react";
import { createPortal } from "react-dom";
import { format, startOfWeek, startOfDay, addDays, isSameDay, isToday as checkIsToday } from "date-fns";
import DOMPurify from "dompurify";
import {
  ChevronUp, ChevronDown, ChevronLeft, ChevronRight, X, MapPin, Clock, User, Video, ExternalLink, FileText,
  Plus, CalendarPlus, ListChecks,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import type { NormalizedRecord } from "@/core/types/common.js";
import { isDateOnlyString, parseDateValue } from "./display-format.js";

const HOUR_START = 0;
const HOUR_END = 24;
const HOURS = Array.from({ length: HOUR_END - HOUR_START }, (_, i) => HOUR_START + i);
const DAY_MS = 86_400_000;

/** Strip HTML tags to plain text for use in labels/tooltips */
function stripHtml(html: string): string {
  if (!/[<&]/.test(html)) return html; // fast path: most titles are plain text
  const doc = new DOMParser().parseFromString(html, "text/html");
  return doc.body.textContent ?? "";
}

/**
 * Sanitize HTML using DOMPurify — keeps safe inline/block tags, strips scripts
 * and event handlers — then force every link to open in a new tab with
 * rel="noopener noreferrer" (a bare link would navigate the dashboard away).
 */
function sanitizeHtml(html: string): string {
  const withBreaks = html.replace(/\r?\n/g, "<br>");
  const clean = DOMPurify.sanitize(withBreaks, {
    ALLOWED_TAGS: [
      "b", "i", "u", "strong", "em", "br", "p", "a", "ul", "ol", "li",
      "span", "div", "h1", "h2", "h3", "h4", "blockquote", "code", "pre",
    ],
    ALLOWED_ATTR: ["href"],
    FORCE_BODY: true,
  });
  // <template> content is inert, so this post-pass can't execute anything.
  const tpl = document.createElement("template");
  tpl.innerHTML = clean;
  tpl.content.querySelectorAll("a").forEach((a) => {
    a.setAttribute("target", "_blank");
    a.setAttribute("rel", "noopener noreferrer");
  });
  return tpl.innerHTML;
}

interface CalEvent {
  date: Date | null;
  endDate: Date | null;
  title: string;
  isAllDay: boolean;
  row: NormalizedRecord;
}

/** A timed event's slice within one day column, with overlap columns assigned. */
interface DaySegment {
  event: CalEvent;
  startMin: number;
  endMin: number;
  col: number;
  cols: number;
}

/** Minutes since local midnight of `dayStart`, by wall clock (DST-safe). */
function wallMinutes(d: Date, dayStart: Date): number {
  if (d.getTime() <= dayStart.getTime()) return 0;
  if (d.getTime() >= addDays(dayStart, 1).getTime()) return 24 * 60;
  return d.getHours() * 60 + d.getMinutes();
}

/**
 * Slice timed events onto a day and lay out overlaps side-by-side. Events
 * that cross midnight now appear on both days (previously the end-of-day
 * math went negative and they collapsed into a sliver), and overlapping
 * meetings no longer render on top of one another.
 */
function layoutDay(events: CalEvent[], day: Date, minVisualMin: number): DaySegment[] {
  const dayStart = startOfDay(day);
  const dayEnd = addDays(dayStart, 1);
  const segs: Omit<DaySegment, "col" | "cols">[] = [];
  for (const event of events) {
    if (event.isAllDay || !event.date) continue;
    const start = event.date;
    const end =
      event.endDate && event.endDate.getTime() > start.getTime()
        ? event.endDate
        : new Date(start.getTime() + 30 * 60_000);
    if (start.getTime() >= dayEnd.getTime() || end.getTime() <= dayStart.getTime()) continue;
    segs.push({ event, startMin: wallMinutes(start, dayStart), endMin: wallMinutes(end, dayStart) });
  }
  segs.sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  const out: DaySegment[] = [];
  let cluster: DaySegment[] = [];
  let colEnds: number[] = [];
  let clusterEnd = -1;
  const flush = () => {
    for (const s of cluster) s.cols = colEnds.length;
    out.push(...cluster);
    cluster = [];
    colEnds = [];
  };
  for (const s of segs) {
    const visualEnd = Math.max(s.endMin, s.startMin + minVisualMin);
    if (s.startMin >= clusterEnd) flush();
    let col = colEnds.findIndex((e) => e <= s.startMin);
    if (col === -1) {
      col = colEnds.length;
      colEnds.push(visualEnd);
    } else {
      colEnds[col] = visualEnd;
    }
    clusterEnd = Math.max(clusterEnd, visualEnd);
    cluster.push({ ...s, col, cols: 1 });
  }
  flush();
  return out;
}

/** Does an all-day event cover `day`? Google all-day end dates are exclusive. */
function allDayCovers(evt: CalEvent, day: Date): boolean {
  if (!evt.date) return false;
  const start = startOfDay(evt.date).getTime();
  const endExclusive =
    evt.endDate && evt.endDate.getTime() > start ? evt.endDate.getTime() : start + DAY_MS;
  const t = startOfDay(day).getTime();
  return t >= start && t < endExclusive;
}

/** Re-render once a minute, on the minute (and when the tab becomes visible). */
function useMinuteClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      timer = setTimeout(() => {
        setNow(new Date());
        schedule();
      }, 60_000 - (Date.now() % 60_000) + 50);
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (timer) clearTimeout(timer);
      setNow(new Date());
      schedule();
    };
    schedule();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return now;
}

// ─── Main Component ─────────────────────────────────────

export function CalendarView({ data, options, dataStatus, onUpdateOption }: WidgetRenderProps) {
  const dateField = (options.dateField as string) ?? "startTime";
  const endDateField = (options.endDateField as string) ?? "endTime";
  const titleField = (options.titleField as string) ?? "title";
  const allDayField = (options.allDayField as string) ?? "isAllDay";
  const textSize = (options.textSize as string) ?? "base";
  const defaultDays = (options.daysToShow as number) === 5 ? 5 : 7;
  const rawWeekStart = Number(options.weekStartsOn ?? 0);
  const weekStartsOn = (Number.isInteger(rawWeekStart) && rawWeekStart >= 0 && rawWeekStart <= 6
    ? rawWeekStart
    : 0) as 0 | 1 | 2 | 3 | 4 | 5 | 6;

  const [daysToShowState, setDaysToShowState] = useState(defaultDays);
  // Persist the 5/7 toggle so it survives a reload (it used to reset).
  const daysToShow = onUpdateOption ? defaultDays : daysToShowState;
  const setDaysToShow = (n: 5 | 7) => {
    if (onUpdateOption) onUpdateOption("daysToShow", n);
    else setDaysToShowState(n);
  };
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedEvent, setSelectedEvent] = useState<CalEvent | null>(null);

  const today = useMinuteClock();
  const baseWeekStart = startOfWeek(today, { weekStartsOn });
  const weekStart = addDays(baseWeekStart, weekOffset * 7);
  const days = daysToShow === 5
    ? (() => {
        // Mon–Fri: jump from whatever day the week starts on to its Monday.
        const mon = addDays(weekStart, (1 - weekStartsOn + 7) % 7);
        return Array.from({ length: 5 }, (_, i) => addDays(mon, i));
      })()
    : Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const rangeLabel = (() => {
    const first = days[0]!;
    const last = days[days.length - 1]!;
    const sameMonth = first.getMonth() === last.getMonth();
    const sameYear = first.getFullYear() === last.getFullYear();
    if (sameMonth) return `${format(first, "MMM d")} – ${format(last, "d, yyyy")}`;
    if (sameYear) return `${format(first, "MMM d")} – ${format(last, "MMM d, yyyy")}`;
    return `${format(first, "MMM d, yyyy")} – ${format(last, "MMM d, yyyy")}`;
  })();

  // Parse once per data change (stripHtml uses DOMParser — not free).
  // Date-only values ("2026-11-30", Google all-day events) are local
  // calendar dates; `new Date()` read them as UTC and shifted them a day
  // earlier for everyone west of Greenwich.
  const events: CalEvent[] = useMemo(
    () =>
      (data?.rows ?? []).map((row) => {
        const raw = row[dateField];
        const d = parseDateValue(raw);
        const ed = parseDateValue(row[endDateField]);
        return {
          date: d,
          endDate: ed,
          title: stripHtml(String(row[titleField] ?? "")),
          isAllDay: Boolean(row[allDayField]) || isDateOnlyString(raw),
          row,
        };
      }),
    [data, dateField, endDateField, titleField, allDayField],
  );

  const sz: SizePreset = sizes[textSize] ?? sizes["base"]!;
  const scrollRef = useRef<HTMLDivElement>(null);
  const nowIndicatorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (nowIndicatorRef.current && scrollRef.current) {
      const container = scrollRef.current;
      const indicator = nowIndicatorRef.current;
      const containerHeight = container.clientHeight;
      const scrollTo = indicator.offsetTop - containerHeight / 3;
      container.scrollTo({ top: Math.max(0, scrollTo), behavior: "instant" });
    }
  }, []);

  const scrollBy = (delta: number) => {
    scrollRef.current?.scrollBy({ top: delta, behavior: "smooth" });
  };

  const totalGridHeight = HOURS.length * sz.rowH;
  const dayCount = days.length;
  const gridTotalMin = (HOUR_END - HOUR_START) * 60;
  const minEventPx = sz.rowH * 0.4;
  const minVisualMin = (minEventPx / totalGridHeight) * gridTotalMin;

  const allDayByDay = days.map((day) => events.filter((e) => e.isAllDay && allDayCovers(e, day)));
  const segmentsByDay = days.map((day) => layoutDay(events, day, minVisualMin));
  const hasAllDay = allDayByDay.some((list) => list.length > 0);
  const visibleCount =
    allDayByDay.reduce((n, l) => n + l.length, 0) +
    segmentsByDay.reduce((n, l) => n + l.length, 0);
  const noSource = !data && dataStatus !== "loading";

  return (
    <div className="h-full flex flex-col overflow-hidden relative group/cal">
      {/* Week navigator */}
      <div className="flex items-center justify-between gap-2 px-2 py-1 shrink-0">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setWeekOffset((o) => o - 1)}
            aria-label="Previous week"
            className={NAV_BTN}
          >
            <ChevronLeft size={14} />
          </button>
          <button
            type="button"
            onClick={() => setWeekOffset(0)}
            disabled={weekOffset === 0}
            className={cn(
              "px-2 py-0.5 rounded-md text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
              weekOffset === 0
                ? "text-surface-500 cursor-default"
                : "text-accent-400 hover:bg-surface-800/60 cursor-pointer",
            )}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setWeekOffset((o) => o + 1)}
            aria-label="Next week"
            className={NAV_BTN}
          >
            <ChevronRight size={14} />
          </button>
        </div>
        <div className="flex items-center gap-2 min-w-0">
          {(noSource || (data && visibleCount === 0)) && (
            <span className="text-xs text-surface-500 truncate">
              {noSource ? "No calendar linked" : "No events this week"}
            </span>
          )}
          <div className="text-xs font-medium text-surface-300 tabular-nums whitespace-nowrap">
            {rangeLabel}
          </div>
        </div>
      </div>

      {/* Header row: day labels + 5/7 toggle */}
      <div className="grid shrink-0" style={{ gridTemplateColumns: `${sz.gutterW}px repeat(${dayCount}, 1fr)` }}>
        {/* Gutter: 5/7 toggle */}
        <div className="flex items-center justify-center py-1">
          <div className="flex bg-surface-800/60 rounded-md overflow-hidden" role="group" aria-label="Days shown">
            {([5, 7] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setDaysToShow(n)}
                aria-pressed={daysToShow === n}
                aria-label={n === 5 ? "Show weekdays" : "Show full week"}
                title={n === 5 ? "Weekdays" : "Full week"}
                className={cn(
                  "px-1.5 py-0.5 text-xs font-medium tabular-nums transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500/40",
                  daysToShow === n ? "bg-accent-500/30 text-surface-50" : "text-surface-400 hover:text-surface-200",
                )}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
        {days.map((day) => {
          const isToday = checkIsToday(day);
          return (
            <div
              key={day.toISOString()}
              className={cn(
                "text-center py-1.5 border-b border-surface-800/40 min-w-0",
                isToday ? "text-accent-400" : "text-surface-400",
              )}
            >
              <div className={sz.dayLabel}>{format(day, "EEE")}</div>
              <div className={cn(
                sz.dayNumber,
                "font-semibold tabular-nums",
                isToday && "bg-accent-500 text-white rounded-full w-7 h-7 flex items-center justify-center mx-auto",
              )}>
                {format(day, "d")}
              </div>
            </div>
          );
        })}
      </div>

      {/* All-day events row (multi-day events span every day they cover) */}
      {hasAllDay && (
        <div
          className="grid shrink-0 border-b border-surface-800/40 max-h-24 overflow-y-auto cal-no-scrollbar"
          style={{ gridTemplateColumns: `${sz.gutterW}px repeat(${dayCount}, 1fr)` }}
        >
          <div className={cn(sz.hourLabel, "text-surface-500 flex items-center justify-end pr-2 py-1")}>
            All day
          </div>
          {days.map((day, di) => (
            <div key={day.toISOString()} className="px-0.5 py-1 space-y-0.5 border-l border-surface-800/20 min-w-0">
              {allDayByDay[di]!.map((evt, i) => (
                <EventChip
                  key={`${String(evt.row.id ?? "")}-${i}`}
                  event={evt}
                  sz={sz}
                  onClick={() => setSelectedEvent(evt)}
                />
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Scroll arrows */}
      <button
        type="button"
        onClick={() => scrollBy(-sz.rowH * 3)}
        aria-label="Scroll to earlier hours"
        className={cn(SCROLL_BTN, "top-14")}
      >
        <ChevronUp size={14} />
      </button>
      <button
        type="button"
        onClick={() => scrollBy(sz.rowH * 3)}
        aria-label="Scroll to later hours"
        className={cn(SCROLL_BTN, "bottom-2")}
      >
        <ChevronDown size={14} />
      </button>

      {/* Time grid */}
      <div ref={scrollRef} className="flex-1 overflow-auto cal-no-scrollbar">
        <div
          className="relative"
          style={{
            display: "grid",
            gridTemplateColumns: `${sz.gutterW}px repeat(${dayCount}, 1fr)`,
            height: `${totalGridHeight}px`,
          }}
        >
          {/* Hour labels */}
          {HOURS.map((hour, rowIdx) => (
            <div
              key={hour}
              className={cn(sz.hourLabel, "text-surface-500 tabular-nums flex items-start justify-end pr-2 pt-0.5 absolute")}
              style={{ top: rowIdx * sz.rowH, height: sz.rowH, left: 0, width: sz.gutterW }}
            >
              {hour > 0 ? format(new Date(2000, 0, 1, hour), "h a") : ""}
            </div>
          ))}

          {/* Horizontal hour lines */}
          {HOURS.map((_, rowIdx) => (
            <div
              key={`line-${rowIdx}`}
              className="absolute border-t border-surface-800/40"
              style={{ top: rowIdx * sz.rowH, left: sz.gutterW, right: 0 }}
            />
          ))}

          {/* Day columns with events */}
          {days.map((day, colIdx) => {
            const segments = segmentsByDay[colIdx]!;
            return (
              <div
                key={day.toISOString()}
                className="absolute border-l border-surface-800/30"
                style={{
                  top: 0,
                  bottom: 0,
                  left: `calc(${sz.gutterW}px + ${colIdx} * ((100% - ${sz.gutterW}px) / ${dayCount}))`,
                  width: `calc((100% - ${sz.gutterW}px) / ${dayCount})`,
                }}
              >
                {segments.map((seg, i) => {
                  const topPx = ((seg.startMin - HOUR_START * 60) / gridTotalMin) * totalGridHeight;
                  const heightPx = Math.max(
                    minEventPx,
                    ((seg.endMin - seg.startMin) / gridTotalMin) * totalGridHeight,
                  );
                  const ended = (seg.event.endDate ?? seg.event.date)!.getTime() < today.getTime();

                  return (
                    <EventBlock
                      key={`${String(seg.event.row.id ?? "")}-${i}`}
                      event={seg.event}
                      topPx={topPx}
                      heightPx={heightPx}
                      col={seg.col}
                      cols={seg.cols}
                      past={ended}
                      sz={sz}
                      onClick={() => setSelectedEvent(seg.event)}
                    />
                  );
                })}
              </div>
            );
          })}

          {/* Now indicator (only on the current week) */}
          {weekOffset === 0 && (() => {
            const nowMin = today.getHours() * 60 + today.getMinutes();
            const topPx = ((nowMin - HOUR_START * 60) / gridTotalMin) * totalGridHeight;
            const todayColIdx = days.findIndex((d) => isSameDay(d, today));
            if (todayColIdx < 0) return null;
            return (
              <div
                ref={nowIndicatorRef}
                className="absolute pointer-events-none z-20"
                style={{ top: `${topPx}px`, left: 0, right: 0 }}
                aria-hidden
              >
                <div
                  className="absolute flex items-center -translate-y-1/2"
                  style={{ left: 0, width: sz.gutterW, top: 0 }}
                >
                  <div className="flex-1" />
                  <div className={cn(sz.hourLabel, "text-danger-default font-medium tabular-nums pr-0.5 leading-none")}>
                    {format(today, "h:mm")}
                  </div>
                  <svg width="5" height="8" viewBox="0 0 5 8" className="text-danger-default shrink-0">
                    <polygon points="0,0 5,4 0,8" fill="currentColor" />
                  </svg>
                </div>
                <div className="absolute h-px bg-danger-default" style={{ left: sz.gutterW, right: 0, top: 0 }} />
                <div className="absolute flex items-center -translate-y-1/2" style={{ right: 0, top: 0 }}>
                  <svg width="5" height="8" viewBox="0 0 5 8" className="text-danger-default shrink-0">
                    <polygon points="5,0 0,4 5,8" fill="currentColor" />
                  </svg>
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Create new button */}
      <CreateMenu />

      {/* Event detail panel — portaled to body to escape grid transform */}
      {selectedEvent && createPortal(
        <EventDetailPanel event={selectedEvent} onClose={() => setSelectedEvent(null)} />,
        document.body,
      )}
    </div>
  );
}

const NAV_BTN =
  "p-1 rounded-md hover:bg-surface-800/60 text-surface-400 hover:text-surface-200 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";

const SCROLL_BTN =
  "absolute right-2 z-30 opacity-0 group-hover/cal:opacity-100 focus-visible:opacity-100 transition-opacity duration-150 p-1 rounded-full bg-surface-800/80 text-surface-400 hover:text-surface-200 hover:bg-surface-700/80 backdrop-blur-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";

function eventTimeRange(event: CalEvent): string {
  if (!event.date) return "";
  return `${format(event.date, "h:mm a")}${event.endDate ? ` – ${format(event.endDate, "h:mm a")}` : ""}`;
}

// ─── Event Block (timed events in grid) ─────────────────

function EventBlock({
  event,
  topPx,
  heightPx,
  col,
  cols,
  past,
  sz,
  onClick,
}: {
  event: CalEvent;
  topPx: number;
  heightPx: number;
  col: number;
  cols: number;
  past: boolean;
  sz: SizePreset;
  onClick: () => void;
}) {
  const time = eventTimeRange(event);
  const location = event.row.location ? stripHtml(String(event.row.location)) : "";
  // Native tooltip: the old hover card sat inside an overflow-hidden block
  // and was always clipped, so it never actually showed.
  const tooltip = [event.title, time, location].filter(Boolean).join("\n");

  return (
    <button
      type="button"
      className={cn(
        "absolute bg-accent-500/25 border-l-2 border-accent-400 rounded-r-md px-1.5 py-0.5 overflow-hidden z-10 cursor-pointer text-left",
        "hover:bg-accent-500/40 transition-colors duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/60 focus-visible:z-30",
        past && "opacity-60",
      )}
      style={{
        top: `${topPx}px`,
        height: `${heightPx}px`,
        left: `calc(${(col / cols) * 100}% + 2px)`,
        width: `calc(${100 / cols}% - 4px)`,
      }}
      onClick={onClick}
      title={tooltip}
      aria-label={`${event.title || "Untitled event"}, ${time}`}
    >
      <div className={cn(sz.eventText, "text-surface-50 font-medium truncate")}>
        {event.title || "Untitled"}
      </div>
      {heightPx > sz.rowH * 0.5 && event.date && (
        <div className={cn(sz.eventTimeSub, "text-surface-200 tabular-nums truncate")}>
          {time}
        </div>
      )}
    </button>
  );
}

// ─── Event Chip (all-day events) ────────────────────────

function EventChip({
  event,
  sz,
  onClick,
}: {
  event: CalEvent;
  sz: SizePreset;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        sz.eventText,
        "block w-full text-left bg-accent-500/25 text-surface-50 rounded-md px-1.5 py-0.5 truncate cursor-pointer",
        "hover:bg-accent-500/40 transition-colors duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/60",
      )}
      title={event.title}
    >
      {event.title || "Untitled"}
    </button>
  );
}

// ─── Event Detail Panel ─────────────────────────────────

function EventDetailPanel({ event, onClose }: { event: CalEvent; onClose: () => void }) {
  useEscapeWhen(true, onClose);
  const titleId = useId();
  const row = event.row;

  const title = event.title;
  const rawDescription = row.description ? String(row.description) : null;
  const descriptionHtml = useMemo(
    () => (rawDescription ? sanitizeHtml(rawDescription) : null),
    [rawDescription],
  );
  const location = row.location ? stripHtml(String(row.location)) : null;
  const organizer = row.organizer ? stripHtml(String(row.organizer)) : null;
  const meetLink = row.meetLink && /^https:\/\//i.test(String(row.meetLink)) ? String(row.meetLink) : null;
  const status = row.status ? String(row.status) : null;
  const eventId = row.id ? String(row.id) : null;
  const attendees = row.attendees ? stripHtml(String(row.attendees)) : null;

  // Multi-day all-day events show their (inclusive) range.
  const lastAllDay =
    event.isAllDay && event.date && event.endDate && event.endDate.getTime() - event.date.getTime() > DAY_MS
      ? addDays(event.endDate, -1)
      : null;
  const dateStr = event.date
    ? lastAllDay
      ? `${format(event.date, "EEE, MMM d")} – ${format(lastAllDay, "EEE, MMM d, yyyy")}`
      : format(event.date, "EEEE, MMMM d, yyyy")
    : null;

  const timeStr = event.date && !event.isAllDay
    ? eventTimeRange(event)
    : event.isAllDay
      ? "All day"
      : null;

  const calendarUrl = eventId
    ? `https://calendar.google.com/calendar/r/search?q=${encodeURIComponent(title)}`
    : null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative bg-surface-900/95 backdrop-blur-md ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60 w-full max-w-[380px] max-h-[90vh] overflow-auto"
      >
        {/* Header stripe */}
        <div className="h-2 bg-accent-500 rounded-t-xl" />

        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          autoFocus
          className="absolute top-4 right-3 p-1 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
        >
          <X size={20} />
        </button>

        <div className="px-5 pt-4 pb-5 space-y-4">
          {/* Title */}
          <div>
            <h3 id={titleId} className="text-lg font-semibold text-surface-50 pr-8 leading-snug break-words">
              {title || "Untitled event"}
            </h3>
            {status && status !== "confirmed" && (
              <span
                className={cn(
                  "inline-block mt-1 text-xs font-medium px-2 py-0.5 rounded-full ring-1 capitalize",
                  status === "cancelled"
                    ? "bg-danger-muted text-danger-default ring-danger-subtle"
                    : "bg-warning-muted text-warning-default ring-warning-subtle",
                )}
              >
                {status}
              </span>
            )}
          </div>

          {/* Date & time */}
          {(dateStr || timeStr) && (
            <div className="flex items-start gap-3">
              <Clock size={16} className="text-surface-400 mt-0.5 shrink-0" aria-hidden />
              <div>
                {dateStr && <p className="text-sm text-surface-100">{dateStr}</p>}
                {timeStr && <p className="text-sm text-surface-400 tabular-nums">{timeStr}</p>}
              </div>
            </div>
          )}

          {/* Location */}
          {location && (
            <div className="flex items-start gap-3">
              <MapPin size={16} className="text-surface-400 mt-0.5 shrink-0" aria-hidden />
              <p className="text-sm text-surface-200 break-words min-w-0">{location}</p>
            </div>
          )}

          {/* Description */}
          {descriptionHtml && (
            <div className="flex items-start gap-3">
              <FileText size={16} className="text-surface-400 mt-0.5 shrink-0" aria-hidden />
              <div
                className="text-sm text-surface-300 break-words min-w-0 leading-relaxed [&_a]:text-accent-400 [&_a:hover]:underline [&_b]:font-semibold [&_b]:text-surface-200 [&_strong]:font-semibold [&_strong]:text-surface-200 [&_i]:italic [&_em]:italic [&_br]:block [&_p]:mb-1 [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_li]:mb-0.5"
                dangerouslySetInnerHTML={{ __html: descriptionHtml }}
              />
            </div>
          )}

          {/* Organizer */}
          {organizer && (
            <div className="flex items-start gap-3">
              <User size={16} className="text-surface-400 mt-0.5 shrink-0" aria-hidden />
              <div className="min-w-0">
                <p className="text-xs font-medium text-surface-400">Organizer</p>
                <p className="text-sm text-surface-200 break-words">{organizer}</p>
              </div>
            </div>
          )}

          {/* Attendees */}
          {attendees && (
            <div className="flex items-start gap-3">
              <User size={16} className="text-surface-400 mt-0.5 shrink-0" aria-hidden />
              <div className="min-w-0">
                <p className="text-xs font-medium text-surface-400">Attendees</p>
                <p className="text-sm text-surface-300 break-words">{attendees}</p>
              </div>
            </div>
          )}

          {/* Action buttons */}
          <div className="flex flex-col gap-2 pt-1">
            {meetLink && (
              <a
                href={meetLink}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 px-4 h-9 text-sm font-medium text-white bg-accent-500 hover:bg-accent-400 active:bg-accent-600 rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-900"
              >
                <Video size={16} aria-hidden />
                Join with Google Meet
              </a>
            )}
            {calendarUrl && (
              <a
                href={calendarUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 px-4 h-9 text-sm text-surface-200 hover:text-surface-50 bg-surface-800 hover:bg-surface-700 rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
              >
                <ExternalLink size={14} aria-hidden />
                Open in Google Calendar
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Create Menu ────────────────────────────────────────

type CreateMode = null | "event" | "task";

const INPUT_CLS =
  "w-full bg-surface-900 border border-surface-700 rounded-md px-3 h-9 text-sm text-surface-100 placeholder:text-surface-500 outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30 transition-colors duration-150";

function CreateMenu() {
  const [mode, setMode] = useState<CreateMode>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = useId();

  // Event form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [allDay, setAllDay] = useState(false);
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 1);
    return toLocalDatetime(d);
  });
  const [endDate, setEndDate] = useState(() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 2);
    return toLocalDatetime(d);
  });

  const reset = () => {
    setMode(null);
    setTitle("");
    setDescription("");
    setLocation("");
    setAllDay(false);
    setError(null);
    const now = new Date();
    now.setMinutes(0, 0, 0);
    now.setHours(now.getHours() + 1);
    setStartDate(toLocalDatetime(now));
    const end = new Date(now);
    end.setHours(end.getHours() + 1);
    setEndDate(toLocalDatetime(end));
  };

  // Keep the end after the start when the start moves past it.
  const updateStart = (value: string) => {
    const oldStart = new Date(startDate).getTime();
    const oldEnd = new Date(endDate).getTime();
    setStartDate(value);
    const newStart = new Date(value).getTime();
    if (!isNaN(newStart) && !isNaN(oldEnd) && newStart >= oldEnd) {
      const duration = !isNaN(oldStart) && oldEnd > oldStart ? oldEnd - oldStart : 3_600_000;
      setEndDate(toLocalDatetime(new Date(newStart + duration)));
    }
  };

  const handleSave = async () => {
    if (!title.trim()) {
      setError("Add a title to save");
      return;
    }
    const startDay = startDate.split("T")[0]!;
    const endDay = endDate.split("T")[0]!;
    if (mode === "event") {
      if (allDay ? endDay < startDay : new Date(endDate).getTime() <= new Date(startDate).getTime()) {
        setError("End must be after the start");
        return;
      }
    }
    setSaving(true);
    setError(null);

    try {
      const msgType = mode === "task" ? "CREATE_TASK" : "CREATE_CALENDAR_EVENT";
      // Dates are sent as calendar dates where Google expects calendar dates:
      // toISOString() converted local midnight to UTC, which moved all-day
      // events and task due dates to the previous day for UTC+ users.
      const payload =
        mode === "task"
          ? { title: title.trim(), notes: description, due: startDay ? `${startDay}T00:00:00.000Z` : undefined }
          : allDay
            ? {
                summary: title.trim(),
                description,
                location,
                startDateTime: `${startDay}T00:00:00`,
                // Google all-day end dates are exclusive: picking the same
                // start/end day used to be rejected as an empty range.
                endDateTime: `${toLocalDate(addDays(new Date(`${endDay}T00:00:00`), 1))}T00:00:00`,
                allDay,
              }
            : {
                summary: title.trim(),
                description,
                location,
                startDateTime: new Date(startDate).toISOString(),
                endDateTime: new Date(endDate).toISOString(),
                allDay,
              };

      const response = await new Promise<{ ok: boolean; error?: string } | undefined>((resolve) => {
        chrome.runtime.sendMessage({ type: msgType, payload }, resolve);
      });

      if (!response?.ok) {
        setError(response?.error || "Couldn't save — check your Google connection and try again");
        return;
      }
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save — try again");
    } finally {
      setSaving(false);
    }
  };

  useEscapeWhen(mode != null || menuOpen, () => {
    if (mode) reset();
    else setMenuOpen(false);
  });

  // Inline form when creating — portaled to body
  if (mode) {
    return createPortal(
      <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={reset} aria-hidden />
        <form
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${ids}-title`}
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave();
          }}
          className="relative bg-surface-900/95 backdrop-blur-md ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60 w-full max-w-[360px] max-h-[90vh] overflow-auto"
        >
          <div className="h-2 bg-accent-500 rounded-t-xl" />
          <button
            type="button"
            onClick={reset}
            aria-label="Close"
            className="absolute top-4 right-3 p-1 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
          >
            <X size={20} />
          </button>

          <div className="px-5 pt-4 pb-5 space-y-3">
            <h3 id={`${ids}-title`} className="text-lg font-semibold text-surface-50">
              {mode === "task" ? "New task" : "New event"}
            </h3>

            <input
              autoFocus
              aria-label={mode === "task" ? "Task title" : "Event title"}
              placeholder={mode === "task" ? "Task title" : "Event title"}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-invalid={error != null && !title.trim()}
              className={INPUT_CLS}
            />

            {mode === "event" && (
              <>
                <label className="text-xs font-medium text-surface-300 flex items-center gap-1.5 cursor-pointer w-fit">
                  <input
                    type="checkbox"
                    checked={allDay}
                    onChange={(e) => setAllDay(e.target.checked)}
                    className="rounded-md border-surface-600 bg-surface-800 accent-[var(--color-accent-500)]"
                  />
                  All day
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <div className="min-w-0">
                    <label htmlFor={`${ids}-start`} className="text-xs font-medium text-surface-300">Start</label>
                    <input
                      id={`${ids}-start`}
                      type={allDay ? "date" : "datetime-local"}
                      value={allDay ? startDate.split("T")[0] : startDate}
                      onChange={(e) => updateStart(allDay ? e.target.value + "T00:00" : e.target.value)}
                      className={cn(INPUT_CLS, "px-2 text-xs tabular-nums")}
                    />
                  </div>
                  <div className="min-w-0">
                    <label htmlFor={`${ids}-end`} className="text-xs font-medium text-surface-300">End</label>
                    <input
                      id={`${ids}-end`}
                      type={allDay ? "date" : "datetime-local"}
                      value={allDay ? endDate.split("T")[0] : endDate}
                      min={allDay ? startDate.split("T")[0] : startDate}
                      onChange={(e) => setEndDate(allDay ? e.target.value + "T00:00" : e.target.value)}
                      className={cn(INPUT_CLS, "px-2 text-xs tabular-nums")}
                    />
                  </div>
                </div>

                <input
                  aria-label="Location"
                  placeholder="Location (optional)"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className={INPUT_CLS}
                />
              </>
            )}

            {mode === "task" && (
              <div>
                <label htmlFor={`${ids}-due`} className="text-xs font-medium text-surface-300">Due date</label>
                <input
                  id={`${ids}-due`}
                  type="date"
                  value={startDate.split("T")[0]}
                  onChange={(e) => setStartDate(e.target.value + "T00:00")}
                  className={cn(INPUT_CLS, "px-2 text-xs tabular-nums")}
                />
              </div>
            )}

            <textarea
              aria-label={mode === "task" ? "Notes" : "Description"}
              placeholder={mode === "task" ? "Notes (optional)" : "Description (optional)"}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              className={cn(INPUT_CLS, "h-auto py-2 resize-none")}
            />

            {error && (
              <p className="text-xs text-danger-default" role="alert">{error}</p>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={reset}
                className="flex-1 px-3 h-9 text-sm text-surface-200 bg-surface-800 hover:bg-surface-700 rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 px-3 h-9 text-sm font-medium text-white bg-accent-500 hover:bg-accent-400 active:bg-accent-600 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-900"
              >
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </form>
      </div>,
      document.body,
    );
  }

  // FAB + dropdown
  return (
    <div className="absolute bottom-3 right-10 z-40">
      {menuOpen && (
        <>
          <div className="fixed inset-0" onClick={() => setMenuOpen(false)} aria-hidden />
          <div
            role="menu"
            className="absolute bottom-full right-0 mb-2 bg-surface-850/95 ring-1 ring-surface-700/50 rounded-lg shadow-md shadow-black/30 py-1.5 min-w-[180px]"
          >
            <button
              type="button"
              role="menuitem"
              autoFocus
              onClick={() => { setMode("event"); setMenuOpen(false); }}
              className={MENU_ITEM}
            >
              <CalendarPlus size={16} className="text-surface-400" aria-hidden />
              Event
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => { setMode("task"); setMenuOpen(false); }}
              className={MENU_ITEM}
            >
              <ListChecks size={16} className="text-surface-400" aria-hidden />
              Task
            </button>
          </div>
        </>
      )}
      <button
        type="button"
        onClick={() => setMenuOpen(!menuOpen)}
        aria-label="Create event or task"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        className={cn(
          "w-9 h-9 rounded-full flex items-center justify-center shadow-md shadow-black/30 transition-[background-color,transform] duration-150 cursor-pointer",
          "bg-accent-500 hover:bg-accent-400 active:bg-accent-600 text-white",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-900",
          menuOpen && "rotate-45",
        )}
      >
        <Plus size={20} />
      </button>
    </div>
  );
}

const MENU_ITEM =
  "flex items-center gap-2.5 px-4 py-2 text-sm text-surface-200 hover:bg-surface-800 hover:text-surface-50 transition-colors duration-150 w-full text-left cursor-pointer focus-visible:outline-none focus-visible:bg-surface-800";

/** Escape handler that's only attached while `active`. */
function useEscapeWhen(active: boolean, onEscape: () => void) {
  const ref = useRef(onEscape);
  ref.current = onEscape;
  useEffect(() => {
    if (!active) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        ref.current();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [active]);
}

function toLocalDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toLocalDatetime(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${toLocalDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ─── Size presets ────────────────────────────────────────

interface SizePreset {
  dayLabel: string;
  dayNumber: string;
  hourLabel: string;
  eventText: string;
  eventTimeSub: string;
  gutterW: number;
  rowH: number;
}

const sizes: Record<string, SizePreset> = {
  sm: {
    dayLabel: "text-xs",
    dayNumber: "text-xs",
    hourLabel: "text-xs",
    eventText: "text-xs leading-tight",
    eventTimeSub: "text-xs",
    gutterW: 40,
    rowH: 40,
  },
  base: {
    dayLabel: "text-xs",
    dayNumber: "text-sm",
    hourLabel: "text-xs",
    eventText: "text-xs leading-snug",
    eventTimeSub: "text-xs",
    gutterW: 52,
    rowH: 56,
  },
  lg: {
    dayLabel: "text-sm",
    dayNumber: "text-base",
    hourLabel: "text-xs",
    eventText: "text-sm leading-snug",
    eventTimeSub: "text-xs",
    gutterW: 60,
    rowH: 68,
  },
  xl: {
    dayLabel: "text-base",
    dayNumber: "text-lg",
    hourLabel: "text-sm",
    eventText: "text-base leading-snug",
    eventTimeSub: "text-sm",
    gutterW: 70,
    rowH: 80,
  },
};
