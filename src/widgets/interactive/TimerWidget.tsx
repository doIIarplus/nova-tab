import { useState, useEffect, useCallback } from "react";
import type { WidgetConfig } from "@/core/types/widget.js";
import { Play, Pause, RotateCcw, Plus, Minus, Bell, BellOff } from "lucide-react";
import { cn } from "@/lib/cn.js";

const PRESETS = [
  { label: "1m", seconds: 60 },
  { label: "5m", seconds: 300 },
  { label: "10m", seconds: 600 },
  { label: "15m", seconds: 900 },
  { label: "25m", seconds: 1500 },
  { label: "30m", seconds: 1800 },
];

const MIN_MS = 60_000;
const MAX_MS = 24 * 3_600_000 - 60_000;
/** Don't chime for a timer that ended long ago (e.g. the tab was closed). */
const ALERT_WINDOW_MS = 5 * 60_000;

// ─── Persisted state ─────────────────────────────────────
// Wall-clock based: the countdown is `endAt - now`, so it survives background
// throttling, tab close/reopen and widget remounts without drifting. Kept in
// localStorage (shared by every new tab, synchronous, survives tab close).

interface TimerState {
  durationMs: number;
  /** Epoch ms when the countdown reaches zero; null while idle or paused. */
  endAt: number | null;
  /** Time left while idle or paused. */
  remainingMs: number;
  /** `endAt` we've already chimed for — shared across tabs so only one chimes. */
  alertedFor: number | null;
  muted: boolean;
}

const DEFAULT_STATE: TimerState = {
  durationMs: 300_000,
  endAt: null,
  remainingMs: 300_000,
  alertedFor: null,
  muted: false,
};

const storageKey = (id: string) => `nova-tab-timer:${id}`;

function readState(id: string): TimerState {
  try {
    const raw = localStorage.getItem(storageKey(id));
    if (!raw) return DEFAULT_STATE;
    const v = JSON.parse(raw) as Partial<TimerState>;
    const durationMs = typeof v.durationMs === "number" && v.durationMs > 0 ? v.durationMs : DEFAULT_STATE.durationMs;
    return {
      durationMs,
      endAt: typeof v.endAt === "number" ? v.endAt : null,
      remainingMs: typeof v.remainingMs === "number" && v.remainingMs >= 0 ? v.remainingMs : durationMs,
      alertedFor: typeof v.alertedFor === "number" ? v.alertedFor : null,
      muted: v.muted === true,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function writeState(id: string, state: TimerState) {
  try {
    localStorage.setItem(storageKey(id), JSON.stringify(state));
  } catch {
    // Storage unavailable — the timer still works for this tab.
  }
}

// ─── Chime ───────────────────────────────────────────────

let audioCtx: AudioContext | null = null;

function getAudio(): AudioContext | null {
  try {
    audioCtx ??= new AudioContext();
    return audioCtx;
  } catch {
    return null;
  }
}

/** Call from a click so the browser lets the chime play later. */
function primeAudio() {
  const ctx = getAudio();
  if (ctx?.state === "suspended") void ctx.resume().catch(() => {});
}

function playChime() {
  const ctx = getAudio();
  if (!ctx) return;
  void ctx.resume().catch(() => {});
  const t0 = ctx.currentTime + 0.05;
  [0, 0.4, 0.8].forEach((offset) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, t0 + offset);
    gain.gain.exponentialRampToValueAtTime(0.2, t0 + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.3);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0 + offset);
    osc.stop(t0 + offset + 0.32);
  });
}

