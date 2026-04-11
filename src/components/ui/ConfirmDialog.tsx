import { DialogOverlay } from "./DialogOverlay.js";

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Delete",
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
      <div className="relative bg-surface-900 border border-surface-700/50 rounded-2xl shadow-2xl p-6 max-w-sm w-full mx-4" style={{ fontSize: "16px" }}>
        <h3 className="text-base font-medium text-surface-100 mb-2">{title}</h3>
        <p className="text-sm text-surface-400 mb-4">{message}</p>
        <div className="flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 rounded-lg text-sm bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors cursor-pointer"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </DialogOverlay>
  );
}
