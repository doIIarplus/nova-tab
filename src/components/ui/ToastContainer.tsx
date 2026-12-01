import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useToastStore, type Toast } from "@/stores/toast-store.js";

const icons: Record<NonNullable<Toast["type"]>, React.ReactNode> = {
  info: <Info size={16} className="text-info-default shrink-0" aria-hidden />,
  success: <CheckCircle2 size={16} className="text-success-default shrink-0" aria-hidden />,
  error: <AlertCircle size={16} className="text-danger-default shrink-0" aria-hidden />,
};

// Semantic color lives on the icon + left edge only (STYLE_GUIDE §7.9).
const edge: Record<NonNullable<Toast["type"]>, string> = {
  info: "border-l-info-default",
  success: "border-l-success-default",
  error: "border-l-danger-default",
};

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const removeToast = useToastStore((s) => s.removeToast);

  // The live region stays mounted even when empty — screen readers only
  // announce content inserted into a region that already exists.
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[400] flex flex-col items-center gap-2 pointer-events-none w-max max-w-[calc(100vw-2rem)]"
      style={{ fontSize: "16px" }}
    >
      {toasts.map((toast) => {
        const type = toast.type ?? "info";
        return (
          <div
            key={toast.id}
            className={cn(
              "pointer-events-auto flex items-center gap-2 pl-3 pr-1.5 py-2 min-w-[240px] max-w-full rounded-lg",
              "bg-surface-850/95 backdrop-blur-md ring-1 ring-surface-700/50 border-l-2 shadow-md shadow-black/30",
              "text-sm text-surface-100 animate-[toast-in_180ms_cubic-bezier(0.22,1,0.36,1)]",
              edge[type],
            )}
          >
            {icons[type]}
            <span className="flex-1 min-w-0">{toast.message}</span>
            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              className="p-1.5 rounded-md text-surface-400 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
