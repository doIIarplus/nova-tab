import { useState, useEffect } from "react";
import { format } from "date-fns";
import type { WidgetConfig } from "@/core/types/widget.js";

interface ClockZone {
  label: string;
  timeZone: string;
}

export function ClockWidget({ config }: { config: WidgetConfig }) {
  const [now, setNow] = useState(new Date());
  const use24h = (config.displayOptions.use24h as boolean) ?? false;
  const showSeconds = (config.displayOptions.showSeconds as boolean) ?? true;
  const showDate = (config.displayOptions.showDate as boolean) ?? true;
  const clockStyle = (config.displayOptions.clockStyle as string) ?? "default";
  const extraZones = (config.displayOptions.extraTimezones as ClockZone[]) ?? [];

  useEffect(() => {
    const interval = showSeconds ? 1000 : 10_000;
    const timer = setInterval(() => setNow(new Date()), interval);
    return () => clearInterval(timer);
  }, [showSeconds]);

  return (
    <div className="h-full flex flex-col items-center justify-center gap-2">
      {clockStyle === "minimal" ? (
        <MinimalClock now={now} use24h={use24h} showSeconds={showSeconds} showDate={showDate} />
      ) : clockStyle === "compact" ? (
        <CompactClock now={now} use24h={use24h} showSeconds={showSeconds} showDate={showDate} />
      ) : (
        <DefaultClock now={now} use24h={use24h} showSeconds={showSeconds} showDate={showDate} />
      )}

      {extraZones.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          {extraZones.map((zone, i) => (
            <ZoneClock key={i} zone={zone} now={now} use24h={use24h} />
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
      <div className="flex items-baseline gap-1">
        <span className="text-5xl font-extralight tracking-tight text-surface-100 tabular-nums">
          {format(now, timeFormat)}
        </span>
        {showSeconds && (
          <span className="text-lg font-light text-surface-100/60 tabular-nums">
            {format(now, ":ss")}
          </span>
        )}
        {ampm && (
          <span className="text-sm font-medium text-surface-400 uppercase ml-1">
            {ampm}
          </span>
        )}
      </div>
      {showDate && (
        <span className="text-sm text-surface-400 font-light">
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
      <span className="text-7xl font-thin tracking-tighter text-surface-100 tabular-nums">
        {format(now, timeFormat)}
        {showSeconds && (
          <span className="text-3xl text-surface-100/40">{format(now, ":ss")}</span>
        )}
      </span>
      {showDate && (
        <span className="text-xs text-surface-500 uppercase tracking-widest font-light">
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
      <span className="text-2xl font-medium text-surface-100 tabular-nums tracking-wide">
        {format(now, timeFormat)}
      </span>
      {showDate && (
        <span className="text-xs text-surface-400">
          {format(now, "EEEE, MMMM d, yyyy")}
        </span>
      )}
    </>
  );
}

// ─── Timezone sub-clock ─────────────────────────────

function ZoneClock({ zone, now, use24h }: { zone: ClockZone; now: Date; use24h: boolean }) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: !use24h,
    timeZone: zone.timeZone,
  });
  const timeStr = formatter.format(now);

  return (
    <div className="flex items-baseline gap-1.5">
      <span className="text-[10px] text-surface-500 uppercase tracking-wider">{zone.label}</span>
      <span className="text-sm text-surface-300 tabular-nums">{timeStr}</span>
    </div>
  );
}
