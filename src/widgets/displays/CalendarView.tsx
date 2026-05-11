import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { format, startOfWeek, addDays, isSameDay, isToday as checkIsToday } from "date-fns";
import {
  ChevronUp, ChevronDown, ChevronLeft, ChevronRight, X, MapPin, Clock, User, Video, ExternalLink, FileText,
  Plus, CalendarPlus, ListChecks,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import type { NormalizedRecord } from "@/core/types/common.js";

const HOUR_START = 0;
const HOUR_END = 24;
const HOURS = Array.from({ length: HOUR_END - HOUR_START }, (_, i) => HOUR_START + i);

/** Strip HTML tags to plain text for use in labels/tooltips */
function stripHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return doc.body.textContent ?? "";
}

import DOMPurify from "dompurify";

/** Sanitize HTML using DOMPurify — keeps safe inline/block tags, strips scripts and event handlers */
function sanitizeHtml(html: string): string {
  const withBreaks = html.replace(/\r?\n/g, "<br>");
  return DOMPurify.sanitize(withBreaks, {
    ALLOWED_TAGS: [
      "b", "i", "u", "strong", "em", "br", "p", "a", "ul", "ol", "li",
      "span", "div", "h1", "h2", "h3", "h4", "blockquote", "code", "pre",
    ],
    ALLOWED_ATTR: ["href", "target", "rel"],
    ADD_ATTR: ["target"],
    FORCE_BODY: true,
  });
}

interface CalEvent {
  date: Date | null;
  endDate: Date | null;
  title: string;
  isAllDay: boolean;
  row: NormalizedRecord;
}

// ─── Main Component ─────────────────────────────────────

