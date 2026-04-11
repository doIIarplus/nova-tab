import { useState, useEffect, useRef, useCallback } from "react";
import type { WidgetConfig } from "@/core/types/widget.js";
import { Play, Pause, RotateCcw, Flag } from "lucide-react";
import { cn } from "@/lib/cn.js";

export function StopwatchWidget({ config }: { config: WidgetConfig }) {
  const [elapsed, setElapsed] = useState(0); // ms
  const [running, setRunning] = useState(false);
  const [laps, setLaps] = useState<number[]>([]);
  const startTimeRef = useRef(0);
  const accumulatedRef = useRef(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!running) return;
    startTimeRef.current = Date.now();

    intervalRef.current = setInterval(() => {
      setElapsed(accumulatedRef.current + (Date.now() - startTimeRef.current));
    }, 50);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [running]);

  const toggle = useCallback(() => {
    if (running) {
      // Pause
      accumulatedRef.current += Date.now() - startTimeRef.current;
      setRunning(false);
    } else {
      // Start
      setRunning(true);
    }
  }, [running]);

  const reset = useCallback(() => {
    setRunning(false);
    setElapsed(0);
    accumulatedRef.current = 0;
    setLaps([]);
  }, []);

  const lap = useCallback(() => {
    if (!running) return;
    setLaps((prev) => [...prev, elapsed]);
  }, [running, elapsed]);

  // Format elapsed time
  const totalMs = elapsed;
  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const seconds = Math.floor((totalMs % 60_000) / 1_000);
  const centiseconds = Math.floor((totalMs % 1_000) / 10);
  const pad = (n: number, d = 2) => n.toString().padStart(d, "0");

  const formatMs = (ms: number) => {
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    const s = Math.floor((ms % 60_000) / 1_000);
    const cs = Math.floor((ms % 1_000) / 10);
    return h > 0
      ? `${h}:${pad(m)}:${pad(s)}.${pad(cs)}`
      : `${pad(m)}:${pad(s)}.${pad(cs)}`;
  };

  return (
    <div className="h-full flex flex-col items-center justify-center gap-3">
      {/* Time display */}
      <div className="text-center">
        <span className="text-3xl font-light tabular-nums text-surface-100">
          {hours > 0 && `${hours}:`}
          {pad(minutes)}:{pad(seconds)}
          <span className="text-lg text-surface-400">.{pad(centiseconds)}</span>
        </span>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-2">
        <button
          onClick={toggle}
          className={cn(
            "flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer",
            running
              ? "bg-surface-800 text-surface-200 hover:bg-surface-700"
              : "bg-accent-500/20 text-accent-400 hover:bg-accent-500/30",
          )}
        >
          {running ? <Pause size={14} /> : <Play size={14} />}
          {running ? "Stop" : elapsed > 0 ? "Resume" : "Start"}
        </button>

        {running && (
          <button
            onClick={lap}
            className="flex items-center gap-1 px-3 py-2 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer"
            title="Lap"
          >
            <Flag size={14} />
            Lap
          </button>
        )}

        {(elapsed > 0 && !running) && (
          <button
            onClick={reset}
            className="p-2 rounded-lg text-surface-400 hover:text-surface-200 hover:bg-surface-800 transition-colors cursor-pointer"
            title="Reset"
          >
            <RotateCcw size={14} />
          </button>
        )}
      </div>

      {/* Laps */}
      {laps.length > 0 && (
        <div className="w-full max-h-32 overflow-auto px-2">
          <div className="space-y-0.5">
            {laps.map((lapTime, i) => {
              const splitTime = i > 0 ? lapTime - laps[i - 1]! : lapTime;
              return (
                <div
                  key={i}
                  className="flex items-center justify-between text-xs py-1 border-b border-surface-800/50 last:border-0"
                >
                  <span className="text-surface-400">Lap {i + 1}</span>
                  <div className="flex items-center gap-3 tabular-nums">
                    <span className="text-surface-500">{formatMs(splitTime)}</span>
                    <span className="text-surface-200 font-medium">{formatMs(lapTime)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
