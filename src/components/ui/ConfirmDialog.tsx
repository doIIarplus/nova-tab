import type { ReactNode } from "react";
import { DialogOverlay } from "./DialogOverlay.js";
import { buttonClass } from "./button-styles.js";

interface ConfirmDialogProps {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" (default) for destructive actions, "primary" otherwise. */
  tone?: "danger" | "primary";
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirmation dialog (STYLE_GUIDE §7.4). Cancel is focused first so an
 *  accidental Enter never triggers the destructive action. */
export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  tone = "danger",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <DialogOverlay
      onClose={onCancel}
      label={title}
      className="fixed inset-0 z-[300] flex items-center justify-center"
    >
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={onCancel} />
      <div
        className="relative bg-surface-900 ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60 p-6 max-w-sm w-full mx-4"
        style={{ fontSize: "16px" }}
      >
        <h3 className="text-lg font-semibold text-surface-50">{title}</h3>
        <div className="text-sm text-surface-400 mt-2">{message}</div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className={buttonClass("ghost")}>
            {cancelLabel}
          </button>
          <button type="button" onClick={onConfirm} className={buttonClass(tone)}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </DialogOverlay>
  );
}
