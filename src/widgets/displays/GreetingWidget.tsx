import { useState, useEffect, useCallback } from "react";
import { cn } from "@/lib/cn.js";
import type { WidgetConfig } from "@/core/types/widget.js";

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  if (hour < 21) return "Good evening";
  return "Good night";
}

export function GreetingWidget({ config }: { config: WidgetConfig }) {
  const name = (config.displayOptions.name as string) || "";
  const customGreetings = (config.displayOptions.customGreetings as string[]) ?? [];
  const cycleInterval = (config.displayOptions.cycleIntervalSec as number) ?? 10;
  const showTimeGreeting = (config.displayOptions.showTimeGreeting as boolean) ?? true;
  const greetingStyle = (config.displayOptions.greetingStyle as string) ?? "default";

  // Build the pool of greetings to cycle through
  const buildPool = useCallback(() => {
    const pool: string[] = [];
    if (showTimeGreeting) pool.push(getTimeGreeting());
    pool.push(...customGreetings.filter((g) => g.trim()));
    return pool.length > 0 ? pool : [getTimeGreeting()];
  }, [showTimeGreeting, customGreetings]);

  const [pool, setPool] = useState(buildPool);
  const [index, setIndex] = useState(0);
  const [fading, setFading] = useState(false);

  // Rebuild pool when config changes or time-of-day greeting changes
  useEffect(() => {
    setPool(buildPool());
  }, [buildPool]);

  // Update time greeting every minute
  useEffect(() => {
    const timer = setInterval(() => {
      setPool(buildPool());
    }, 60_000);
    return () => clearInterval(timer);
  }, [buildPool]);

  // Cycle through greetings
  useEffect(() => {
    if (pool.length <= 1) return;
    const ms = Math.max(3, cycleInterval) * 1000;
    const timer = setInterval(() => {
      setFading(true);
      setTimeout(() => {
        setIndex((i) => (i + 1) % pool.length);
        setFading(false);
      }, 300);
    }, ms);
    return () => clearInterval(timer);
  }, [pool.length, cycleInterval]);

  const currentGreeting = pool[index % pool.length] ?? getTimeGreeting();

  const styleCls =
    greetingStyle === "bold"
      ? "text-4xl font-semibold text-surface-100 tracking-tight"
      : greetingStyle === "subtle"
        ? "text-2xl font-light text-surface-400 tracking-wider italic"
        : "text-3xl font-light text-surface-200 tracking-wide";

  return (
    <div className="h-full flex items-center justify-center">
      <h1
        className={cn(
          styleCls,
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
