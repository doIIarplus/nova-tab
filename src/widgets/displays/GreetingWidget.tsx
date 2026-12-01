import { useState, useEffect, useMemo } from "react";
import { cn } from "@/lib/cn.js";
import type { WidgetConfig } from "@/core/types/widget.js";

function getTimeGreeting(hour = new Date().getHours()): string {
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  if (hour < 21) return "Good evening";
  return "Good night";
}

const EMPTY: string[] = [];

export function GreetingWidget({ config }: { config: WidgetConfig }) {
  const name = ((config.displayOptions.name as string) || "").trim();
  // Stable fallback: `?? []` minted a new array every render, which re-created
  // the pool callback, whose effect called setPool(new array) → re-render →
  // new [] … an endless render loop on every default greeting widget.
  const customGreetings = (config.displayOptions.customGreetings as string[] | undefined) ?? EMPTY;
  const cycleInterval = (config.displayOptions.cycleIntervalSec as number) ?? 10;
  const showTimeGreeting = (config.displayOptions.showTimeGreeting as boolean) ?? true;
  const greetingStyle = (config.displayOptions.greetingStyle as string) ?? "default";

  // Time-of-day greeting only changes at a handful of hour boundaries; track
  // the greeting string itself so the pool only rebuilds when it changes.
  const [timeGreeting, setTimeGreeting] = useState(() => getTimeGreeting());
  useEffect(() => {
    const tick = () => setTimeGreeting(getTimeGreeting());
    const timer = setInterval(tick, 60_000);
    // Background tabs throttle timers — catch up as soon as the tab is shown.
    const onVisible = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const customKey = customGreetings.join("\u0000");
  const pool = useMemo(() => {
    const p: string[] = [];
    if (showTimeGreeting) p.push(timeGreeting);
    p.push(...customGreetings.map((g) => g.trim()).filter(Boolean));
    return p.length > 0 ? p : [timeGreeting];
    // customKey stands in for customGreetings' contents
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showTimeGreeting, timeGreeting, customKey]);

  const [index, setIndex] = useState(0);
  const [fading, setFading] = useState(false);

  // Cycle through greetings
  useEffect(() => {
    if (pool.length <= 1) return;
    const ms = Math.max(3, Number(cycleInterval) || 10) * 1000;
    let fadeTimer: ReturnType<typeof setTimeout> | undefined;
    const timer = setInterval(() => {
      setFading(true);
      fadeTimer = setTimeout(() => {
        setIndex((i) => (i + 1) % pool.length);
        setFading(false);
      }, 300);
    }, ms);
    return () => {
      clearInterval(timer);
      // The inner fade timeout previously outlived unmount / config changes.
      if (fadeTimer) clearTimeout(fadeTimer);
      setFading(false);
    };
  }, [pool.length, cycleInterval]);

  const currentGreeting = pool[index % pool.length] ?? timeGreeting;

  const styleCls =
    greetingStyle === "bold"
      ? "text-4xl font-semibold text-surface-50 tracking-tight"
      : greetingStyle === "subtle"
        ? "text-2xl font-light text-surface-400 italic"
        : "text-3xl font-light text-surface-100 tracking-tight";

  return (
    <div className="h-full flex items-center justify-center px-2 overflow-hidden">
      <h1
        className={cn(
          styleCls,
          "text-center text-balance leading-tight line-clamp-2",
          "transition-opacity duration-300",
          fading ? "opacity-0" : "opacity-100",
        )}
      >
        {currentGreeting}
        {name && (
          <span className={greetingStyle === "bold" ? "text-surface-300" : "text-surface-400"}>
            , {name}
          </span>
        )}
      </h1>
    </div>
  );
}
