import { createContext, useContext, useEffect, useRef } from "react";

/**
 * Escape handling for popovers that live inside the Query Workbench dialog.
 *
 * DialogOverlay listens for Escape on window (capture phase), so a popover's
 * own key listener never runs first — pressing Escape in the time-range picker
 * used to close the entire workbench and throw away the query. Instead, open
 * popovers register a close callback here; the workbench's overlay handler
 * closes the most recently opened layer and only closes itself when none are
 * open.
 */
export interface EscapeLayerStack {
  push: (close: () => void) => () => void;
  /** Closes the top-most layer. Returns false when no layer is open. */
  closeTop: () => boolean;
}

export function createEscapeLayerStack(): EscapeLayerStack {
  const layers: { close: () => void }[] = [];
  return {
    push(close) {
      const entry = { close };
      layers.push(entry);
      return () => {
        const i = layers.indexOf(entry);
        if (i >= 0) layers.splice(i, 1);
      };
    },
    closeTop() {
      const top = layers[layers.length - 1];
      if (!top) return false;
      top.close();
      return true;
    },
  };
}

export const EscapeLayerContext = createContext<EscapeLayerStack | null>(null);

/**
 * Register `close` as an Escape target while `active` is true. Outside a
 * workbench (no provider) it falls back to a plain document listener.
 */
export function useEscapeLayer(active: boolean, close: () => void) {
  const stack = useContext(EscapeLayerContext);
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    if (!active) return;
    if (stack) return stack.push(() => closeRef.current());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, stack]);
}
