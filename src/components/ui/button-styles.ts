import { cn } from "@/lib/cn.js";

/**
 * Shared button recipes (STYLE_GUIDE §7.1) so dialogs and menus stop
 * hand-rolling slightly different padding / hover / focus treatments.
 *
 *   <button className={buttonClass("primary")}>Save</button>
 *   <button className={buttonClass("ghost", "sm")}>Cancel</button>
 */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 font-medium rounded-lg select-none " +
  "transition-colors duration-150 cursor-pointer " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40 " +
  "focus-visible:ring-offset-2 focus-visible:ring-offset-surface-900 " +
  "disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-accent-500 hover:bg-accent-400 active:bg-accent-600 text-white",
  secondary: "bg-surface-800 hover:bg-surface-700 text-surface-100",
  ghost: "text-surface-300 hover:text-surface-100 hover:bg-surface-800",
  // Soft danger: tinted container keeps the label legible on every theme
  // (a solid danger fill with white text drops below AA on the dark ramps).
  danger:
    "bg-danger-muted text-danger-default ring-1 ring-danger-subtle hover:bg-danger-default/25",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-7 px-2.5 text-xs",
  md: "h-9 px-3 text-sm",
  lg: "h-11 px-4 text-base",
};

export function buttonClass(
  variant: ButtonVariant = "secondary",
  size: ButtonSize = "md",
  extra?: string,
): string {
  return cn(base, variants[variant], sizes[size], extra);
}

/** Square icon-only button (always pair with `aria-label`). */
export function iconButtonClass(extra?: string): string {
  return cn(
    "inline-flex items-center justify-center rounded-lg p-1.5 cursor-pointer",
    "text-surface-400 hover:text-surface-100 hover:bg-surface-800/60 transition-colors duration-150",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
    "disabled:opacity-50 disabled:cursor-not-allowed",
    extra,
  );
}

/** Row inside a popover / dropdown menu. */
export const menuItemClass =
  "flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm text-left cursor-pointer " +
  "text-surface-300 hover:text-surface-100 hover:bg-surface-800/60 transition-colors duration-150 " +
  "focus-visible:outline-none focus-visible:bg-surface-800/60 focus-visible:text-surface-100 " +
  "focus-visible:ring-2 focus-visible:ring-accent-500/40 disabled:opacity-50 disabled:cursor-not-allowed";
