import { create } from "zustand";

export interface Toast {
  id: string;
  message: string;
  type?: "info" | "success" | "error";
}

interface ToastStore {
  toasts: Toast[];
  addToast: (message: string, type?: Toast["type"]) => void;
  removeToast: (id: string) => void;
}

/** STYLE_GUIDE §7.9: success/info dismiss after 4s, errors linger for 8s so
 *  there's time to read what went wrong. */
const DURATION_MS: Record<NonNullable<Toast["type"]>, number> = {
  info: 4000,
  success: 4000,
  error: 8000,
};

/** Cap the stack so a burst of failures can't bury the page. */
const MAX_TOASTS = 4;

export const useToastStore = create<ToastStore>((set) => ({
  toasts: [],
  addToast: (message, type = "info") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => {
      // Collapse exact repeats (e.g. the same error from several widgets).
      const rest = s.toasts.filter((t) => !(t.message === message && t.type === type));
      return { toasts: [...rest, { id, message, type }].slice(-MAX_TOASTS) };
    });
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, DURATION_MS[type]);
  },
  removeToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