export function CalendarView({ data, options }: WidgetRenderProps) {
  const dateField = (options.dateField as string) ?? "startTime";
  const endDateField = (options.endDateField as string) ?? "endTime";
  const titleField = (options.titleField as string) ?? "title";
  const allDayField = (options.allDayField as string) ?? "isAllDay";
  const textSize = (options.textSize as string) ?? "base";
  const defaultDays = (options.daysToShow as number) ?? 7;
  const defaultWeekStart = (options.weekStartsOn as number) ?? 0;

  const [daysToShow, setDaysToShow] = useState(defaultDays);
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedEvent, setSelectedEvent] = useState<CalEvent | null>(null);

  const today = new Date();
  const baseWeekStart = startOfWeek(today, { weekStartsOn: defaultWeekStart as 0 | 1 });
  const weekStart = addDays(baseWeekStart, weekOffset * 7);
  const days = daysToShow === 5
    ? (() => {
        // Mon-Fri: skip to Monday
        const mon = defaultWeekStart === 0 ? addDays(weekStart, 1) : weekStart;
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

  const events: CalEvent[] = (data?.rows ?? []).map((row) => {
    const raw = row[dateField] ? String(row[dateField]) : "";
    const rawEnd = row[endDateField] ? String(row[endDateField]) : "";
    const d = raw ? new Date(raw) : null;
    const ed = rawEnd ? new Date(rawEnd) : null;
    const rawTitle = String(row[titleField] ?? "");
    return {
      date: d && !isNaN(d.getTime()) ? d : null,
      endDate: ed && !isNaN(ed.getTime()) ? ed : null,
      title: stripHtml(rawTitle),
      isAllDay: Boolean(row[allDayField]),
      row,
    };
  });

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

  return (
    <div className="h-full flex flex-col overflow-hidden relative group/cal">
      {/* Week navigator */}
      <div className="flex items-center justify-between gap-2 px-2 py-1 shrink-0">
        <div className="flex items-center gap-0.5">
          <button
            onClick={() => setWeekOffset((o) => o - 1)}
            aria-label="Previous week"
            className="p-1 rounded hover:bg-surface-800/60 text-surface-400 hover:text-surface-200 transition-colors cursor-pointer"
          >
            <ChevronLeft size={14} />
          </button>
          <button
            onClick={() => setWeekOffset(0)}
            disabled={weekOffset === 0}
            className={cn(
              "px-2 py-0.5 rounded text-xs font-medium transition-colors",
              weekOffset === 0
                ? "text-surface-600"
                : "text-accent-300 hover:bg-surface-800/60 cursor-pointer",
            )}
          >
            Today
          </button>
          <button
            onClick={() => setWeekOffset((o) => o + 1)}
            aria-label="Next week"
            className="p-1 rounded hover:bg-surface-800/60 text-surface-400 hover:text-surface-200 transition-colors cursor-pointer"
          >
            <ChevronRight size={14} />
          </button>
        </div>
        <div className="text-xs font-medium text-surface-300 tabular-nums">
          {rangeLabel}
        </div>
      </div>

      {/* Header row: day labels + 5/7 toggle */}
      <div className="grid shrink-0" style={{ gridTemplateColumns: `${sz.gutterW}px repeat(${dayCount}, 1fr)` }}>
        {/* Gutter: 5/7 toggle */}
        <div className="flex items-center justify-center py-1">
          <div className="flex bg-surface-800/60 rounded-md overflow-hidden">
            <button
              onClick={() => setDaysToShow(5)}
              className={cn(
                "px-1.5 py-0.5 text-xs font-medium transition-colors",
                daysToShow === 5 ? "bg-accent-500/30 text-accent-300" : "text-surface-500 hover:text-surface-300",
              )}
            >
              5
            </button>
            <button
              onClick={() => setDaysToShow(7)}
              className={cn(
                "px-1.5 py-0.5 text-xs font-medium transition-colors",
                daysToShow === 7 ? "bg-accent-500/30 text-accent-300" : "text-surface-500 hover:text-surface-300",
              )}
            >
              7
            </button>
          </div>
        </div>
        {days.map((day) => {
          const isToday = checkIsToday(day);
          return (
            <div
              key={day.toISOString()}
              className={cn(
                "text-center py-1.5 border-b border-surface-800/40",
                isToday ? "text-accent-400" : "text-surface-400",
              )}
            >
              <div className={sz.dayLabel}>{format(day, "EEE")}</div>
              <div className={cn(
                sz.dayNumber,
                "font-semibold",
                isToday && "bg-accent-500 text-white rounded-full w-7 h-7 flex items-center justify-center mx-auto",
              )}>
                {format(day, "d")}
              </div>
            </div>
          );
        })}
      </div>

      {/* All-day events row */}
      {events.some((e) => e.isAllDay) && (
        <div
          className="grid shrink-0 border-b border-surface-800/40"
          style={{ gridTemplateColumns: `${sz.gutterW}px repeat(${dayCount}, 1fr)` }}
        >
          <div className={cn(sz.hourLabel, "text-surface-600 flex items-center justify-end pr-2 py-1")}>
            All day
          </div>
          {days.map((day) => {
            const dayAllDay = events.filter(
              (e) => e.isAllDay && e.date && isSameDay(e.date, day),
            );
            return (
              <div key={day.toISOString()} className="px-0.5 py-1 space-y-0.5 border-l border-surface-800/20">
                {dayAllDay.map((evt, i) => (
                  <EventChip
                    key={i}
                    event={evt}
                    sz={sz}
                    onClick={() => setSelectedEvent(evt)}
                  />
                ))}
              </div>
            );
          })}
        </div>
      )}

      {/* Scroll arrows */}
      <button
        onClick={() => scrollBy(-sz.rowH * 3)}
        className="absolute top-14 right-2 z-30 opacity-0 group-hover/cal:opacity-100 transition-opacity p-1 rounded-full bg-surface-800/80 text-surface-400 hover:text-surface-200 hover:bg-surface-700/80 backdrop-blur-sm"
      >
        <ChevronUp size={14} />
      </button>
      <button
        onClick={() => scrollBy(sz.rowH * 3)}
        className="absolute bottom-2 right-2 z-30 opacity-0 group-hover/cal:opacity-100 transition-opacity p-1 rounded-full bg-surface-800/80 text-surface-400 hover:text-surface-200 hover:bg-surface-700/80 backdrop-blur-sm"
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
              className={cn(sz.hourLabel, "text-surface-600 flex items-start justify-end pr-2 pt-0.5 absolute")}
              style={{ top: rowIdx * sz.rowH, height: sz.rowH, left: 0, width: sz.gutterW }}
            >
              {hour > 0 ? format(new Date(2000, 0, 1, hour), "h a") : ""}
            </div>
          ))}

          {/* Horizontal hour lines */}
          {HOURS.map((_, rowIdx) => (
            <div
              key={`line-${rowIdx}`}
              className="absolute border-t border-surface-800/20"
              style={{ top: rowIdx * sz.rowH, left: sz.gutterW, right: 0 }}
            />
          ))}

          {/* Day columns with events */}
          {days.map((day, colIdx) => {
            const dayEvents = events.filter(
              (e) => !e.isAllDay && e.date && isSameDay(e.date, day),
            );
            return (
              <div
                key={day.toISOString()}
                className="absolute border-l border-surface-800/20"
                style={{
                  top: 0,
                  bottom: 0,
                  left: `calc(${sz.gutterW}px + ${colIdx} * ((100% - ${sz.gutterW}px) / ${dayCount}))`,
                  width: `calc((100% - ${sz.gutterW}px) / ${dayCount})`,
                }}
              >
                {dayEvents.map((evt, i) => {
                  const startMin = evt.date!.getHours() * 60 + evt.date!.getMinutes();
                  const endMin = evt.endDate
                    ? evt.endDate.getHours() * 60 + evt.endDate.getMinutes()
                    : startMin + 60;
                  const gridTotalMin = (HOUR_END - HOUR_START) * 60;
                  const topPx = ((startMin - HOUR_START * 60) / gridTotalMin) * totalGridHeight;
                  const heightPx = Math.max(
                    sz.rowH * 0.4,
                    ((Math.min(endMin, HOUR_END * 60) - Math.max(startMin, HOUR_START * 60)) / gridTotalMin) * totalGridHeight,
                  );

                  return (
                    <EventBlock
                      key={i}
                      event={evt}
                      topPx={topPx}
                      heightPx={heightPx}
                      sz={sz}
                      onClick={() => setSelectedEvent(evt)}
                    />
                  );
                })}
              </div>
            );
          })}

          {/* Now indicator (only on the current week) */}
          {weekOffset === 0 && (() => {
            const nowMin = today.getHours() * 60 + today.getMinutes();
            const gridTotalMin = (HOUR_END - HOUR_START) * 60;
            const topPx = ((nowMin - HOUR_START * 60) / gridTotalMin) * totalGridHeight;
            const todayColIdx = days.findIndex((d) => isSameDay(d, today));
            if (todayColIdx < 0) return null;
            return (
              <div
                ref={nowIndicatorRef}
                className="absolute pointer-events-none z-20"
                style={{ top: `${topPx}px`, left: 0, right: 0 }}
              >
                <div
                  className="absolute flex items-center -translate-y-1/2"
                  style={{ left: 0, width: sz.gutterW, top: 0 }}
                >
                  <div className="flex-1" />
                  <div className={cn(sz.hourLabel, "text-red-400 font-medium pr-0.5 leading-none")}>
                    {format(today, "h:mm")}
                  </div>
                  <svg width="5" height="8" viewBox="0 0 5 8" className="text-red-400 shrink-0">
                    <polygon points="0,0 5,4 0,8" fill="currentColor" />
                  </svg>
                </div>
                <div className="absolute h-px bg-red-400" style={{ left: sz.gutterW, right: 0, top: 0 }} />
                <div className="absolute flex items-center -translate-y-1/2" style={{ right: 0, top: 0 }}>
                  <svg width="5" height="8" viewBox="0 0 5 8" className="text-red-400 shrink-0">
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

// ─── Event Block (timed events in grid) ─────────────────

function EventBlock({
  event,
  topPx,
  heightPx,
  sz,
  onClick,
}: {
  event: CalEvent;
  topPx: number;
  heightPx: number;
  sz: SizePreset;
  onClick: () => void;
}) {
  const [hovered, setHovered] = useState(false);

  return (
    <div
      className="absolute left-0.5 right-0.5 bg-accent-500/25 border-l-2 border-accent-400 rounded-r px-1.5 py-0.5 overflow-hidden z-10 cursor-pointer hover:bg-accent-500/35 transition-colors"
      style={{ top: `${topPx}px`, height: `${heightPx}px` }}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className={cn(sz.eventText, "text-accent-200 font-medium truncate")}>
        {event.title}
      </div>
      {heightPx > sz.rowH * 0.5 && event.date && (
        <div className={cn(sz.eventTimeSub, "text-accent-300/70")}>
          {format(event.date, "h:mm a")}
          {event.endDate && ` – ${format(event.endDate, "h:mm a")}`}
        </div>
      )}

      {/* Hover tooltip */}
      {hovered && (
        <div className="absolute left-0 right-0 bottom-full mb-1 z-50 pointer-events-none">
          <div className="bg-surface-900 border border-surface-700/60 rounded-lg px-3 py-2 shadow-xl max-w-[240px]">
            <p className="text-xs text-surface-100 font-medium leading-snug">{event.title}</p>
            {event.date && (
              <p className="text-xs text-surface-400 mt-0.5">
                {format(event.date, "h:mm a")}
                {event.endDate && ` – ${format(event.endDate, "h:mm a")}`}
              </p>
            )}
            {event.row.location && (
              <p className="text-xs text-surface-500 mt-0.5 truncate">
                {stripHtml(String(event.row.location))}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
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
    <div
      onClick={onClick}
      className={cn(
        sz.eventText,
        "bg-accent-500/20 text-accent-300 rounded px-1.5 py-0.5 truncate cursor-pointer hover:bg-accent-500/35 transition-colors",
      )}
      title={event.title}
    >
      {event.title}
    </div>
  );
}

// ─── Event Detail Panel ─────────────────────────────────

function EventDetailPanel({ event, onClose }: { event: CalEvent; onClose: () => void }) {
  const row = event.row;

  const title = event.title;
  const rawDescription = row.description ? String(row.description) : null;
  const descriptionHtml = rawDescription ? sanitizeHtml(rawDescription) : null;
  const location = row.location ? stripHtml(String(row.location)) : null;
  const organizer = row.organizer ? stripHtml(String(row.organizer)) : null;
  const meetLink = row.meetLink ? String(row.meetLink) : null;
  const status = row.status ? String(row.status) : null;
  const eventId = row.id ? String(row.id) : null;
  const attendees = row.attendees ? stripHtml(String(row.attendees)) : null;

  const dateStr = event.date
    ? event.isAllDay
      ? format(event.date, "EEEE, MMMM d, yyyy")
      : format(event.date, "EEEE, MMMM d, yyyy")
    : null;

  const timeStr = event.date && !event.isAllDay
    ? `${format(event.date, "h:mm a")}${event.endDate ? ` – ${format(event.endDate, "h:mm a")}` : ""}`
    : event.isAllDay
      ? "All day"
      : null;

  const calendarUrl = eventId
    ? `https://calendar.google.com/calendar/r/search?q=${encodeURIComponent(title)}`
    : null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center">
      <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface-900 border border-surface-700/50 rounded-2xl shadow-2xl w-[380px] max-h-[90vh] overflow-auto">
        {/* Header stripe */}
        <div className="h-2 bg-accent-500 rounded-t-2xl" />

        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-3 p-1 text-surface-500 hover:text-surface-300 transition-colors"
        >
          <X size={16} />
        </button>

        <div className="px-5 pt-4 pb-5 space-y-4">
          {/* Title */}
          <div>
            <h3 className="text-base font-semibold text-surface-100 pr-6 leading-snug">
              {title}
            </h3>
            {status && status !== "confirmed" && (
              <span className="inline-block mt-1 text-xs px-2 py-0.5 rounded-full bg-yellow-500/15 text-yellow-400 border border-yellow-500/20">
                {status}
              </span>
            )}
          </div>

          {/* Date & time */}
          {(dateStr || timeStr) && (
            <div className="flex items-start gap-3">
              <Clock size={16} className="text-surface-500 mt-0.5 shrink-0" />
              <div>
                {dateStr && <p className="text-sm text-surface-200">{dateStr}</p>}
                {timeStr && <p className="text-sm text-surface-400">{timeStr}</p>}
              </div>
            </div>
          )}

          {/* Location */}
          {location && (
            <div className="flex items-start gap-3">
              <MapPin size={16} className="text-surface-500 mt-0.5 shrink-0" />
              <p className="text-sm text-surface-300">{location}</p>
            </div>
          )}

          {/* Description */}
          {descriptionHtml && (
            <div className="flex items-start gap-3">
              <FileText size={16} className="text-surface-500 mt-0.5 shrink-0" />
              <div
                className="text-sm text-surface-400 break-words leading-relaxed [&_a]:text-accent-400 [&_a:hover]:underline [&_b]:font-semibold [&_b]:text-surface-300 [&_strong]:font-semibold [&_strong]:text-surface-300 [&_i]:italic [&_em]:italic [&_br]:block [&_p]:mb-1 [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_li]:mb-0.5"
                dangerouslySetInnerHTML={{ __html: descriptionHtml }}
              />
            </div>
          )}

          {/* Organizer */}
          {organizer && (
            <div className="flex items-start gap-3">
              <User size={16} className="text-surface-500 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs text-surface-600 uppercase tracking-wider">Organizer</p>
                <p className="text-sm text-surface-300">{organizer}</p>
              </div>
            </div>
          )}

          {/* Attendees */}
          {attendees && (
            <div className="flex items-start gap-3">
              <User size={16} className="text-surface-500 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs text-surface-600 uppercase tracking-wider">Attendees</p>
                <p className="text-sm text-surface-400">{attendees}</p>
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
                className="flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
              >
                <Video size={16} />
                Join with Google Meet
              </a>
            )}
            {calendarUrl && (
              <a
                href={calendarUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 px-4 py-2 text-sm text-surface-300 hover:text-surface-100 bg-surface-800 hover:bg-surface-700 rounded-lg transition-colors"
              >
                <ExternalLink size={14} />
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

function CreateMenu() {
  const [mode, setMode] = useState<CreateMode>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const handleSave = async () => {
    if (!title.trim()) {
      setError("Title is required");
      return;
    }
    setSaving(true);
    setError(null);

    try {
      const msgType = mode === "task" ? "CREATE_TASK" : "CREATE_CALENDAR_EVENT";
      const payload =
        mode === "task"
          ? { title: title.trim(), notes: description, due: startDate ? new Date(startDate).toISOString() : undefined }
          : {
              summary: title.trim(),
              description,
              location,
              startDateTime: new Date(startDate).toISOString(),
              endDateTime: new Date(endDate).toISOString(),
              allDay,
            };

      const response = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
        chrome.runtime.sendMessage({ type: msgType, payload }, resolve);
      });

      if (!response.ok) {
        setError(response.error || "Failed to create");
        return;
      }
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setSaving(false);
    }
  };

  // Inline form when creating — portaled to body
  if (mode) {
    return createPortal(
      <div className="fixed inset-0 z-[200] flex items-center justify-center">
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={reset} />
        <div className="relative bg-surface-900 border border-surface-700/50 rounded-2xl shadow-2xl w-[360px] max-h-[90vh] overflow-auto">
          <div className="h-2 bg-accent-500 rounded-t-2xl" />
          <button onClick={reset} className="absolute top-4 right-3 p-1 text-surface-500 hover:text-surface-300 transition-colors">
            <X size={16} />
          </button>

          <div className="px-5 pt-4 pb-5 space-y-3">
            <h3 className="text-sm font-semibold text-surface-100">
              {mode === "task" ? "New Task" : "New Event"}
            </h3>

            <input
              autoFocus
              placeholder={mode === "task" ? "Task title" : "Event title"}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-surface-800 border border-surface-700/50 rounded-lg px-3 py-2 text-sm text-surface-100 placeholder:text-surface-600 outline-none focus:border-accent-500/50"
            />

            {mode === "event" && (
              <>
                <div className="flex items-center gap-2">
                  <label className="text-xs text-surface-400 flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allDay}
                      onChange={(e) => setAllDay(e.target.checked)}
                      className="rounded border-surface-600 bg-surface-800 text-accent-500"
                    />
                    All day
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs text-surface-500 uppercase tracking-wider">Start</label>
                    <input
                      type={allDay ? "date" : "datetime-local"}
                      value={allDay ? startDate.split("T")[0] : startDate}
                      onChange={(e) => setStartDate(allDay ? e.target.value + "T00:00" : e.target.value)}
                      className="w-full bg-surface-800 border border-surface-700/50 rounded-lg px-2 py-1.5 text-xs text-surface-200 outline-none focus:border-accent-500/50"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-surface-500 uppercase tracking-wider">End</label>
                    <input
                      type={allDay ? "date" : "datetime-local"}
                      value={allDay ? endDate.split("T")[0] : endDate}
                      onChange={(e) => setEndDate(allDay ? e.target.value + "T00:00" : e.target.value)}
                      className="w-full bg-surface-800 border border-surface-700/50 rounded-lg px-2 py-1.5 text-xs text-surface-200 outline-none focus:border-accent-500/50"
                    />
                  </div>
                </div>

                <input
                  placeholder="Location (optional)"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full bg-surface-800 border border-surface-700/50 rounded-lg px-3 py-2 text-sm text-surface-100 placeholder:text-surface-600 outline-none focus:border-accent-500/50"
                />
              </>
            )}

            {mode === "task" && (
              <div>
                <label className="text-xs text-surface-500 uppercase tracking-wider">Due date</label>
                <input
                  type="date"
                  value={startDate.split("T")[0]}
                  onChange={(e) => setStartDate(e.target.value + "T00:00")}
                  className="w-full bg-surface-800 border border-surface-700/50 rounded-lg px-2 py-1.5 text-xs text-surface-200 outline-none focus:border-accent-500/50"
                />
              </div>
            )}

            <textarea
              placeholder={mode === "task" ? "Notes (optional)" : "Description (optional)"}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              className="w-full bg-surface-800 border border-surface-700/50 rounded-lg px-3 py-2 text-sm text-surface-100 placeholder:text-surface-600 outline-none focus:border-accent-500/50 resize-none"
            />

            {error && (
              <p className="text-xs text-red-400">{error}</p>
            )}

            <div className="flex gap-2 pt-1">
              <button
                onClick={reset}
                className="flex-1 px-3 py-2 text-sm text-surface-300 bg-surface-800 hover:bg-surface-700 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex-1 px-3 py-2 text-sm font-medium text-white bg-accent-500 hover:bg-accent-400 disabled:opacity-50 rounded-lg transition-colors"
              >
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </div>
      </div>,
      document.body,
    );
  }

  // FAB + dropdown
  return (
    <div className="absolute bottom-3 right-10 z-40">
      {menuOpen && (
        <>
          <div className="fixed inset-0" onClick={() => setMenuOpen(false)} />
          <div className="absolute bottom-full right-0 mb-2 bg-surface-900 border border-surface-700/50 rounded-xl shadow-2xl py-1.5 min-w-[180px]">
            <button
              onClick={() => { setMode("event"); setMenuOpen(false); }}
              className="flex items-center gap-2.5 px-4 py-2 text-sm text-surface-300 hover:bg-surface-800 hover:text-surface-100 transition-colors w-full text-left"
            >
              <span className="text-surface-500"><CalendarPlus size={16} /></span>
              Event
            </button>
            <button
              onClick={() => { setMode("task"); setMenuOpen(false); }}
              className="flex items-center gap-2.5 px-4 py-2 text-sm text-surface-300 hover:bg-surface-800 hover:text-surface-100 transition-colors w-full text-left"
            >
              <span className="text-surface-500"><ListChecks size={16} /></span>
              Task
            </button>
          </div>
        </>
      )}
      <button
        onClick={() => setMenuOpen(!menuOpen)}
        className={cn(
          "w-9 h-9 rounded-full flex items-center justify-center shadow-lg transition-all",
          "bg-accent-500 hover:bg-accent-400 text-white",
          menuOpen && "rotate-45",
        )}
      >
        <Plus size={20} />
      </button>
    </div>
  );
}

function toLocalDatetime(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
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
