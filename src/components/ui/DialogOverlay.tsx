import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

interface DialogOverlayProps {
  onClose: () => void;
  label: string;
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), ' +
  'select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Open dialogs, innermost last. Only the top-most one reacts to Escape/Tab,
 *  so Escape in a confirm dialog stacked on a settings modal closes just the
 *  confirm instead of both. */
const dialogStack: symbol[] = [];

function getFocusable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.getClientRects().length > 0,
  );
}

/**
 * Accessible modal overlay with focus trapping, Escape to close,
 * and backdrop click to dismiss.
 */
export function DialogOverlay({ onClose, label, children, className, style }: DialogOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  // Latest onClose without re-registering the key listener on every render
  // (re-registering reshuffles listener order between stacked dialogs).
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const id = Symbol("dialog");
    dialogStack.push(id);
    const previousFocus = document.activeElement as HTMLElement | null;

    // Focus the first focusable element — unless a child already moved focus
    // inside (e.g. an input that focuses itself on mount).
    const root = overlayRef.current;
    if (root && !root.contains(document.activeElement)) {
      getFocusable(root)[0]?.focus();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (dialogStack[dialogStack.length - 1] !== id) return;

      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onCloseRef.current();
        return;
      }

      // Focus trap
      if (e.key === "Tab" && overlayRef.current) {
        const focusable = getFocusable(overlayRef.current);
        if (focusable.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        const active = document.activeElement;

        if (!overlayRef.current.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      const idx = dialogStack.lastIndexOf(id);
      if (idx >= 0) dialogStack.splice(idx, 1);
      if (previousFocus && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className={className}
      style={style}
    >
      {children}
    </div>
  );
}

/** True while any DialogOverlay is mounted — lets global shortcuts stand down. */
export function isAnyDialogOpen(): boolean {
  return dialogStack.length > 0;
}
