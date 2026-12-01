import { useState, useEffect, useCallback } from "react";
import type { WidgetConfig } from "@/core/types/widget.js";
import { Play, Pause, RotateCcw, Flag } from "lucide-react";
import { cn } from "@/lib/cn.js";

// ─── Persisted state ─────────────────────────────────────
// Elapsed time is `accumulatedMs + (now - startedAt)`, so the stopwatch keeps
// counting correctly through background throttling, tab close/reopen and
// widget remounts. Stored in localStorage (shared by every new tab).

interface StopwatchState {
  /** Epoch ms of the current run; null while stopped. */
  startedAt: number | null;
  /** Time banked from earlier runs. */
  accumulatedMs: number;
  /** Cumulative elapsed time at each lap. */
  laps: number[];
}

const EMPTY: StopwatchState = { startedAt: null, accumulatedMs: 0, laps: [] };
const MAX_LAPS = 99;
const storageKey = (id: string) => `nova-tab-stopwatch:${id}`;

function readState(id: string): StopwatchState {
  try {
    const raw = localStorage.getItem(storageKey(id));
    if (!raw) return EMPTY;
    const v = JSON.parse(raw) as Partial<StopwatchState>;
    return {
      startedAt: typeof v.startedAt === "number" ? v.startedAt : null,
      accumulatedMs: typeof v.accumulatedMs === "number" && v.accumulatedMs >= 0 ? v.accumulatedMs : 0,
      laps: Array.isArray(v.laps) ? v.laps.filter((n): n is number => typeof n === "number") : [],
    };
  } catch {
    return EMPTY;
  }
}

function writeState(id: string, state: StopwatchState) {
  try {
    if (state.startedAt === null && state.accumulatedMs === 0 && state.laps.length === 0) {
      localStorage.removeItem(storageKey(id));
    } else {
      localStorage.setItem(storageKey(id), JSON.stringify(state));
    }
  } catch {
    // Storage unavailable — still works for this tab.
  }
}

const pad = (n: number, d = 2) => n.toString().padStart(d, "0");

function formatMs(ms: number) {
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1_000);
  const cs = Math.floor((ms % 1_000) / 10);
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}.${pad(cs)}` : `${pad(m)}:${pad(s)}.${pad(cs)}`;
}

export function StopwatchWidget({ config }: { config: WidgetConfig }) {
  const id = config.instanceId;
  const [state, setState] = useState<StopwatchState>(() => readState(id));
  const [now, setNow] = useState(() => Date.now());

  const update = useCallback(
    (fn: (s: StopwatchState) => StopwatchState) => {
      setState((prev) => {
        const next = fn(prev);
        writeState(id, next);
        return next;
      });
    },
    [id],
  );

  // Follow starts/stops made in other tabs.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKey(id)) setState(readState(id));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [id]);

  const running = state.startedAt !== null;
  const elapsed = state.accumulatedMs + (state.startedAt !== null ? Math.max(0, now - state.startedAt) : 0);

  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    const interval = setInterval(tick, 50);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [running]);

  const toggle = useCallback(() => {
    const t = Date.now();
    setNow(t);
    update((s) =>
      s.startedAt !== null
        ? { ...s, accumulatedMs: s.accumulatedMs + Math.max(0, t - s.startedAt), startedAt: null }
        : { ...s, startedAt: t },
    );
  }, [update]);

  const reset = useCallback(() => {
    setNow(Date.now());
    update(() => EMPTY);
  }, [update]);

  // Read the clock at the moment of the click (the rendered value can be up
  // to one tick stale).
  const lap = useCallback(() => {
    const t = Date.now();
    setNow(t);
    update((s) => {
      if (s.startedAt === null || s.laps.length >= MAX_LAPS) return s;
      return { ...s, laps: [...s.laps, s.accumulatedMs + Math.max(0, t - s.startedAt)] };
    });
  }, [update]);

  const hours = Math.floor(elapsed / 3_600_000);
  const minutes = Math.floor((elapsed % 3_600_000) / 60_000);
  const seconds = Math.floor((elapsed % 60_000) / 1_000);
  const centiseconds = Math.floor((elapsed % 1_000) / 10);

  return (
    <div className="h-full flex flex-col items-center justify-center gap-3">
      {/* Time display */}
      <div className="text-center" role="timer" aria-label={`${formatMs(elapsed)} elapsed`}>
        <span className="text-3xl font-light tabular-nums tracking-tight text-surface-50">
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
            "flex items-center gap-1.5 h-9 px-4 rounded-lg text-sm font-medium transition-colors cursor-pointer min-w-[104px] justify-center",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
            running
              ? "bg-surface-800 text-surface-100 hover:bg-surface-700"
              : "bg-accent-500/20 text-accent-400 hover:bg-accent-500/30",
          )}
        >
          {running ? <Pause size={14} /> : <Play size={14} />}
          {running ? "Stop" : elapsed > 0 ? "Resume" : "Start"}
        </button>

        {running ? (
          <button
            onClick={lap}
            disabled={state.laps.length >= MAX_LAPS}
            className="flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
          >
            <Flag size={14} />
            Lap
          </button>
        ) : (
          <button
            onClick={reset}
            disabled={elapsed === 0 && state.laps.length === 0}
            aria-label="Reset stopwatch"
            title="Reset"
            className="flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
          >
            <RotateCcw size={14} />
            Reset
          </button>
        )}
      </div>

      {/* Laps — newest first so the latest is always visible */}
      {state.laps.length > 0 && (
        <ol className="w-full max-h-32 overflow-auto px-2" aria-label="Laps">
          {state.laps
            .map((lapTime, i) => ({ lapTime, i, split: i > 0 ? lapTime - state.laps[i - 1]! : lapTime }))
            .reverse()
            .map(({ lapTime, i, split }) => (
              <li
                key={i}
                className="flex items-center justify-between text-xs py-1 border-b border-surface-800/50 last:border-0"
              >
                <span className="text-surface-400 tabular-nums">Lap {i + 1}</span>
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="text-surface-400" title="Lap time">{formatMs(split)}</span>
                  <span className="text-surface-200 font-medium" title="Total">{formatMs(lapTime)}</span>
                </div>
              </li>
            ))}
        </ol>
      )}
    </div>
  );
}
