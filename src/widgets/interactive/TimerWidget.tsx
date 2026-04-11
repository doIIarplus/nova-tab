import { useState, useEffect, useRef, useCallback } from "react";
import type { WidgetConfig } from "@/core/types/widget.js";
import { Play, Pause, RotateCcw, Plus, Minus } from "lucide-react";
import { cn } from "@/lib/cn.js";

const PRESETS = [
  { label: "1m", seconds: 60 },
  { label: "5m", seconds: 300 },
  { label: "10m", seconds: 600 },
  { label: "15m", seconds: 900 },
  { label: "25m", seconds: 1500 },
  { label: "30m", seconds: 1800 },
];

export function TimerWidget({ config }: { config: WidgetConfig }) {
  const [totalSeconds, setTotalSeconds] = useState(300); // 5 min default
  const [remaining, setRemaining] = useState(300);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const endTimeRef = useRef<number>(0);

  // Use wall-clock time to avoid drift
  useEffect(() => {
    if (!running) return;
    endTimeRef.current = Date.now() + remaining * 1000;

    intervalRef.current = setInterval(() => {
      const left = Math.max(0, Math.round((endTimeRef.current - Date.now()) / 1000));
      setRemaining(left);
      if (left <= 0) {
        setRunning(false);
        setFinished(true);
        if (intervalRef.current) clearInterval(intervalRef.current);
      }
    }, 200);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [running]);

  const toggle = useCallback(() => {
    if (finished) return;
    if (remaining <= 0) return;
    setRunning((r) => !r);
  }, [finished, remaining]);

  const reset = useCallback(() => {
    setRunning(false);
    setFinished(false);
    setRemaining(totalSeconds);
  }, [totalSeconds]);

  const adjustTime = useCallback((delta: number) => {
    if (running) return;
    const newTotal = Math.max(0, totalSeconds + delta);
    setTotalSeconds(newTotal);
    setRemaining(newTotal);
    setFinished(false);
  }, [running, totalSeconds]);

  const selectPreset = useCallback((seconds: number) => {
    if (running) return;
    setTotalSeconds(seconds);
    setRemaining(seconds);
    setFinished(false);
  }, [running]);

  // Format time
  const hours = Math.floor(remaining / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);
  const seconds = remaining % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");

  // Progress ring
  const progress = totalSeconds > 0 ? remaining / totalSeconds : 0;
  const radius = 54;
  const strokeWidth = 5;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  return (
    <div className="h-full flex flex-col items-center justify-center gap-3">
      {/* Ring + time */}
      <div className="relative">
        <svg width={130} height={130} className="-rotate-90">
          <circle
            cx={65} cy={65} r={radius}
            fill="none" stroke="currentColor" strokeWidth={strokeWidth}
            className="text-surface-800"
          />
          <circle
            cx={65} cy={65} r={radius}
            fill="none"
            stroke={finished ? "#ef4444" : "#6366f1"}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: running ? "none" : "stroke-dashoffset 0.3s ease" }}
          />
        </svg>
        <div className={cn(
          "absolute inset-0 flex items-center justify-center tabular-nums",
          finished && "animate-pulse",
        )}>
          <span className={cn(
            "text-2xl font-light",
            finished ? "text-red-400" : "text-surface-100",
          )}>
            {hours > 0 && `${hours}:`}{pad(minutes)}:{pad(seconds)}
          </span>
        </div>
      </div>

      {/* Adjust buttons (only when stopped) */}
      {!running && (
        <div className="flex items-center gap-2">
          <button
            onClick={() => adjustTime(-60)}
            className="p-1.5 rounded-lg text-surface-400 hover:text-surface-200 hover:bg-surface-800 transition-colors cursor-pointer"
            title="−1 minute"
          >
            <Minus size={14} />
          </button>
          <span className="text-xs text-surface-500 w-8 text-center tabular-nums">
            {Math.floor(totalSeconds / 60)}m
          </span>
          <button
            onClick={() => adjustTime(60)}
            className="p-1.5 rounded-lg text-surface-400 hover:text-surface-200 hover:bg-surface-800 transition-colors cursor-pointer"
            title="+1 minute"
          >
            <Plus size={14} />
          </button>
        </div>
      )}

      {/* Controls */}
      <div className="flex items-center gap-2">
        <button
          onClick={toggle}
          disabled={finished && remaining <= 0}
          className={cn(
            "flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer",
            running
              ? "bg-surface-800 text-surface-200 hover:bg-surface-700"
              : "bg-accent-500/20 text-accent-400 hover:bg-accent-500/30",
            finished && "opacity-50 cursor-not-allowed",
          )}
        >
          {running ? <Pause size={14} /> : <Play size={14} />}
          {running ? "Pause" : "Start"}
        </button>
        <button
          onClick={reset}
          className="p-2 rounded-lg text-surface-400 hover:text-surface-200 hover:bg-surface-800 transition-colors cursor-pointer"
          title="Reset"
        >
          <RotateCcw size={14} />
        </button>
      </div>

      {/* Presets */}
      {!running && (
        <div className="flex flex-wrap justify-center gap-1">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              onClick={() => selectPreset(p.seconds)}
              className={cn(
                "px-2 py-0.5 rounded text-[10px] transition-colors cursor-pointer",
                totalSeconds === p.seconds
                  ? "bg-accent-500/20 text-accent-400"
                  : "text-surface-500 hover:text-surface-300 hover:bg-surface-800",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
