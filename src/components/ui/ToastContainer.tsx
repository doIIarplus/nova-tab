import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { useToastStore } from "@/stores/toast-store.js";

const icons = {
  info: <Info size={14} className="text-accent-400 shrink-0" />,
  success: <CheckCircle2 size={14} className="text-green-400 shrink-0" />,
  error: <AlertCircle size={14} className="text-red-400 shrink-0" />,
};

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const removeToast = useToastStore((s) => s.removeToast);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-[400] flex flex-col gap-2 pointer-events-none">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className="pointer-events-auto flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-900/95 backdrop-blur-md border border-surface-700/50 shadow-xl text-sm text-surface-200 animate-[toast-in_200ms_ease-out]"
        >
          {icons[toast.type ?? "info"]}
          <span>{toast.message}</span>
          <button
            onClick={() => removeToast(toast.id)}
            className="p-1 text-surface-500 hover:text-surface-200 transition-colors cursor-pointer"
            aria-label="Dismiss"
          >
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}
