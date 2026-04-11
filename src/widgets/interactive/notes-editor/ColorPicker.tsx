import { useRef, useEffect, useState, useCallback } from "react";
import { createPortal } from "react-dom";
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

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [onClose]);

  // The anchor div is invisible — just marks where the button is in the DOM
  // The actual popover is portalled to document.body
  return (
    <>
      <div ref={anchorRef} className="absolute inset-0 pointer-events-none" />
      <PickerPortal anchorRef={anchorRef} innerRef={ref}>
        <p className="text-[9px] uppercase tracking-wider text-surface-500 px-1 mb-2">
          {mode === "text" ? "Text Color" : "Highlight"}
        </p>
        <div className="grid grid-cols-4 gap-1.5">
          {colors.map((c) => (
            <button
              key={c.label}
              title={c.label}
              onClick={() => {
                onSelect(c.value);
                onClose();
              }}
              className={cn(
                "w-7 h-7 rounded-md border transition-all cursor-pointer flex items-center justify-center",
                activeColor === c.value
                  ? "border-accent-400 ring-1 ring-accent-400/50 scale-110"
                  : "border-surface-700/50 hover:border-surface-500 hover:scale-105",
              )}
              style={{
                backgroundColor: c.value ?? "transparent",
              }}
            >
              {!c.value && (
                <span className="text-[9px] text-surface-400">
                  {mode === "text" ? "Aa" : "x"}
                </span>
              )}
              {mode === "text" && c.value && (
                <span style={{ color: c.value }} className="text-xs font-bold">A</span>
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
  { label: "XL", value: "1.5em" },
  { label: "2XL", value: "2em" },
];

interface FontSizePickerProps {
  activeSize: string | null;
  onSelect: (size: string | null) => void;
  onClose: () => void;
}

export function FontSizePicker({ activeSize, onSelect, onClose }: FontSizePickerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [onClose]);

  return (
    <>
      <div ref={anchorRef} className="absolute inset-0 pointer-events-none" />
      <PickerPortal anchorRef={anchorRef} innerRef={ref}>
        {FONT_SIZES.map((s) => (
          <button
            key={s.label}
            onClick={() => { onSelect(s.value); onClose(); }}
            className={cn(
              "w-full text-left px-2.5 py-1.5 text-xs rounded transition-colors cursor-pointer",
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
      setPos({ top: rect.bottom + 4, left: rect.left });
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
      className="fixed bg-surface-850 border border-surface-700/50 rounded-lg shadow-2xl p-2 z-[10000]"
      style={{ top: pos.top, left: pos.left }}
    >
      {children}
    </div>,
    document.body,
  );
}
