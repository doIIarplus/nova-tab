import { useState, useEffect, useMemo } from "react";
import { format } from "date-fns";
import type { WidgetConfig } from "@/core/types/widget.js";

interface ClockZone {
  label: string;
  timeZone: string;
}

const NO_ZONES: ClockZone[] = [];

/**
 * Current time, re-rendered on the *boundary* of each step (second/minute).
 * A free-running setInterval drifts, so the seconds display skipped/doubled
 * and the no-seconds clock could lag the real minute by up to 10s. Background
 * tabs also throttle timers, so we resync whenever the tab becomes visible.
 */
function useAlignedNow(stepMs: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      const delay = stepMs - (Date.now() % stepMs) + 20;
      timer = setTimeout(() => {
        setNow(new Date());
        schedule();
      }, delay);
    };
    const resync = () => {
      if (document.visibilityState !== "visible") return;
      if (timer) clearTimeout(timer);
      setNow(new Date());
      schedule();
    };
    setNow(new Date());
    schedule();
    document.addEventListener("visibilitychange", resync);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", resync);
    };
  }, [stepMs]);
  return now;
}

export function ClockWidget({ config }: { config: WidgetConfig }) {
  const use24h = (config.displayOptions.use24h as boolean) ?? false;
  const showSeconds = (config.displayOptions.showSeconds as boolean) ?? true;
  const showDate = (config.displayOptions.showDate as boolean) ?? true;
  const clockStyle = (config.displayOptions.clockStyle as string) ?? "default";
  const extraZones = (config.displayOptions.extraTimezones as ClockZone[] | undefined) ?? NO_ZONES;

  const now = useAlignedNow(showSeconds ? 1000 : 60_000);

  return (
    // Size container: the hero digits scale with the cell (cqw/cqh) so a
    // small clock no longer overflows its widget.
    <div
      className="h-full w-full flex flex-col items-center justify-center gap-2 overflow-hidden"
      style={{ containerType: "size" }}
    >
      {clockStyle === "minimal" ? (
        <MinimalClock now={now} use24h={use24h} showSeconds={showSeconds} showDate={showDate} />
      ) : clockStyle === "compact" ? (
        <CompactClock now={now} use24h={use24h} showSeconds={showSeconds} showDate={showDate} />
      ) : (
        <DefaultClock now={now} use24h={use24h} showSeconds={showSeconds} showDate={showDate} />
      )}

      {extraZones.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-2">
          {extraZones.map((zone, i) => (
            <ZoneClock key={`${zone.timeZone}-${i}`} zone={zone} now={now} use24h={use24h} />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Clock styles ──────────────────────────────────

interface ClockProps {
  now: Date;
  use24h: boolean;
  showSeconds: boolean;
  showDate: boolean;
}

function DefaultClock({ now, use24h, showSeconds, showDate }: ClockProps) {
  const timeFormat = use24h ? "HH:mm" : "h:mm";
  const ampm = !use24h ? format(now, "a") : null;

  return (
    <>
      <time
        dateTime={now.toISOString()}
        className="flex items-baseline gap-1 leading-none"
        // text-5xl at full size; shrinks with the cell, never below 16px.
        style={{ fontSize: "clamp(1rem, min(22cqw, 45cqh), 3rem)" }}
      >
        <span className="font-extralight tracking-tight text-surface-50 tabular-nums">
          {format(now, timeFormat)}
        </span>
        {showSeconds && (
          <span
            className="font-light text-surface-400 tabular-nums"
            style={{ fontSize: "max(0.75rem, 0.375em)" }}
          >
            {format(now, ":ss")}
          </span>
        )}
        {ampm && (
          <span
            className="font-medium text-surface-400 ml-1"
            style={{ fontSize: "max(0.75rem, 0.3em)" }}
          >
            {ampm}
          </span>
        )}
      </time>
      {showDate && (
        <span className="text-sm text-surface-300 truncate max-w-full px-2">
          {format(now, "EEEE, MMMM d")}
        </span>
      )}
    </>
  );
}

function MinimalClock({ now, use24h, showSeconds, showDate }: ClockProps) {
  const timeFormat = use24h ? "HH:mm" : "h:mm";

  return (
    <>
      <time
        dateTime={now.toISOString()}
        className="font-thin tracking-tighter text-surface-50 tabular-nums leading-none"
        // text-7xl at full size.
        style={{ fontSize: "clamp(1.25rem, min(28cqw, 55cqh), 4.5rem)" }}
      >
        {format(now, timeFormat)}
        {showSeconds && (
          <span className="text-surface-500" style={{ fontSize: "max(0.75rem, 0.42em)" }}>
            {format(now, ":ss")}
          </span>
        )}
      </time>
      {showDate && (
        <span className="text-sm text-surface-400 truncate max-w-full px-2">
          {format(now, "EEE, MMM d")}
        </span>
      )}
    </>
  );
}

function CompactClock({ now, use24h, showSeconds, showDate }: ClockProps) {
  const timeFormat = use24h
    ? showSeconds ? "HH:mm:ss" : "HH:mm"
    : showSeconds ? "h:mm:ss a" : "h:mm a";

  return (
    <>
      <time
        dateTime={now.toISOString()}
        className="font-medium text-surface-50 tabular-nums leading-tight"
        // text-2xl at full size.
        style={{ fontSize: "clamp(0.875rem, min(14cqw, 40cqh), 1.5rem)" }}
      >
        {format(now, timeFormat)}
      </time>
      {showDate && (
        <span className="text-xs text-surface-400 truncate max-w-full px-2">
          {format(now, "EEEE, MMMM d, yyyy")}
        </span>
      )}
    </>
  );
}

// ─── Timezone sub-clock ─────────────────────────────

const localDayFmt = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" });

function ZoneClock({ zone, now, use24h }: { zone: ClockZone; now: Date; use24h: boolean }) {
  // Build formatters once per zone. An invalid IANA zone makes the
  // Intl.DateTimeFormat constructor throw a RangeError, which used to take
  // down the whole clock widget.
  const formatters = useMemo(() => {
    try {
      return {
        time: new Intl.DateTimeFormat(undefined, {
          hour: "numeric",
          minute: "2-digit",
          hour12: !use24h,
          timeZone: zone.timeZone,
        }),
        day: new Intl.DateTimeFormat("en-CA", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          timeZone: zone.timeZone,
        }),
      };
    } catch {
      return null;
    }
  }, [zone.timeZone, use24h]);

  if (!formatters) {
    return (
      <div className="flex items-baseline gap-1.5" title={`Unknown time zone "${zone.timeZone}"`}>
        <span className="text-xs text-surface-400">{zone.label || zone.timeZone}</span>
        <span className="text-sm text-surface-500">—</span>
      </div>
    );
  }

  // Calendar-day offset vs local ("+1d" when it's already tomorrow there).
  const zoneDay = Date.parse(formatters.day.format(now));
  const localDay = Date.parse(localDayFmt.format(now));
  const dayDiff = Math.round((zoneDay - localDay) / 86_400_000);

  return (
    <div className="flex items-baseline gap-1.5">
      <span className="text-xs text-surface-400">{zone.label || zone.timeZone}</span>
      <span className="text-sm text-surface-200 tabular-nums">{formatters.time.format(now)}</span>
      {dayDiff !== 0 && Number.isFinite(dayDiff) && (
        <span className="text-xs text-surface-500 tabular-nums">
          {dayDiff > 0 ? `+${dayDiff}d` : `${dayDiff}d`}
        </span>
      )}
    </div>
  );
}
