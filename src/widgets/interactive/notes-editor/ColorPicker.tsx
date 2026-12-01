import { useRef, useEffect, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { Ban } from "lucide-react";
import { cn } from "@/lib/cn.js";

const TEXT_COLORS = [
  { label: "Default", value: null },
  { label: "White", value: "#ffffff" },
  { label: "Gray", value: "#9ca3af" },
  { label: "Red", value: "#ef4444" },
  { label: "Orange", value: "#f97316" },
  { label: "Amber", value: "#f59e0b" },
  { label: "Green", value: "#22c55e" },
  { label: "Teal", value: "#14b8a6" },
  { label: "Blue", value: "#3b82f6" },
  { label: "Indigo", value: "#6366f1" },
  { label: "Purple", value: "#a855f7" },
  { label: "Pink", value: "#ec4899" },
];

const HIGHLIGHT_COLORS = [
  { label: "None", value: null },
  { label: "Yellow", value: "#fef08a" },
  { label: "Green", value: "#bbf7d0" },
  { label: "Blue", value: "#bfdbfe" },
  { label: "Purple", value: "#e9d5ff" },
  { label: "Pink", value: "#fbcfe8" },
  { label: "Red", value: "#fecaca" },
  { label: "Orange", value: "#fed7aa" },
  { label: "Gray", value: "#e5e7eb" },
];

interface ColorPickerProps {
  mode: "text" | "highlight";
  activeColor: string | null;
  onSelect: (color: string | null) => void;
  onClose: () => void;
}

export function ColorPicker({ mode, activeColor, onSelect, onClose }: ColorPickerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const colors = mode === "text" ? TEXT_COLORS : HIGHLIGHT_COLORS;

  useDismiss(ref, onClose);

  // The anchor div is invisible — just marks where the button is in the DOM
  // The actual popover is portalled to document.body
  return (
    <>
      <div ref={anchorRef} className="absolute inset-0 pointer-events-none" />
      <PickerPortal anchorRef={anchorRef} innerRef={ref}>
        <p className="text-xs font-medium text-surface-400 px-1 mb-2">
          {mode === "text" ? "Text color" : "Highlight"}
        </p>
        <div className="grid grid-cols-4 gap-1.5">
          {colors.map((c) => (
            <button
              key={c.label}
              type="button"
              title={c.label}
              aria-label={c.label}
              aria-pressed={activeColor === c.value}
              onClick={() => {
                onSelect(c.value);
                onClose();
              }}
              className={cn(
                "w-7 h-7 rounded-md border transition-all cursor-pointer flex items-center justify-center",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                activeColor === c.value
                  ? "border-accent-400 ring-1 ring-accent-400/50 scale-110"
                  : "border-surface-700/50 hover:border-surface-500 hover:scale-105",
              )}
              style={{
                backgroundColor: c.value ?? "transparent",
              }}
            >
              {!c.value && (
                <span className="text-xs text-surface-400" aria-hidden>
                  {mode === "text" ? "Aa" : <Ban size={14} />}
                </span>
              )}
              {mode === "text" && c.value && (
                <span style={{ color: c.value }} className="text-sm font-semibold" aria-hidden>A</span>
              )}
            </button>
          ))}
        </div>
      </PickerPortal>
    </>
  );
}

/** Font size presets */
export const FONT_SIZES = [
  { label: "Small", value: "0.85em" },
  { label: "Normal", value: null },
  { label: "Large", value: "1.2em" },
  { label: "Extra large", value: "1.5em" },
  { label: "Huge", value: "2em" },
];

interface FontSizePickerProps {
  activeSize: string | null;
  onSelect: (size: string | null) => void;
  onClose: () => void;
}

export function FontSizePicker({ activeSize, onSelect, onClose }: FontSizePickerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);

  useDismiss(ref, onClose);

  return (
    <>
      <div ref={anchorRef} className="absolute inset-0 pointer-events-none" />
      <PickerPortal anchorRef={anchorRef} innerRef={ref}>
        {FONT_SIZES.map((s) => (
          <button
            key={s.label}
            type="button"
            aria-pressed={(activeSize ?? null) === s.value}
            onClick={() => { onSelect(s.value); onClose(); }}
            className={cn(
              "w-full text-left px-2.5 py-1.5 text-sm rounded-md transition-colors cursor-pointer",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
              (activeSize ?? null) === s.value
                ? "bg-accent-500/20 text-accent-400"
                : "text-surface-300 hover:bg-surface-800",
            )}
          >
            {s.label}
          </button>
        ))}
      </PickerPortal>
    </>
  );
}

/** Close on outside mousedown or Escape. `onClose` is read through a ref so an
 *  inline callback doesn't re-subscribe the listeners on every render. */
function useDismiss(ref: React.RefObject<HTMLDivElement | null>, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    function handleMouseDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) closeRef.current();
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRef.current();
      }
    }
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [ref]);
}

/**
 * Portal container that positions itself below the anchor element.
 * Renders into document.body so it escapes any overflow:hidden containers.
 */
function PickerPortal({
  anchorRef,
  innerRef,
  children,
}: {
  anchorRef: React.RefObject<HTMLDivElement | null>;
  innerRef: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    function update() {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      // Keep the popover inside the viewport (~170px wide, ≤ 200px tall).
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - 188));
      const below = rect.bottom + 4;
      const top = below + 200 > window.innerHeight ? Math.max(8, rect.top - 204) : below;
      setPos({ top, left });
    }
    update();
    // Reposition if window scrolls or resizes
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [anchorRef]);

  if (!pos) return null;

  return createPortal(
    <div
      ref={innerRef}
      className="fixed bg-surface-850 border border-surface-700/50 rounded-lg shadow-md shadow-black/30 p-2 z-[10000]"
      style={{ top: pos.top, left: pos.left }}
      // Keep focus (and the selection) in the editor; otherwise the bubble menu
      // hides on blur and the click never reaches the swatch.
      onMouseDown={(e) => e.preventDefault()}
    >
      {children}
    </div>,
    document.body,
  );
}