function formatClock(ms: number) {
  // Round up so the display reads 00:01 until the final instant, not 00:00 a second early.
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function formatDuration(ms: number) {
  const mins = Math.round(ms / 60_000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

export function TimerWidget({ config }: { config: WidgetConfig }) {
  const id = config.instanceId;
  const [state, setState] = useState<TimerState>(() => readState(id));
  const [now, setNow] = useState(() => Date.now());

  const update = useCallback(
    (fn: (s: TimerState) => TimerState) => {
      setState((prev) => {
        const next = fn(prev);
        writeState(id, next);
        return next;
      });
    },
    [id],
  );

  // Follow starts/pauses made in other tabs.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKey(id)) setState(readState(id));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [id]);

  const finished = state.endAt !== null && state.endAt <= now;
  const running = state.endAt !== null && !finished;
  const remainingMs = state.endAt !== null ? Math.max(0, state.endAt - now) : state.remainingMs;
  const paused = !running && !finished && remainingMs < state.durationMs;

  // Tick while running; resync immediately when the tab becomes visible again.
  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    const interval = setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [running]);

  // Chime once per finish — re-read storage so a second open tab stays quiet.
  useEffect(() => {
    if (!finished || state.endAt === null) return;
    const endAt = state.endAt;
    const latest = readState(id);
    if (latest.alertedFor === endAt) {
      if (state.alertedFor !== endAt) setState(latest);
      return;
    }
    update((s) => ({ ...s, alertedFor: endAt }));
    if (!state.muted && Date.now() - endAt < ALERT_WINDOW_MS) playChime();
  }, [finished, state.endAt, state.alertedFor, state.muted, id, update]);

  const start = useCallback(() => {
    primeAudio();
    const t = Date.now();
    setNow(t);
    update((s) => {
      const left = s.remainingMs > 0 ? s.remainingMs : s.durationMs;
      return { ...s, endAt: t + left, remainingMs: left };
    });
  }, [update]);

  const pause = useCallback(() => {
    const t = Date.now();
    setNow(t);
    update((s) => (s.endAt === null ? s : { ...s, remainingMs: Math.max(0, s.endAt - t), endAt: null }));
  }, [update]);

  const reset = useCallback(() => {
    setNow(Date.now());
    update((s) => ({ ...s, endAt: null, remainingMs: s.durationMs }));
  }, [update]);

  const restart = useCallback(() => {
    primeAudio();
    const t = Date.now();
    setNow(t);
    update((s) => ({ ...s, endAt: t + s.durationMs, remainingMs: s.durationMs }));
  }, [update]);

  const setDuration = useCallback(
    (ms: number) => {
      const d = Math.min(MAX_MS, Math.max(MIN_MS, ms));
      update((s) => ({ ...s, durationMs: d, remainingMs: d, endAt: null }));
    },
    [update],
  );

  // Progress ring
  const progress = state.durationMs > 0 ? remainingMs / state.durationMs : 0;
  const radius = 54;
  const strokeWidth = 5;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);
  const editable = !running && !finished;

  return (
    <div className="h-full flex flex-col items-center justify-center gap-3">
      {/* Ring + time */}
      <div className="relative">
        <svg width={130} height={130} className="-rotate-90" aria-hidden>
          <circle
            cx={65}
            cy={65}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-surface-800"
          />
          <circle
            cx={65}
            cy={65}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className={finished ? "text-danger-default" : "text-accent-500"}
            style={{ transition: running ? "none" : "stroke-dashoffset 0.2s ease-out" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            role="timer"
            aria-label={`${formatClock(remainingMs)} remaining`}
            className={cn(
              "text-2xl font-light tabular-nums tracking-tight",
              finished ? "text-danger-default" : "text-surface-50",
            )}
          >
            {formatClock(remainingMs)}
          </span>
          <span
            className={cn("text-xs h-4", finished ? "text-danger-default font-medium" : "text-surface-500")}
            role={finished ? "status" : undefined}
          >
            {finished ? "Time's up" : paused ? "Paused" : running ? `of ${formatDuration(state.durationMs)}` : ""}
          </span>
        </div>
      </div>

      {/* Adjust buttons — kept in layout while running so nothing jumps */}
      <div className={cn("flex items-center gap-2", !editable && "invisible")} aria-hidden={!editable || undefined}>
        <button
          onClick={() => setDuration(state.durationMs - 60_000)}
          disabled={!editable || state.durationMs <= MIN_MS}
          aria-label="Subtract 1 minute"
          title="Subtract 1 minute"
          className="p-1.5 rounded-lg text-surface-400 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
        >
          <Minus size={14} />
        </button>
        <span className="text-xs text-surface-400 min-w-12 text-center tabular-nums">
          {formatDuration(state.durationMs)}
        </span>
        <button
          onClick={() => setDuration(state.durationMs + 60_000)}
          disabled={!editable || state.durationMs >= MAX_MS}
          aria-label="Add 1 minute"
          title="Add 1 minute"
          className="p-1.5 rounded-lg text-surface-400 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
        >
          <Plus size={14} />
        </button>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-2">
        <button
          onClick={finished ? restart : running ? pause : start}
          className={cn(
            "flex items-center gap-1.5 h-9 px-4 rounded-lg text-sm font-medium transition-colors cursor-pointer min-w-[104px] justify-center",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
            running
              ? "bg-surface-800 text-surface-100 hover:bg-surface-700"
              : "bg-accent-500/20 text-accent-400 hover:bg-accent-500/30",
          )}
        >
          {running ? <Pause size={14} /> : finished ? <RotateCcw size={14} /> : <Play size={14} />}
          {running ? "Pause" : finished ? "Restart" : paused ? "Resume" : "Start"}
        </button>
        <button
          onClick={reset}
          disabled={!running && !finished && !paused}
          aria-label="Reset timer"
          title="Reset"
          className="p-2.5 rounded-lg text-surface-400 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
        >
          <RotateCcw size={14} />
        </button>
        <button
          onClick={() => update((s) => ({ ...s, muted: !s.muted }))}
          aria-label={state.muted ? "Turn finish sound on" : "Turn finish sound off"}
          aria-pressed={!state.muted}
          title={state.muted ? "Sound off" : "Sound on"}
          className="p-2.5 rounded-lg text-surface-400 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
        >
          {state.muted ? <BellOff size={14} /> : <Bell size={14} />}
        </button>
      </div>

      {/* Presets */}
      <div className={cn("flex flex-wrap justify-center gap-1", !editable && "invisible")} aria-hidden={!editable || undefined}>
        {PRESETS.map((p) => (
          <button
            key={p.label}
            onClick={() => setDuration(p.seconds * 1000)}
            disabled={!editable}
            aria-pressed={state.durationMs === p.seconds * 1000}
            className={cn(
              "px-2 py-1 rounded-md text-xs tabular-nums transition-colors cursor-pointer",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
              state.durationMs === p.seconds * 1000
                ? "bg-accent-500/20 text-accent-400"
                : "text-surface-400 hover:text-surface-100 hover:bg-surface-800",
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}
